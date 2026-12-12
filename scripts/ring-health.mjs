/**
 * Fetch each member site and report status, host, and widget presence.
 * Always exits 0. A missing widget on the first HTML response is a hint,
 * not a failure: some sites inject the script after load.
 *
 * Host compare matches ringKey: lowercase host, strip one leading www.
 */
import { readFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const members = JSON.parse(
  readFileSync(join(root, "src/data/members.json"), "utf8"),
);

function ringKey(input) {
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return url.port ? `${host}:${url.port}` : host;
  } catch {
    return "";
  }
}

function summarize(lines) {
  const text = lines.join("\n") + "\n";
  process.stdout.write(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  }
}

const rows = [];
for (const member of members) {
  const row = {
    name: member.name,
    website: member.website,
    status: "",
    finalUrl: "",
    host: "",
    widget: "no",
    note: "",
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(member.website, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "613-webring-health/1.0 (+https://www.613webring.ca)",
        accept: "text/html",
      },
    });
    row.status = String(response.status);
    row.finalUrl = response.url;
    const expected = ringKey(member.website);
    const actual = ringKey(response.url);
    row.host =
      actual === expected ? "match" : `moved to ${actual || "unknown"}`;
    const body = await response.text();
    const hasWidget = /widget(?:\/v\d+)?\.js/.test(body);
    const hasRingLink = /613webring\.ca\/nav|webring-613/.test(body);
    if (hasWidget) row.widget = "script";
    else if (hasRingLink) row.widget = "link";
    if (response.status >= 400) row.note = "HTTP error";
  } catch (error) {
    row.status = "error";
    row.note = error.name === "AbortError" ? "timed out" : error.message;
  } finally {
    clearTimeout(timer);
  }
  rows.push(row);
}

const lines = [
  "# Ring health",
  "",
  "Non-blocking. This check does not open issues. A missing widget can mean a client-rendered site.",
  "",
  "| Member | Status | Host | Widget | Note |",
  "| --- | --- | --- | --- | --- |",
];
for (const row of rows) {
  const note = row.note.replace(/\|/g, "/");
  lines.push(
    `| ${row.name} | ${row.status} | ${row.host || ""} | ${row.widget} | ${note} |`,
  );
}
const problems = rows.filter(
  (row) =>
    row.status === "error" || Number(row.status) >= 400 || row.widget === "no",
);
lines.push("");
lines.push(
  `${rows.length} sites. ${problems.length} with an error status or no widget/link in the first HTML response.`,
);
summarize(lines);
