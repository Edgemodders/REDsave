import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { oldSaves } from "../src/old";
import { Library } from "../src/library";
import { lockHolder, takeLock } from "../src/lock";
import { planMove, runMove } from "../src/move";
import { localDay } from "../src/day";
import type { SaveRecord } from "../src/metadata";

test("localDay is the day on the player's own clock, not UTC's", () => {
  // 11:30 pm local on 9 December: UTC is already the 10th west of Greenwich.
  assert.equal(localDay(new Date(2025, 11, 9, 23, 30)), "2025-12-09");
  assert.equal(localDay(new Date(2026, 0, 1, 0, 5).getTime()), "2026-01-01");
});

let n = 0;
function rec(over: Partial<SaveRecord>): SaveRecord {
  n++;
  return { dir: `C:/saves/ManualSave-${n}`, name: `ManualSave-${n}`, kind: "manual", where: "game", time: n * 1000, finishedQuests: [], facts: [], ...over };
}

test("Clear Old Saves keeps the newest of each playthrough and moves the rest, oldest first", () => {
  const a = [1, 2, 3, 4, 5].map((t) => rec({ playthroughId: "a", time: t * 1000 }));
  const b = [6, 7].map((t) => rec({ playthroughId: "b", time: t * 1000 }));
  const p = oldSaves([...b, ...a], 2);
  assert.deepEqual(p.move.map((r) => r.time), [1000, 2000, 3000]);
  assert.equal(p.kept, 4);
  assert.equal(p.playthroughs, 2);
});

test("point of no return and end game saves stay whatever their age, and so do unreadable ones", () => {
  const saves = [
    rec({ playthroughId: "a", time: 1, kind: "pointOfNoReturn" }),
    rec({ playthroughId: "a", time: 2, endGame: true }),
    rec({ playthroughId: "a", time: 3, problem: "unreadable" }),
    rec({ playthroughId: "a", time: 4 }),
    rec({ playthroughId: "a", time: 5 }),
  ];
  const p = oldSaves(saves, 1);
  assert.deepEqual(p.move.map((r) => r.time), [4]);
  assert.equal(p.protectedKept, 2);
});

test("saves with no playthrough id count as one playthrough, and keep must be at least 1", () => {
  const p = oldSaves([rec({ time: 1 }), rec({ time: 2 }), rec({ time: 3 })], 2);
  assert.deepEqual(p.move.map((r) => r.time), [1]);
  assert.throws(() => oldSaves([], 0), /at least 1/);
});

function scratch() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "redsave-s5-"));
  return { root, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("a library change made by another Library on the same folder is kept, not written over", () => {
  const s = scratch();
  try {
    const one = new Library(s.root);
    const two = new Library(s.root);
    one.create("Dogtown run");
    two.create("Mod test");
    assert.deepEqual(new Library(s.root).loadouts.map((l) => l.name), ["Dogtown run", "Mod test"]);
    assert.equal(two.named("dogtown RUN").name, "Dogtown run");
    assert.equal(two.named("Old saves").name, "Old saves");
    assert.equal(new Library(s.root).loadouts.length, 3);
  } finally {
    s.done();
  }
});

test("the move lock: nested in one process, refused while another live process holds it, taken over when stale", async () => {
  const s = scratch();
  try {
    const release = takeLock(s.root, "test");
    const inner = takeLock(s.root, "nested");
    inner();
    assert.ok(fs.existsSync(path.join(s.root, "move.lock")), "the outer hold keeps the file");
    release();
    assert.ok(!fs.existsSync(path.join(s.root, "move.lock")));
    // another process's lock: the parent of this test process is alive
    fs.writeFileSync(path.join(s.root, "move.lock"), JSON.stringify({ pid: process.ppid, at: Date.now(), who: "for an assistant" }));
    assert.equal(lockHolder(s.root)?.who, "for an assistant");
    assert.throws(() => takeLock(s.root, "VS Code"), /moving saves already \(for an assistant\)/);
    const lib = new Library(s.root);
    assert.throws(() => lib.create("Blocked"), /moving saves already/);
    const game = path.join(s.root, "game");
    fs.mkdirSync(path.join(game, "ManualSave-1"), { recursive: true });
    fs.writeFileSync(path.join(game, "ManualSave-1", "sav.dat"), "x");
    // a stale lock: a gone process, or an hour old
    fs.writeFileSync(path.join(s.root, "move.lock"), JSON.stringify({ pid: process.ppid, at: Date.now() - 2 * 3600e3, who: "old" }));
    const l = lib.create("Kept");
    const plan = planMove([{ dir: path.join(game, "ManualSave-1"), where: "game" }], { where: l.id, dir: lib.dirOf(l.id), name: "Kept" });
    const r = await runMove(plan, lib, { label: "test", touchesGame: true, isGameRunning: async () => false, who: "test" });
    assert.equal(r.moved, 1);
    assert.ok(!fs.existsSync(path.join(s.root, "move.lock")), "given back after the move");
    assert.equal(new Library(s.root).journal?.state, "complete");
  } finally {
    s.done();
  }
});
