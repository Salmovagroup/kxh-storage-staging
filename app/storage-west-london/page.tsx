import type { Metadata } from "next";

import SeoLandingPage from "../components/seo/SeoLandingPage";
import { westLondon } from "../lib/seo-pages/west-london";
import { buildLandingMetadata } from "../lib/seo-pages";

export const metadata: Metadata = buildLandingMetadata(westLondon);

export default function Page() {
  return <SeoLandingPage page={westLondon} />;
}
