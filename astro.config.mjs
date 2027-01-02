import { defineConfig, passthroughImageService } from "astro/config";

// Only the public pages are generated here, one at a time as they are moved to src/pages. The Worker, the API and the panel stay as they are:
// reorganizar.cjs packages this output together with the rest of the site.
export default defineConfig({
  site: "https://tosilab.com.ar",
  output: "static",
  outDir: "./dist",
  // The legacy assets are served from ./assets by the packaging step, not copied by Astro.
  publicDir: "./src/public",
  build: { format: "file" },
  trailingSlash: "never",
  compressHTML: false,
  devToolbar: { enabled: false },
  // With `pnpm dev`, scripts, styles, images and the API come from serve-tosilab.js running alongside.
  vite: { server: { proxy: { "^/(?:api|assets)/|^/[\\w-]+\\.(?:css|js|mjs)(?:\\?|$)": "http://127.0.0.1:5184" } } },
  image: { service: passthroughImageService() }
});
