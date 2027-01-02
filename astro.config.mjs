import { existsSync } from "node:fs";
import { defineConfig, passthroughImageService } from "astro/config";

const localSite = "http://127.0.0.1:5184";
const legacyMasajes = !existsSync(new URL("./src/pages/masajes.astro", import.meta.url));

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
  // `pnpm dev` gets the legacy booking form, assets and API from serve-tosilab.js.
  vite: { server: { proxy: {
    "^/(?:api|assets)/|^/[\\w-]+\\.(?:css|js|mjs)(?:\\?|$)": localSite,
    ...(legacyMasajes ? { "^/masajes(?:\\.html)?(?:\\?|$)": localSite } : {})
  } } },
  image: { service: passthroughImageService() }
});
