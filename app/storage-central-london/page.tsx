import type { Metadata } from "next";

import SeoLandingPage from "../components/seo/SeoLandingPage";
import { centralLondon } from "../lib/seo-pages/central-london";
import { buildLandingMetadata } from "../lib/seo-pages";

export const metadata: Metadata = buildLandingMetadata(centralLondon);

export default function Page() {
  return <SeoLandingPage page={centralLondon} />;
}
