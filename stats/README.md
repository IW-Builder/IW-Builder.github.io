# World stats page

Dre's IW World Stats, at [iw-builder.github.io/stats/](https://iw-builder.github.io/stats/), turns the CSV export from a world's **World Stats** page in Infinite Worlds into charts. Load one file or several (one per world) to compare worlds. The page runs entirely in your browser: files are never uploaded. No build step and no libraries; `index.html` is the whole tool.

What it shows:

- **At a glance:** turns, games, players, credits per turn (weighted by turns across worlds) and a side-by-side table with an **All worlds** column (sums; per-player, per-game and credit figures recomputed from the totals; shares of the summed players or Started; longest game and top models across all worlds). Columns keep a fixed width and the table scrolls sideways when many worlds are loaded. The table includes the share of players still playing at turns 5, 10, 21, 51 and 100. Worlds with `Stats:` markers also get games reaching Day 1, 3 and 7 (share of Started), the longest game in story time (the furthest `Reached Day`, else `Reached Hour`, marker any game hit) and the top three models by turns.
- **Hot and trending:** each world's turns in the last 7 days and the 7 before (both end the day before the export, which is only partly played), a trend (New under two weeks old, Back after a week with no turns, Rising at 25% more turns, Falling at 20% fewer, else Steady, Quiet with none), players on an average day and the busiest day, turns in the last 28 days, and a **Hot** tag on the most played world. A chart draws each world's 7-day turn total day by day. Worlds whose exports end on different days are flagged, since each is measured to its own export.
- **New players and games** come from loading more than one export of the same world: IW gives players, games and sources only as running totals, so the change between two exports is what happened in between. The table uses the newest export at least 7 days older (else the oldest), and each world section lists every export loaded, newest first: totals at each export (days since the first day of play, players, games, turns) and what was new since the one before (days, players, games, turns, players by source). With three or more exports a chart plots the new players and games (left scale) and new turns (right scale) at each export date.
- **Turns played each day**, **How far they get** (as a share of each world's players) and **Where players found it**, one colour per world.
- **Per world** (each section collapses from its heading; the heading shows the export date and the last day anyone played, from the newest day with turns or version "Last played" date in the file): who they play as, versions, keyword instruction blocks, how games ended and every trigger (games it fired in and times fired), with zero-fire triggers listed separately.
- **Stats markers:** worlds built with the IW-Builder house kit carry hidden one-shot triggers named `Stats: …`. The page groups them: `Stats: Started` (the denominator), each setting (`Stats: <setting> = <option>`) with a check that the options add up to Started, `Reached …` milestones and `Turn …` as funnels, and `Model …` with games and turns.

How to read it:

- `Stats: Started` counts games on versions that carry the markers. IW's Games figure also counts older versions and saved copies, so marker shares use Started.
- A setting whose options don't add up to Started is flagged. More than Started means a multi-select, several slots counted together, or a mid-game switch; fewer means some games never reached the choice.
- A trigger or marker at 0 has usually not been reached yet. Check it against "How far they get" before calling it a bug.
- IW counts triggers by ID, so a trigger rebuilt with a new ID shows up twice. The page adds duplicate `Stats:` markers together.
- IW hides counts under 5 players; they show as a faint bar labelled "under 5". In "Where players found it", a source a world has no row for shows a faint stub labelled "Not listed".
- A world with no `Stats:` rows at all usually has no published version with markers yet: IW lists a trigger once a published version has it.
- The Theme button switches between your system setting, light and dark.
- Load several exports of the same world to see what changed between them; the newest is the one shown everywhere else. The date in the file name (`<World> stats YYYY-MM-DD.csv`, or the same with underscores for spaces) decides, and a second file with the same date replaces the first.
- IW counts players per day. A week's players can't be added up from those (one person on 3 days counts 3 times), and the export has no weekly count, so the page shows the average and busiest day instead. Past days don't change between exports: an older export adds only its running totals.

Until you load a file, the page shows example data: three made-up worlds with invented numbers, in [examples/](examples/). One has live `Stats:` markers, one has none, and one has a marker build published but not yet played. Your first file replaces them; Clear all brings them back. The examples load only when the page is served over the web (opened straight from disk, it starts empty).

## Add the markers to your own world

[stats-starter.json](stats-starter.json) is a world file that holds only the base markers, ready to copy. It has no story of its own: it exists to be copied from. What it carries:

| Marker | Condition | When it fires | What IW's stats show |
| --- | --- | --- | --- |
| `Stats: Started` | `$stats_markers >= 0` (always true) | Start of game, once | Games on versions with markers: the denominator for every share |
| `Stats: Pace = Slow` (and Steady, Fast) | `$pace = "Slow - a week per chapter"` | Start of game or mid-game, once | Which option of a setting players pick. Copy one per option |
| `Stats: Pictures = High` (and Basic, Off) | `$imagetype = "High"` | Start of game or mid-game, **repeating** | Games per picture setting, and turns on each (Fired) |
| `Stats: Reached Day 1`, `3`, `7`, `15`, `30`, `60` | `$story_day >= 1` | Mid-game, once | How far games get in story time. Use `>=` so a jump still counts |
| `Stats: Model Dolphin` … `Model Other` | `$game.ai_model = "Dolphin"` | Mid-game, **repeating** | Games and turns on each model family, by display name (which is what `$game.ai_model` returns): Dolphin, Puma, Lynx, Caracal-2 (it replaced Caracal on 2026-11-24; a world built before then counts Caracal-2 under Other), Grimalkin, Smilodon, Massivecat, Leopard, Wampus, `Smilodon-2 (experimental)` and `Galaxycat (experimental)` (its own marker since starter 1.4). A Thinking variant counts with its base model (Dolphin-Thinking and Puma-Thinking too, since the 2026-12-21 Thinking switch; starter 1.4) and Leopard-2 with Leopard (`$game.ai_model = "Lynx" or $game.ai_model = "Lynx-Thinking"`). Other is `!=` every listed name |

Every marker has the same single effect, a Run Script of `$stats_markers = $stats_markers + 1`, and a hidden Number tracker **Stats Markers** (`stats_markers`, starting at 0) holds the count. Hidden trackers aren't sent to the AI and triggers don't bill, so the markers cost no credits. They do cost time: IW checks every trigger on every turn, and each marker added about 0.4 seconds to a turn in our measurements (one model, one world), whether or not it fired and however simple its condition. A hundred markers is about 40 seconds a turn, so keep the set short.

**Copy them by raw JSON** (fastest, and keeps the IDs):

1. Open your world in the editor: **Show optional features > Misc advanced features > Show raw JSON**, then **Refresh raw JSON** and copy the whole value somewhere safe as a backup.
2. Open `stats-starter.json` in a text editor. Copy the **Stats Markers** object from its `trackedItems` into yours, and every trigger named `Stats: …` from its `triggerEvents` onto the end of yours (they read each turn's final state, so last is best).
3. Point the copied conditions at your own world: change `$pace` and its option texts to your own setting's variable and exact dropdown options (case and punctuation must match), `$imagetype` to your picture setting, and `$story_day` to your day count. Delete the markers you have no use for, and copy a setting's block once per extra setting, giving each copy a new ID (nine letters and digits).
4. Paste the edited JSON back into the box and choose **Import JSON to world**. Remove any final newline first: the text should end at its last brace.

**Or add them by hand** in the trigger editor: a PawScript condition, one Run Script effect, and the boxes from the table (**Trigger at start of game** for Started and settings, **Or mid-game** for all of them, **Allow triggering multiple times** only for Pictures and Model).

Rules that keep the numbers right:

- **Keep the set short.** Each marker costs turn time (above). Group options that answer the same question into one marker with `or` (picture styles by tier, a Thinking model with its base), use a few widely spaced steps for a ladder, and count things with one number and a short ladder (`$found >= 1`, `>= 3`) instead of one marker per item.
- **Keep marker IDs fixed across versions.** IW counts triggers by ID, so a marker deleted and recreated starts a fresh row. Edit the name or condition freely; don't delete and re-add.
- **Name them `Stats: …`** (one emoji and a space in front is read as the same name, though we have not yet seen how IW's export writes an emoji) with ` = ` between a setting and its option, `Reached …` for milestones and `Model …` for models, and this page groups and charts them for you.
- **Markers count only in a public Community World.** Load your next World Stats export here after publishing: Started should match the games on that version, and each setting's options should add up to Started.
- **`Reached …` takes any unit your story keeps.** Days are only the starter's example. For short games, hours work the same way: `Stats: Reached Hour 1`, `Hour 4`, `Hour 12` on a count of story hours (`$story_hours >= 4`), which needs a time of day the story keeps (the house kit's is a Story Time tracker the AI writes as HH:MM, turned into hours by a script). The page lists `Hour n` first, then `Day n`, then other milestones.
- Other markers fit the same pattern: a ready-made character (`$player.name = "Name"`, plus a `!=` catch-all for custom characters), a story milestone (`$chapter >= 3`), or the first use of a feature.
