---
title: Tests
---

# <span class="y">Tests</span>

Every test run on REDsave: how to run it again, what to expect, and what it showed. Each phase ends with a hand test by the owner ([design, "Phases"](design.html#phases)); new tests are added here when they are first run, and their later runs' results too.

Last updated 2026-11-03.

## At a glance

| Test | Kind | Phase | Last run | Result |
|---|---|---|---|---|
| [Type check, build and unit tests](#type-check-build-and-unit-tests) | Automated, also on GitHub (Check) | S0 to S5 | 2026-12-04 | Pass, 50 tests |
| [S5 through the MCP server, on a scratch copy](#s5-through-the-mcp-server-on-a-scratch-copy) | By script, the MCP SDK's client, on a copy | S5 | 2026-12-04 | Pass, 29 checks |
| [The filled magnifier](#the-filled-magnifier-032) | By script (EDGEweb's run) | 0.3.2 | 2026-12-28 | **Passed by EDGEweb's run**, two rounds (806f293) |
| [The filled funnel, and folds under a filter](#the-filled-funnel-and-folds-under-a-filter-032) | By script (EDGEweb's run) | 0.3.2 | 2026-12-28 | **Passed by EDGEweb's run**, all 4 steps |
| [One Clear button](#one-clear-button-031) | By hand, installed .vsix | 0.3.1 | 2026-12-23 | **Passed**, all 3 steps |
| [Search and Filter in the Saves view](#search-and-filter-in-the-saves-view-030) | By hand, installed .vsix | 0.3.0 | 2026-12-21 | **Passed**, all 9 steps (two changes asked, below) |
| [The clear icons, and a tab after a reload](#the-clear-icons-and-a-tab-after-a-reload-030) | By hand, installed .vsix | 0.3.0 | 2026-12-21 | **Passed**, both steps |
| [S5 Assistants and old saves](#s5-assistants-and-old-saves) | By hand, in VS Code and Claude Code, on the test copy | S5 | 2026-12-15 | **Passed**, all 14 steps (REDsave 0.2.0) |
| Release workflow, packaging only (no box ticked) | On GitHub, publishes nothing | S0 | 2026-11-03 | Pass: the .vsix and the Nexus zip as the run's artifact (run 41738195720) |
| `listSaves` on the dev PC's save folder | By script, read only | S0 | 2026-11-03 | 970 saves in 137 ms, each with its metadata; 23 empty save folders left out |
| [S1 on the dev PC's saves, outside VS Code](#s1-on-the-dev-pcs-saves-outside-vs-code) | By script, read only | S1 | 2026-11-03 | Pass |
| [S1 Find hand test](#s1-find) | By hand, installed .vsix | S1 | 2026-11-03 | Pass, all 14 steps (REDsave 0.0.4) |
| [Search help examples](#search-help-examples-005) | By hand | S1 | 2026-11-03 | Pass |
| [S2a on a scratch copy, outside VS Code](#s2a-on-a-scratch-copy-outside-vs-code) | By script, on a copy | S2a | 2026-11-03 | Pass, 11 checks |
| [S2b on a scratch copy, outside VS Code](#s2b-on-a-scratch-copy-outside-vs-code) | By script, on a copy | S2b | 2026-11-03 | Pass, 13 checks |
| [S3b Titles](#s3b-titles) | By hand, in the game | S3b | 2026-11-04 | Pass, all 7 steps |
| [S3a Title spike](#s3a-title-spike) | By hand, in the game | S3a | 2026-11-03 | Pass: copy A's plain-text title shows in Load Game; the original and both copies load and play |
| [Run Game (0.0.10)](#run-game-0010) | By hand, with the game | S2b | 2026-11-03 | Pass, 3 steps |
| [S2b Swap hand test](#s2b-swap) | By hand; part B with the game | S2b | 2026-11-03 | Pass: part A (steps 0 to 7) and part B (Steam Cloud quiet, a renumbered save loads) |
| [S2a Library and Move hand test](#s2a-library-and-move) | By hand | S2a | 2026-11-03 | Pass on 0.0.7 and 0.0.8 (0.0.6 stopped at step 5; an undo into a removed loadout, found in the second run, fixed in 0.0.8) |

## Waiting for a hand test

- [Connect an Assistant: the apps' settings files](#connect-an-assistant-the-apps-settings-files-032) (REDsave 0.3.2; the dashboard's RS10: it writes the owner's real settings files).

The release gate: no release until every hand test of the changes since the last release has passed.

## Automated

### Type check, build and unit tests

```powershell
npm run typecheck
npm run build
npm test
```

| Test file | Checks |
|---|---|
| `test/saves.test.ts` | Save folder kinds, the newest metadata file, the default save folder, listing a folder (sorted, other files and empty save folders left out, a missing folder as none) |
| `test/metadata.test.ts` | The timestamp (time, then day.month.year), the quest id, every field of a record, missing fields left unknown, a broken metadata file |
| `test/search.test.ts` | Parsing the box, words (any case and accents), chips (one key any value, two keys both, minus), playthrough numbers, ranges, dates, quests, facts, chip counts, sort, titles without names, game versions newest first, turning chips on and off |
| `test/index.test.ts` | The index's cache: each save read once, read again when changed, dropped when removed |
| `test/swap.test.ts` | Empty save folders as free names, a swap without renaming the names that leave and its undo (the game's own files left alone, the loadout in the game set and put back), a swap that stops partway (the loadout in the game unchanged), a swap cut short finished at the next start |
| `test/titles.test.ts` | A title in `trackedQuest` and the game's own in `userName` with one backup and the file's time kept, a second title keeping the game's own, a reset giving back the game's file byte for byte, a foreign `userName` left alone, `titleProblem`, REDsave showing and finding titles and quests' own names, `titled:` |
| `test/setfield.test.ts` | One metadata field changed with every other byte kept (LF, no final newline, `60.0`, escaped quotes), a plain-text title shown by REDsave. (The spike's copies were tested in `test/titlespike.test.ts` until the spike's commands came out for S4) |
| `test/old.test.ts` | Clear Old Saves' choice (the newest of each playthrough kept, oldest moved first, point of no return, end game and unreadable saves kept, saves with no playthrough as one, keep at least 1), two Library objects on one folder keeping each other's changes, `named`, the move lock (nested in one process, refused while another live process holds it, a stale one taken over, given back after a move) |
| `test/move.test.ts` | The library (make, rename, notes, remove only when empty), nested folders kept apart, the next free number, plans (saves already there, taken names), a move by rename (every file, the files' times, the journal on disk), a move by copy (checked, times kept, the source removed after), no move while the game runs (but between loadouts), none when a save has gone, never overwriting, a move cut short finished, undo (old names first, new numbers for names taken since, no undo of an undo) |

The tests use made-up metadata (`test/fixture.ts`), never a player's saves.

### S1 on the dev PC's saves, outside VS Code

Run on 2026-11-03 with a scratch script that bundles `src/index.ts`, `src/names.ts`, `src/game.ts` and `src/search.ts`, against the real save folder (read only; the index and names went to a scratch folder). Then the Saves page's script and styles in headless Chrome with a stand-in for VS Code, fed that index.

| What | Result |
|---|---|
| First scan | 970 saves read in 384 ms |
| Scan from the cache | 0 read, 196 ms |
| Game folder | Found through Steam: `E:\SteamLibrary\steamapps\common\Cyberpunk 2077` |
| Names | REDbridge 0.11.0 from EDGEdeck: 126 LocKeys in 4.5 s, 2 with no text |
| Searches | `little china` 243, `gender:male` 118, `playthrough:1` 828, `kind:quick` 10, `fact:q112_takemura_dead=0` 821, `lifepath:nomad` 2; 3 to 53 ms each |
| The page | Draws the chips with counts, the list with pictures and names, grouping by playthrough and the details. Found and fixed: game versions sorted 2.5 below 2.11 |

### S2a on a scratch copy, outside VS Code

Run on 2026-11-03 with a scratch script bundling `src/library.ts`, `src/move.ts`, `src/index.ts` and `src/search.ts`, on a copy of the 60 test saves in a scratch folder (never the real save folder, nor the owner's test folder):

| Check | Result |
|---|---|
| `where:game gender:male` (13 saves), all moved to a new loadout | By rename, 28 ms; found by the index in the loadout with their records whole, none left in the game |
| 5 saves to a library on E: | Copied, each `sav.dat` checked by size, 46 ms; their sources gone; undo copied them back |
| A move cut short (journal "running" with 3 saves left) | Finished at the next start |
| Every save accounted for | 60 of 60 |

### S2b on a scratch copy, outside VS Code

Run on 2026-11-03 on a copy of the 60 test saves in a scratch folder, with `user.gls`, `steam_autocloud.vdf` and three empty save folders added as the real folder has them:

| Check | Result |
|---|---|
| Swap in a loadout of 20 with no loadout in the game | 60 moved in 97 ms (40 out to "Saved on", 20 in), none renamed; the game's own files stayed |
| A save made while that loadout is in | Stays with it: the next swap took 21 out |
| Swap the other loadout back in, then undo | 61 moved in 94 ms; the undo put everything back, set the loadout in the game back, renamed nothing |
| Every save accounted for | 61 of 61 |

### S5 through the MCP server, on a scratch copy

Run on 2026-12-04 with REDsave 0.2.0's `dist/mcp.js`: the MCP SDK's own client (`StdioClientTransport`) starts the server over stdio on a scratch copy of the 14 saves in `REDsave-test\saves`, with a scratch library and store (the session's scratchpad `s5/e2e.cjs`). **Pass, 29 checks.**

| Check | Result |
|---|---|
| The tools | Seven; `save_move`, `save_swap`, `save_clear_old` and `save_undo` with the ask flag, the three reads read only with none; the server's instructions |
| `save_search` | No words: all 14, newest first, each with dir, place and date; `kind:manual` 13; `-kind:manual` 1 |
| `save_loadouts`, `save_old` | An empty library; `save_old` with keep 3: 10 of 14 would move, 2 playthroughs, and nothing moved |
| Refusals | A loadout that is not there, an unknown save, `to` with `new_loadout`; a move while another process holds the lock ("REDsave is moving saves already (in VS Code)"); a library inside the save folder |
| `save_move` | To a new loadout, one save named by path and by name moves once; `save_loadouts` sees it and the undo; `save_undo` puts it back, and is not undone itself |
| `save_clear_old` | Moved the 10 `save_old` named into Old saves; then nothing left to clear; `where:oldsaves` finds them |
| `save_swap` | By name in any case, the game's saves to a new loadout Current; swapping in the loadout in the game says so; the undo puts everything back |
| Every save accounted for | Yes |

## Hand tests

Each hand test lists numbered steps. Saves are the player's own work: until S2's swap rules are proven, a hand test that moves or writes saves runs on a copy of the save folder (`redsave.savesPath` pointed at it), never on the game's own. S1 only reads.

### S1 Find

REDsave 0.0.4. In VS Code, with this repo open: `npm install` once, then **F5** (Run REDsave). The steps run in the window that opens (the Extension Development Host). The numbers below are the dev PC's on 2026-11-03; another PC shows its own.

1. Open **REDsave** in the activity bar (the bracket icon with three lines). The **Saves** view shows **Open the Saves page** with 970 saves, the kinds with their counts (Manual saves 950, Quick saves 10, Autosaves 9, Point of no return 1) and **Playthroughs**. Open Playthroughs: five, numbered by their first save, such as "1: Corpo, female V" with 828.
2. Click **Open the Saves page**. A Saves tab opens with every save, newest first, each with its picture, title, main quest and place, lifepath, V, level, Street Cred, kind, date and play time. Within about 5 seconds the bottom line says **Names from your game, through REDbridge 0.11.0** and the titles are quest names such as **Clampdown**, not ids such as "mq062 clampdown".
3. Type `little china` in the box. The count above the list says **243 of 970 saves**, and every save shown is in Little China. Press **Esc** in the box: it clears and all 970 come back.
4. Under **V's body**, click **Male**. The box now says `gender:male`, the list shows 118 saves, and the other chips' counts change to what is left (Lifepath: Corpo 118, the others 0 and greyed). Click **Male** again: it goes off.
5. Click **Search help**. The help lists the filters. Type `level:>50 date:2026-11`: only saves from November 2026 above level 50 show. Clear the box.
6. Tick **By playthrough**. The list is grouped under headers such as "Playthrough 1: Corpo, female V, 828 of 828 saves, 2025-... to 2026-11-03". Untick it.
7. Choose **Highest level** in the sort box: the highest level comes first. Choose **Newest first** again.
8. Click a save. The right side shows its picture and every field (quest, main quest, place, saved, kind, lifepath, V, level, attributes, difficulty, play time, playthrough, game, point of no return, size). Open **Quest facts** and click one, such as `q112_takemura_dead=0`: the box gets `fact:q112_takemura_dead=0` and the list shows only saves with that fact.
9. Clear the box. Ctrl+click two more saves, then Shift+click a fourth one further down: the line above the list says how many are selected, and they are lit in yellow. Press **Select all**: every save shown is selected. Press **Show in folder**: Explorer opens the game's save folder. Press **Clear selection**.
10. Click one save, then its **Show in folder** in the details: Explorer opens with that save's folder selected.
11. In the side bar, open **Playthroughs** and click **2**: the page's box says `playthrough:2` and shows that playthrough's 118 saves. Click **Autosaves**: the box says `kind:auto`.
12. Close the Saves tab and the Development Host window, then press F5 again and open the page: it opens at once (the saves come from REDsave's index, not read again), and the names show at once.
13. Optional, with the game: start it, load a save and make a manual save, while the Saves page is open in VS Code. Within a few seconds the new save is first in the list with its picture. Quit the game.
14. In the Development Host's settings, set **REDsave: Saves Path** to a folder with no saves (an empty new folder). The side bar shows "The game's save folder was not found", and the page says there are no saves. Clear the setting: the saves come back.

After the test, tell Claude which steps passed, and what looked wrong or slow.

**Result, 2026-11-03:** all 14 steps passed, on REDsave 0.0.4 installed from its .vsix. The owner's suggestion: make the help's examples clickable, so a click fills the box and searches (built in 0.0.5, below).

### Search help examples (0.0.5)

REDsave 0.0.5, installed from `redsave-0.0.5.vsix` over 0.0.4.

1. Open the Saves page and click **Search help**. The examples are in yellow; hovering one underlines it and outlines it.
2. Click `level:>40`. The box says `level:>40` and the list shows only saves above level 40 (828 of 970 on the dev PC on 2026-11-03).
3. Click `ref:>10`, then `-kind:auto`. Each one replaces what was in the box and searches with it.
4. Click `lifepath:corpo lifepath:nomad` in the last line: the box says both, and the list shows Corpo and Nomad saves. Click **Hide help**.

Checked in headless Chrome on 2026-11-03: clicking `level:>40` filled the box and gave 828 of 970.

### S2a Library and Move

REDsave 0.0.6, on the **test copy** only: 60 of your saves (1 point of no return, 5 quick saves, 5 autosaves, 49 manual saves, from three playthroughs) that Claude copied into `C:\Users\VYRAL\Saved Games\REDsave-test\saves` on 2026-11-03. Your real save folder is not touched.

Before step 1: install `redsave-0.0.6.vsix` over 0.0.5, then in VS Code's settings set **REDsave: Saves Path** to `C:\Users\VYRAL\Saved Games\REDsave-test\saves` and **REDsave: Library Path** to `C:\Users\VYRAL\Saved Games\REDsave-test\library`.

1. Open REDsave in the activity bar. **Open the Saves page** says 60 saves. **In the game** says "60 · not in a loadout yet"; open it: Manual saves 49, Quick saves 5, Autosaves 5, Point of no return 1, and Playthroughs (3). **Loadouts** says "none yet: + makes one".
2. Click the **+** on **Loadouts** and type `Corpo male V`. It appears under Loadouts with 0, and its tab opens: "No saves in this loadout yet". Right-click it, **Open Its Folder**: an empty folder in `REDsave-test\library\loadouts`.
3. In its tab, click **Add saves...**. The tab says "Add saves to Corpo male V" and lists the 60 saves. Click **Male** under V's body (13), then **Select all**. The button says **Add 13 to Corpo male V**: click it. A question asks "Move 13 saves to Corpo male V?", with "13 from the game's folder" below it: press **Move**.
4. A notice says "Moved 13 saves to Corpo male V". The tab shows its 13 saves, with "13 saves" and their size at the top. In the side bar, Corpo male V says 13 and In the game 47. The loadout's folder in Explorer now has 13 `ManualSave-...` folders, and the test saves folder 13 fewer.
5. Open the **Saves page**. A **Where** chip row shows In the game 47 and Corpo male V 13, and each save says where it is, in cyan. Type `where:game lifepath:streetkid` (12 saves), press **Select all**, then **Move to loadout...**, choose **New loadout...** and name it `Street Kid run`. Press **Move**. Street Kid run appears in the side bar with 12.
6. Right-click **Loadouts** and choose **Undo the Last Move**. The question says "Undo: Move 12 saves to Street Kid run?": press **Undo**. The 12 are back in the game (In the game 47, Street Kid run 0). Undo the Last Move again: "There is no move to undo."
7. Click **Corpo male V**. In its tab, select two saves, click **Move to...** and choose **In the game**, then **Move**. Corpo male V has 11.
8. Right-click Corpo male V: **Rename...** to `Male V tests`, then **Notes...** with `testing the jacket`. The tab's header shows both, and the side bar's tooltip shows the notes.
9. Right-click **Street Kid run** (empty), **Remove...**, **Remove**: it goes, and so does its folder. Right-click **Male V tests**, **Remove...**: it says it has 11 saves and offers **Move all to...**. Choose In the game, then **Move**. Remove it again: now it goes. In the game has 60 again.
10. Optional, with the game (it needs about 12 to 16 GB of RAM): make a loadout `Game check` and move one save into it. Start Cyberpunk 2077 and leave it at the main menu. In the Saves page, try **Move to loadout...** on a save in the game: REDsave says the game is running and moves nothing. In Game check's tab, move its save to another loadout: that works with the game running. Quit the game, then move the save back into the game.
11. Clear both settings. REDsave shows your real saves again, and Loadouts is empty (the real library has none yet). The test folder `REDsave-test` stays; delete it by hand when we are done with S2.

After the test, tell Claude which steps passed, and anything that looked wrong, slow or unclear.

**First run, 2026-11-03, REDsave 0.0.6:** steps 1 to 4 passed. At step 5, **Move to loadout...** only said "REDsave is moving saves already": REDsave stayed busy until step 4's notice (with its Undo and Open buttons) was closed. REDsave 0.0.7 ends the busy state as soon as the saves have moved, and a notice's **Undo** undoes only its own move (if a newer move came after, it says so instead of undoing the newer one). The retest goes on from step 5 on 0.0.7, with the library as step 4 left it.

**Second run, 2026-11-03, REDsave 0.0.7:** every step worked as written, and the Search help examples (0.0.5) passed too. The owner found one problem: after moving all of a new loadout's saves into the game, removing the empty loadout and choosing **Undo the Last Move**, the undo put the saves back into the removed loadout's folder, and REDsave did not list that loadout again, so the saves showed nowhere. Claude read the library afterwards: the moves had run on the **real** save folder and the default library (`Saved Games\REDsave`), not the test folders, so the two path settings were not in effect during the run. Nothing was lost: the real save folder had 75 fewer save folders (918 entries, 993 before), all 75 in the library: 53 in the loadout Corpo Male V Saves, 22 in the removed loadout's folder `loadouts\street-kid-41c496`.

REDsave 0.0.8 fixes it: a removed loadout's name is remembered, and any folder in `loadouts\` that holds saves but is not in the list is listed again (at start, after a library change and after every move), with its old name or one made from its folder's name, and a notice saying so. The test's 22 saves come back as **Street Kid**.

Check for 0.0.8, on the library as the second run left it:

1. Install `redsave-0.0.8.vsix` over 0.0.7. A notice says REDsave found Street Kid (22 saves) again, and **Street Kid** is under Loadouts with 22, its notes saying it was listed again.
2. Open **Street Kid** and **Corpo Male V Saves**: 22 and 53 saves.
3. To put your real saves back where they were: in each of the two loadouts' tabs, press **Select all**, then **Move to...** > **In the game** > **Move** (with the game closed). In the game has every save again, and REDsave's library is empty. Then remove the two empty loadouts.

**Result, 2026-11-03, REDsave 0.0.8:** steps 1 and 2 passed: Street Kid came back with its 22 saves. Step 3 was skipped by choice: the owner keeps both loadouts (Street Kid, 22 saves; Corpo Male V Saves, 53) with their real saves in REDsave's library for now. **S2a is done.**

### S2b Swap

REDsave 0.0.9. Install `redsave-0.0.9.vsix` over 0.0.8. Part A runs on the test copy; part B uses the game and one throwaway save in your real save folder.

**Part A: swaps, on the test copy.** In VS Code's settings (Ctrl+,, the **User** tab: a value under Workspace applies only while that folder is open) set **REDsave: Saves Path** to `C:\Users\VYRAL\Saved Games\REDsave-test\saves` and **REDsave: Library Path** to `C:\Users\VYRAL\Saved Games\REDsave-test\library`.

0. Check the settings took: open the **Saves page**; its bottom line must start with `C:\Users\VYRAL\Saved Games\REDsave-test\saves` and say 60 saves, and **Loadouts** in the side bar must say "none yet" (your real library has Street Kid and Corpo Male V Saves: seeing them means the Library Path is not in effect). If either is wrong, stop and tell Claude.
1. Make a loadout `Dogtown run`, and with **Add saves...** add the 13 `gender:male` saves to it.
2. Right-click **Dogtown run**, **Swap In**. REDsave asks a name for the 47 saves in the game, with `Saved on 2026-11-03` filled in: press Enter. The question says "Swap in Dogtown run?", that the 47 saves in the game go to Saved on 2026-11-03, and that Dogtown run's 13 saves come into the game's folder. Press **Swap in**. A notice says "Swapped in Dogtown run: 13 saves in the game, 47 moved to Saved on 2026-11-03."
3. In the side bar: **In the game** says "13 · Dogtown run"; Dogtown run says "13 · in the game" with a filled dot; Saved on 2026-11-03 says 47. Dogtown run's tab shows its 13 saves and **In the game** in its header, with no Swap in button.
4. Open **Saved on 2026-11-03** and press **Swap in** in its tab's header. The question says the 13 saves in the game go to Dogtown run and its 47 come in: **Swap in**. In the game says "47 · Saved on 2026-11-03".
5. Right-click **Loadouts**, **Undo the Last Move**: "Undo: Swap in Saved on 2026-11-03?", **Undo**. In the game says "13 · Dogtown run" again, and Saved on 2026-11-03 has 47.
6. On the **Saves page**, select one save in Saved on 2026-11-03 and press **Move to loadout...**: the list shows **In the game** with "Dogtown run" in its description, and Dogtown run is not listed a second time. Choose In the game, **Move**: Dogtown run (in the game) has 14.
7. Empty both settings: in Settings (Ctrl+,), search `redsave` and delete the text in **REDsave: Saves Path** and **REDsave: Library Path**, leaving both boxes empty, so REDsave goes back to your real save folder and `Saved Games\REDsave`. The bottom line of the Saves page shows your real save folder again, and Loadouts shows Street Kid and Corpo Male V Saves.

**Part B: Steam Cloud and a renumbered save, with the game and your real save folder.** It needs about 12 to 16 GB of RAM. Your two loadouts (Street Kid, Corpo Male V Saves) hold 75 real saves outside the game's folder: Steam Cloud may drop its cloud copies of them when the game starts (part B finds out what it does). To avoid that, move them back into the game first with **Move all to...**; otherwise leave them.

8. Start the game through Steam, load any save, make a new manual save (the throwaway), and quit. In Steam's library, wait until the game's cloud status is up to date.
9. In REDsave, **Refresh**. The throwaway is the newest save on the Saves page: note its folder name (its details, Kind: ManualSave-N). Select it, **Move to loadout...**, **New loadout...** `Steam test`, **Move**. Before it moves, REDsave says once that Steam Cloud syncs the game's folder: press **Continue**.
10. Start the game through Steam again. Note anything Steam shows (a cloud conflict, a sync message) and whether the game's **Load Game** lists the throwaway. Make one more manual save, then quit.
11. In REDsave, **Refresh**. Note: is the throwaway back in the game's folder (Steam put it back), or only in Steam test? Is the new save's folder name the same as the throwaway's?
12. Move the throwaway from Steam test back **In the game**. If its name is taken now (step 11), the question says it gets a new folder number. Start the game, and **load the throwaway** from Load Game: note whether it loads, and its title in the list. Quit.

After the test, tell Claude which steps passed, and what you noted in steps 10 to 12.

**Part A, 2026-11-03, REDsave 0.0.9:** steps 0 to 7 passed on the test copy.

**Part B, 2026-11-03, REDsave 0.0.9, the real save folder:** passed. The owner moved the throwaway save (`ManualSave-1554`, 20:45) into a new loadout, Steam test, started the game through Steam, made a new save and quit, then moved the throwaway back into the game. Steam never showed a sync error or a conflict, at any step. The new save had taken the throwaway's number (`ManualSave-1554`, 20:49), so REDsave gave the throwaway `ManualSave-1555`; its metadata still says `"name": "ManualSave-1554"`, and it showed in Load Game before the new save and loaded fine. Read by Claude from REDsave's journal and the two saves' metadata afterwards (read only).

| Question | Answer |
|---|---|
| Does Steam Cloud complain when saves leave the game's folder and come back? | No: no sync error or conflict, through two game starts |
| Does a save load from a folder renumbered by REDsave? | Yes, with its metadata's `name` left as it was: the folder's number need not match it |

### Run Game (0.0.10)

Asked for by the owner on 2026-11-03: a play button at the top of REDsave's side bar that starts the game, like EDGEdeck's. Install `redsave-0.0.10.vsix` over 0.0.9 (after S2b's part B, or during it: it changes nothing else).

1. The REDsave view's title bar shows a play icon first, with the tooltip **Run Game**.
2. With the game closed, press it. With EDGEdeck installed, it runs EDGEdeck's Run game: any pending mod changes deploy first, then Steam starts the game. (Without EDGEdeck, Steam starts it with `-modded`.)
3. With the game running, press it again: "Cyberpunk 2077 is already running." Quit the game.

**Result, 2026-11-03:** all 3 steps passed.

### S3a Title spike

REDsave 0.0.11, in the game, on your real save folder (both path settings empty). The spike adds two new saves, copies of one you pick, and changes nothing else; afterwards they go into a loadout.

1. Install `redsave-0.0.11.vsix` over 0.0.10. With the game closed, press **Ctrl+Shift+P** and run **REDsave: Title Spike: Make Test Copies**. Pick a save you know (the newest is first), and press **Make the copies**. A notice names copy A and copy B (two new `ManualSave-` folders).
2. On the Saves page the copies are beside the original, with the same picture, date and time. Copy A's title in REDsave is "<its quest>: REDsave test A"; copy B's is the original's.
3. Start the game (**Run Game**) and open **Load Game**. Find the original and the two copies (the same picture, date and time). Note what title copy A shows, what copy B shows, and whether either is missing or marked as damaged.
4. Load **copy A**: note whether it loads and plays. Go back to the main menu and load **copy B**: the same. Quit the game.
5. In VS Code, run **REDsave: Title Spike: Put the Test Copies Away** and press **Move**: the two copies go into a loadout, Title spike. Remove it later, or keep it.

After the run, tell Claude what copies A and B showed in Load Game, and whether they loaded.

**Result, 2026-11-03, REDsave 0.0.11:** copy A's new title ("<quest>: REDsave test A") showed in the game's Load Game. The original and both copies loaded and played fine. So the game takes the list from `metadata.9.json`, shows a plain-text `trackedQuest` as written, and loads a save whose metadata was changed; `userName` (copy B) shows nowhere and does no harm.

### S3b Titles

REDsave 0.0.12, on your real save folder (both path settings empty), with the game closed except in step 5.

1. Install `redsave-0.0.12.vsix` over 0.0.11. On the Saves page, click a save you know and press **Set title...** in its details. The box starts with its quest's name and ": " (such as "Clampdown: "), with the cursor at the end. Type `Takemura alive` and press Enter. A notice says "Titled 1 save", and the save's title in the list is "Clampdown: Takemura alive". Its details show **Your title** above **Quest: Clampdown**.
2. Type `takemura` in the search box: the titled save shows. Click the **Titled** chip under Your title (or type `titled:yes`): only it shows. Clear the search.
3. Select three other saves (Ctrl+click), press **Add to titles...**, type `Corpo run` and press Enter. Each one's title is now "<its quest>: Corpo run".
4. Click the first save again, **Set title...**: the box starts with its title, "Clampdown: Takemura alive". Change it to `Clampdown: before the heist` and press Enter.
5. Start the game (**Run Game**), open **Load Game**: the four saves show their new titles. Load one of them: it loads and plays. Quit the game.
6. Back in REDsave, select the three "Corpo run" saves and press **Reset titles**, then **Reset**: they show their quest names again. In the first save's details, press **Reset title**: it is "Clampdown" again, and the **Reset title** button is gone.
7. While the game runs (start it, stay at the main menu), try **Set title...**: REDsave says the game is running and changes nothing. Quit the game.

After the test, tell Claude which steps passed, and anything that looked wrong or unclear.

**Result, 2026-11-04, REDsave 0.0.12:** all 7 steps passed as written: titles set, added to several saves and changed show in REDsave and in the game's Load Game, a titled save loads and plays, resets give the game's titles back, and nothing changes while the game runs.

### S5 Assistants and old saves

REDsave 0.2.0. Install `redsave-0.2.0.vsix` over 0.1.1 (Extensions view, **...**, **Install from VSIX...**). It runs on the test copy: in VS Code's settings (Ctrl+,, the **User** tab) set **REDsave: Saves Path** to `C:\Users\VYRAL\Saved Games\REDsave-test\saves` and **REDsave: Library Path** to `C:\Users\VYRAL\Saved Games\REDsave-test\library`. Part B needs Claude Code in a terminal. The game stays closed.

**Part A: Clear Old Saves, in VS Code.**

0. Check the settings took: open the **Saves page**; its bottom line must start with `C:\Users\VYRAL\Saved Games\REDsave-test\saves`. In the side bar, **In the game** says "14 · Dogtown run", and **Loadouts** lists Dogtown run (in the game) and Saved on 2026-11-04 (46). Seeing Street Kid or Corpo Male V Saves means the Library Path is not in effect: stop and tell Claude.
1. In the Saves view's **...** menu, **Clear Old Saves...**. The box asks how many of each playthrough's newest saves stay, with 10 filled in: type `3`, Enter.
2. The question says "Move 10 old saves out of the game?": 10 of 14 move to Old saves, saved from one date to another, and up to the newest 3 of each of 2 playthroughs stay (one of them has a single save in the game, so 4 stay in all). Press **Move**. A notice says "Moved 10 saves to Old saves." In the side bar, In the game says 4, and **Old saves** is under Loadouts with 10.
3. **...** menu, **Clear Old Saves...** again with `3`: a notice says there is nothing to clear.
4. Right-click **Loadouts**, **Undo the Last Move**, **Undo**. In the game says 14 again, and Old saves 0.

**Part B: an assistant, in Claude Code.**

5. In the Saves view's **...** menu, **Connect an Assistant (MCP)...**, then **Copy the Claude Code command**. Paste it in a PowerShell terminal and press Enter: "Added stdio MCP server redsave". Check that the command holds `REDsave-test`: it names the test folders.
6. In the same terminal, start `claude` and type `/mcp`: **redsave** is connected, with 7 tools. Press Esc.
7. Ask: "List my five newest saves, with their levels." Claude Code answers without asking you first (`save_search`).
8. Ask: "How many saves would Clear old saves move if I keep 3 per playthrough?" It answers without asking: 10 of 14 (`save_old`).
9. Ask: "Clear them." Claude Code asks you first (`save_clear_old`): allow it. It says 10 saves moved. Within a few seconds, with no Refresh, VS Code's side bar shows In the game 4 and Old saves 10.
10. Ask: "Undo that." It asks first (`save_undo`): allow it. VS Code shows In the game 14 again, by itself.
11. Ask: "Swap in Saved on 2026-11-04." It asks first (`save_swap`): allow it. VS Code shows In the game "46 · Saved on 2026-11-04", and Dogtown run 14. Then ask "Undo that" and allow it: Dogtown run is in the game again with 14.
12. Quit Claude Code (`/exit`), and in the terminal run `claude mcp remove redsave`, since that entry points at the test copy.
13. Empty both settings (Ctrl+,, search `redsave`, delete the text in **REDsave: Saves Path** and **REDsave: Library Path**). The Saves page's bottom line shows your real save folder again.

After the test, tell Claude which steps passed and anything that looked wrong.

**Result, 2026-12-15:** passed by the owner, all 14 steps (0 to 13), in the installed VS Code with REDsave 0.2.0. Checked after it: both REDsave settings empty again, no `redsave` entry left in Claude Code, and the test folder back at its 14 saves.

**Script run, night of 2026-12-04, by EDGEweb's session (not the owner's hand test):** REDsave 0.2.0 (fb39de8's .vsix) in a scratch VS Code profile, on a copy of the test folders on another drive (its journal's two paths pointed at the copy first, so an Undo could not reach the original). Steps 0 to 4 as expected in VS Code. Steps 5 to 12 through a script MCP client on `dist\mcp.js` with the extension's own arguments, not Claude Code, so Claude Code's questions were not seen: 7 tools, the three read-only ones marked so; steps 7 to 11 as expected, the side bar following each move by itself (after the swap, a few seconds late). Step 13 not run (it would read the owner's real folder). Seen: the question gave the oldest save's day as 12/9/2025 and the server 2025-12-10 (the server used UTC's day; fixed in be00279, the .vsix rebuilt as 0.2.0); "the newest 3 of each" read oddly with 4 left (one playthrough has a single save; now "up to the newest 3"). Rerun of steps 2 and 8 the same night on the rebuilt .vsix (be00279): both give the oldest day as 9 December 2025 ("12/9/2025" and "2025-12-09") and say "up to the newest 3"; `save_search`'s time is local (18:03, the Saves page's 6:03 PM), its JSON `saved` field stays UTC on purpose. Swap In's suggested name was not seen (it shows only when the game's saves belong to no loadout). The owner's hand test is still to run.

### Search and Filter in the Saves view (0.3.0)

Built on 2026-12-20, from the rule for every EDGE tool's side bar views; mended on 2026-12-21 after EDGEweb's script run, and to keep folders open across a filter or search (EDGEfx's finding, passed on by EDGEweb: the Saves view had the same fault, since its folders are built again under other ids while a filter is on and are not shown while a search is on; it now keeps their state from onDidExpandElement and onDidCollapseElement) (22 as expected, 4 not: the filter read only a save's title and folder name, the header's words had no room in REDsave's own side bar, the Search row kept its full count under a filter, and a restart dropped both) (the owner, 2026-12-20, through EDGEweb). The same build carries the buttons from EDGEfx (a7ddee7), so this test checks them too. Install `redsave-0.3.0.vsix` (Extensions view, **...**, **Install from VSIX...**). Reading only: no save is moved.

1. Open REDsave's side bar and open **In the game > Playthroughs**. Look: does the view's title bar show, from the left, a magnifier (Search...), a funnel (Filter...), Run Game and the Saves page's own button, and no Clear buttons yet?
2. Press the funnel and type the name of one of your loadouts (a word from it is enough). Only the rows holding that word stay, with their parents opened; a line above the rows says **Filter: "..."**, and a clear-all icon (Clear the Filter) appears beside the funnel.
3. Press the magnifier and type a district, such as `Watson`. A clear-all icon (Clear the Search) appears beside the magnifier, and below the **Open the Saves page** row the view now holds only a **Search: Watson** row with the saves found that the filter leaves, counted as "N of M saves"; the line above the rows names both. Point at a found save: its district, loadout, level and date show (a narrow side bar cuts them in the row itself).
4. Press the clear-all icon (Clear the Filter). The filter goes, the search's saves stay, now all of them.
5. Press the funnel again and type `zzzz`. The view says the filter hides every row; press Clear the Filter.
6. Press the magnifier and type `zzzz`. The view says no save matches the search; press the search's Clear (its clear-all icon). The view is as it was at step 1, with **Playthroughs** still open (VS Code forgets a folder's state once a filter or search hides it, so the view keeps it itself, as EDGEfx found and mended in efccda6).
7. Click a save under **Search:**. The Saves page opens with the same search. Run **Developer: Reload Window** (Ctrl+Shift+P): the Saves page's tab comes back with the same search. Then close VS Code and start it again: the search is still on, with its line above the rows; clear it.
8. Open the Saves page and point at its buttons, then click one. Look: is each button yellow when pointed at, with a short flash on the click?
9. In the Saves view's **...** menu, last, **Connect an Assistant (MCP)...**. A list of four: **Connect Claude Code**, **Copy the Claude Code command**, **Copy a JSON entry**, **Reveal the server file**. Pick **Reveal the server file**: Explorer shows `redsave-mcp.cjs` in `%LOCALAPPDATA%\REDsave\server`. (Connect Claude Code changes Claude Code's own settings: leave it for now.)

After the test, tell Claude which steps passed and anything that looked wrong.

**Result, 2026-12-21:** passed by the owner, all 9 steps (the dashboard's RS4), with two changes asked: the clear buttons' icons did not match the other EDGE tools' (the build had a crossed magnifier and a filled funnel; the owner wants REDcode's Game Assets clear icon, clear-all, for both), and the Saves page's tab opened from a save did not come back after a window reload. Both mended the same day (7c5fb11): the icons as REDcode's, and the Saves page and a loadout's tab restored by VS Code after a reload, with their search and scope. The steps above now name the new icons and the reload.

**Step 8's look, 2026-12-26:** the owner answered "Yes" (each button yellow when pointed at, with a short flash on the click), on EDGEweb's Overnight Results page. On a view with both a search and a filter on, the owner pointed to the one shared Clear button, as 0.3.1 built it.

### The filled funnel, and folds under a filter (0.3.2)

Two EDGE rules from the owner's answers of 2026-12-25 (through EDGEweb): the funnel is filled while a filter is on, in every tool; and a row folded by hand while a filter is on stays folded, also after the filter is cleared. Install `redsave-0.3.2.vsix` (Extensions view, **...**, **Install from VSIX...**), then run **Developer: Reload Window**. Reading only.

1. In the Saves view, press the funnel and type a word from one of your loadouts or playthroughs. While the filter is on, the funnel shows filled; point at it: its tooltip says **Filter...**.
2. Fold one of the rows the filter opened. Press the filled funnel and add a letter to the word, so the same row still matches. The row stays folded.
3. Press **Clear the Filter**. The funnel shows as an outline again, and the row you folded in step 2 is still folded.
4. Filter with the same word again: every row it keeps opens again.

After the test, tell Claude which steps passed and anything that looked wrong.

**Result, 2026-12-28:** passed by EDGEweb's script run (RS8), all 4 steps, twice (Loadouts with `dogtow` then `dogtown`, Playthroughs with `noma` then `nomad`), on EDGEkit 1.143.4 with made-up saves and a scratch library: the funnel filled with its tooltip **Filter...**, the folded row stayed folded with a letter more, the outline back after Clear with the row still folded, and the same word opening it again.

### The filled magnifier (0.3.2)

The EDGE rule of 2026-12-28 (the owner's word, through EDGEweb): a Search button is filled while a search is on, as the funnel is for a filter, with the same place and words; a second command, hidden from the command palette, carries the filled icon (EDGEweb's `edge-search-filled.ttf`, the icon `redsave-search-filled`). Built at 806f293. Reading only.

1. In the Saves view, press the magnifier and search for a word. While the search is on, the magnifier shows filled, with the same size, colour and tooltip **Search...**.
2. Press the filled magnifier: the search box opens with the last words.
3. Press **Clear the Search**: the magnifier shows as an outline again.
4. In the command palette, type `REDsave: Search`: **Search...** is listed once.

**Result, 2026-12-28:** passed by EDGEweb's run, two rounds, on 0.3.2 at 806f293 (pictures looked at): outline, filled while the search is on, outline after the Clear; the same size, colour and tooltip; a press opens the box with the last words; the palette lists Search... once. It stays first in the row, 26 px further left while Clear the Search shows. Seen on the way, not looked into: `Watson` found none of the made-up saves while `nomad` found two, likely only how the made-up saves were written.

### Connect an Assistant, one row per assistant (0.3.2)

Built on 2026-12-26 from EDGEfx's pattern (main 8b0103a, `src/connect.ts` copied as REDsave's own; the owner's yes the same day, through EDGEweb), and on 2026-12-27 from its final version (e7bebd5): five more assistants found by their settings folder (Claude Desktop, Gemini CLI, Cursor, Windsurf, OpenCode; the owner's yes of 2026-12-27), claude and codex found off the PATH, a development build leaving the assistants' server file alone, and the name said once. The unit tests (`test/connect.test.ts`, a scratch home and stand-in commands, 66 with the rest) cover finding each assistant, its state, the plugin and the twice-connected case, the remove lines on two lines, each app's entry written with a backup and every other entry kept, a file with comments and a file that cannot be written left alone, REDsave's folders bare in every line and entry, and the refusals. Install the 0.3.2 build (Extensions view, **...**, **Install from VSIX...**). These steps change no settings: none picks a Connect row.

1. In the Saves view's **...** menu, last, **Connect an Assistant (MCP)...**. Look: is there a **Connect** row for each assistant on this PC (on the dev PC: Claude Code, Codex, Claude Desktop, Gemini CLI, Cursor, Windsurf, OpenCode), the connected ones saying **connected** beside their name (Claude Code likely, from 0.3.0's test), and the others nothing? (Changed 2026-12-28: a row not connected shows no state, by the pattern's design; EDGEweb's run.)
2. Below them, a copy row for each: **Copy the Claude Code command** and **Copy the Codex command**, then **Copy the Claude Desktop entry** and the other apps' entries, then **Copy a JSON entry** and **Reveal the server file**, last.
3. Pick **Copy the Claude Code command** and paste it into a text editor, not a terminal: one line, `claude mcp add --scope user redsave -- ...`, naming the server file and REDsave's folders.
4. Pick **Copy the OpenCode entry** and paste it too: `"mcp"` holding `"redsave"`, with `"type": "local"` and a `"command"` list of Node, the server file and REDsave's folders.
5. Open the list again and press Esc: nothing changes.

After the test, tell Claude which steps passed and anything that looked wrong.

**Result, 2026-12-28:** steps 2 to 5 passed by EDGEweb's script run (RS9), on EDGEkit 1.143.4 with `REDSAVE_CONNECT_HOME` on a scratch home and no row picked: seven copy rows, then **Copy a JSON entry** and **Reveal the server file** last; the one-line `claude mcp add --scope user redsave -- "node" ...` with `--saves`, `--library` and `--store`; OpenCode's entry with `"type": "local"` and its command as a list; Esc changing nothing. Step 1 showed seven Connect rows, last in the **...** menu; its Look waits for the owner on EDGEweb's results page. Its words were changed after the run: a row not connected says nothing beside its name. **Step 1's Look passed on 2026-12-28** (the owner on EDGEweb's Overnight Results, asked "Is there a Connect row for each assistant on this PC, each with its state beside it?": "Yes"), so **RS9 passed**.

### Connect an Assistant: the apps' settings files (0.3.2)

The steps that write the real settings files, the owner's own (EDGEweb's pattern, point 13). Each Connect row for an app writes REDsave's entry into that app's settings file, after keeping a copy of the file beside it (`<file>.<date and time>.redsave-backup`), and changes nothing else in it. Install the same 0.3.2 build. Pick only the apps you want REDsave in; a backup lets you put a file back as it was.

1. In the Saves view's **...** menu, **Connect an Assistant (MCP)...**, pick **Connect Claude Desktop**. A message says REDsave is connected, names the file (`%APPDATA%\Claude\claude_desktop_config.json`) and the backup beside it. The name REDsave shows once.
2. Quit Claude Desktop from its icon by the clock, start it again, and ask it to find your newest save in Dogtown: it answers from REDsave.
3. The same for any of **Gemini CLI**, **Cursor**, **Windsurf** and **OpenCode** you use: each message names its file and backup, and says how that app takes the new entry.
4. Open one of those files. Look: is REDsave's entry there, with every entry that was there before still in it?
5. **Connect an Assistant (MCP)...** again: those rows now say connected. If an app's file has comments in it (OpenCode's `.jsonc` may), its row instead said REDsave left it as it is, with **Copy the Entry**, and wrote nothing: note it.

To take an app's entry out again: close the app, delete the file, and rename the backup to the file's name (or remove the `redsave` entry by hand).

### One Clear button (0.3.1)

The EDGE rule for side bar views, the owner's word of 2026-12-23 through EDGEweb: a view shows one Clear button at a time; with a filter and a search both on, it clears the filter first, then the search (EDGEhack 9bab916 is the model). Install `redsave-0.3.1.vsix` (Extensions view, **...**, **Install from VSIX...**), then run **Developer: Reload Window**. Reading only.

1. In the Saves view, press the magnifier and type `Watson`. One clear-all button (Clear the Search) shows after the funnel.
2. Press the funnel and type a word from one of your loadouts. Still one clear-all button, now Clear the Filter (point at it: its tooltip says so).
3. Press it. The filter goes and the search stays; the button is now Clear the Search. Press it again: the view is as it was before step 1.

After the test, tell Claude which steps passed and anything that looked wrong.

**Result, 2026-12-23:** passed by the owner, all 3 steps ("RS7 all passes"), told to EDGEhack's session.

### The clear icons, and a tab after a reload (0.3.0)

The two changes asked at the test above (2026-12-21). Install the rebuilt `redsave-0.3.0.vsix` (Extensions view, **...**, **Install from VSIX...**; reload when asked). Reading only.

1. In the Saves view, press the funnel and type a word, then the magnifier and type `Watson`. Look: are both clear buttons that appear (Clear the Search and Clear the Filter) the same icon as REDcode's Game Assets view's Clear the Filter (three lines with an x)? Clear both.
2. Open the Saves page (its button in the view's title bar), type a word into its search, then click one of your loadouts in the view to open its own tab, if you have one. Run **Developer: Reload Window** (Ctrl+Shift+P). Both tabs come back after the reload, the Saves page with its search.

After the test, tell Claude which steps passed and anything that looked wrong.

**Result, 2026-12-21:** passed by the owner, both steps (the dashboard's RS5), on the build with dce6126: both clear buttons show REDcode's clear icon, and the tabs come back after a window reload. A first install of the rebuilt .vsix looked unchanged: it has the same version number, so VS Code does not ask to reload and keeps running the old copy until **Developer: Reload Window**.
