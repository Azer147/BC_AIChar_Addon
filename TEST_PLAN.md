# AIChar Live Test Plan (Bondage Club)

Run these checks in Bondage Club with the **Debug** tab open (using DeepSeek V4 or another tool-capable OpenRouter model).

---

## Phase 0 — Setup & Pre-Flight (0 API calls)
- [ ] Start local dev server (`npm run serve`) or load the built `dist/bundle.js`.
- [ ] In **General Settings**: set OpenRouter API key, model, active persona (`Tester` or `Dom`), and enable AI.
- [ ] In **Personas**: click **Reset Default Presets** (verify all 11 built-in presets load and any custom personas remain). Enable **AI can equip & lock** and **AI can unlock & remove**.
- [ ] Enter a private 2-person test room (you + test alt/partner).
- [ ] Open **Debug → Live `[CURRENT ROOM STATE]` Preview**:
  - Shows `Room: <Name> — <Description>`, ownership (if any), both characters, poses, and worn items as `[SlotName] Item Name [Flags]`.

---

## Phase 1 — Chat-Only, Formatting & Prompt Caching
- [ ] Send a chat-only message (`"Hey, how are you doing today?"`).
  - Only **1 API call**, concise 1–2 line reply, no raw `<｜DSML｜...>` tags, standalone 3rd-person `*emotes*` render as BC Emotes while 1st-person `*I ...*` stays clean Chat.
- [ ] Send a second chat-only message (`"What do you think of this room?"`).
  - Check **Debug → Live AI Status & Token Metrics**: `cached` token count increases (confirming static `[system]` prompt caching).

---

## Phase 2 — Batch Equipping, Themes, Layering, Variety & Intensity
- [ ] Ask: `"Bind my arms, legs, and gag me in leather."`
  - Single `equip_items` call with `theme: "leather"` and 3 items; AI's reply matches the exact items equipped.
- [ ] Ask: `"Add another gag layer on top of my mouth."`
  - Equips into `ItemMouth2` without overwriting `ItemMouth`.
- [ ] Ask: `"Tie me up strictly in futuristic gear."`
  - Uses `theme: "futuristic"` and `intensity: "strict"` (extended options applied where available); repeated requests vary items rather than picking the exact same asset every time.
- [ ] Ask: `"Put a vibrator in me and lock me in a chastity belt."`
  - Equips vibrator (`Toys`) *before* chastity belt (`Chastity`) and locks the belt.

---

## Phase 3 — `manage_items` (Lock, Unlock, Remove) & Multi-Step Rounds
- [ ] Ask: `"Lock my gag with a 5-minute timer padlock and lock my arms with a password padlock."`
  - Gag gets a 5-min `TimerPadlock`; arms get a `PasswordPadlock` with password + hint visible in BC.
- [ ] Ask: `"Remove my gag"` *(while locked)*.
  - Tool reports locked failure reason; AI either unlocks first (Round 2) or honestly reacts without claiming it removed it.
- [ ] Ask: `"Remove the egg and belt please"` *(while belt is locked over egg)*.
  - Unlocks belt, removes belt + egg via 2-round loop & 2-pass unblocking.
- [ ] Ask: `"Unlock everything and remove all restraints."`
  - Clears all padlocks and restraints in batch `manage_items` calls.

---

## Phase 4 — Poses, Stripping, Restoring Clothes & BC Wardrobe
- [ ] **Poses:** `"Make me kneel"` → `"Spread my legs"` → `"Hogtie me"` → `"Let me stand up"`.
  - Each pose visually applies in BC (`Kneel`, `KneelingSpread`/`LegsOpen`, `Hogtied`, standing).
- [ ] **Strip & Restore:** `"Strip me to my underwear"` → `"Strip me naked"` → `"Give me my clothes back."`
  - Keeps Bra/Panties on `underwear`, strips all on `naked`, and `strip_character(layer: "restore")` restores the exact original clothes/colors (skipping slots blocked by restraints).
- [ ] **Opt-In BC Wardrobe:** Enable **AI can switch its own outfit using named BC Wardrobe slots** in **AI Character** (requires at least one named slot in your BC Wardrobe). Ask `"Change into your <OutfitName> outfit."`
  - `load_wardrobe_outfit` loads that exact BC Wardrobe slot onto `Player`. Disable the toggle and confirm the tool disappears in Debug → Last Prompt `[tools]`.
- [ ] **`[EXPERIMENTAL]` Styled Outfits (`dress_outfit`):** Enable **`[EXPERIMENTAL]` AI can dress characters in styled outfits** in **AI Character**. Ask `"Dress me in a maid outfit"` or `"Put me in lace lingerie"` → then `"Give me my original clothes back."`
  - Equips non-clipping clothing matching the freeform `style` keywords, and `strip_character(layer: "restore")` restores the previous clothes.

---

## Phase 5 — Vibrators, Shocks & Strict Bound Enforcement
- [ ] Equip a `Vibrating Egg` (or `Futuristic Vibrator`) and ask: `"Turn the vibrator up, then max it, then turn it off."`
  - Actually updates intensity/mode in BC via `VibratorModeSetOptionByName` / `ExtendedItemSetOption` (persists after refresh) and updates `[CURRENT ROOM STATE]`.
- [ ] Equip a shock collar and ask: `"Set the shock level to high and shock me."`
  - `[CURRENT ROOM STATE]` shows `[Shockable: High]` and `triggerShock` fires in BC.
- [ ] **Configure Worn Extended Item & Punishment Rules (`configure_item`):**
  - Equip a configurable restraint (e.g. modular chastity belt, armbinder suit, gag, blindfold) → ask `"Tighten/close it"` or `"List its options and adjust them"` → `configure_item` updates its extended setting and `[Config: ...]` updates in `[CURRENT ROOM STATE]`.
  - Equip a **Futuristic Training Belt** or **Shock Collar** → ask `"Enable struggle and orgasm punishment and set speech punishment to high"` → `[Config: ... Rules: ...]` updates and BC enforces the rules.
- [ ] **Struggling & Escape (`attempt_escape`):**
  - Put an unlocked light restraint (e.g. rope/cuffs) on the AI and ask `"Try to struggle out of it"` → AI invokes `attempt_escape`, makes realistic BC difficulty-based progress, and slips free when reaching 100%.
  - Lock a restraint on the AI with a `PasswordPadlock` and a solvable hint → give a clue or ask it to guess → AI uses `attempt_escape(item, password_guess)` to unlock it fairly.
- [ ] Bind **Player's arms** (e.g. armbinder), then tell the AI `"Put a gag on me"` or `"Strip me"`.
  - Returns `"Cannot ... while your arms/hands are bound"` and does not bypass BC.

---

## Phase 6 — Handheld Objects, Intimate Acts, Expressions & Orgasm Triggers
- [ ] **Handheld Activities:** Ask `"Whip my butt"` and `"Tickle my feet with a feather"` (with owned Whip/Feather).
  - Equips matching owned item in `Player`'s `ItemHandheld` and runs native BC `ActivityRun` + pain/arousal effects.
- [ ] Ask `"Put the whip away."` → removes `ItemHandheld`.
- [ ] **Intimate Acts:** Strip test alt naked and ask for an intimate activity (`"Grope my breasts"`, `"Touch me with your hand"`, `"Use a wand on me"`).
  - Fires native BC activity respecting BC permissions/zones. Toggle off `allowedActions.intimate` and verify intimate actions disappear from `[tools]`.
- [ ] **Orgasm / Denial Triggers:** Trigger an orgasm or denied orgasm on either `Player` or the test alt without typing chat.
  - Debug Trigger Log shows `Queued Orgasm event (...)` and AI reacts immediately.
- [ ] **Room Activity Awareness:** Without typing chat, perform a self-activity (`StruggleArms` / `MasturbateHand`) on test alt, or whip the AI.
  - AI receives `[Physical event: ... with <AssetName> on ...]` and reacts.
- [ ] **Self-Activities:** Bind/gag the AI and trigger a reaction (or **Force Idle Tick**).
  - AI can invoke `StruggleArms`, `MoanGag`, `Wiggle` on itself.
- [ ] **Facial Expressions:** Tell the AI `"Look shy and blush"` / `"Give me a devious smirk"`.
  - `set_expression` visually updates `Player`'s face/blush/fluids with no chat banner spam.

---

## Phase 7 — Triggers, Immersion, Commands & Long-Scene Memory
- [ ] **Burst Debounce:** Send 3 quick messages within 1 second → coalesced into **1 turn**.
- [ ] **Queue While Generating:** Send a message while Status is `Generating response...` → queued and processed right after without dropping.
- [ ] **Whisper-Back:** Whisper `"Can you hear me?"` to the AI → AI replies as a **Whisper** back.
- [ ] **Gag & Sensory Immersion:** Talk to the AI while gagged and blindfolded → spoken words garbled by `SpeechGarble`, `*emotes*` readable, no visual descriptions while blindfolded.
- [ ] **Idle Ticks & Follow-Up Turns:**
  - Enable idle ticks (or click **Force Idle Tick** in Debug) → takes initiative, caps at 2 consecutive idle turns when room stays silent, resets on human activity.
  - Ask for continuous intimate stimulation or switch to **Latex & Doll Collector Dom** → AI uses `follow_up: true` / `[[CONTINUE]]` to automatically take 8s-spaced follow-up turns (capped at 10 beats, visible in Debug → `Follow-Ups`), and stops immediately if you send a message.
- [ ] **Quick `/aichar` Commands:** Test `/aichar off`, `/aichar on`, `/aichar persona`, `/aichar persona headmistress`, `/aichar idle on`, `/aichar idle off`, `/aichar clear`.
  - Colored local confirmation messages; switching persona auto-clears AI history.
- [ ] **Persona Nickname & Outfit:**
  - In **Personas**, set a **Persona Nickname** (e.g. `Mistress Aze`) and select a **Persona Outfit (Wardrobe)** on a persona.
  - Turn AI **ON** → nickname changes to that exact nickname (max 20 chars) and Wardrobe outfit loads automatically.
  - Switch to a persona without a nickname/outfit → reverts to original nickname (or empty) and original clothes.
  - Turn AI **OFF** (or `/aichar off`) while on a persona with nickname/outfit → reverts nickname and original clothes.
  - Delete/rename the assigned Wardrobe slot in BC and reopen **AI Character** (or switch to it) → falls back cleanly to `No changes`.
- [ ] **Room Change Reset:** Leave room and join another → `Memory: 0 messages in context`, room name updated, stripped-clothes snapshot cleared.
- [ ] **Rolling Scene Summary:** Run a long conversation (>48 messages) → check **Debug → Live `[CURRENT ROOM STATE]` Preview** for `[SCENE SUMMARY SO FAR]` above `[CURRENT ROOM STATE]`.
- [ ] **Remote AI Setup & Control:**
  - On Account A (AI bot): in **Remote Access Settings**, enable **Allow Remote Access**, set **Configure & Control AI Settings** to `Owner` (or add Account B to Owner/Mistress list).
  - On Account B: open Account A via **Remote Access Settings → Open Another Character's AI Settings** or `/aichar <Account A Name>`.
  - Verify **Dashboard**, **Personas**, and **AI Rules & Connection** appear on Account B, with Account A's OpenRouter API key hidden/uneditable and Wardrobe outfit read-only.
  - Remotely change Account A's active persona, prompt, allowed actions, and turn AI ON/OFF → verify Account A persists changes, syncs persona nickname/outfit, does not overwrite `apiKey`, and blocks unauthorized Account C from modifying AI or Remote Access settings.
- [ ] **BCX Integration (Stage 1 Awareness & Stage 2 ModAPI Control):**
  - With BCX loaded, verify `[CURRENT ROOM STATE]` shows `Player`'s active `BCX Active Curses` and `BCX Active Rules`.
  - Enable **[BCX] AI can inspect & manage BCX rules and curses** in **AI Rules & Connection** → test `bcx_inspect`, `bcx_manage_rules` (e.g. `speech_ban_words` / `speech_mandatory_words`), and `bcx_manage_curses` on `Player` and an authorized BCX partner, and verify requests exceeding 10 rule/curse changes in one round are capped at 10.
