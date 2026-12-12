import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const widget = readFileSync(new URL("../public/widget/v1.js", import.meta.url));
const sri = `sha384-${createHash("sha384").update(widget).digest("base64")}`;

const consts = readFileSync(
  new URL("../src/consts.ts", import.meta.url),
  "utf8",
);
const documented = consts.match(
  /export const WIDGET_V1_INTEGRITY =\s*"([^"]+)"/,
);
if (!documented) {
  console.error("src/consts.ts is missing WIDGET_V1_INTEGRITY");
  process.exit(1);
}
if (documented[1] !== sri) {
  console.error(`public/widget/v1.js hashes to ${sri}`);
  console.error(`WIDGET_V1_INTEGRITY is ${documented[1]}`);
  process.exit(1);
}

const contributing = readFileSync(
  new URL("../CONTRIBUTING.md", import.meta.url),
  "utf8",
);
if (!contributing.includes(sri)) {
  console.error(`CONTRIBUTING.md does not include ${sri}`);
  process.exit(1);
}

const header = widget.toString("utf8").split("\n").slice(0, 12).join("\n");
if (
  !header.includes("/widget/v1.js") ||
  !header.includes("integrity") ||
  !header.includes('crossorigin="anonymous"')
) {
  console.error(
    "public/widget/v1.js header must show /widget/v1.js with integrity and crossorigin",
  );
  process.exit(1);
}

console.log(sri);
