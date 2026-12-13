import { readFileSync } from "node:fs";

const html = readFileSync(
  new URL("../dist/nav/index.html", import.meta.url),
  "utf8",
);

if (!/<script\b[^>]*\btype\s*=\s*["']module["']/i.test(html)) {
  console.error('dist/nav/index.html is missing a type="module" script');
  process.exit(1);
}

const scripts = html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi);
for (const match of scripts) {
  const attrs = match[1];
  const body = match[2];
  if (/\bsrc\s*=/i.test(attrs)) continue;
  const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
  const typeVal = type ? type[1].toLowerCase() : "";
  if (
    typeVal === "module" ||
    typeVal === "application/json" ||
    typeVal === "importmap"
  ) {
    continue;
  }
  if (body.includes("import ")) {
    console.error(
      "inline classic script in dist/nav/index.html contains a raw import",
    );
    console.error(body.slice(0, 240));
    process.exit(1);
  }
}

console.log("nav hop script is a module");
