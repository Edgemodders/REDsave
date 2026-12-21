// S5, the MCP server: REDsave for an assistant, over stdio. Started by VS Code for the agents it
// hosts (extension.ts registers it), or by `claude mcp add redsave -- node dist/mcp.js ...`.
//   node dist/mcp.js [--saves <folder>] [--library <folder>] [--store <folder>]
// Every call reads the library and the saves afresh, so it sees what VS Code changed, and VS Code
// sees what it changed (extension.ts watches library.json and the folders). Moves take the same
// lock as VS Code's (lock.ts): only one move at a time. Names of quests and places come from the
// names REDsave in VS Code has read through REDbridge (its store); this server never starts REDbridge.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { defaultSavesPath, KIND_NAMES } from "./saves";
import { SaveIndex } from "./index";
import { defaultLibraryPath, Library, within } from "./library";
import { gameRunning, Place, planMove, planSwap, runMove, undoPlan, MovePlan } from "./move";
import { lifePathLabel, playthroughsOf, questNameOf, search, SortKey, titleOf } from "./search";
import { DEFAULT_KEEP, OLD_SAVES, oldSaves } from "./old";
import { localDay } from "./day";
import type { SaveRecord } from "./metadata";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : undefined;
};
/** VS Code's own storage for REDsave, where the extension keeps the names it read. */
const vscodeStore = () => path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Code", "User", "globalStorage", "edgemodders.redsave");
const options = {
  saves: flag("saves") || process.env.REDSAVE_SAVES || defaultSavesPath(),
  library: flag("library") || process.env.REDSAVE_LIBRARY || defaultLibraryPath(),
  store: flag("store") || process.env.REDSAVE_STORE || vscodeStore(),
};
declare const REDSAVE_VERSION: string | undefined;
const version = (() => {
  if (typeof REDSAVE_VERSION === "string") return REDSAVE_VERSION;
  try {
    return (require(path.join(__dirname, "..", "package.json")) as { version: string }).version;
  } catch {
    return "0.0.0";
  }
})();

const Instructions = `REDsave manages Cyberpunk 2077 saves: it finds them, and keeps loadouts (sets of saves) outside the game's save folder, swapping one into the game at a time.
Saves are named by their folder path (dir), as save_search returns them; a folder name (ManualSave-12) works when only one save has it.
save_search finds saves with REDsave's search words. save_loadouts lists the loadouts and which is in the game.
save_move, save_swap, save_clear_old and save_undo move save folders. Nothing is ever deleted, and save_undo puts the last move back. Moves into or out of the game's save folder work only while the game is closed.
save_old shows what save_clear_old would move, without moving anything: show it to the player first.`;

// Tools that move saves. Claude Code asks the player before every call of a tool with this flag.
const AskFirst = { "anthropic/requiresUserInteraction": true };

interface Session {
  lib: Library;
  records: SaveRecord[];
  nameOf: (k?: string) => string | undefined;
  placeName: (where: string) => string;
}

function readNames(): Record<string, string | null> {
  try {
    return JSON.parse(fs.readFileSync(path.join(options.store, "names-en-us.json"), "utf8"));
  } catch {
    return {};
  }
}

function open(): Session {
  if (within(options.library, options.saves) || within(options.saves, options.library)) {
    throw new Error(`REDsave's library (${options.library}) and the game's save folder (${options.saves}) must be separate folders, neither inside the other.`);
  }
  const lib = new Library(options.library);
  const index = new SaveIndex(path.join(options.store, "mcp-index.json"));
  let records = index.scan(options.saves, "game").records;
  for (const l of lib.loadouts) records = records.concat(index.scan(lib.dirOf(l.id), l.id).records);
  const names = readNames();
  const nameOf = (k?: string) => (k ? names[k] ?? undefined : undefined);
  const inGameName = () => (lib.inGame ? lib.loadout(lib.inGame)?.name : undefined);
  const placeName = (where: string) => (where === "game" ? (inGameName() ? `the game (${inGameName()})` : "the game") : lib.loadout(where)?.name ?? where);
  return { lib, records, nameOf, placeName };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function shown(s: Session, r: SaveRecord, numbers: Map<string, number>) {
  return {
    dir: r.dir,
    name: r.name,
    title: titleOf(r, s.nameOf),
    quest: questNameOf(r, s.nameOf),
    place: s.placeName(r.where),
    kind: KIND_NAMES[r.kind],
    saved: new Date(r.time).toISOString(),
    level: r.level,
    streetCred: r.streetCred,
    hours: r.playTime === undefined ? undefined : Math.round(r.playTime / 360) / 10,
    lifePath: r.lifePath ? lifePathLabel(r.lifePath) : undefined,
    playthrough: r.playthroughId ? numbers.get(r.playthroughId) : undefined,
    modded: r.modded,
    patch: r.patch,
    problem: r.problem,
  };
}

const numbersOf = (records: SaveRecord[]) => new Map([...playthroughsOf(records).values()].map((p) => [p.id, p.number]));

function line(s: Session, r: SaveRecord): string {
  const d = new Date(r.time);
  const when = `${localDay(d)} ${d.toTimeString().slice(0, 5)}`;
  return `- ${titleOf(r, s.nameOf)} · ${KIND_NAMES[r.kind]} · ${s.placeName(r.where)} · ${when}${r.level !== undefined ? ` · level ${r.level}` : ""}`;
}

/** Saves named by path or folder name; a name in several places is refused with where it is. */
function pick(s: Session, wanted: string[]): SaveRecord[] {
  const out: SaveRecord[] = [];
  for (const w of wanted) {
    const byDir = s.records.find((r) => path.resolve(r.dir).toLowerCase() === path.resolve(w).toLowerCase());
    if (byDir) {
      out.push(byDir);
      continue;
    }
    const byName = s.records.filter((r) => r.name.toLowerCase() === w.trim().toLowerCase());
    if (byName.length === 1) out.push(byName[0]);
    else if (byName.length > 1) throw new Error(`${w} is in ${byName.map((r) => s.placeName(r.where)).join(" and ")}: name it by its dir (${byName.map((r) => r.dir).join(", ")})`);
    else throw new Error(`No save ${w}. Use a dir from save_search.`);
  }
  return [...new Set(out)];
}

/** "game", a loadout's id or its name (any case). */
function loadoutOf(s: Session, to: string): string {
  if (to.trim().toLowerCase() === "game") return "game";
  const l = s.lib.loadout(to) ?? s.lib.loadouts.find((x) => x.name.toLowerCase() === to.trim().toLowerCase());
  if (!l) throw new Error(`No loadout ${to}. Loadouts: ${s.lib.loadouts.map((x) => x.name).join(", ") || "none yet"}. Pass new_loadout to make one.`);
  return l.id;
}

function placeOf(s: Session, where: string): Place {
  const game = where === "game" || where === s.lib.inGame;
  return { where: game ? "game" : where, dir: game ? options.saves : s.lib.dirOf(where), name: s.placeName(where) };
}

const steamNote = (plan: MovePlan) =>
  plan.items.some((i) => i.source === "game") && fs.existsSync(path.join(options.saves, "steam_autocloud.vdf"))
    ? " Steam Cloud syncs the game's save folder: saves moved out stay safe in REDsave's library, and may leave Steam's cloud until they come back."
    : "";

async function move(plan: MovePlan, s: Session, label: string, touchesGame: boolean, inGame?: { before: string | null; after: string | null }, undoOf?: string) {
  const result = await runMove(plan, s.lib, { label, touchesGame, inGame, undoOf, who: "for an assistant" });
  // an undo into a removed loadout lists it again, as VS Code does
  s.lib.adopt();
  const renamed = plan.items.filter((i) => i.renamed).length;
  const text = result.error
    ? `REDsave stopped: ${result.error}`
    : `${label}: ${plural(result.moved, "save")} moved.${renamed ? ` ${plural(renamed, "save")} got a new folder number, since the name was taken there.` : ""}${undoOf ? "" : " save_undo puts it back."}${steamNote(plan)}`;
  // the first saves only: a clear can move hundreds
  const items = plan.items.slice(0, 20).map((i) => ({ save: path.basename(i.from), to: i.to }));
  return { text, data: { moved: result.moved, renamed, items, more: Math.max(0, plan.items.length - items.length) || undefined }, error: !!result.error };
}

type Answer = { text: string; data?: unknown; error?: boolean };

function run(fn: () => Answer | Promise<Answer>) {
  return async () => {
    try {
      const a = await fn();
      return { isError: a.error, content: [{ type: "text" as const, text: a.data === undefined ? a.text : `${a.text}\n\n${JSON.stringify(a.data, null, 1)}` }] };
    } catch (err) {
      return { isError: true, content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }] };
    }
  };
}

const server = new McpServer({ name: "redsave", version }, { instructions: Instructions });

server.registerTool(
  "save_search",
  {
    title: "Search saves",
    description:
      "Finds saves in the game's save folder and in REDsave's loadouts, with REDsave's search words. Plain words match titles, quests, places and lifepaths. Filters: where:game or where:<loadout name, no spaces>, kind:manual|auto|quick|ponr, lifepath:corpo|streetkid|nomad, gender:female|male, difficulty:hard, playthrough:2, version:2.5, pl:yes (Phantom Liberty), modded:yes, titled:yes, level:>40, cred:20-30, hours:<100, date:2026-11, date:>2026-10-01, date:<2026-09-01, quest:q112, fact:q112_takemura_dead=0. A minus before a word or filter leaves those out. Empty: every save.",
    inputSchema: {
      query: z.string().optional().describe("Search words and filters, as in REDsave's search box"),
      sort: z.enum(["newest", "oldest", "playtime", "level", "title"]).optional().describe("Default newest"),
      limit: z.number().int().min(1).max(1000).optional().describe("Saves to return, default 30"),
    },
    annotations: { readOnlyHint: true },
  },
  ({ query, sort, limit }) =>
    run(() => {
      const s = open();
      const places = Object.fromEntries(s.lib.loadouts.map((l) => [l.id, l.name]));
      const found = search(s.records, query ?? "", s.nameOf, (sort ?? "newest") as SortKey, places).records;
      const top = found.slice(0, limit ?? 30);
      const numbers = numbersOf(s.records);
      const head = `${plural(found.length, "save matches", "saves match")}${query ? ` "${query}"` : ""} (of ${s.records.length})${top.length < found.length ? `; the first ${top.length}, ${sort ?? "newest"} first` : ""}.`;
      return { text: [head, ...top.map((r) => line(s, r))].join("\n"), data: top.map((r) => shown(s, r, numbers)) };
    })(),
);

server.registerTool(
  "save_loadouts",
  {
    title: "List loadouts",
    description: "REDsave's loadouts with their save counts and notes, which one is in the game, the game's save folder and REDsave's library, and the last move save_undo would put back.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  () =>
    run(() => {
      const s = open();
      const count = (id: string) => s.records.filter((r) => r.where === id || (r.where === "game" && s.lib.inGame === id)).length;
      const inGame = s.records.filter((r) => r.where === "game").length;
      const u = undoPlan(s.lib);
      const lines = [
        `In the game: ${plural(inGame, "save")}${s.lib.inGame ? `, the loadout ${s.lib.loadout(s.lib.inGame)?.name}` : ", in no loadout"} (${options.saves}).`,
        s.lib.loadouts.length ? `${plural(s.lib.loadouts.length, "loadout")} in ${options.library}:` : `No loadouts yet (${options.library}).`,
        ...s.lib.loadouts.map((l) => `- ${l.name}: ${plural(count(l.id), "save")}${s.lib.inGame === l.id ? ", in the game" : ""}${l.notes ? ` (${l.notes})` : ""}`),
        u ? `save_undo would put back the last move: ${s.lib.journal?.label} (${plural(u.items.length, "save")}).` : "Nothing to undo.",
      ];
      return {
        text: lines.join("\n"),
        data: { savesFolder: options.saves, library: options.library, inGame: s.lib.inGame, loadouts: s.lib.loadouts.map((l) => ({ id: l.id, name: l.name, notes: l.notes || undefined, saves: count(l.id), inGame: s.lib.inGame === l.id })), undo: u ? s.lib.journal?.label ?? null : null },
      };
    })(),
);

server.registerTool(
  "save_old",
  {
    title: "Old saves",
    description: `What save_clear_old would move, without moving anything: in the game's save folder, all but the newest saves of each playthrough (default ${DEFAULT_KEEP}). Point of no return and end game saves always stay. Show this to the player before save_clear_old.`,
    inputSchema: { keep: z.number().int().min(1).max(500).optional().describe(`Saves to keep per playthrough, default ${DEFAULT_KEEP}`) },
    annotations: { readOnlyHint: true },
  },
  ({ keep }) =>
    run(() => {
      const s = open();
      const game = s.records.filter((r) => r.where === "game");
      const p = oldSaves(game, keep ?? DEFAULT_KEEP);
      const oldest = p.move[0];
      const newest = p.move[p.move.length - 1];
      const text = p.move.length
        ? `save_clear_old would move ${plural(p.move.length, "save")} of ${game.length} to the loadout ${OLD_SAVES}, keeping up to the newest ${keep ?? DEFAULT_KEEP} of each of ${plural(p.playthroughs, "playthrough")}${p.protectedKept ? ` and ${plural(p.protectedKept, "point of no return or end game save")}` : ""}. They were saved from ${localDay(oldest.time)} to ${localDay(newest.time)}.`
        : `Nothing to move: no playthrough has more than ${keep ?? DEFAULT_KEEP} saves in the game.`;
      return { text, data: { move: p.move.length, kept: p.kept, playthroughs: p.playthroughs, oldestFirst: p.move.slice(0, 20).map((r) => line(s, r).slice(2)) } };
    })(),
);

server.registerTool(
  "save_move",
  {
    title: "Move saves",
    description: "Moves saves to the game's save folder (to: game), to a loadout (its name or id), or to a new loadout (new_loadout). Nothing is deleted; save_undo puts them back. A save whose folder name is taken there gets the next free number and loads as before. Into or out of the game's folder only while the game is closed.",
    inputSchema: {
      saves: z.array(z.string()).min(1).describe("Each save's dir from save_search, or its folder name when only one save has it"),
      to: z.string().optional().describe("game, or a loadout's name or id"),
      new_loadout: z.string().optional().describe("Instead of to: a new loadout made with this name"),
    },
    annotations: { destructiveHint: false },
    _meta: AskFirst,
  },
  ({ saves, to, new_loadout }) =>
    run(async () => {
      const s = open();
      const chosen = pick(s, saves);
      if (!to === !new_loadout) throw new Error("Give to or new_loadout, one of them");
      const target = new_loadout ? s.lib.create(new_loadout).id : loadoutOf(s, to!);
      const place = placeOf(s, target);
      const plan = planMove(chosen.map((r) => ({ dir: r.dir, where: r.where })), place);
      if (!plan.items.length) return { text: `${plural(chosen.length, "save is", "saves are")} in ${place.name} already.` };
      const touchesGame = place.where === "game" || plan.items.some((i) => i.source === "game");
      return move(plan, s, `Move ${plural(plan.items.length, "save")} to ${place.name}`, touchesGame);
    })(),
);

server.registerTool(
  "save_swap",
  {
    title: "Swap in a loadout",
    description: "Puts a whole loadout in the game: the game's saves go to the loadout they belong to (or a new one, out_name, when they belong to none), then the loadout's saves come into the game's folder. One move, one undo. The game must be closed.",
    inputSchema: {
      loadout: z.string().describe("The loadout's name or id"),
      out_name: z.string().optional().describe("When the game's saves are in no loadout: the new loadout they go to. Default: Saved on <today>"),
    },
    annotations: { destructiveHint: false },
    _meta: AskFirst,
  },
  ({ loadout, out_name }) =>
    run(async () => {
      const s = open();
      const id = loadoutOf(s, loadout);
      if (id === "game") throw new Error("Name a loadout to swap in");
      const l = s.lib.loadout(id)!;
      if (s.lib.inGame === id) return { text: `${l.name} is in the game already.` };
      if (await gameRunning()) throw new Error("Cyberpunk 2077 is running. Close the game first: REDsave swaps saves only while it is closed.");
      const gameSaves = s.records.filter((r) => r.where === "game");
      const incoming = s.records.filter((r) => r.where === id);
      let outId = s.lib.inGame;
      if (!outId && gameSaves.length) outId = s.lib.create(out_name?.trim() || `Saved on ${localDay()}`).id;
      const out: Place = { where: outId ?? "", dir: outId ? s.lib.dirOf(outId) : "", name: outId ? s.lib.loadout(outId)!.name : "" };
      const game: Place = { where: "game", dir: options.saves, name: "the game" };
      const plan = planSwap(gameSaves.map((r) => ({ dir: r.dir, where: r.where })), out, incoming.map((r) => ({ dir: r.dir, where: r.where })), game);
      const before = s.lib.inGame;
      if (!plan.items.length) {
        s.lib.setInGame(id);
        return { text: `${l.name} is in the game now. The saves the game makes go to it.` };
      }
      return move(plan, s, `Swap in ${l.name}`, true, { before, after: id });
    })(),
);

server.registerTool(
  "save_clear_old",
  {
    title: "Clear old saves",
    description: `Moves all but the newest saves of each playthrough out of the game's save folder into the loadout ${OLD_SAVES} (made when missing), so the game's Load Game list is short again. Point of no return and end game saves stay. Nothing is deleted; save_undo puts them back. Call save_old first and show the player what moves. The game must be closed.`,
    inputSchema: { keep: z.number().int().min(1).max(500).optional().describe(`Saves to keep per playthrough, default ${DEFAULT_KEEP}`) },
    annotations: { destructiveHint: false },
    _meta: AskFirst,
  },
  ({ keep }) =>
    run(async () => {
      const s = open();
      const p = oldSaves(s.records.filter((r) => r.where === "game"), keep ?? DEFAULT_KEEP);
      if (!p.move.length) return { text: `Nothing to move: no playthrough has more than ${keep ?? DEFAULT_KEEP} saves in the game.` };
      if (await gameRunning()) throw new Error("Cyberpunk 2077 is running. Close the game first: REDsave moves saves out of the game's folder only while it is closed.");
      const target = s.lib.named(OLD_SAVES);
      const place = placeOf(s, target.id);
      const plan = planMove(p.move.map((r) => ({ dir: r.dir, where: r.where })), place);
      return move(plan, s, `Clear old saves: ${plural(plan.items.length, "save")} to ${place.name}`, true);
    })(),
);

server.registerTool(
  "save_undo",
  {
    title: "Undo the last move",
    description: "Puts the saves of REDsave's last move (made here or in VS Code) back where they were. save_loadouts says what it would undo.",
    inputSchema: {},
    annotations: { destructiveHint: false },
    _meta: AskFirst,
  },
  () =>
    run(async () => {
      const s = open();
      const u = undoPlan(s.lib);
      if (!u) return { text: "There is no move to undo." };
      const saves = options.saves;
      const touchesGame = u.items.some((i) => within(i.from, saves) || within(i.to, saves));
      return move({ target: { where: "", dir: "", name: "where they were" }, items: u.items, already: 0 }, s, u.label, touchesGame, u.inGame, u.of);
    })(),
);

void server.connect(new StdioServerTransport());
