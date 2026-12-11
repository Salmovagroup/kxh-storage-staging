import type { Metadata } from "next";

import SeoLandingPage from "../components/seo/SeoLandingPage";
import { luggage } from "../lib/seo-pages/luggage";
import { buildLandingMetadata } from "../lib/seo-pages";

export const metadata: Metadata = buildLandingMetadata(luggage);

export default function Page() {
  return <SeoLandingPage page={luggage} />;
}
