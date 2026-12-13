/**
 * Fetch each member site and report status, host, and widget presence.
 * Always exits 0. A missing widget on the first HTML response is a hint,
 * not a failure: some sites inject the script after load.
 *
 * Host compare uses ringKey from src/lib/ring.ts.
 */
import { readFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ringKey } from "../src/lib/ring.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const members = JSON.parse(
  readFileSync(join(root, "src/data/members.json"), "utf8"),
);

function summarize(lines) {
  const text = lines.join("\n") + "\n";
  process.stdout.write(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  }
}

function cell(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "/")
    .trim();
}

// Sequential on purpose. A later change can fetch these in parallel.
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
      expected && actual === expected
        ? "match"
        : `moved to ${row.finalUrl || "unknown"}`;
    const body = await response.text();
    const hasWidget = /(?:\/\/|\.)613webring\.ca\/widget(?:\/v\d+)?\.js/.test(
      body,
    );
    const hasRingLink =
      /class=["'][^"']*\bwebring-613\b|(?:\/\/|\.)613webring\.ca\/nav\?/.test(
        body,
      );
    if (hasWidget) row.widget = "script";
    else if (hasRingLink) row.widget = "link";
    if (response.status >= 400) row.note = "HTTP error";
  } catch (error) {
    row.status = "error";
    const causeCode =
      error.cause && typeof error.cause === "object" && "code" in error.cause
        ? ` (${error.cause.code})`
        : "";
    row.note =
      (error.name === "AbortError" ? "timed out" : error.message) + causeCode;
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
  lines.push(
    `| ${cell(row.name)} | ${cell(row.status)} | ${cell(row.host)} | ${cell(row.widget)} | ${cell(row.note)} |`,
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
