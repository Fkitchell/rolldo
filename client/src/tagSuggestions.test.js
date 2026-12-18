import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { collectTags, suggestTags, addTag } from "./tagSuggestions.js";

describe("collectTags", () => {
  test("dedupes case-insensitively and sorts", () => {
    const tasks = [
      { tags: ["home", "Quick"] },
      { tags: ["Home", "errand"], completed: true },
      { tags: [] },
      {},
    ];
    assert.deepEqual(collectTags(tasks), ["errand", "home", "Quick"]);
  });
});

describe("suggestTags", () => {
  const all = ["errand", "home", "homework", "phone", "quick"];

  test("lists all unselected tags with an empty query", () => {
    assert.deepEqual(suggestTags(all, ["Quick"], ""), ["errand", "home", "homework", "phone"]);
  });

  test("filters by substring, prefix matches first", () => {
    assert.deepEqual(suggestTags(all, [], "HO"), ["home", "homework", "phone"]);
    assert.deepEqual(suggestTags(all, [], "one"), ["phone"]);
  });

  test("hides already selected tags", () => {
    assert.deepEqual(suggestTags(all, ["HOME"], "hom"), ["homework"]);
  });
});

describe("addTag", () => {
  test("trims and appends a new tag", () => {
    assert.deepEqual(addTag(["a"], "  new  "), ["a", "new"]);
  });

  test("ignores empty and duplicate input", () => {
    const sel = ["home"];
    assert.equal(addTag(sel, "   "), sel);
    assert.equal(addTag(sel, "HOME"), sel);
  });

  test("reuses an existing tag's spelling", () => {
    assert.deepEqual(addTag([], "Home", ["home"]), ["home"]);
  });
});
