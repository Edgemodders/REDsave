// REDsave's extension. S1, Find: the index of every save, the Saves page and the side bar's counts.
// S2a, Library and Move: loadouts as children of the side bar's Loadouts node, a tab per loadout
// with Add saves..., and moving a selection of saves between the game's folder and the loadouts
// (move.ts: the checks, the journal, undo). S2b, Swap: Swap In puts a whole loadout in the game
// (the game's saves go to the loadout they belong to first); the loadout in the game owns the saves
// in the game's folder, including the ones the game writes while it is in.
import * as vscode from "vscode";
import * as fs from "node:fs";
import * as path from "node:path";
import { spawn } from "node:child_process";
import { defaultSavesPath, KIND_NAMES, SaveKind } from "./saves";
import { SaveIndex } from "./index";
import { Names } from "./names";
import { findGame, launchTarget } from "./game";
import { SavesPage } from "./page";
import { isTitled, playthroughLabel, playthroughsOf, questNameOf, search, titleOf } from "./search";
import { filterWords, FilterNode, narrow } from "./viewfilter";
import { connectAssistant, installServer, registerWithEditor } from "./mcpconnect";
import { resetTitle, setTitle, titleProblem } from "./titles";
import { defaultLibraryPath, Library, within } from "./library";
import { gameRunning, Place, planMove, planSwap, recover, runMove, undoPlan } from "./move";
import { DEFAULT_KEEP, OLD_SAVES, oldSaves } from "./old";
import { localDay } from "./day";
import type { SaveRecord } from "./metadata";


const KIND_WORDS: Record<SaveKind, string> = { manual: "manual", auto: "auto", quick: "quick", pointOfNoReturn: "ponr", endGame: "endgame" };

let log: vscode.OutputChannel;
let index: SaveIndex;
let names: Names;
let library: Library;
let records: SaveRecord[] = [];
let scanInfo = { count: 0, read: 0, ms: 0 };
let busy = false;

const config = () => vscode.workspace.getConfiguration("redsave");
const savesPath = () => config().get<string>("savesPath")?.trim() || defaultSavesPath();
const libraryPath = () => config().get<string>("libraryPath")?.trim() || defaultLibraryPath();

/** The game folder for REDbridge: the setting, EDGEdeck's when it runs, else Steam, GOG or Epic. */
function gameDir(): string | undefined {
  const deck = vscode.extensions.getExtension("edgemodders.edgedeck");
  const fromDeck = deck?.isActive ? (deck.exports as { gamePath?: () => string | undefined })?.gamePath?.() : undefined;
  return findGame(config().get<string>("gamePath")?.trim() || fromDeck);
}

/** The library and the game's save folder must not be inside each other: a move would move into itself. */
function placesProblem(): string | undefined {
  if (within(libraryPath(), savesPath()) || within(savesPath(), libraryPath())) {
    return `REDsave's library (${libraryPath()}) and the game's save folder (${savesPath()}) must be separate folders, neither inside the other. Change redsave.libraryPath.`;
  }
  return undefined;
}

/** Whether a save belongs to a loadout: in its folder, or in the game's folder while it is the loadout in the game. */
const belongs = (r: SaveRecord, id: string) => r.where === id || (r.where === "game" && library.inGame === id);
const inGameName = () => (library.inGame ? library.loadout(library.inGame)?.name : undefined);
const placeName = (where: string) => (where === "game" ? (inGameName() ? `the game (${inGameName()})` : "the game") : library.loadout(where)?.name ?? where);
/** Where a move to a place goes: the loadout in the game is the game's folder. */
const placeOf = (where: string): Place => {
  const game = where === "game" || where === library.inGame;
  return { where: game ? "game" : where, dir: game ? savesPath() : library.dirOf(where), name: placeName(where) };
};
const countIn = (where: string) => (where === "game" ? records.filter((r) => r.where === "game").length : records.filter((r) => belongs(r, where)).length);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

class LoadoutItem extends vscode.TreeItem {
  constructor(readonly loadoutId: string, label: string) {
    super(label);
  }
}

/** What the view's Search and Filter hold now (the EDGE rule for side bar views, 2026-12-20). */
const viewState = { search: "", filter: "" };
const SEARCH_ROWS = 200;

class SavesView implements vscode.TreeDataProvider<vscode.TreeItem> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private kids = new Map<vscode.TreeItem, vscode.TreeItem[]>();
  /** Why the view is empty, for the tree view's message: the search, the filter, both, or nothing. */
  emptyBecause: "" | "search" | "filter" | "filter-hits" | "both" = "";
  hits = 0;
  /** The search's hits the filter leaves. */
  shown = 0;
  /** Which folders the player opened or closed (by their ids without a filter), kept by the view itself. */
  readonly openState = new Map<string, boolean>();
  /** Rows the player folded while a filter is on: they stay folded while it lasts (the owner, 2026-12-25). */
  readonly filterFolded = new Set<string>();
  /** Called after each build of the tree: the line above the rows follows it. */
  onBuilt?: () => void;

  refresh(): void {
    this.changed.fire();
  }

  getTreeItem(item: vscode.TreeItem): vscode.TreeItem {
    return item;
  }

  getChildren(parent?: vscode.TreeItem): vscode.TreeItem[] {
    if (parent) return this.kids.get(parent) ?? [];
    this.kids = new Map();
    const words = filterWords(viewState.filter);
    const all = this.build(words.length > 0);
    // The Saves page row is an action, not something the view lists: the filter leaves it.
    const action = all[0]?.name === "\u0000page" ? all[0] : undefined;
    const kept = narrow(action ? all.slice(1) : all, words);
    // Which of the two emptied a list: the search found nothing, the filter hid every row (or every
    // save the search found), or both.
    // With a search on, the view holds its hits only, so the search or the filter empties it.
    this.emptyBecause = "";
    if (viewState.search) {
      if (this.hits === 0) this.emptyBecause = words.length ? "both" : "search";
      else if (words.length && !kept.length) this.emptyBecause = "filter-hits";
    } else if (!kept.length) {
      this.emptyBecause = "filter";
    }
    const searchNode = kept.find((n) => n.name === "Search");
    if (searchNode && words.length) {
      const shown = (searchNode.children ?? []).filter((c) => (c as { hit?: boolean }).hit).length;
      searchNode.item.description = `${shown} of ${plural(this.hits, "save")}`;
    }
    this.shown = searchNode ? (searchNode.children ?? []).filter((c) => (c as { hit?: boolean }).hit).length : 0;
    const out = action && kept.length ? [action, ...kept] : kept;
    const walk = (nodes: FilterNode<vscode.TreeItem>[]) => {
      for (const n of nodes) {
        if (n.children) {
          this.kids.set(n.item, n.children.map((c) => c.item));
          walk(n.children);
        }
      }
    };
    walk(out);
    setTimeout(() => this.onBuilt?.(), 0);
    return out.map((n) => n.item);
  }

  /** The whole tree, small enough to build at once: the search's hits, the game's saves, the loadouts. */
  private build(filtering: boolean): (FilterNode<vscode.TreeItem> & { hit?: boolean })[] {
    // A filter opens every branch it keeps, under ids of their own so VS Code takes the new state, except
    // a row the player folded while the filter is on, which stays folded (the owner's rule, 2026-12-25).
    // A folder's open or closed state otherwise: as the player left it, which the
    // view keeps itself, since VS Code forgets a row's state once a filter or a search has hidden it
    // (EDGEfx efccda6 found it first).
    const open = (id: string, expanded: boolean) =>
      (filtering ? !this.filterFolded.has(id) : (this.openState.get(id) ?? expanded)) ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
    const idOf = (id: string) => (filtering ? `${id}~filtered` : id);
    const page = (query: string) => ({ command: "redsave.openPage", title: "Open", arguments: [query] });
    const game = records.filter((r) => r.where === "game");
    const nodes: FilterNode<vscode.TreeItem>[] = [];
    this.hits = 0;

    // No game saves and no loadouts: the view shows its welcome text.
    if (!records.length && !library.loadouts.length) return nodes;

    const pageRow = new vscode.TreeItem("Open the Saves page");
    pageRow.iconPath = new vscode.ThemeIcon("browser");
    pageRow.description = plural(records.length, "save");
    pageRow.command = page("");
    nodes.push({ name: "\u0000page", item: pageRow });

    if (viewState.search) {
      const nameOf = (k?: string) => (k ? names.known[k] ?? undefined : undefined);
      const places = Object.fromEntries(library.loadouts.map((l) => [l.id, l.name]));
      const found = search(records, viewState.search, nameOf, "newest", places).records;
      this.hits = found.length;
      const row = new vscode.TreeItem(`Search: ${viewState.search}`, vscode.TreeItemCollapsibleState.Expanded);
      row.id = idOf(`search:${viewState.search}`);
      row.iconPath = new vscode.ThemeIcon("search");
      row.description = found.length ? plural(found.length, "save") : "no save matches";
      row.tooltip = "The search's hits stay here until Clear the Search. Filter narrows them.";
      row.command = page(viewState.search);
      const children: (FilterNode<vscode.TreeItem> & { hit?: boolean })[] = found.slice(0, SEARCH_ROWS).map((r) => {
        const title = titleOf(r, nameOf);
        const item = new vscode.TreeItem(title);
        const district = nameOf(r.location);
        // Short, so more of it shows in a narrow side bar: the level and a short date first after the place.
        const when = new Date(r.time);
        const date = when.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(when.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
        item.description = [district, placeName(r.where), r.level ? `level ${r.level}` : "", date].filter(Boolean).join(" · ");
        // A narrow side bar cuts the grey text; the tooltip always has all of it, with the full date.
        item.tooltip = `${title}\n${[district, placeName(r.where), r.level ? `level ${r.level}` : "", when.toLocaleDateString(undefined, { dateStyle: "long" })].filter(Boolean).join(" · ")}\n${r.name}`;
        item.iconPath = new vscode.ThemeIcon("save");
        item.command = page(viewState.search);
        // The filter reads all the row shows: its title, place, loadout, date, level, and the folder's name.
        return { name: `${title} ${item.description} ${r.name}`, item, hit: true };
      });
      if (found.length > SEARCH_ROWS) {
        const more = new vscode.TreeItem(`${found.length - SEARCH_ROWS} more on the Saves page`);
        more.iconPath = new vscode.ThemeIcon("ellipsis");
        more.command = page(viewState.search);
        children.push({ name: "more", item: more, hit: false });
      }
      nodes.push({ name: "Search", item: row, children });
      // Search decides what is in the view (the EDGE rule): while it is on, the view holds its hits only.
      return nodes;
    }

    const counts = new Map<SaveKind, number>();
    for (const r of game) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
    const kinds: FilterNode<vscode.TreeItem>[] = [...counts].map(([kind, n]) => {
      const item = new vscode.TreeItem(KIND_NAMES[kind]);
      item.description = String(n);
      item.iconPath = new vscode.ThemeIcon("save");
      item.command = page(`where:game kind:${KIND_WORDS[kind]}`);
      return { name: KIND_NAMES[kind], item };
    });
    const pts = [...playthroughsOf(game).values()]
      .sort((a, b) => a.number - b.number)
      .map((p) => {
        const item = new vscode.TreeItem(playthroughLabel(p));
        item.description = String(p.count);
        item.iconPath = new vscode.ThemeIcon("person");
        item.command = page(`where:game playthrough:${p.number}`);
        return { name: playthroughLabel(p), item };
      });
    const ptsRow = new vscode.TreeItem("Playthroughs", open("playthroughs", false));
    ptsRow.id = idOf("playthroughs");
    ptsRow.iconPath = new vscode.ThemeIcon("history");
    const inGame = new vscode.TreeItem("In the game", open("game", true));
    inGame.id = idOf("game");
    inGame.iconPath = new vscode.ThemeIcon("game");
    inGame.description = `${game.length} · ${library.inGame ? library.loadout(library.inGame)?.name : "not in a loadout yet"}`;
    inGame.tooltip = `The saves in the game's save folder: ${savesPath()}`;
    inGame.command = page("where:game");
    nodes.push({ name: "In the game", item: inGame, children: [...kinds, { name: "Playthroughs", item: ptsRow, children: pts }] });

    const loadoutRows: FilterNode<vscode.TreeItem>[] = library.loadouts.map((l) => {
      const item = new LoadoutItem(l.id, l.name);
      const n = countIn(l.id);
      item.id = `loadout:${l.id}`;
      item.description = library.inGame === l.id ? `${n} · in the game` : String(n);
      item.tooltip = new vscode.MarkdownString(`**${l.name}**: ${plural(n, "save")}${l.notes ? `\n\n${l.notes}` : ""}`);
      item.iconPath = new vscode.ThemeIcon(library.inGame === l.id ? "circle-filled" : "save-all");
      item.contextValue = library.inGame === l.id ? "redsave.loadout.ingame" : "redsave.loadout";
      item.command = { command: "redsave.openLoadout", title: "Open", arguments: [l.id] };
      return { name: l.name, item };
    });
    const loadouts = new vscode.TreeItem("Loadouts", open("loadouts", true));
    loadouts.id = idOf("loadouts");
    loadouts.iconPath = new vscode.ThemeIcon("folder-library");
    loadouts.description = library.loadouts.length ? String(library.loadouts.length) : "none yet: + makes one";
    loadouts.contextValue = library.journal && undoPlan(library) ? "redsave.loadouts.undo" : "redsave.loadouts";
    nodes.push({ name: "Loadouts", item: loadouts, children: loadoutRows });
    return nodes;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  log = vscode.window.createOutputChannel("REDsave");
  const store = context.globalStorageUri.fsPath;
  index = new SaveIndex(path.join(store, "index.json"));
  names = new Names(store, "en-us", (line) => log.appendLine(line));
  library = new Library(libraryPath());
  const view = new SavesView();
  // The MCP server at its fixed path (the Connect pattern), copied before the editor or Claude Code starts it: by an
  // installed REDsave at each start, never by an F5 window, whose work in progress would then run in the modder's
  // assistant (EDGEfx's e7bebd5, from EDGEfab's b90ce1d). Connect an Assistant puts it in place for a pick that uses it.
  if (context.extensionMode !== vscode.ExtensionMode.Development) installServer(context.extensionPath, (l) => log.appendLine(l));
  const mcpChanged = new vscode.EventEmitter<void>();
  const tree = vscode.window.createTreeView("redsave.saves", { treeDataProvider: view });
  // Folders opened or closed by the player, kept so a filter or a search cleared gives them back.
  const noteOpen = (item: vscode.TreeItem, opened: boolean) => {
    if (!item.id) return;
    if (item.id.endsWith("~filtered")) {
      // Under a filter: kept for the filter, and as the row's own state, so it stays as the player left it
      // after Clear the Filter too ("folded stays folded", the owner, 2026-12-25).
      const id = item.id.slice(0, -"~filtered".length);
      if (opened) view.filterFolded.delete(id);
      else view.filterFolded.add(id);
      view.openState.set(id, opened);
    } else view.openState.set(item.id, opened);
  };
  context.subscriptions.push(
    tree.onDidExpandElement((e) => noteOpen(e.element, true)),
    tree.onDidCollapseElement((e) => noteOpen(e.element, false)),
  );
  // Search and Filter: both shown in the view's header, each with its own Clear; an empty view says
  // which emptied it. Clearing one keeps the other.
  const showState = () => {
    const parts = [viewState.search && `Search: ${viewState.search}`, viewState.filter && `Filter: ${viewState.filter}`].filter(Boolean);
    tree.description = parts.join(" · ") || undefined;
    void vscode.commands.executeCommand("setContext", "redsave.searched", !!viewState.search);
    void vscode.commands.executeCommand("setContext", "redsave.filtered", !!viewState.filter);
    void context.globalState.update("redsave.viewState", { ...viewState });
    view.refresh();
  };
  // The line above the rows, after each build of the tree (a scan too). It always says what is on,
  // in words, since in REDsave's own side bar the title bar's buttons leave no room for the header's.
  view.onBuilt = () => {
    const why = view.emptyBecause;
    const parts: string[] = [];
    if (viewState.search) parts.push(`Search: "${viewState.search}", ${plural(view.hits, "save")} found`);
    if (viewState.filter) parts.push(`Filter: "${viewState.filter}"${viewState.search && view.hits ? `, ${view.shown} of them shown` : ""}`);
    const empty =
      why === "search" ? "No save matches the search. Clear the Search to see the view again."
      : why === "filter" ? "The filter hides every row. Clear the Filter to see them."
      : why === "filter-hits" ? `The filter hides all ${view.hits} saves the search found. Clear the Filter to see them.`
      : why === "both" ? "Nothing left: the search found no save, and the filter hides the rest."
      : "";
    tree.message = parts.length ? `${parts.join(" · ")}.${empty ? ` ${empty}` : ""}` : undefined;
  };
  // The Search and the Filter stay until cleared, across a restart too.
  const kept = context.globalState.get<{ search?: string; filter?: string }>("redsave.viewState");
  if (kept) {
    viewState.search = typeof kept.search === "string" ? kept.search : "";
    viewState.filter = typeof kept.filter === "string" ? kept.filter : "";
  }
  if (viewState.search || viewState.filter) showState();
  const openFolder = () => void vscode.env.openExternal(vscode.Uri.file(savesPath()));

  const pageData = () => ({
    records,
    names: names.known,
    status: names.status,
    savesDir: savesPath(),
    libraryDir: library.root,
    scan: scanInfo,
    places: Object.fromEntries(library.loadouts.map((l) => [l.id, l.name])),
    inGame: library.inGame,
    loadout: (id: string) => {
      const l = library.loadout(id);
      if (!l) return undefined;
      const mine = records.filter((r) => belongs(r, id));
      return { name: l.name, notes: l.notes, count: mine.length, bytes: mine.reduce((n, r) => n + (r.fileSize ?? 0), 0), inGame: library.inGame === id };
    },
  });
  const actions = {
    openFolder,
    move: (dirs: string[], target: string | undefined, query: string) => void moveSaves(dirs, target, query),
    swap: (id: string) => void swapIn(id),
    title: (dirs: string[], mode: "set" | "add" | "reset") => void titleSaves(dirs, mode),
  };

  /**
   * Before saves first leave the game's folder on a PC where Steam Cloud syncs it: says once what
   * that means. False when the player cancels.
   */
  async function steamOk(): Promise<boolean> {
    if (context.globalState.get<boolean>("redsave.steamCloudExplained")) return true;
    if (!fs.existsSync(path.join(savesPath(), "steam_autocloud.vdf"))) return true;
    const b = await vscode.window.showWarningMessage(
      "Steam Cloud syncs the game's save folder",
      {
        modal: true,
        detail:
          "Saves REDsave moves out of the game's folder are kept in REDsave's library on this PC: they are safe there. Steam Cloud copies the game's folder, so its cloud copy follows what is in that folder: saves moved out may leave Steam's cloud too, and go back to it when they are moved in. What Steam does exactly is not checked yet. REDsave says this once.",
      },
      "Continue",
    );
    if (b !== "Continue") return false;
    await context.globalState.update("redsave.steamCloudExplained", true);
    return true;
  }
  const mainPage = new SavesPage(context.extensionUri, undefined, pageData, actions);
  const tabs = new Map<string, SavesPage>();
  const allPages = () => [mainPage, ...tabs.values()];
  const tabFor = (id: string) => {
    let tab = tabs.get(id);
    if (!tab) {
      tab = new SavesPage(context.extensionUri, id, pageData, actions, () => tabs.delete(id));
      tabs.set(id, tab);
    }
    return tab;
  };
  const openLoadout = (id: string) => {
    if (!library.loadout(id)) return;
    tabFor(id).show();
  };
  // The Saves page and loadout tabs come back after a window reload (the owner's RS4, 2026-12-21).
  // A loadout's tab names its loadout in the page's own state; a loadout gone since closes its tab.
  context.subscriptions.push(
    vscode.window.registerWebviewPanelSerializer("redsave.page", {
      deserializeWebviewPanel: async (panel) => mainPage.restore(panel),
    }),
    vscode.window.registerWebviewPanelSerializer("redsave.loadout", {
      deserializeWebviewPanel: async (panel, state) => {
        const id = (state as { scope?: string } | undefined)?.scope;
        if (!id || !library.loadout(id)) {
          panel.dispose();
          return;
        }
        tabFor(id).restore(panel);
      },
    }),
  );

  /** Lists again loadout folders with saves that are not in the list, and says so. */
  const adopt = () => {
    let found: ReturnType<Library["adopt"]>;
    try {
      found = library.adopt();
    } catch (err) {
      // a move under way elsewhere holds the library: the next look finds them
      log.appendLine(`Did not look for loadouts to list again: ${(err as Error).message}`);
      return;
    }
    for (const f of found) log.appendLine(`Listed again: ${f.loadout.name} (${library.dirOf(f.loadout.id)}, ${plural(f.items, "item")})`);
    if (found.length) void vscode.window.showInformationMessage(`REDsave found ${found.map((f) => `${f.loadout.name} (${plural(f.items, "save")})`).join(", ")} again and lists ${found.length === 1 ? "it" : "them"} under Loadouts: ${found.length === 1 ? "its folder holds" : "their folders hold"} saves.`);
  };

  const scan = (moved = false) => {
    const dir = savesPath();
    const r = index.scan(dir, "game");
    let all = r.records;
    let read = r.read;
    let ms = r.ms;
    for (const l of library.loadouts) {
      const s = index.scan(library.dirOf(l.id), l.id);
      all = all.concat(s.records);
      read += s.read;
      ms += s.ms;
    }
    records = all;
    scanInfo = { count: all.length, read, ms };
    log.appendLine(`${all.length} saves (${r.records.length} in the game, ${all.length - r.records.length} in ${plural(library.loadouts.length, "loadout")}), ${read} read from their files, in ${ms} ms`);
    view.refresh();
    for (const p of allPages()) p.refresh(moved);
    const keys = records.flatMap((x) => [x.trackedQuest, x.originalQuest, x.mainQuest, x.location]).filter((k): k is string => !!k && /^LocKey#/i.test(k));
    void names.resolve(keys, gameDir()).then(() => {
      if (names.status.state !== "ready") log.appendLine(names.status.text);
      for (const p of allPages()) p.names(names.known, names.status);
    });
  };
  const watch = () => index.watch(savesPath(), () => scan());

  /**
   * library.json changed: an assistant moved saves through REDsave's MCP server, or another VS Code
   * window did. Read the library again and show it. Our own writes land here too: a cheap scan.
   */
  let libWatcher: fs.FSWatcher | undefined;
  let libTimer: NodeJS.Timeout | undefined;
  const watchLibrary = () => {
    libWatcher?.close();
    libWatcher = undefined;
    try {
      fs.mkdirSync(library.root, { recursive: true });
      libWatcher = fs.watch(library.root, (_e, file) => {
        if (file && !/^library\.json$/i.test(String(file))) return;
        clearTimeout(libTimer);
        libTimer = setTimeout(() => {
          if (busy) return;
          library.reload();
          adopt();
          scan();
        }, 700);
      });
      libWatcher.on("error", () => (libWatcher = undefined));
    } catch {
      // no library folder: nothing to watch
    }
  };

  /** Asks where to (unless given), confirms with the counts, and moves. */
  async function moveSaves(dirs: string[], target: string | undefined, query: string): Promise<void> {
    if (busy) return void vscode.window.showWarningMessage("REDsave is moving saves already. Wait for it to finish.");
    const problem = placesProblem();
    if (problem) return void vscode.window.showErrorMessage(problem);
    const chosen = records.filter((r) => dirs.includes(r.dir));
    if (!chosen.length) return;
    if (!target) {
      const sources = new Set(chosen.map((r) => r.where));
      const inName = inGameName();
      const picks: (vscode.QuickPickItem & { where?: string; make?: boolean })[] = [
        { label: "$(add) New loadout...", description: "made from these saves", make: true },
        { label: "$(game) In the game", description: `${countIn("game")} saves · the game's save folder${inName ? `, ${inName}` : ""}`, where: "game" },
        // the loadout in the game is the game's folder: listed once, as In the game
        ...library.loadouts.filter((l) => l.id !== library.inGame).map((l) => ({ label: `$(save-all) ${l.name}`, description: plural(countIn(l.id), "save"), where: l.id })),
      ].filter((p) => p.make || !(sources.size === 1 && sources.has(p.where!)));
      const pick = await vscode.window.showQuickPick(picks, { title: `Move ${plural(chosen.length, "save")} to...`, placeHolder: "A loadout, or the game's save folder" });
      if (!pick) return;
      if (pick.make) {
        const made = await newLoadout(query.replace(/\b\w+:("[^"]*"|\S+)/g, "").trim() || undefined);
        if (!made) return;
        target = made;
      } else target = pick.where;
    }
    const place = placeOf(target!);
    const plan = planMove(chosen.map((r) => ({ dir: r.dir, where: r.where })), place);
    if (!plan.items.length) return void vscode.window.showInformationMessage(`${plural(chosen.length, "save is", "saves are")} in ${place.name} already.`);
    const from = new Map<string, number>();
    for (const i of plan.items) from.set(i.source, (from.get(i.source) ?? 0) + 1);
    const fromText = [...from].map(([w, n]) => `${n} from ${w === "game" ? "the game's folder" : placeName(w)}`).join(", ");
    const renamed = plan.items.filter((i) => i.renamed).length;
    const detail = [
      `${fromText}.`,
      plan.already ? `${plan.already} ${plan.already === 1 ? "is" : "are"} in ${place.name} already and stay${plan.already === 1 ? "s" : ""}.` : "",
      renamed ? `${plural(renamed, "save gets", "saves get")} a new folder number, since ${renamed === 1 ? "its name is" : "their names are"} taken there.` : "",
      "Nothing is deleted, and Undo the last move puts them back.",
    ].filter(Boolean).join("\n");
    const ok = await vscode.window.showWarningMessage(`Move ${plural(plan.items.length, "save")} to ${place.name}?`, { modal: true, detail }, "Move");
    if (ok !== "Move") return;
    if (plan.items.some((i) => i.source === "game") && !(await steamOk())) return;
    const touchesGame = place.where === "game" || plan.items.some((i) => i.source === "game");
    await runAndReport(plan, `Move ${plural(plan.items.length, "save")} to ${place.name}`, touchesGame);
  }

  async function runAndReport(plan: ReturnType<typeof planMove>, label: string, touchesGame: boolean, undoOf?: string, inGame?: { before: string | null; after: string | null }, doneText?: string): Promise<void> {
    // Busy only while saves move: the notices after it can stay open as long as the player likes.
    busy = true;
    let result: Awaited<ReturnType<typeof runMove>>;
    try {
      result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: label, cancellable: false }, (p) =>
        runMove(plan, library, { label, touchesGame, undoOf, inGame, who: "in VS Code", progress: (done, total) => p.report({ message: `${done} of ${total}`, increment: 100 / total }) }),
      );
    } catch (err) {
      busy = false;
      return void vscode.window.showErrorMessage((err as Error).message);
    }
    busy = false;
    log.appendLine(`${label}: ${result.moved} moved${result.error ? `; stopped: ${result.error}` : ""}`);
    // an undo into a removed loadout brings the loadout back with its saves
    adopt();
    scan(true);
    const journal = result.journal.id;
    if (result.error) {
      const b = await vscode.window.showErrorMessage(`REDsave stopped: ${result.error}`, "Undo the last move");
      if (b) await undo(journal);
      return;
    }
    const b = await vscode.window.showInformationMessage(doneText ?? `${undoOf ? "Put back" : "Moved"} ${plural(result.moved, "save")}${undoOf ? "" : ` to ${plan.target.name}`}.`, ...(undoOf ? [] : ["Undo", "Open"]));
    if (b === "Undo") await undo(journal);
    if (b === "Open") plan.target.where === "game" ? mainPage.show("where:game") : openLoadout(plan.target.where);
  }

  /** Undoes the last move; from a notice's Undo (only: that notice's move), only while it is still the last one. */
  async function undo(only?: string): Promise<void> {
    if (busy) return void vscode.window.showWarningMessage("REDsave is moving saves already. Wait for it to finish.");
    const u = undoPlan(library);
    if (only && u?.of !== only) return void vscode.window.showInformationMessage("That move cannot be undone from here any more: another move came after it. Undo the Last Move undoes the newest one.");
    if (!u) return void vscode.window.showInformationMessage("There is no move to undo.");
    const ok = await vscode.window.showWarningMessage(`${u.label}?`, { modal: true, detail: `${plural(u.items.length, "save goes", "saves go")} back where ${u.items.length === 1 ? "it was" : "they were"}.` }, "Undo");
    if (ok !== "Undo") return;
    const saves = savesPath();
    const touchesGame = u.items.some((i) => within(i.from, saves) || within(i.to, saves));
    await runAndReport({ target: { where: "", dir: "", name: "where they were" }, items: u.items, already: 0 }, u.label, touchesGame, u.of, u.inGame);
  }

  /**
   * Swap In: the game's saves go to the loadout they belong to (asked for first when they belong
   * to none), then the loadout's saves come into the game's folder. One move, one undo.
   */
  async function swapIn(id: string): Promise<void> {
    if (busy) return void vscode.window.showWarningMessage("REDsave is moving saves already. Wait for it to finish.");
    const problem = placesProblem();
    if (problem) return void vscode.window.showErrorMessage(problem);
    const l = library.loadout(id);
    if (!l) return;
    if (library.inGame === id) return void vscode.window.showInformationMessage(`${l.name} is in the game already.`);
    const gameSaves = records.filter((r) => r.where === "game");
    const incoming = records.filter((r) => r.where === id);
    let outId = library.inGame;
    let outName = outId ? library.loadout(outId)?.name : undefined;
    if (!outId && gameSaves.length) {
      const today = localDay();
      outName = await vscode.window.showInputBox({
        title: `Swap in ${l.name}`,
        prompt: `First, a loadout for the ${plural(gameSaves.length, "save")} in the game now: they move there, and come back when you swap it in.`,
        value: `Saved on ${today}`,
        validateInput: (v) => (!v.trim() ? "A loadout needs a name" : library.loadouts.some((x) => x.name.toLowerCase() === v.trim().toLowerCase()) ? "There is a loadout with that name already" : undefined),
      });
      if (!outName) return;
    }
    const game: Place = { where: "game", dir: savesPath(), name: "the game" };
    // A plan before the new loadout exists, for the question; made again once it does.
    const probe = planSwap(outId ? gameSaves.map((r) => ({ dir: r.dir, where: r.where })) : [], { where: outId ?? "", dir: outId ? library.dirOf(outId) : "", name: outName ?? "" }, incoming.map((r) => ({ dir: r.dir, where: r.where })), game);
    const renamed = probe.items.filter((i) => i.source === id && i.renamed).length;
    const detail = [
      gameSaves.length ? `The ${plural(gameSaves.length, "save")} in the game go to ${outName}.` : "The game's folder has no saves to move out.",
      incoming.length ? `${l.name}'s ${plural(incoming.length, "save")} come into the game's folder.` : `${l.name} has no saves yet: the game starts with none, and the saves you make go to ${l.name}.`,
      renamed ? `${plural(renamed, "save gets", "saves get")} a new folder number, since ${renamed === 1 ? "its name is" : "their names are"} taken in the game's folder.` : "",
      "Nothing is deleted, and Undo the Last Move swaps back.",
    ].filter(Boolean).join("\n");
    const ok = await vscode.window.showWarningMessage(`Swap in ${l.name}?`, { modal: true, detail }, "Swap in");
    if (ok !== "Swap in") return;
    if (gameSaves.length && !(await steamOk())) return;
    if (!outId && gameSaves.length) {
      outId = library.create(outName!).id;
      log.appendLine(`New loadout ${outName} for the saves in the game, in ${library.dirOf(outId)}`);
    }
    const plan = planSwap(gameSaves.map((r) => ({ dir: r.dir, where: r.where })), { where: outId ?? "", dir: outId ? library.dirOf(outId) : "", name: outName ?? "" }, incoming.map((r) => ({ dir: r.dir, where: r.where })), game);
    const before = library.inGame;
    if (!plan.items.length) {
      // nothing to move either way: only which loadout is in the game changes
      library.setInGame(id);
      scan();
      return void vscode.window.showInformationMessage(`${l.name} is in the game now. The saves you make go to it.`);
    }
    const out = plan.items.filter((i) => i.source === "game").length;
    await runAndReport(plan, `Swap in ${l.name}`, true, undefined, { before, after: id }, `Swapped in ${l.name}: ${plural(plan.items.length - out, "save")} in the game${out ? `, ${out} moved to ${outName}` : ""}.`);
  }

  /**
   * Run Game, the play button in the view's title. With EDGEdeck installed, its own Run game, so its
   * pending mod changes deploy first; else the game through Steam (a Steam copy) or its exe, with
   * -modded, as EDGEdeck starts it. Never while saves move, never a second copy.
   */
  async function runGame(): Promise<void> {
    if (busy) return void vscode.window.showWarningMessage("REDsave is moving saves. Start the game when it has finished.");
    if (await gameRunning()) return void vscode.window.showInformationMessage("Cyberpunk 2077 is already running.");
    const deck = vscode.extensions.getExtension("edgemodders.edgedeck");
    if (deck) {
      log.appendLine("Run Game: through EDGEdeck's Run game");
      await vscode.commands.executeCommand("edgedeck.runGame");
      return;
    }
    const dir = gameDir();
    if (!dir) {
      const b = await vscode.window.showWarningMessage("REDsave did not find the game through Steam, GOG or Epic.", "Set the game folder");
      if (b) await vscode.commands.executeCommand("workbench.action.openSettings", "redsave.gamePath");
      return;
    }
    const target = launchTarget(dir);
    if (target.kind === "steam") {
      log.appendLine(`Run Game: ${target.url}`);
      await vscode.env.openExternal(vscode.Uri.parse(target.url));
      return;
    }
    log.appendLine(`Run Game: ${target.exe} ${target.args.join(" ")}`);
    const child = spawn(target.exe, target.args, { cwd: path.dirname(target.exe), detached: true, stdio: "ignore" });
    child.on("error", (e) => {
      log.appendLine(`Could not start the game: ${e.message}`);
      void vscode.window.showErrorMessage(`REDsave: could not start the game. ${e.message}`);
    });
    child.unref();
  }

  /**
   * S3b, titles: Set title... (one save; the box starts with its quest's name and ": "), Add to
   * titles... (several: the same text after each one's own quest name), Reset title (the game's
   * title back). Written into the saves' metadata (titles.ts), only while the game is closed.
   */
  async function titleSaves(dirs: string[], mode: "set" | "add" | "reset"): Promise<void> {
    if (busy) return void vscode.window.showWarningMessage("REDsave is moving saves. Try again when it has finished.");
    const chosen = records.filter((r) => dirs.includes(r.dir) && r.metadataFile && !r.problem);
    if (!chosen.length) return;
    if (await gameRunning()) return void vscode.window.showWarningMessage("Cyberpunk 2077 is running. Close the game first: REDsave changes a save's title only while the game is closed.");
    const nameOf = (k?: string) => (k ? names.known[k] ?? undefined : undefined);
    const base = (r: SaveRecord) => questNameOf(r, nameOf) ?? titleOf(r, nameOf);
    const work: { r: SaveRecord; title?: string }[] = [];
    if (mode === "reset") {
      const titled = chosen.filter((r) => r.originalQuest);
      if (!titled.length) return void vscode.window.showInformationMessage("None of these saves has a title from REDsave.");
      if (titled.length > 1) {
        const ok = await vscode.window.showWarningMessage(`Reset the titles of ${plural(titled.length, "save")}?`, { modal: true, detail: "Each one shows the game's own quest title again, in the game and in REDsave." }, "Reset");
        if (ok !== "Reset") return;
      }
      work.push(...titled.map((r) => ({ r })));
    } else if (mode === "set") {
      const r = chosen[0];
      const start = isTitled(r) ? titleOf(r, nameOf) : `${base(r)}: `;
      const title = await vscode.window.showInputBox({
        title: `Title for ${r.name}`,
        prompt: "Shown in the game's Load Game and in REDsave. One line, up to 120 characters.",
        value: start,
        valueSelection: [start.length, start.length],
        validateInput: (v) => titleProblem(v),
      });
      if (title === undefined) return;
      work.push({ r, title: title.trim() });
    } else {
      const text = await vscode.window.showInputBox({
        title: `Add to the titles of ${plural(chosen.length, "save")}`,
        prompt: `Text after each save's own quest name, such as "${base(chosen[0])}: <your text>". It replaces titles they have.`,
        placeHolder: "Corpo run",
        validateInput: (v) => (!v.trim() ? "Type the text to add" : chosen.map((r) => titleProblem(`${base(r)}: ${v.trim()}`)).find(Boolean)),
      });
      if (text === undefined) return;
      work.push(...chosen.map((r) => ({ r, title: `${base(r)}: ${text.trim()}` })));
    }
    const backups = path.join(library.root, "backups", "titles");
    const failed: string[] = [];
    let done = 0;
    for (const w of work) {
      try {
        if (w.title === undefined) resetTitle(w.r.dir, w.r.metadataFile!);
        else setTitle(w.r.dir, w.r.metadataFile!, w.title, backups);
        done++;
        log.appendLine(`${w.title === undefined ? "Reset the title of" : "Titled"} ${w.r.dir}${w.title ? `: ${w.title}` : ""}`);
      } catch (err) {
        failed.push(`${w.r.name}: ${(err as Error).message}`);
      }
    }
    index.forget(work.map((w) => w.r.dir));
    scan();
    const what = mode === "reset" ? `Reset the titles of ${plural(done, "save")}` : `Titled ${plural(done, "save")}`;
    if (failed.length) void vscode.window.showErrorMessage(`${what}; ${plural(failed.length, "save")} not: ${failed.join("; ")}`);
    else void vscode.window.showInformationMessage(`${what}. ${mode === "reset" ? "They show the game's title again." : "The game's Load Game shows the new title."}`);
  }

  /**
   * S5, Clear Old Saves...: keeps the newest saves of each playthrough in the game's folder and moves
   * the rest to the "Old saves" loadout (oldSaves in old.ts), in one move that Undo puts back.
   */
  async function clearOldSaves(): Promise<void> {
    if (busy) return void vscode.window.showWarningMessage("REDsave is moving saves already. Wait for it to finish.");
    const problem = placesProblem();
    if (problem) return void vscode.window.showErrorMessage(problem);
    const game = records.filter((r) => r.where === "game");
    const keepText = await vscode.window.showInputBox({
      title: "Clear old saves",
      prompt: `How many of each playthrough's newest saves stay in the game? The rest move to the loadout ${OLD_SAVES}. Point of no return and end game saves always stay.`,
      value: String(DEFAULT_KEEP),
      validateInput: (v) => (/^\d+$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 500 ? undefined : "A whole number from 1 to 500"),
    });
    if (keepText === undefined) return;
    const keep = Number(keepText.trim());
    const p = oldSaves(game, keep);
    if (!p.move.length) return void vscode.window.showInformationMessage(`Nothing to clear: no playthrough has more than ${plural(keep, "save")} in the game.`);
    const day = (n: number) => new Date(n).toLocaleDateString();
    const detail = [
      `${plural(p.move.length, "save")} of ${game.length} move to ${OLD_SAVES}, saved from ${day(p.move[0].time)} to ${day(p.move[p.move.length - 1].time)}.`,
      `Up to the newest ${keep} of each of ${plural(p.playthroughs, "playthrough")} stay${p.protectedKept ? `, and ${plural(p.protectedKept, "point of no return or end game save")}` : ""}.`,
      "Nothing is deleted, and Undo the Last Move puts them back.",
    ].join("\n");
    const ok = await vscode.window.showWarningMessage(`Move ${plural(p.move.length, "old save")} out of the game?`, { modal: true, detail }, "Move");
    if (ok !== "Move") return;
    if (!(await steamOk())) return;
    let target: string;
    try {
      target = library.named(OLD_SAVES).id;
    } catch (err) {
      return void vscode.window.showErrorMessage((err as Error).message);
    }
    const place = placeOf(target);
    const plan = planMove(p.move.map((r) => ({ dir: r.dir, where: r.where })), place);
    await runAndReport(plan, `Clear old saves: ${plural(plan.items.length, "save")} to ${place.name}`, true);
  }

  async function newLoadout(suggested?: string): Promise<string | undefined> {
    const problem = placesProblem();
    if (problem) return void vscode.window.showErrorMessage(problem);
    const name = await vscode.window.showInputBox({
      title: "New loadout",
      prompt: "A name for the loadout, such as Dogtown run or Mod test",
      value: suggested,
      validateInput: (v) => (!v.trim() ? "A loadout needs a name" : library.loadouts.some((l) => l.name.toLowerCase() === v.trim().toLowerCase()) ? "There is a loadout with that name already" : undefined),
    });
    if (!name) return undefined;
    const l = library.create(name);
    log.appendLine(`New loadout ${l.name} in ${library.dirOf(l.id)}`);
    scan();
    return l.id;
  }

  const idOf = (arg: unknown) => (arg instanceof LoadoutItem ? arg.loadoutId : typeof arg === "string" ? arg : undefined);

  context.subscriptions.push(
    log,
    tree,
    vscode.commands.registerCommand("redsave.openPage", (query?: string) => mainPage.show(typeof query === "string" ? query : undefined)),
    vscode.commands.registerCommand("redsave.refresh", () => scan()),
    vscode.commands.registerCommand("redsave.filter", async () => {
      const text = await vscode.window.showInputBox({
        title: "Filter the Saves view",
        prompt: "Narrows what the view shows: rows whose name or path holds every word you type, in any order.",
        placeHolder: "Words in a name, such as Dogtown or Corpo",
        value: viewState.filter,
      });
      if (text === undefined) return;
      viewState.filter = text.trim();
      if (!viewState.filter) view.filterFolded.clear();
      showState();
    }),
    // The filled funnel while a filter is on (the owner's norm, 2026-12-25): the same command, its own icon.
    vscode.commands.registerCommand("redsave.filterChange", () => vscode.commands.executeCommand("redsave.filter")),
    // The filled magnifier while a search is on (the EDGE rule of 2026-12-28): the same Search, its own icon.
    vscode.commands.registerCommand("redsave.searchChange", () => vscode.commands.executeCommand("redsave.search")),
    vscode.commands.registerCommand("redsave.clearFilter", () => {
      viewState.filter = "";
      view.filterFolded.clear();
      showState();
    }),
    vscode.commands.registerCommand("redsave.search", async () => {
      const text = await vscode.window.showInputBox({
        title: "Search the saves",
        prompt: "Loose words across the title, quest, place, lifepath and folder, and filters such as level:>40 or lifepath:corpo. The saves found stay in the view until Clear the Search.",
        placeHolder: "Takemura, or lifepath:nomad level:>30",
        value: viewState.search,
      });
      if (text === undefined) return;
      viewState.search = text.trim();
      showState();
    }),
    vscode.commands.registerCommand("redsave.clearSearch", () => {
      viewState.search = "";
      showState();
    }),
    vscode.commands.registerCommand("redsave.runGame", () => runGame()),
    vscode.commands.registerCommand("redsave.openSavesFolder", openFolder),
    vscode.commands.registerCommand("redsave.newLoadout", async () => {
      const id = await newLoadout();
      if (id) openLoadout(id);
    }),
    vscode.commands.registerCommand("redsave.openLoadout", (arg: unknown) => {
      const id = idOf(arg);
      if (id) openLoadout(id);
    }),
    vscode.commands.registerCommand("redsave.renameLoadout", async (arg: unknown) => {
      const l = library.loadout(idOf(arg) ?? "");
      if (!l) return;
      const name = await vscode.window.showInputBox({ title: `Rename ${l.name}`, value: l.name, validateInput: (v) => (!v.trim() ? "A loadout needs a name" : library.loadouts.some((x) => x.id !== l.id && x.name.toLowerCase() === v.trim().toLowerCase()) ? "There is a loadout with that name already" : undefined) });
      if (!name) return;
      library.rename(l.id, name);
      scan();
    }),
    vscode.commands.registerCommand("redsave.loadoutNotes", async (arg: unknown) => {
      const l = library.loadout(idOf(arg) ?? "");
      if (!l) return;
      const notes = await vscode.window.showInputBox({ title: `Notes for ${l.name}`, prompt: "Shown at the top of its tab and in the side bar's tooltip", value: l.notes });
      if (notes === undefined) return;
      library.setNotes(l.id, notes);
      scan();
    }),
    vscode.commands.registerCommand("redsave.openLoadoutFolder", (arg: unknown) => {
      const id = idOf(arg);
      if (id) void vscode.env.openExternal(vscode.Uri.file(library.dirOf(id)));
    }),
    vscode.commands.registerCommand("redsave.removeLoadout", async (arg: unknown) => {
      const l = library.loadout(idOf(arg) ?? "");
      if (!l) return;
      const n = countIn(l.id);
      if (n) {
        const b = await vscode.window.showWarningMessage(`${l.name} has ${plural(n, "save")}. A loadout is removed only when it is empty.`, { modal: true, detail: "Move its saves to the game or another loadout first. Nothing is deleted." }, "Move all to...");
        if (b === "Move all to...") await moveSaves(records.filter((r) => belongs(r, l.id)).map((r) => r.dir), undefined, "");
        return;
      }
      const ok = await vscode.window.showWarningMessage(`Remove the empty loadout ${l.name}?`, { modal: true }, "Remove");
      if (ok !== "Remove") return;
      try {
        library.remove(l.id);
        tabs.get(l.id)?.close();
        scan();
      } catch (err) {
        void vscode.window.showErrorMessage((err as Error).message);
      }
    }),
    vscode.commands.registerCommand("redsave.undoMove", () => undo()),
    vscode.commands.registerCommand("redsave.clearOldSaves", () => clearOldSaves()),
    vscode.commands.registerCommand("redsave.mcpSetup", () => connectAssistant(context, log, mcpArgs(context))),
    mcpChanged,
    ...registerWithEditor((context.extension.packageJSON as { version: string }).version, () => mcpArgs(context), mcpChanged.event, (l) => log.appendLine(l)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("redsave")) mcpChanged.fire();
    }),
    vscode.commands.registerCommand("redsave.swapIn", (arg: unknown) => {
      const id = idOf(arg);
      if (id) void swapIn(id);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("redsave.libraryPath")) {
        library = new Library(libraryPath());
        for (const t of tabs.values()) t.close();
        adopt();
        watchLibrary();
      }
      if (e.affectsConfiguration("redsave.savesPath") || e.affectsConfiguration("redsave.libraryPath")) {
        scan();
        watch();
      }
    }),
    { dispose: () => (index.unwatch(), names.stop(), libWatcher?.close(), clearTimeout(libTimer)) },
  );

  // A move cut short last time is finished before anything else.
  const done = recover(library);
  if (done) {
    log.appendLine(`Finished a move cut short (${done.label}): ${done.finished} moved, ${done.failed.length} failed`);
    const failed = done.failed.length ? ` ${plural(done.failed.length, "save")} could not be moved: ${done.failed.map((f) => `${path.basename(f.from)} (${f.error})`).join("; ")}.` : "";
    void vscode.window.showWarningMessage(`REDsave finished a move that was cut short: ${done.label}. ${plural(done.finished, "save")} moved.${failed}`);
  }
  adopt();
  scan();
  watch();
  watchLibrary();
}

// ---- S5, MCP: REDsave for assistants ------------------------------------------------------------

/** The server's arguments after its file: the save folder, the library and the extension's store, from the settings. */
function mcpArgs(context: vscode.ExtensionContext): string[] {
  return ["--saves", savesPath(), "--library", libraryPath(), "--store", context.globalStorageUri.fsPath];
}

export function deactivate(): void {}
