// The side bar view's Filter: exact typed words in a row's path or name, all required, in any
// order; it keeps the tree and never adds rows.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import { filterWords, narrow, passes, FilterNode } from "../src/viewfilter";

const n = (name: string, children?: FilterNode<string>[]): FilterNode<string> => ({ name, item: name, children });
const tree = [
  n("In the game", [n("Manual save"), n("Autosave"), n("Playthroughs", [n("Corpo · female"), n("Nomad · male")])]),
  n("Loadouts", [n("Dogtown run"), n("Corpo ending")]),
];
const names = (nodes: FilterNode<string>[]): unknown => nodes.map((x) => (x.children ? [x.name, names(x.children)] : x.name));

test("words are folded and split; an empty box is no words", () => {
  assert.deepEqual(filterWords("  Dogtown   RUN "), ["dogtown", "run"]);
  assert.deepEqual(filterWords("Café"), ["cafe"]);
  assert.deepEqual(filterWords("   "), []);
});

test("every word is required, in any order", () => {
  assert.equal(passes("Dogtown run", ["run", "dogtown"]), true);
  assert.equal(passes("Dogtown run", ["dogtown", "ending"]), false);
  assert.equal(passes("anything", []), true);
});

test("no words: the tree is unchanged", () => {
  assert.equal(narrow(tree, []), tree);
});

test("a match deep down keeps its branch, and only that", () => {
  assert.deepEqual(names(narrow(tree, ["nomad"])), [["In the game", [["Playthroughs", ["Nomad · male"]]]]]);
});

test("a word in the path counts: a branch's name matches all it holds", () => {
  assert.deepEqual(names(narrow(tree, ["loadouts"])), [["Loadouts", ["Dogtown run", "Corpo ending"]]]);
  // "corpo" in two places, one under each branch
  assert.deepEqual(names(narrow(tree, ["corpo"])), [["In the game", [["Playthroughs", ["Corpo · female"]]]], ["Loadouts", ["Corpo ending"]]]);
  // words split across the path and the name: Loadouts / Dogtown run
  assert.deepEqual(names(narrow(tree, ["loadouts", "dogtown"])), [["Loadouts", ["Dogtown run"]]]);
});

test("it never adds rows", () => {
  const count = (nodes: FilterNode<string>[]): number => nodes.reduce((k, x) => k + 1 + count(x.children ?? []), 0);
  for (const w of ["a", "e", "corpo", "playthroughs", "zzz"]) assert.ok(count(narrow(tree, [w])) <= count(tree));
  assert.deepEqual(narrow(tree, ["zzz"]), []);
});
