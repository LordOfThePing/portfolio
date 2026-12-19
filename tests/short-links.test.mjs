// Run with `pnpm test` (node --experimental-strip-types --test tests/).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bearerMatches,
  findShortLink,
  parseShortLinkRequest,
  shortLinkUrl,
  upsertShortLink,
} from "../app/lib/short-links.ts";

const base = () => ({
  links: [
    { id: "github", label: "GitHub", href: "https://github.com/x", icon: "github", enabled: true, featured: false },
    { id: "promptlaburo", label: "promptlaburo", href: "https://example.com/p", icon: "link", enabled: false, featured: false },
    {
      id: "insta", label: "Instagram", href: "", icon: "instagram", enabled: true, featured: false,
      children: [{ id: "a", label: "A", href: "https://a.example", icon: "link" }],
    },
  ],
  lists: [
    {
      id: "recruiters",
      profile: { avatar: "", name: "R", handle: "", bio: "" },
      links: [{ id: "cv", label: "CV", href: "https://cv.example", icon: "cv", enabled: true, featured: false }],
    },
  ],
});

const parse = (body) => {
  const result = parseShortLinkRequest(body);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.input;
};

test("parse: defaults to hidden, Default list, no overwrite", () => {
  assert.deepEqual(parse({ id: "new-one", href: "https://x.example/a?b=1" }), {
    id: "new-one",
    href: "https://x.example/a?b=1",
    hidden: true,
    list: undefined,
    title: undefined,
    overwrite: false,
  });
  assert.equal(parse({ id: "a", href: "https://x.example", list: "Default" }).list, undefined);
  assert.equal(parse({ id: "a", href: "https://x.example", list: "recruiters" }).list, "recruiters");
  assert.equal(parse({ id: "a", href: "https://x.example", hidden: false }).hidden, false);
});

test("parse: rejects bad ids", () => {
  for (const id of ["", "Upper", "has space", "-lead", "a/b", "x".repeat(33), 5, undefined]) {
    const result = parseShortLinkRequest({ id, href: "https://x.example" });
    assert.equal(result.ok, false, `id ${JSON.stringify(id)} should fail`);
  }
});

test("parse: only absolute https hrefs", () => {
  for (const href of ["http://x.example", "javascript:alert(1)", "/local", "//evil.com", "mailto:a@b.c", "notaurl", ""]) {
    const result = parseShortLinkRequest({ id: "ok", href });
    assert.equal(result.ok, false, `href ${href} should fail`);
  }
  assert.equal(parseShortLinkRequest({ id: "ok", href: `https://x.example/${"a".repeat(500)}` }).ok, false);
});

test("parse: rejects non-objects and wrong types", () => {
  assert.equal(parseShortLinkRequest(null).ok, false);
  assert.equal(parseShortLinkRequest([]).ok, false);
  assert.equal(parseShortLinkRequest({ id: "a", href: "https://x.example", hidden: "yes" }).ok, false);
  assert.equal(parseShortLinkRequest({ id: "a", href: "https://x.example", overwrite: 1 }).ok, false);
  assert.equal(parseShortLinkRequest({ id: "a", href: "https://x.example", title: "t".repeat(61) }).ok, false);
});

test("upsert: creates a hidden link at the end of Default, same shape as admin", () => {
  const config = base();
  const result = upsertShortLink(config, parse({ id: "laforja", href: "https://laforja.example/x", title: "La Forja" }));
  assert.equal(result.ok, true);
  assert.equal(result.status, "created");
  assert.deepEqual(result.config.links.at(-1), {
    id: "laforja", label: "La Forja", href: "https://laforja.example/x", icon: "link", enabled: false, featured: false,
  });
  assert.equal(result.config.links.length, 4);
  assert.equal(config.links.length, 3, "input not mutated");
  assert.equal(upsertShortLink(base(), parse({ id: "n", href: "https://x.example" })).link.label, "n");
});

test("upsert: collision needs overwrite, and overwrite keeps the rest", () => {
  const conflict = upsertShortLink(base(), parse({ id: "promptlaburo", href: "https://new.example" }));
  assert.deepEqual([conflict.ok, conflict.status], [false, 409]);

  const result = upsertShortLink(base(), parse({ id: "promptlaburo", href: "https://new.example", overwrite: true }));
  assert.equal(result.ok, true);
  assert.equal(result.status, "updated");
  assert.equal(result.config.links.length, 3);
  assert.deepEqual(result.config.links[1], {
    id: "promptlaburo", label: "promptlaburo", href: "https://new.example", icon: "link", enabled: false, featured: false,
  });
});

test("upsert: never overwrites groups or list slugs", () => {
  const group = upsertShortLink(base(), parse({ id: "insta", href: "https://x.example", overwrite: true }));
  assert.deepEqual([group.ok, group.status], [false, 409]);
  const slug = upsertShortLink(base(), parse({ id: "recruiters", href: "https://x.example", overwrite: true }));
  assert.deepEqual([slug.ok, slug.status], [false, 409]);
});

test("upsert: custom lists", () => {
  const missing = upsertShortLink(base(), parse({ id: "x", href: "https://x.example", list: "nope" }));
  assert.deepEqual([missing.ok, missing.status], [false, 404]);

  // Ids only need to be unique within a list.
  const result = upsertShortLink(base(), parse({ id: "github", href: "https://x.example", list: "recruiters" }));
  assert.equal(result.ok, true);
  assert.equal(result.config.lists[0].links.length, 2);
  assert.equal(result.config.links.length, 3);
  assert.equal(findShortLink(result.config, "github", "recruiters").href, "https://x.example");
  assert.equal(findShortLink(result.config, "github").href, "https://github.com/x");
});

test("urls", () => {
  assert.equal(shortLinkUrl("abc"), "https://flynnpedroa.engineer/links/abc");
  assert.equal(shortLinkUrl("abc", "recruiters"), "https://flynnpedroa.engineer/links/recruiters/abc");
});

test("bearer", () => {
  assert.equal(bearerMatches("Bearer s3cret", "s3cret"), true);
  assert.equal(bearerMatches("bearer  s3cret ", "s3cret"), true);
  assert.equal(bearerMatches("Bearer wrong", "s3cret"), false);
  assert.equal(bearerMatches("s3cret", "s3cret"), false);
  assert.equal(bearerMatches(null, "s3cret"), false);
  assert.equal(bearerMatches("Bearer ", ""), false, "empty token disables the API");
  assert.equal(bearerMatches("Bearer x", undefined), false);
});
