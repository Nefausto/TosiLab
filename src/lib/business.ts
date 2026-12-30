import { createRequire } from "node:module";
import { join } from "node:path";
import type { Business } from "../types/business";

// business-location.cjs is also used by the panel, the packaging step and the tests: it stays the only source.
// Builds always run from the repository root.
const require = createRequire(join(process.cwd(), "astro.config.mjs"));
export const { location, fullAddress, embedUrl } = require("./business-location.cjs") as Business;
