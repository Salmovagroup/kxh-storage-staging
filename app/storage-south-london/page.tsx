import type { Metadata } from "next";

import SeoLandingPage from "../components/seo/SeoLandingPage";
import { southLondon } from "../lib/seo-pages/south-london";
import { buildLandingMetadata } from "../lib/seo-pages";

export const metadata: Metadata = buildLandingMetadata(southLondon);

export default function Page() {
  return <SeoLandingPage page={southLondon} />;
}
