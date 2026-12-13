import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatMemberIssue, memberSchema, tagAliasPhrases } from "./members.ts";

const base = { name: "Ada Lovelace", website: "https://ada.dev" };

function messages(value: unknown): string[] {
  const result = memberSchema.safeParse(value);
  assert.equal(result.success, false);
  if (result.success) return [];
  return result.error.issues.map((issue) => issue.message);
}

describe("member schema", () => {
  it("reports one error for a website that is not a URL", () => {
    const found = messages({ ...base, website: "not a url" });
    assert.equal(found.length, 1);
    assert.match(found[0], /http:\/\/ or https:\/\//);
    assert.equal(found.includes("Invalid input"), false);
  });

  it("rejects a scheme without slashes", () => {
    const found = messages({ ...base, website: "https:example.com" });
    assert.equal(found.length, 1);
    assert.match(found[0], /http:\/\/ or https:\/\//);
  });

  it("names the character error when a link contains <", () => {
    const found = messages({
      ...base,
      links: ["https://example.com/<x>"],
    });
    assert.equal(found.length, 1);
    assert.match(found[0], /cannot contain/);
    assert.equal(found[0].includes("Invalid input"), false);
  });

  it("names the allowed link types instead of a generic union error", () => {
    const found = messages({
      ...base,
      links: [{ url: "https://example.com", type: "enemy" }],
    });
    assert.equal(found.length, 1);
    assert.match(found[0], /referred/);
    assert.equal(found[0].includes("Invalid input"), false);
  });

  it("lowercases tags and turns spaces into hyphens", () => {
    const result = memberSchema.safeParse({
      ...base,
      tags: ["Full Stack", "full-stack", "AI"],
    });
    assert.equal(result.success, true);
    if (result.success) {
      assert.deepEqual(result.data.tags, ["full-stack", "ai"]);
    }
  });

  it("aliases near-duplicate tags", () => {
    const result = memberSchema.safeParse({
      ...base,
      tags: [
        "fullstack",
        "artificial-intelligence",
        "Machine Learning",
        "next.js",
        "next js",
        "react-js",
        "react.js",
        "node.js",
        "node js",
        "postgresql",
      ],
    });
    assert.equal(result.success, true);
    if (result.success) {
      assert.deepEqual(result.data.tags, [
        "full-stack",
        "ai",
        "ml",
        "nextjs",
        "react",
        "nodejs",
        "postgres",
      ]);
    }
  });

  it("accepts a tag written with a non-ASCII letter", () => {
    const result = memberSchema.safeParse({ ...base, tags: ["café"] });
    assert.equal(result.success, true);
    if (result.success) assert.deepEqual(result.data.tags, ["café"]);
  });

  it("rejects a tag with no letter or number", () => {
    const found = messages({ ...base, tags: ["!!!"] });
    assert.equal(found.length, 1);
    assert.match(found[0], /letter or number/);
  });

  it("rejects a tag that contains a comma", () => {
    const found = messages({ ...base, tags: ["react,node"] });
    assert.equal(found.length, 1);
    assert.match(found[0], /comma/);
  });

  it("names the member on a schema error", () => {
    const named = formatMemberIssue(
      { path: [1, "website"], message: "must start with http:// or https://" },
      [{ name: "Ada Lovelace" }, { name: "Grace Hopper" }],
    );
    assert.match(named, /Grace Hopper \(members\[1\]\.website\)/);
    const link = formatMemberIssue(
      {
        path: [1, "links", 0, "url"],
        message: "must start with http:// or https://",
      },
      [{ name: "Ada Lovelace" }, { name: "Grace Hopper" }],
    );
    assert.match(link, /Grace Hopper \(members\[1\]\.links\[0\]\.url\)/);
    const unnamed = formatMemberIssue({ path: [], message: "duplicate" }, [
      { name: "Ada Lovelace" },
    ]);
    assert.equal(unnamed.includes("Ada Lovelace"), false);
    assert.match(unnamed, /members: duplicate/);
  });

  it("keeps the long alias spellings for search", () => {
    const ml = new Set(tagAliasPhrases("ml"));
    assert.equal(ml.size, 2);
    assert.equal(ml.has("machine-learning"), true);
    assert.equal(ml.has("machine learning"), true);
    assert.equal(
      new Set(tagAliasPhrases("ai")).has("artificial intelligence"),
      true,
    );
    assert.equal(
      new Set(tagAliasPhrases("full-stack")).has("full stack"),
      true,
    );
  });

  it("trims a trailing space on a website URL", () => {
    const result = memberSchema.safeParse({
      ...base,
      website: "https://ada.dev ",
    });
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.website.endsWith(" "), false);
      assert.match(result.data.website, /^https:\/\/ada\.dev\/?$/);
    }
  });
});
