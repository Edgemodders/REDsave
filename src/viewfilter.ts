// The side bar view's Filter (the funnel): narrows what the view shows, in place, keeping the
// tree. It matches exactly what was typed in a row's path or name: every typed word must appear,
// in any order, with case and accents ignored. It never adds rows. The rule every EDGE tool's side
// bar views follow (the owner, 2026-12-20, through EDGEweb): Search decides what is in the view,
// Filter narrows whatever the view shows. Pure code with no VS Code imports, for the tests.
import { fold } from "./search";

/** The typed words, folded: "Dogtown  Run" to ["dogtown", "run"]. None for an empty box. */
export function filterWords(text: string): string[] {
  return fold(text).split(/\s+/).filter(Boolean);
}

/** Whether a row's path or name holds every word. No words: every row passes. */
export function passes(text: string, words: string[]): boolean {
  if (!words.length) return true;
  const hay = fold(text);
  return words.every((w) => hay.includes(w));
}

/** A row of a tree, as the filter sees it: its name and its children's rows. */
export interface FilterNode<T> {
  name: string;
  item: T;
  children?: FilterNode<T>[];
}

/**
 * The rows that stay: a row whose path ("parent / name") holds every word stays with all it holds;
 * a row that does not stays only for a child that stays. The order is kept.
 */
export function narrow<T>(nodes: FilterNode<T>[], words: string[], path = ""): FilterNode<T>[] {
  if (!words.length) return nodes;
  const out: FilterNode<T>[] = [];
  for (const n of nodes) {
    const here = path ? `${path} / ${n.name}` : n.name;
    if (passes(here, words)) {
      out.push(n);
      continue;
    }
    const kept = narrow(n.children ?? [], words, here);
    if (kept.length) out.push({ ...n, children: kept });
  }
  return out;
}
