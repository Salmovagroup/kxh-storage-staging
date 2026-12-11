import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API_BASE = "https://api.getAddress.io";

type GetAddressSuggestion = { address: string; url: string; id: string };

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * UK address lookup (getAddress.io).
 *
 *   GET /api/address-lookup?q=E13 9LL   -> { enabled, suggestions: [{ id, address }] }
 *   GET /api/address-lookup?id=...      -> full address in the same shape the
 *                                          booking forms already use
 *
 * When GETADDRESS_API_KEY is not set the route answers { enabled: false } and
 * the form keeps using the existing /api/geocode lookup.
 */
export async function GET(req: NextRequest) {
  const apiKey = process.env.GETADDRESS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ enabled: false, suggestions: [] });
  }

  const { searchParams } = new URL(req.url);
  const q = clean(searchParams.get("q"));
  const id = clean(searchParams.get("id"));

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
