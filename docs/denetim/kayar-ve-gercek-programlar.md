# Kayar CAM — Swiss-type operations & real-program audit (AUDIT ONLY, no repo changes)

Date 2026-11-18. Labels: **[SPEC]** = user-verified machine spec (Ø20, main 10000 rpm/2.2 kW, sub 9000 rpm/0.55 kW, FANUC 0i-TD) · **[SHOP]** = observed in shop P1/P2 programs (works on their machine, not a spec) · **[CAM]** = CAM assumption, unverified.

Evidence: scratch snapshot `C:\Users\gameb\AppData\Local\Temp\claude\bfa644db80d3df52\e679fed4-8949-4be3-857f-cb4b5ce6223c\scratchpad\snap` (node_modules junction), throwaway `tests/aud.test.js`, outputs `snap/out_*.txt` (posted text + errors + StockSim collisions) and `snap/feat_*.json` (STEP features).

`node tests/realprograms.mjs` (read-only):
- 80 P1/P2 pairs, all 80 without error.
- 25 single files have no partner.
- 4 warnings:
  - O101786, O102643: arc R smaller than half the chord.
  - O1616: modal G2/G3 without R.
  - OSD-GAZODASISABITLEMEPIMI-P1: letter "O" used for zero (`GOZ-8`). This is a real fault in the shop file, not a CAM bug, and the file must not be used as a reference.

Pipeline runs (sample part with kayar and Star profiles, plus variants with pickoff, NGB, segment=10 and overlap; 6 STEP parts):
- `runPipeline` reports errors = [] for every sample variant.
- In NGB mode, StockSim finds collisions (T04 thread tool ↔ main collet nut), but `runPipeline` still reports no errors.

---

## 1. Config / spec consistency
- **Operation:** machine definition.
- **Existing:** `src/machine/sb20r-g.json` has control "FANUC 0i-TF Plus", subSpindle.maxRpm 8000 and Z1 max 205 with `estimated:false` (labelled "catalog"). The `postProfile.json` name and CLAUDE.md:3 also say 0i-TF.
- **Assessment:** these conflict with [SPEC] (0i-TD, sub 9000 rpm). Z1=205 is labelled verified, but docs/makine-yapilandirma.md §3 marks it BİLİNMİYOR (unknown). These depend on it:
  - the Z1 stroke gate (program.js:44-46);
  - the `#2601=[-205.+…]` line (kayarTemplate.js:20);
  - the midRechuck limits.
- **Severity:** HIGH.
- **Missing data:** Z1/X1/Z2/X2 strokes.
- **Fix:**
  - Set control to 0i-TD and sub maxRpm to 9000.
  - Set Z1 to `estimated:true` with no source.
  - Treat the -205 in #2601 as a [SHOP] constant only.
- **Files:** src/machine/sb20r-g.json:4, 20-25, ~50; src/post/postProfile.json:2; CLAUDE.md:3.
- **Tests:**
  - Config asserts control 0i-TD and sub maxRpm 9000.
  - Every axis without a source is flagged as estimated.

## 2. Cycle structure — kayar P2 when there is NO pickoff
- **Existing (program.js:148-165):** without `pickoff`, P2 is only the header (`G130 … T2000 M200 M20 /M25`). It has no M99 and no N100/G131 pick block. Real output for the ACILIM STEP: P2 ends at `/M25` followed by `%`.
- **[SHOP]:** all 91 P2 files with G131 contain the N100 G131 pick and end with M99, including parts with no back work (O00200967-P2). The shop always catches the part, and its P1 cutoff always uses M82/M40/M41/M83.
- **Problems:**
  - P2 never loops. On the 2nd cycle, P1's `M200` (two-path wait [SHOP]) has no partner, so the machine deadlocks or stops at end of tape.
  - The part is cut off without being caught, which differs from shop practice. On thin parts this risks a pip or bending.
  - `schedule` (interpreter.js:640-676) simulates only one pass and does not model M99P99/M99 repetition, so the simulation cannot see the deadlock.
- **Severity:** CRITICAL.
- **Fix:**
  - In the kayar dialect, always emit the pick block and the M82/M40 cutoff choreography (shop default), or at minimum end P2 with M99.
  - Add a 2-cycle check in the scheduler: the waits at loop end must match the waits at loop start.
- **Files:** src/ops/program.js:148-165; src/ops/kayarTemplate.js:51-67, 70-122; src/sim/interpreter.js:640-676.
- **Tests:**
  - A kayar project without back ops: P2 contains `G131` and its last code is `M99`.
  - A 2-cycle simulation shows no deadlock.

## 3. Part transfer (pickoff + cutoff, waits, spindle sync)
- **Existing:**
  - kayarTemplate.js:51-67 (p1Cut) and 93-122 (p2Pick) copy the shop text almost line for line.
  - The interpreter treats `syncCodes` [M82, M40, M41] as two-path waits (interpreter.js:314-325).
  - The Star profile uses M201-M203 waits plus M77/M78 (generators.js ~729-753).
- **Assessment:**
  - Treating M82/M40/M41 as handshakes is [CAM], but it matches the shop's order: P2 waits at M41 while P1 parts off.
  - The Z-sync itself (M40: Z2 follows Z1) is not simulated.
  - M83 is not a sync code, and M82 counts per path are not checked.
- **Problems:**
  - **Grip length.** `pickGrip` defaults to 6 mm (generators.js:757-759). [SHOP] grips are much longer: `#530=37` for a 47 mm part, 15 for 25 mm, 5.5 for a short cylinder. The CAM wrote `#530=6` for ACILIM (L 47).
  - **Cutoff speed.** CAM `#529`=5093 rpm (Ø5, from Vc). [SHOP] `#529` is 1500–2000 in every file; cutoff feed is 0.025 (CAM) vs 0.02 (shop). The synchronized sub is limited to 0.55 kW [SPEC].
  - **No chamfer at cutoff.** [SHOP] chamfers the back edge with the cutoff blade before parting (`X3.9 W-0.8F0.01 X2.3W0.8`). The CAM has no such option.
  - **Cutoff end X.** CAM endX is -0.4; [SHOP] uses -1.
  - **Pick feed.** The p2Pick feed (F1.5) is hard-coded.
- **Severity:** HIGH for grip and rpm; MEDIUM for chamfer and end X.
- **Missing data:** sub collet depth / maximum grip; M40 semantics (Star manual); cutoff insert grade.
- **Fix:**
  - Default grip of about 0.6–0.8·L, clamped to collet depth once that is known.
  - Shop presets for cutoff rpm and feed.
  - A cutoff `chamfer` parameter.
- **Files:** src/ops/generators.js ~640-660, ~729-759; src/ops/kayarTemplate.js:51-122; src/sim/interpreter.js:314-325.
- **Tests:**
  - `#530` ≥ 0.5·L.
  - Chamfer lines are present when the parameter is set.
  - Wait order M200 → M82 → M40 → M41 is the same on both paths.
  - M82 count is equal on both paths.

## 4. Guide-bush machining (Z1, segmentation)
- **Existing:**
  - Z1 need = L + backStock + cutW + Σshift (program.js:44-46).
  - `segmentSequence` (program.js:214-245) splits rough/finish into Z windows. Z-ops follow their window, and midRechuck is placed at a window boundary.
  - The bush face is a fixed -3.2 mm (frames.js:8, bodies.js:24).
- **Assessment:** the logic is coherent. The segment=10 run was clean: windows 1–4 in order, each Z-op after its window.
- **Problems:**
  - Each window calls T1 rough and then T2 finish again, so every window costs 2 tool changes.
  - [SHOP] programs do not segment. OIGNE (83.5 mm on Ø10) and O7553 turn the whole contour in ONE pass with one tool (T2) at F0.01–0.02, with radial depths up to about 3.5 mm. That relies on bush support, and the CAM's multi-pass rough at F0.08 costs much more cycle time.
  - The 3.2 mm bush gap is [CAM]; doc §4.1 says it should be a parameter.
  - The Z1 stroke is unverified (see §1).
- **Severity:** MEDIUM.
- **Fix:**
  - Add a "Swiss single-pass profile" strategy (one tool, full depth, shop feeds), at least for bars ≤ Ø10.
  - Make the bush face a machine parameter.
- **Files:** src/ops/program.js:214-245; src/sim/frames.js:8; src/sim/bodies.js:23-35.
- **Tests:**
  - Segment windows cover [0, L] with no gaps or overlaps.
  - The finished section that sticks out unsupported is never longer than one segment.

## 5. Mid-rechuck (G10 P0 Z work shift)
- **Existing:**
  - generators.js ~661-686 (`midRechuck`) opens the collet, moves Z1 back by the shift, closes the collet and emits `G10 P0 Z(ext-shift)`. `midRechuckSub` (~688-708) handles the sub side.
  - `rechuck` (~710-726) resets the shift.
  - It is blocked in the kayar dialect (program.js:152) and in overlap mode (program.js:172).
- **[SHOP]:** no shop file uses G10. For long parts, the shop does mid-cycle **sub support** instead (O7553-P11: M82/M40 before cross milling with T32), with no re-chuck and no shift.
- **Problems:**
  - Whether G10 P0 on 0i-TD with Star's PMC changes the EXT offset or a workpiece shift is not verified.
  - The cycle-start reset (program.js:116) exists only in the Star path.
  - Long parts cannot be programmed in the kayar dialect.
  - The shop's sub-support pattern is not implemented.
- **Severity:** HIGH.
- **Missing data:** G10 P0 / workpiece shift in the Star SB-20R manual; the content of the #2601 macro / O9012.
- **Fix:**
  - Keep midRechuck disabled until it is verified.
  - Implement a "sub support" op modelled on O7553.
- **Tests:**
  - The shift is reset at cycle start and after rechuck.
  - Generating a support op on a long kayar part.

## 6. Non-guide-bush (NGB)
- **Existing:** program.js:48-53 only checks L ≤ min(50, 2.5·Ø) and forbids midRechuck. The collision model drops the bush bodies (collision.js:78).
- **Problems:**
  - The generated G-code is **byte-identical** to the GB code (`diff out_kayar_default out_kayar_ngb` shows only the collision line).
  - Tool approach does not consider the collet nut, and the G125 bar-stop header does not change.
  - StockSim finds T04 ↔ main collet nut collisions, but `runPipeline` errors stay empty.
  - The 2.5·Ø / 50 mm limit is labelled "catalog" but is a [CAM] value.
- **Severity:** HIGH.
- **Missing data:** NGB collet nut geometry; NGB maximum part length (doc §2 BİLİNMİYOR).
- **Fix:**
  - Under NGB, limit tool approach and thread run-out by the collet face plus a clearance.
  - Turn StockSim collisions into pipeline errors.
  - Show the length limit as "unverified" in the UI.
- **Files:** src/ops/program.js:48-53; src/sim/collision.js:78, 124, 186; src/sim/bodies.js:36.
- **Tests:**
  - An NGB sample has zero collisions, or the CAM reports an explicit error.
  - A pipeline-level collision gate.

## 7. Sub-spindle / back working (G130 / G55, backAxialLimit)
- **Existing:**
  - The kayar P2 runs the PREVIOUS part's back ops under G130, then T2900 eject, then the N100 G131 pick (program.js:148-165). This is the [SHOP] structure.
  - Star mode has an optional overlap cycle (program.js:166-189).
  - `backAxialLimit` finds the maximum depth by bisection against collision bodies (generators.js ~767-778); `backMaxDepth` = L − grip − nut − 1.
  - G130 maps to G55 and G131 to the pick frame (interpreter.js:254-257); both mappings are [SHOP]-derived.
- **Problems:**
  - The back drill peck is `Q1600` (1.6 mm); [SHOP] uses `G83W4.75Q200` (0.2 mm) for small drills.
  - The sub and back-station geometry is [CAM].
  - With shop-like long grips, backMaxDepth gets much smaller, and that case is not tested.
  - On the first cycle, back ops run with no part on the sub. The shop accepts this, but the UI should say so.
- **Severity:** MEDIUM.
- **Fix:**
  - Peck depth from a table by drill diameter.
  - Re-validate the back limits with realistic grips.
- **Files:** src/ops/generators.js ~762-800, 1144, 1211, 1249; src/sim/collision.js; src/sim/bodies.js.
- **Tests:**
  - Back drill with grip = 0.75·L stays within backMaxDepth.
  - Q value matches the drill diameter.

## 8. Main-spindle ops: tools, speeds and feeds vs shop
- **[SHOP]:**
  - Tools: T0200 is the main turning tool (161 uses), T100 the cutoff (115), T0300 thread/groove; T31/T32 are live cross tools.
  - Speeds: S2500, 2000, 3000 and 1500 are the most common.
  - Finishing feeds 0.01–0.03, single pass.
  - Threads with G92 in fine 0.05 decrements.
  - Approach `G0X(bar+1)Z0T2`.
  - No M8 on gang turning (oil comes from /M25).
  - 3 files have `M0` every cycle (for example O00200967).
- **CAM:**
  - Tools: T01 rough, T02 finish, T03 groove, T05 cutoff.
  - Speeds from Vc: S4775–8000 (8000 = stock.maxRpm cap) on Ø5–Ø10.
  - Feeds: rough F0.08, finish F0.03.
  - M8 on every tool; facing in 3 passes.
- **Assessment:**
  - CAM spindle speeds are 2–4× the shop's.
  - The tool numbering differs from the shop's (shop cutoff = T1).
  - The template copies `T200 / M98P9012` and `/M98P7000` from the shop files, but the content of O9012 and O7000 is unknown.
- **Severity:** MEDIUM for speeds and feeds; HIGH for the unknown subprogram dependency.
- **Missing data:** material per part, insert grades, O9012/O7000 content, the shop tool-layout sheet.
- **Fix:**
  - A shop cutting-data preset.
  - A shop tool layout (T1 cutoff, T2 turning, T3 thread).
  - M8 controlled per profile.
- **Tests:** with the kayar preset, S and F stay inside the shop ranges for ACILIM and IGNE.

## 9. STEP ↔ shop program comparison (feature recognition)
- **ACILIM 00200967:**
  - Recognized features = [] (no thread found).
  - The shop program cuts an M4 G92 thread and a long X0→X4.2 taper over 27.8 mm; the CAM contour is almost cylindrical with small arcs.
  - The pairing itself is doubtful: the shop file named O00200967-P1 contains `<O00200883-P1>`, and a `00200883 - ACILIM.STP` also exists.
- **GAZ ODASI:** L=25 matches `#530`=24.9. Neither the CAM nor the shop has extra features. The CAM uses 3 ops; the shop uses one tool.
- **IGNE:**
  - Length: CAM L=83.1 vs the shop's Z83.52.
  - Recognized features = []. The shop program does an arc profile plus 9 grooving plunges with T1.
- **BESLEME:** no tools for cross holes Ø1.498 / Ø2.402. The error is correct; suggest standard sizes 1.5 / 2.4.
- **SILINDIR:**
  - The CAM finds a front drill Ø3.603 and has no tool for it.
  - The shop instead drills the back with Q3.5 and finishes with helical milling.
  - Ø3.603 is not a standard drill size, so it is most likely a milled bore. The hole side/diameter mapping is suspect.
- **Severity:** MEDIUM.
- **Tests:**
  - ACILIM fixture expects M4 at Z40.3–48.98 and a taper.
  - SILINDIR fixture expects a back bore.

## 10. Star profile vs shop codes
- **Existing:** `postProfile.json` (verified:false) can still be selected. On THIS machine [SHOP], its codes mean something different:

  | Code | Shop meaning | Star profile meaning |
  |---|---|---|
  | M20 | ONE CYCLE | subChuckClose |
  | M25 | oil on | subStop |
  | M38 | live tool stop | subCAxisOn |
  | M63 | torque off | backLiveCW |
  | M6 / M7 | C clamp / unclamp | bar feed start / end |

- **Severity:** CRITICAL if posting to this machine with the Star profile is possible.
- **Fix:** block the Star profile for machine star-sb20r-g-v04, or check `profileConflicts` against the shop M-code table.
- **Files:** src/post/postProfile.json; src/project.js:7-10.
- **Tests:** posting with the Star profile is refused or warns; the profile and the shop M-code table have no semantic conflict.

## 11. Simulation scheduling
- **Existing:** `schedule` (interpreter.js:640-676) is a single-pass linear matcher.
- **Problems:**
  - It cannot detect cross-cycle deadlock (§2).
  - It does not check M82/M83 symmetry or that a P1 M82 has a matching P2 G131.
  - Feed fallback and T-offset motion are consistent: all 80 shop pairs interpret cleanly.
- **Severity:** HIGH, because it hides §2.
- **Tests:** 2-cycle loop simulation; M82 count equal on both paths.

---

## Prioritized list
1. **CRITICAL:** kayar P2 without pickoff has no M99 and no N100 pick. The 2nd cycle deadlocks and the part is not caught (§2). Add a 2-cycle scheduler check (§11).
2. **CRITICAL:** the Star profile's M-codes trigger the wrong functions on this machine (§10).
3. **HIGH:** NGB produces code identical to GB, and collet-nut collisions appear only in StockSim, not in pipeline errors (§6).
4. **HIGH:** spec mismatches: 0i-TF vs 0i-TD, sub 8000 vs 9000, Z1=205 marked as verified (§1).
5. **HIGH:** midRechuck relies on an unverified G10 P0, and the shop's sub-support method is missing (§5).
6. **HIGH:** pick grip default of 6 mm vs about 0.6–0.8·L in the shop, cutoff rpm 2.5–3× the shop's, unknown O9012/O7000 (§3, §8).
7. **MEDIUM:**
   - cutting data and strategy differ from the shop's (multi-pass rough plus M8 vs single pass at F0.01–0.03) (§4, §8);
   - thread and taper recognition is missing (§9);
   - back drill peck Q (§7);
   - no chamfer at cutoff (§3).
8. **LOW:** report the shop-file faults to the shop (`GOZ-8` typo, O00200967 file containing O00200883, M0 every cycle). Do not use them as references.
