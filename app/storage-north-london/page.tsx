import type { Metadata } from "next";

import SeoLandingPage from "../components/seo/SeoLandingPage";
import { northLondon } from "../lib/seo-pages/north-london";
import { buildLandingMetadata } from "../lib/seo-pages";

export const metadata: Metadata = buildLandingMetadata(northLondon);

export default function Page() {
  return <SeoLandingPage page={northLondon} />;
}
