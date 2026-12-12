import type { APIRoute } from "astro";
import { EXCLUDED_PATHS, SITE_URL } from "../consts";

const disallow = EXCLUDED_PATHS.map((path) => `Disallow: ${path}`).join("\n");

// Generated so the sitemap reference always matches SITE_URL.
export const GET: APIRoute = () =>
  new Response(
    `User-agent: *
Allow: /
${disallow}

Sitemap: ${SITE_URL}/sitemap-index.xml
`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
