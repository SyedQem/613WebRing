// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import react from "@astrojs/react";

import { EXCLUDED_PATHS, SITE_URL } from "./src/consts.ts";

// https://astro.build/config
export default defineConfig({
  // The production URL. Change `SITE_URL` in src/consts.ts when the final
  // domain is decided — every widget snippet and canonical link reads from it.
  site: SITE_URL,
  output: "static",
  integrations: [
    react(),
    sitemap({
      // Same list as robots.txt. Compare the pathname, not a suffix of the URL.
      filter: (page) => {
        const path = new URL(page).pathname.replace(/\/$/, "");
        return !EXCLUDED_PATHS.includes(path);
      },
    }),
  ],
  trailingSlash: "ignore",
});
