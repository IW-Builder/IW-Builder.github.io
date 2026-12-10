# Playthrough stats page

[iw-builder.github.io/playthrough/](https://iw-builder.github.io/playthrough/) turns your Infinite Worlds **credit activity** export (`credit-activity-YYYY-MM-DD.csv`) or a **cost history** export from the [Cost Exporter](../cost/) (`IW-Cost-History-….csv`) into stats for one playthrough of one world. It runs entirely in your browser: the file is never uploaded. No build step and no libraries; `index.html` is the whole tool.

Pick a world (most recently played first), then a playthrough (the longest is picked for you), or all of a world's playthroughs together.

What it shows:

- **At a glance:** average cost per turn (and per paid turn), credits spent, turns played and the turn reached, retries, free turns, start and end date, turns per day played and per calendar day, main model.
- **Cost per turn:** every turn as billed, in the order played, colored by model.
- **Cost per turn in 10% blocks:** the turns from first to last split into ten equal parts, with the average, the change against the whole playthrough and the model mix in each. Shown from 20 turns; under 100 turns each block is small, and the page says so.
- **Where the credits go** (cost history only): average credits per turn by part of the cost breakdown (instructions, recent story, long-term memory, tracked items, keyword blocks, narration, thinking, evaluation, secret info, IW's picture and the rest), each part's share, and from 20 turns its average over the first and last 10% of turns played, to show what grows as the story gets longer.
- **Models used:** share of turns per model, with credits and cost per paid turn.
- **Turns per day:** every calendar day from start to finish.
- **Images:** turns with an image you made yourself, and the list of turns without one; with a cost history, also the turns where IW made no picture.

What a cost history adds:

- **Free turns are priced.** A free turn is billed 0, but the cost history keeps its cost breakdown. Averages, the cost chart (free turns drawn faded) and the 10% blocks use each turn's full cost (picture + inputs + outputs), so free turns no longer pull the average down; "Per paid turn" stays as billed, and the Free turns tile says what they were worth. A turn with an empty breakdown and no charge is left out of the averages.
- **IW's picture.** Turns since IW started recording it say how many pictures IW made (`num_images`) and what the picture cost; older turns don't.
- **Times** are exact (UTC in the file), shown in this browser's time zone.
- **Both exports at once.** They can't be matched row by row, so the cost history is used for the period it covers (a day either side) and the credit activity export only for turns and images outside it.

How it reads the export:

- **Playthroughs.** The export names the world and turn number of each turn, but not the save. A new playthrough starts when a world goes back to Turn 1 after a later turn. Retries of a turn, and going back to an earlier save, stay in the same playthrough. Two games of the same world played at the same time would be mixed together.
- **Turns played** counts every billed turn row, so a retried turn counts each time. "Reached" is the highest turn number.
- **Images.** The picture IW makes with each turn is billed inside the turn's cost, and the export doesn't say whether it was made. The export lists only images you make yourself (`N images`, 4 credits each) with no world or turn named. The page credits each to the last turn played before it (any world), if that turn was within 2 hours, and says how many it couldn't place. So "turns without an image" means turns with no image you made yourself.
- **Dates** use the export's own date column (your time zone when you downloaded it).
- Several exports can be loaded together; rows found in more than one are counted once.

The Theme button is shared with the [World Stats](../stats/) page. For stats across your whole account, see [IW analyzer](https://iwstats.netlify.app/).
