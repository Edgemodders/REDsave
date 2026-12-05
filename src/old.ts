// S5, Clear Old Saves: keep the newest saves of each playthrough in the game's folder and move the
// rest to the "Old saves" loadout, in one move that Undo puts back. The game already keeps at most
// 20 autosaves and 10 quicksaves; what fills its Load Game list is manual saves, so every kind
// counts. Point of no return and end game saves always stay.
import type { SaveRecord } from "./metadata";

export const OLD_SAVES = "Old saves";
export const DEFAULT_KEEP = 10;

export interface OldPlan {
  /** The saves to move out, oldest first. */
  move: SaveRecord[];
  /** Saves that stay: the newest of each playthrough, and the protected ones. */
  kept: number;
  /** Point of no return and end game saves that stay whatever their age. */
  protectedKept: number;
  playthroughs: number;
}

const isProtected = (r: SaveRecord) => r.kind === "pointOfNoReturn" || r.kind === "endGame" || !!r.pointOfNoReturn || !!r.endGame;

/**
 * Which of the game's saves Clear Old Saves moves: in each playthrough (saves with no playthrough
 * id count as one more), all but the newest `keep`. Saves with an unreadable metadata file stay.
 */
export function oldSaves(gameSaves: SaveRecord[], keep = DEFAULT_KEEP): OldPlan {
  if (!Number.isInteger(keep) || keep < 1) throw new Error("Keep at least 1 save per playthrough");
  const groups = new Map<string, SaveRecord[]>();
  let protectedKept = 0;
  for (const r of gameSaves) {
    if (isProtected(r)) {
      protectedKept++;
      continue;
    }
    if (r.problem) continue;
    const key = r.playthroughId ?? "";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const move: SaveRecord[] = [];
  for (const saves of groups.values()) {
    saves.sort((a, b) => b.time - a.time);
    move.push(...saves.slice(keep));
  }
  move.sort((a, b) => a.time - b.time);
  return { move, kept: gameSaves.length - move.length, protectedKept, playthroughs: groups.size };
}
