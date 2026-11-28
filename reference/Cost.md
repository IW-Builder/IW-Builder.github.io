# Estimating cost

How much a turn costs, how it differs by Storyteller model, why two players of the same world can pay very different amounts, and how to make a rough estimate before anyone plays. Credit activity shows the real bill: see [Editor-UI](Editor-UI.md#credits-and-cost) for the cost breakdown. IW's own credit history download has totals only; the [IW Cost Exporter](https://iw-builder.github.io/cost/) downloads every turn with its breakdown.

## What a turn is made of

Each turn is billed in two halves. **Input** is everything IW sends the model: its own prompt, the world's standing text, recent story and summaries. **Output** is what the model writes: the narration, Secret Info, evaluation, tracker updates and, on thinking models, its thinking.

**Standing text** is the part the world author controls. It is billed on every turn it is present, at roughly the same rate per character for each model (K in the table below):

- main instructions, authorStyle and every always-on instruction block, plus any block a trigger has installed;
- AI-visible tracker definitions (name, description, update instructions, format), from turn 1, whether or not the AI updates that tracker [RUNTIME, Dolphin: about 1.7 credits per 1k characters; one tracker-heavy community world billed its tracker text at about 1.27 times its instructions rate per character on Caracal, Leopard-2 and Massivecat; a second, on Massivecat, about 1.1 times, so the ratio varies by world];
- AI-visible tracker values;
- text inside a live `<<if(…)>>` template only on turns it renders; a false section costs nothing [RUNTIME, Dolphin: 40k added 63 credits only while true]. Price a gated block by rendering it per scene, and remember turn 1 if its gates default on;
- lore entries for the three turns after a keyword appears in an action, narration or Secret Info, at about the instructions rate [RUNTIME: 1.40 per 1k on Dolphin];
- every NPC card's name, Summary and **full appearance**, every turn, as Long Term Memory [RUNTIME: about 1.05 per 1k on Lynx, 1.49 on Dolphin];
- a named card's **whole detail and secret_info** for the three turns after its name appears, like lore [RUNTIME, Dolphin: 1.39 per 1k]. Since the 2026-11-12 memory update all of it is sent: a 23-card world cost about 45 credits a turn more. Keep appearances and details lean;
- once a summary exists, its sections (story, key moments, plot threads, lore and so on) [RUNTIME, early game: about 1.4 per 1k on Dolphin].

These cost nothing per turn: hidden (script-only) trackers, triggers and PawScript, and Request Input form text after it has been shown. A long descriptionRequest or evaluationRequest is not billed in full either [RUNTIME: 16k characters added about 3–4 credits a turn]; what it really costs is the narration it causes.

**Narration** is billed as output on the turn it is written, then again as recent story (input) on later turns until IW compresses it into a summary. It is the part players are paying for, so it is not a sensible place to save: a world that cut its narration by about 80% saved only about 10% a turn. Overhead (standing text, extra turns, unused lore) is where savings come from.

## Per-model costs

| Model | Small world, per turn | With 10k more instructions | × Dolphin | K: credits per 1k chars of instructions | Narration, words per turn | Credits per 100 words of narration | Thinking, credits per turn |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Lynx | 33 | 47 | 0.66 | 0.99 | 406 | 2.2 | – |
| Caracal | 35 | 49 | 0.57–0.70 | 1.08 | 346 | 1.0 (0.9) | 11 (8–14) |
| Lynx-thinking | 40 | 58 | 0.80 | 0.93 | 420 | 2.3 | 10 (9–11) |
| Puma | 41 | 58 | 0.82–1.1 | 1.42 | 303 | 3.0 (3.4) | – |
| Grimalkin | 48 | 72 | 1.0 | 1.75 | 325 | 3.4 | – |
| **Dolphin** | **49** | **72** | **1.0** | **1.58** | **515** | **2.2 (2.45)** | – |
| Smilodon | 70 | 104 | 1.45 | 1.99 | 435 | 5.4 | – |
| Smilodon-thinking | 74 | 105 | 1.5 | 1.81 | 347 | 5.5 | 14 (13–15) |
| Wampus | 75 | 94 | 1.3–1.5 | 1.75 | 344 | 1.9 | 32 (19–39) |
| Leopard | 98 | 104 | 1.5–2.0 | 1.22 | 334 | 4.8 | 42 (31–49) |
| Massivecat | 114 | 167 | 2.3–3.2 | 2.77 | 540 | 8.2 (10) | – |
| Massivecat-thinking | 136 | 196 | 2.75 | 2.78 | 515 | 9.1 (10) | 21 (14–35); 37 in a real game (0–120) |
| Leopard-2 | 187 | 195 | 2.7–3.8 | 1.95 | 443 | 7.0 | 92 (65–107) |

Columns:

- **Small world, per turn:** turn 2 of a tiny world (1.2k characters of instructions, no trackers, lore, NPCs or blocks). This is about the least a turn costs on that model after the opening.
- **With 10k more instructions:** the same world on turns 3–4, after 10k characters of plain text were added to the main instructions.
- **× Dolphin:** each model's cost relative to Dolphin. For thinking models (Wampus, Leopard, Leopard-2), the first number is for the larger world: thinking costs about the same whatever the world's size, so those models' lead narrows as the world grows. For Puma, Caracal and Massivecat, the range runs from a lean world to one that makes the model write a lot besides the narration (long evaluation, Secret Info plans, AI-written trackers, picture fields): their output rate differs from Dolphin's much more than their input rate does. See [Checked across all recorded turns](#checked-across-all-recorded-turns).
- **K:** the extra credits a turn for each 1,000 characters of standing text. Thinking variants bill instructions like their base model.
- **Narration, words per turn:** how much each model writes when nothing in the world asks for a length. A world that sets a length changes this.
- **Credits per 100 words of narration:** the output cost of the narration alone, on the turn it is written. In brackets: the median over real, styled worlds, which bill a little more per word than the bare sample world.
- **Thinking:** the model's thinking output, mean and range per turn. It varies a lot from turn to turn and is most of the cost on Leopard-2 (about two-thirds) and Leopard. In the 15-turn Caracal game below (2026-11-07), no thinking was billed or shown on any turn.

Turns took about 35–70 seconds on the timed models; Caracal about 24 (openings 6–10 minutes). For the model behind each name and the picker's typical range, see [Current-AI-Profiles.json](Current-AI-Profiles.json).

### Where these numbers come from

[RUNTIME] One small sample world per model, one game each, played on 2026-10-30 with the same four fixed inputs. The averages come from **three turns** per model (turns 2–4; the opening is left out), and K rests on two of those turns. So treat every figure as a rough guide, not a price list: a second game, another world or another day could move a model's numbers by tens of percent, and thinking costs could move more.

Three independent checks agree with it. Dolphin's and Massivecat's K match separate measurements on other worlds (1.6 and 2.7). On a long adventure world measured over 14 turns per model, Puma cost 0.85×, Smilodon 1.5× and Massivecat 2.0× Dolphin, close to the ratios above. Worlds that make the model write more besides the narration move Puma and Massivecat higher (below). Full games on one mystery world (below) gave Puma 0.82× and Smilodon 1.39×; a shorter game gave Caracal 0.57×.

### Checked in full games

The words column is unguided output on a bare world. A world with a detailed author style gets more, and a real world bills more than the small-world turn in other ways too. One full game per model on the same adult mystery (a two-paragraph author style, no length rule, an evaluation checklist, 32–35 turns each) [RUNTIME, 2026-11-06/07]:

| | Dolphin | Puma | Smilodon |
| --- | --- | --- | --- |
| Turns, total credits | 35, 4,510 | 33, 3,405 | 32, 5,569 |
| Per turn, median (range) | 128 (82–167) | 105 (80–121) | 178 (124–218) |
| × Dolphin per turn | 1.0 | 0.82 | 1.39 |
| Narration words per turn, median (range) | 711 (480–1,124) | 509 (434–718) | 478 (382–657) |
| Credits per 100 words of narration | 2.3 | 3.3 | 6.6 |
| Instructions per turn, × Dolphin (table K ratio) | 1.0 | 0.69 (0.90) | 1.19 (1.26) |
| Recent story, credits per 100 words it adds | 0.8 | 0.75 | 1.2 |
| Evaluation output per turn, median | 4.0 | 4.5 | 12.4 |
| Inputs, share of the game | 76% | 70% | 65% |

- The per-turn ratios match the table's × Dolphin column. Smilodon's narration rate, measured over ten times as many turns, came out about 20% above the table's 5.4; use about 6.5 for long games.
- Smilodon wrote the fewest words but cost the most: its outputs (narration, a longer evaluation and its other output) ran about twice Puma's and Dolphin's. Short-term memory also bills about 1.45× Dolphin per word, so its saw-tooth climbs as fast as Dolphin's with two-thirds of the words.
- The turn after the opening grew by about 30–50% by the median turn (Dolphin 87 → 128, Puma 80 → 105, Smilodon 126 → 178), as memory built up.
- Each model played one game with its own draw, on slightly different versions of the world, so the instructions row is approximate.

Caracal check (2026-11-07) [RUNTIME, one game each: 15 Caracal turns of a later version of the same world, 13 on Dolphin]: median 68 credits a turn against Dolphin's 116 (0.57×; table 0.70×); median 627 words (384–1,110; unguided 346; Dolphin 660) at 0.9 credits per 100 words (table 1.0). Instructions 0.66× Dolphin's (K predicts 0.68); inputs were 84% of its bill.

### Checked across all recorded turns

[RUNTIME, 2026-11-17] Every turn we have recorded with a full cost breakdown: 728 turns on 8 models over 20 worlds (Dolphin 393, Lynx 122, Caracal 71, Puma 54, Massivecat 27 and Massivecat-thinking 28, Grimalkin 21, Smilodon 12). Ratios come from the same world played on two models over the same turns.

| | Turns (worlds) | × Dolphin, same world | Input rate × Dolphin | Output × Dolphin | Credits per 100 words of narration |
| --- | --- | --- | --- | --- | --- |
| Dolphin | 393 (17) | 1.0 | 1.0 | 1.0 | 2.45 (bare worlds 2.0–2.3, styled 2.3–2.65) |
| Lynx | 122 (8) | 0.59–0.81 | 0.6–0.65 | 0.7–0.9 | 2.3 |
| Caracal | 71 (2) | 0.57 | 0.66–0.72 | – | 0.9 |
| Puma | 54 (4) | 0.91–1.10 with trackers and pictures; 0.82 lean | 0.82–0.98 | 1.1–1.6 | 3.4 |
| Grimalkin | 21 (1) | probably 1.2–1.5 (not paired with Dolphin) | about 1.2–1.3 | – | 3.3 |
| Massivecat and Massivecat-thinking | 55 (2) | 2.7 (first 6 turns) to 3.0–3.2 (21 turns), one paired world | 2.0 | 4–5 | 10.2–10.3 on both worlds |

- **Massivecat** is one game on a dialogue-heavy campaign world with pictures on, an 8-step evaluation and a Secret Info plan every turn. Its instructions and IW's fixed input billed 2.0× Dolphin's, but it wrote about 2,000 characters of Secret Info a turn (past the world's caps) and a long evaluation, and billed narration at about 10 credits per 100 words, so its output ran 4–5× Dolphin's. The more a world asks the model to write besides the narration, the further Massivecat moves above 2.3×. A second game, on a transformation party world without pictures or a long evaluation, gave the same narration rate (10.3), the same fixed input (2.0× Dolphin's) and long Secret Info again (about 1,900 characters a turn); with about 960 words of narration a turn, output was 44–50% of its bill. Massivecat-thinking's thinking there billed a median 37 credits a turn (mean 46, up to 120), above the bare-world 21.
- **Puma** bills input at about 0.85× Dolphin, as K says, but writes tracker updates and picture fields at length (6–24 credits a turn of tracker output against Dolphin's 1–9 on the same worlds). In a lean world with few AI-written trackers and no pictures it stays at about 0.82×; with them it costs about the same as Dolphin.
- **Pictures** added 4 credits a turn on every model measured (Lynx, Dolphin, Puma, Massivecat). Turning pictures off doesn't stop the model writing the picture fields: one community world whose image rules ask for long prompts with every bystander described billed a median 70 a turn of output Everything Else on Massivecat with pictures off, against 56 for another world with High pictures, and about 12 is typical on Dolphin. The rest of a picture system's cost is its standing text and the picture fields the model writes, which scale with the model.
- **Small worlds** agree with the table: tiny test worlds billed 26–31 a turn on Dolphin with short narration and 32–48 over turns 1–5 with 300–500 words.
- Smilodon and Grimalkin rest on one world each, and Massivecat's × Dolphin on one paired world, so treat those rows as rough.

For a world that makes the model write a lot besides the narration, estimate input and output separately: input at the input-rate ratio (Massivecat about 2.0×, Puma about 0.85× Dolphin), output at the output ratio.

## Why the same world costs different players different amounts

The world sets the starting point; the player decides most of the rest.

- **How many turns they take.** This matters most, because a game's total is turns × cost per turn. A player who talks through every scene, explores side paths or makes small moves may take several times as many turns as one who pushes the story along. One long adventure world took about 125 turns to finish, at about 100 credits a turn on Dolphin.
- **Where they go and who they talk about.** Lore entries and NPC cards load when their keywords appear in the story and stay active for a few turns, so a player in a lore-heavy city or a crowded court pays more per turn than one on an empty road. On one large world, active lore cost 17–29 credits a turn on Dolphin. Key lore on names and named places, not roles: entries keyed "Guild", "Temple", "Gate" or "Inn" load every town's guild staff, clerics or guards in any scene that says the word (one community world: 11k–13k chars, about 16–20 a turn on Dolphin by our estimate, plus NPCs from the wrong town). Town entries can list their people by name, so a person loads when the town or the name comes up [PATTERN, one community world; estimate, not a bill].
- **Which route or phase they reach.** Worlds that install blocks or show trackers for a route make that route cost more or less than others. Story luck can change the route: in two otherwise identical games, one player was captured a turn earlier and moved to a different route.
- **How long the game has run.** Recent story is re-sent every turn, so turns get dearer as the game goes on, until IW compresses older story into a summary (after turn 8, then every six turns; see [Trackers](Trackers.md#memory-continuity-and-context-cost)). After that the cost levels off, cycling as short-term memory grows from 2 to 7 turns between compressions. A small world can double between its first turns and turn 8; a large one rises less in proportion (about 30% over its first six turns on one 50k-character world).
- **How much the narration runs.** The same model on the same world wrote 451 to 638 words a turn. Big scenes, dialogue-heavy turns and players who ask for detail produce longer replies, which cost more now and again in recent story later.
- **Which model they pick.** Players can switch model mid-game. The table above is the biggest single multiplier.
- **Free turns.** IW gives 3 free turns a day, shared across the whole account rather than per world or per model.

## Rough estimates

### Per turn

1. **Start from the model's small-world turn** in the table.
2. **Add standing text:** K × the thousands of characters of standing text the world sends each turn (instructions, authorStyle, always-on blocks, AI-visible tracker definitions and values, typical active lore). Subtract about 1k for the text the small world already had.
3. **Allow for memory:** from about turn 8, add about 30% for a large world, 30–50% for a mid-sized one with long narration, and up to double for a small one.
4. **Adjust for narration** if the world asks for much more or less than the model's natural length: (words asked − words in the table) ÷ 100 × the narration rate. This is the smallest of the four.

Example (an estimate, not a measurement): a world with 18k characters of standing text, played on Smilodon. 70 + 1.99 × 17 ≈ 104 credits a turn early on, about 135–155 once memory builds up, so about 5,000–6,000 credits for a 40-turn game. The full Smilodon game above, on a world of similar size, ran higher still (124 on turn 1, 178 median), because its long narration and evaluation checklist added output the small-world turn doesn't include. Where a world asks for a long evaluation or long narration, start from turn 1 of a test game rather than the table.

### Broad situations on Dolphin

Multiply by the × Dolphin column for another model. For a heavy world on a thinking model, use the first (smaller) multiplier.

| Situation | Standing text per turn | Dolphin, per turn | Basis |
| --- | --- | --- | --- |
| Small, simple world | under 5k characters | about 40–75 | Measured: 49 on turn 2 of the sample world, rising with memory |
| Mid-sized world | 10–25k characters | about 65–120 | Estimate from the method above |
| Large world with plenty of lore | about 50k characters, plus 15–30 credits of active lore | about 150–210 | Measured on one community world: 152 on turn 1, about 200 a turn by turns 4–6 |
| Long campaign | about 33k characters | about 100 average | Measured on one long adventure world: about 13,000 credits for a full game of about 125 turns, about twice that on Massivecat |

For a whole game, multiply the per-turn estimate by the number of turns you expect, and give a range: players' turn counts vary more than the per-turn cost does.

### Checking an estimate

Play a few turns, then open Credit activity and read the breakdown. If a bucket is far above your estimate, it points to the cause: Instructions for always-on text, Tracked Items for tracker definitions, keyword blocks for lore that is loading more often than intended (an entry keyed on a common word loads almost every turn). On one large world, trimming those three cut the cost of a turn by about 20% without changing the narration: instructions fell 38%, lore 70% and tracker definitions 28%.

See [Trackers](Trackers.md#memory-continuity-and-context-cost) for keeping tracker text lean, and [library/Integration.md](../library/Integration.md) for the size of each library module.

---

END OF DOCUMENT: reference/Cost.md
