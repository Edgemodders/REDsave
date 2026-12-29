# Changelog

What changed in each REDsave release, for players. Each release takes its notes from its section here: the GitHub release, the Marketplace's changelog tab and the version's changelog on the Nexus Mods page.

How to keep it (the Edgemodders convention):

- With each change a player would notice, add a line under **Unreleased**, in its group: **New**, **Changed**, **Fixed** or **Other**. One change per line. Leave out test-only changes.
- Before a release, rename **Unreleased** to `## <version> (<date>)` and start a new empty **Unreleased** above it.
- Links are full URLs.
- Each released section has a short **Nexus summary** under its heading, written by hand in an HTML comment (GitHub, the Marketplace and the docs site hide it), because Nexus shows each line as one plain entry in a small field and cannot edit a posted changelog. Each line starts with `New:`, `Changed:`, `Fixed:`, `Removed:`, `Other:` or `Needs:`, has no markdown, at most 120 characters; at most 12 lines. `node tools/release-notes.mjs <version> --nexus` prints it with a Full changelog link, and stops when it is missing or breaks a rule; the release workflow uses it:

  ```
  <!-- nexus
  New: one short line per change
  -->
  ```

## Unreleased

**Changed**

- The funnel is filled while a filter is on, as in every EDGE tool.
- The magnifier is filled while a search is on, as the funnel is for a filter, as in every EDGE tool.
- A row you fold while a filter is on stays folded, also after you clear the filter, as in every EDGE tool.
- **Connect an Assistant (MCP)...** has a **Connect** row for each assistant found on the PC, with its state beside it (connected, connected in this folder only, connected by the EDGE plugin, or its command not on the PATH), then a copy row for each, then **Copy a JSON entry** and **Reveal the server file**, as in every EDGE tool. Claude Code and Codex are connected through their own commands, found also where their installers put them when they are not on the PATH. Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode are connected by REDsave's entry written into their own settings file, after a copy of the file is kept beside it, every other entry left as it was; a file with comments in it, or one that cannot be written, is left alone and REDsave gives you the entry to add yourself. When the EDGE plugin already carries REDsave's server, nothing is added beside it, since every tool would run twice; when both are there, it says so and offers the remove line to copy, never removing anything itself.
- A development copy of REDsave (run from its source) no longer replaces the server your assistants use when it starts; only an installed REDsave does, or Connect an Assistant when you pick a row.
- REDsave's messages no longer say its name twice ("REDsave: REDsave is connected...").
- The Saves view shows one Clear button at a time, as every EDGE tool: with both a filter and a search on, it clears the filter first, then the search. Each can still be cleared alone from the command palette.

## 0.3.0 (2026-12-21)

<!-- nexus
New: Filter and Search in the Saves view, each with its own Clear, both kept across a restart
New: Connect an Assistant (MCP) sets up an AI assistant for you, or copies the command or a JSON entry
Changed: the Saves page and loadout tabs come back after a window reload
Changed: buttons as in the other EDGE tools: yellow when pointed at, a short flash on a click
-->

**New**

- The Saves view has **Filter...** (the funnel) and **Search...** (the magnifier), as every EDGE tool's side bar now does. A line above the rows says what each holds, and both stay on until cleared, across a restart too. Filter narrows what the view shows, in place: rows whose name or path holds every word you type. Search finds saves by loose words, quests, places, lifepaths and filters such as `level:>40`, and keeps them in the view under **Search:** until you clear it, where Filter narrows them too. Both show in the view's header, each with its own Clear, and an empty view says which of the two emptied it.

**Changed**

- The Saves page's button has its own icon; the magnifier now means Search.
- The Saves page and a loadout's tab come back after a window reload, with their search as it was.
- Clear the Search and Clear the Filter both use REDcode's clear icon (clear-all), as its Game Assets view does.
- **Connect an Assistant (MCP)...** works as in every EDGE tool: **Connect Claude Code** registers REDsave with Claude Code for you, **Copy the Claude Code command** and **Copy a JSON entry** copy it for other setups, and **Reveal the server file** shows it. The server now lives at a fixed place, `%LOCALAPPDATA%\REDsave\server\redsave-mcp.cjs`, so a registration keeps working after REDsave updates. It sits at the bottom of the **...** menu.
- Buttons answer as in EDGEfx: yellow when pointed at, a short flash on each click, flat (the EDGE tools' shared `media/buttons.css`).
- The keyboard's place on a button or list shows as a thin cyan ring, not the yellow that reads as switched on (EDGEfx's button file again).

## 0.2.0 (2026-12-15)

<!-- nexus
New: Clear Old Saves keeps each playthrough's newest saves in the game and moves the rest to an Old saves loadout
New: Tools for AI assistants (MCP) to find, move, swap and clear saves, asking you before each move
Changed: REDsave and an assistant never move saves at the same time
Fixed: Swap In's suggested name Saved on (date) used tomorrow's date late in the evening
-->

### New

- **Clear Old Saves...** in the Saves view's ... menu: keeps the newest saves of each playthrough in the game (10 by default) and moves the rest to a loadout called Old saves, so the game's Load Game list is short again. Point of no return and end game saves stay. Undo puts them back.
- Tools for AI assistants (MCP): `save_search`, `save_loadouts` and `save_old` to look, and `save_move`, `save_swap`, `save_clear_old` and `save_undo`, which Claude Code asks you about before each one. Agents inside VS Code get them with no setup; **Connect an Assistant (MCP)...** copies the command for Claude Code.

### Changed

- REDsave and an assistant never move saves at the same time: a move asked for while the other is moving is refused with a note saying so, and the side bar shows an assistant's changes by itself.

### Fixed

- Swap In's suggested loadout name, "Saved on" with the date, took the date from UTC, so late in the evening (west of Greenwich) it named the next day. It is your own clock's date now, as are the dates REDsave writes elsewhere.

## 0.1.1 (2026-11-08)

<!-- nexus
Other: No change to the extension; released through the Edgemodders tools' shared release tool
-->

**Other**

- No change to the extension. The release to Nexus Mods now runs through the Edgemodders tools' shared release tool, which also makes the new version the page's Primary file.

## 0.1.0 (2026-11-04)

The first release, a preview.

**New**

- The Saves page: every save with its picture, title, main quest, place, lifepath, V, level, Street Cred, kind, date and play time, newest first.
- Search saves by words (title, quest, place, lifepath, folder), and filter them with chips: lifepath, V's body, V's voice, difficulty, kind, playthrough, game version, Phantom Liberty, point of no return, modded. Each chip shows how many saves it leaves.
- Filters typed in the search box too: ranges for level, Street Cred, play time and the five attributes (`level:>40`), dates (`date:2026-11`), finished quests (`quest:q112`) and quest facts (`fact:q112_takemura_dead=0`); a minus leaves out what matches. **Search help** on the page lists them, and clicking an example there runs it.
- Sort by date, play time, level or title, and group by playthrough.
- Select saves with Ctrl and Shift clicks or **Select all**, and show them in Explorer.
- A save's details: every field its metadata has, with its finished quests and quest facts, each one click away from a filter.
- Quest and place names from your own copy of the game, through REDbridge (from EDGEdeck, REDcode or REDnode). Without it, saves show their quest's id.
- The side bar: Open the Saves page, the saves by kind and the playthroughs, each opening the page with its filter.
- New saves show while the game runs.
- Loadouts: sets of saves kept outside the game's save folder, in `Saved Games\REDsave` (the setting **REDsave: Library Path** for another place). Make one with the **+** on **Loadouts** in the side bar.
- Each loadout opens in its own tab, with its saves, name, notes and size. **Add saves...** there lists every save elsewhere, with the full search and filters: select, then **Add to** the loadout.
- Move a selection to a loadout or back into the game from the Saves page (**Move to loadout...**) or a loadout's tab (**Move to...**). REDsave asks once, with how many saves come from where, before anything moves.
- Moves are safe: never while the game runs (moves between loadouts excepted), nothing deleted, every move written down first and finished at the next start if VS Code closes partway, and **Undo the Last Move** puts the saves back. A save whose folder name is taken where it goes gets the next free number.
- A **Where** chip on the Saves page: the game's folder and each loadout, with counts.
- **Swap In** a loadout (its menu in the side bar, or its tab): the game's saves go to the loadout they belong to (REDsave asks for a name the first time), and the loadout's saves come into the game. One question first, and **Undo the Last Move** swaps back.
- The loadout in the game is marked in the side bar and on its tab, and the saves you make while it is in belong to it.
- Before saves first leave the game's folder on a PC where Steam Cloud syncs it, REDsave explains once what that means.
- Empty save folders the game leaves behind are left alone, and a save coming in may take their name.
- Titles of your own: **Set title...** in a save's details gives it a title, shown in the game's Load Game and in REDsave. The box starts with its quest's name, so you only add your text ("Clampdown: Takemura alive"). Select several saves and **Add to titles...** adds the same text after each one's quest name. **Reset title** puts the game's title back.
- A title is written into the save's own metadata, only while the game is closed. The save keeps the game's title in it too, so Reset title works wherever the save goes, and REDsave keeps a backup of each save's metadata before it first changes it.
- Search finds saves by their titles and by their quests' own names; `titled:yes` (the **Your title** chip) finds the saves you titled.
- **Run Game**, the play button at the top of REDsave's side bar: starts Cyberpunk 2077 through Steam (or its exe for other copies) with REDmod's `-modded`, as EDGEdeck does. With EDGEdeck installed it runs EDGEdeck's Run game, so pending mod changes deploy first.
