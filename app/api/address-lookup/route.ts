import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API_BASE = "https://api.getAddress.io";

type GetAddressSuggestion = { address: string; url: string; id: string };

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

const POSTCODES_API = "https://api.postcodes.io";
const POSTCODE_ID_PREFIX = "pc:";
const POSTCODE_PREFIX_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?\s*(\d[A-Z]{0,2})?$/i;

const PLACE_TYPE_RANK: Record<string, number> = {
  City: 0,
  Town: 1,
  "Suburban Area": 2,
  Village: 3,
  Hamlet: 4,
  "Other Settlement": 5,
};

// UK towns, villages and areas by name (postcodes.io places, prefix search).
async function placeSuggestions(q: string) {
  try {
    const res = await fetch(
      `${POSTCODES_API}/places?q=${encodeURIComponent(q)}&limit=100`,
      { cache: "no-store", signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return [];
    const list: any[] = (await res.json())?.result ?? [];
    const needle = q.toLowerCase();

    return list
      .filter((p) => clean(p.name_1) && p.latitude != null && p.longitude != null)
      .sort((a, b) => {
        const aStarts = clean(a.name_1).toLowerCase().startsWith(needle) ? 0 : 1;
        const bStarts = clean(b.name_1).toLowerCase().startsWith(needle) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return (PLACE_TYPE_RANK[a.local_type] ?? 9) - (PLACE_TYPE_RANK[b.local_type] ?? 9);
      })
      .filter((p, i, all) => {
        const key = (x: any) =>
          `${clean(x.name_1)}|${clean(x.county_unitary) || clean(x.district_borough) || clean(x.region)}`;
        return all.findIndex((other) => key(other) === key(p)) === i;
      })
      .slice(0, 6)
      .map((p) => {
        const name = clean(p.name_1);
        const county = clean(p.county_unitary) || clean(p.district_borough) || clean(p.region);
        const parts = [name, county, clean(p.country)];
        const displayName = parts
          .filter((part, i) => part && parts.indexOf(part) === i)
          .join(", ");
        return {
          id: `pl:${clean(p.code)}`,
          address: displayName,
          hint: "Area",
          result: {
            displayName,
            lat: String(p.latitude),
            lon: String(p.longitude),
            address: { city: name, county, postcode: "", country_code: "gb" },
          },
        };
      });
  } catch {
    return [];
  }
}

// Street name matches (OpenStreetMap). Optional: any failure returns no rows.
async function streetSuggestions(q: string) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&countrycodes=gb&limit=6&viewbox=-0.51,51.70,0.34,51.28&bounded=0`,
      {
        headers: { "User-Agent": "KXHStorageApp/1.0 (help@kxhlogistics.co.uk)" },
        cache: "no-store",
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) return [];
    const list: any[] = await res.json();
    if (!Array.isArray(list)) return [];

    return list
      .filter((item) => item?.address?.road && item?.address?.postcode)
      .slice(0, 5)
      .map((item, i) => ({
        id: `st:${i}`,
        address: clean(item.display_name).replace(/, United Kingdom$/, ""),
        result: {
          displayName: clean(item.display_name).replace(/, United Kingdom$/, ""),
          lat: String(item.lat),
          lon: String(item.lon),
          address: item.address,
        },
      }));
  } catch {
    return [];
  }
}

/**
 * Free postcode lookup (postcodes.io, no API key). Works for any UK postcode.
 * Suggests full postcodes from a partial one, then resolves the chosen
 * postcode to its area and coordinates. It has no street or house level data,
 * so the customer adds those in the existing house number field.
 */
async function postcodeLookup(q: string, id: string) {
  try {
    if (id.startsWith(POSTCODE_ID_PREFIX)) {
      const postcode = id.slice(POSTCODE_ID_PREFIX.length);
      const res = await fetch(
        `${POSTCODES_API}/postcodes/${encodeURIComponent(postcode)}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        return NextResponse.json({ error: "Postcode not found" }, { status: 404 });
      }
      const r = (await res.json())?.result ?? {};
      const lat = r.latitude != null ? String(r.latitude) : "";
      const lon = r.longitude != null ? String(r.longitude) : "";
      const isLondon = clean(r.region) === "London";
      const district = clean(r.admin_district);
      const city = isLondon ? "London" : district;

      const area = clean(r.admin_ward);
      const parts = [clean(r.postcode), area, isLondon ? district : "", city];
      const displayName = parts
        .filter((part, i) => part && parts.indexOf(part) === i)
        .join(", ");

      return NextResponse.json({
        displayName,
        lat,
        lon,
        address: {
          suburb: area,
          city,
          county: clean(r.admin_county) || district,
          postcode: clean(r.postcode),
          country_code: "gb",
        },
      });
    }

    if (q.length < 3) {
      return NextResponse.json({ enabled: false, suggestions: [] });
    }

    if (POSTCODE_PREFIX_REGEX.test(q)) {
      const res = await fetch(
        `${POSTCODES_API}/postcodes/${encodeURIComponent(q.replace(/\s+/g, ""))}/autocomplete?limit=10`,
        { cache: "no-store" }
      );
      const list: string[] = res.ok ? (await res.json())?.result ?? [] : [];
      if (list.length) {
        return NextResponse.json({
          enabled: true,
          suggestions: list.map((pc) => ({ id: `${POSTCODE_ID_PREFIX}${pc}`, address: pc })),
        });
      }
    }

    // Not a postcode: suggest UK towns and areas by name, plus street matches.
    const [places, streets] = await Promise.all([placeSuggestions(q), streetSuggestions(q)]);
    const suggestions = [...places, ...streets];

    return NextResponse.json({ enabled: suggestions.length > 0, suggestions });
  } catch (err) {
    console.log(err);
    return NextResponse.json({ enabled: false, suggestions: [] });
  }
}

/**
 * UK address lookup (getAddress.io).
 *
 *   GET /api/address-lookup?q=E13 9LL   -> { enabled, suggestions: [{ id, address }] }
 *   GET /api/address-lookup?id=...      -> full address in the same shape the
 *                                          booking forms already use
 *
 * When GETADDRESS_API_KEY is not set the free postcode lookup above is used
 * for postcodes, and street name searches keep using /api/geocode.
 */
export async function GET(req: NextRequest) {
  const apiKey = process.env.GETADDRESS_API_KEY;
  const { searchParams } = new URL(req.url);
  const q = clean(searchParams.get("q"));
  const id = clean(searchParams.get("id"));

  if (!apiKey || id.startsWith(POSTCODE_ID_PREFIX)) {
    return postcodeLookup(q, id);
  }

  try {
    if (id) {
      const res = await fetch(
        `${API_BASE}/get/${encodeURIComponent(id)}?api-key=${encodeURIComponent(apiKey)}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        return NextResponse.json({ error: "Address not found" }, { status: 502 });
      }

      const a = await res.json();
      const formatted: string[] = Array.isArray(a.formatted_address)
        ? a.formatted_address.map(clean).filter(Boolean)
        : [a.line_1, a.line_2, a.line_3, a.line_4, a.town_or_city, a.county]
            .map(clean)
            .filter(Boolean);
      const postcode = clean(a.postcode);
      const houseNumber =
        clean(a.building_number) ||
        clean(a.sub_building_number) ||
        clean(a.building_name) ||
        clean(a.sub_building_name);

      return NextResponse.json({
        displayName: [...formatted, postcode].filter(Boolean).join(", "),
        lat: a.latitude != null ? String(a.latitude) : "",
        lon: a.longitude != null ? String(a.longitude) : "",
        address: {
          house_number: houseNumber,
          road: clean(a.thoroughfare) || clean(a.line_1),
          suburb: clean(a.locality),
          city: clean(a.town_or_city),
          county: clean(a.county),
          postcode,
          country_code: "gb",
        },
      });
    }

    if (q.length < 3) {
      return NextResponse.json({ enabled: true, suggestions: [] });
    }

    const res = await fetch(
      `${API_BASE}/autocomplete/${encodeURIComponent(q)}?api-key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ top: 6 }),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      // Rate limited or provider error: let the form fall back to /api/geocode.
      return NextResponse.json({ enabled: false, suggestions: [] });
    }

    const data = await res.json();
    const suggestions = (Array.isArray(data?.suggestions) ? data.suggestions : []).map(
      (s: GetAddressSuggestion) => ({ id: s.id, address: s.address })
    );

    return NextResponse.json({ enabled: true, suggestions });
  } catch (err) {
    console.log(err);
    return NextResponse.json({ enabled: false, suggestions: [] });
  }
}
