import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  duplicateMemberErrors,
  resolveHop,
  ringKey,
  type RingStop,
} from "./ring.ts";

const stops: RingStop[] = [
  { key: "a.dev", website: "https://a.dev" },
  { key: "b.dev", website: "https://b.dev" },
  { key: "c.dev", website: "https://c.dev" },
];

describe("ringKey", () => {
  it("ignores scheme, www, case, path, and trailing slash", () => {
    const expected = "example.com";
    assert.equal(ringKey("https://example.com"), expected);
    assert.equal(ringKey("http://example.com/"), expected);
    assert.equal(ringKey("https://www.Example.com/path/"), expected);
    assert.equal(ringKey("HTTP://WWW.example.com"), expected);
  });

  it("keeps a non-default port", () => {
    assert.equal(ringKey("https://example.com:8443/a"), "example.com:8443");
  });

  it("returns empty for a value that is not a URL", () => {
    assert.equal(ringKey(""), "");
    assert.equal(ringKey("not a url"), "");
  });
});

describe("resolveHop", () => {
  it("wraps next and prev", () => {
    assert.equal(
      resolveHop(stops, { dir: "next", site: "https://c.dev" })?.website,
      "https://a.dev",
    );
    assert.equal(
      resolveHop(stops, { dir: "prev", site: "https://www.a.dev/" })?.website,
      "https://c.dev",
    );
  });

  it("matches www and http to the same member", () => {
    assert.equal(
      resolveHop(stops, { dir: "next", site: "http://www.B.dev/blog" })
        ?.website,
      "https://c.dev",
    );
  });

  it("treats a missing direction as next", () => {
    assert.equal(
      resolveHop(stops, { site: "https://a.dev" })?.website,
      "https://b.dev",
    );
  });

  it("sends a missing site to a random member", () => {
    assert.equal(
      resolveHop(stops, { dir: "next", site: "", random: () => 0 })?.website,
      "https://a.dev",
    );
    assert.equal(
      resolveHop(stops, { dir: "prev", site: "   ", random: () => 0.5 })
        ?.website,
      "https://b.dev",
    );
    assert.equal(
      resolveHop(stops, { dir: "next", random: () => 0 })?.website,
      "https://a.dev",
    );
  });

  it("does not hop when the site is present but not on the ring", () => {
    assert.equal(
      resolveHop(stops, {
        dir: "next",
        site: "https://missing.example",
        random: () => 0,
      }),
      null,
    );
    assert.equal(resolveHop(stops, { dir: "prev", site: "not a url" }), null);
  });

  it("does not pick the caller's own site at random", () => {
    const target = resolveHop(stops, {
      dir: "random",
      site: "https://a.dev",
      random: () => 0,
    });
    assert.notEqual(target?.website, "https://a.dev");
  });

  it("hops a single member to itself, including random", () => {
    const only = [stops[0]];
    assert.equal(
      resolveHop(only, { dir: "next", site: "https://a.dev" })?.website,
      "https://a.dev",
    );
    assert.equal(
      resolveHop(only, { dir: "prev", site: "https://a.dev" })?.website,
      "https://a.dev",
    );
    assert.equal(
      resolveHop(only, { dir: "random", site: "https://a.dev" })?.website,
      "https://a.dev",
    );
  });

  it("returns null when the ring is empty", () => {
    assert.equal(resolveHop([], { dir: "next", site: "https://a.dev" }), null);
  });
});

describe("duplicateMemberErrors", () => {
  it("names both members when the ring key or the slug collides", () => {
    const errors = duplicateMemberErrors([
      { name: "Ada Lovelace", id: "ada-lovelace", key: "ada.dev" },
      { name: "Ada Lovelace", id: "ada-lovelace", key: "other.dev" },
      { name: "Grace Hopper", id: "grace-hopper", key: "ada.dev" },
    ]);
    assert.deepEqual(errors, [
      "duplicate website ada.dev: Ada Lovelace, Grace Hopper",
      'duplicate member id "ada-lovelace": Ada Lovelace, Ada Lovelace',
    ]);
  });

  it("ignores an empty key and accepts unique members", () => {
    assert.deepEqual(
      duplicateMemberErrors([
        { name: "Ada", id: "ada", key: "" },
        { name: "Grace", id: "grace", key: "" },
        { name: "Grace Hopper", id: "grace-hopper", key: "grace.dev" },
      ]),
      [],
    );
  });
});
