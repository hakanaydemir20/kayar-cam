# Kayar CAM: drilling and milling audit (SB-20R Type G, Var.04, FANUC 0i-TD)

This audit was read-only. No repo files were changed. I ran 6 vitest files read-only (cycles, milling, simmill, areamill, stations, millpattern): 47/47 pass. Note: `node --test` fails on the JSON import attribute, so use `npx vitest`.

Labels used below:
- [VS] verified spec. The only ones are: max bar Ø20, main 10000 rpm 2.2 kW, sub 9000 rpm 0.55 kW.
- [UV] unverified value from `sb20r-g.json` or toolLibrary.
- [CA] code assumption.

## 0. Cross-cutting problem: the machine model does not match Variation 04 (CRITICAL)

- `toolLibrary.js:195-196, 307-311` and `sb20r-g.json` `liveTools.cross.count: 4` model the cross unit as **4 live spindles T31–T34** with 30 mm Y pitch (yPos −10/−40/−70/−100). They model **T35 as a 3-level front drill column**.
- Variation 04 is a **5-spindle cartridge cross unit (31–35)**. Each spindle has its own axis, tool centre and rotation direction, with no common pitch. So the code is wrong about:
  - the T35 role;
  - every cross-tool Y position;
  - the neighbour-collision bodies (collision checks use yPos);
  - which front axial drilling station is real (`frontSleeve`, `FRONT_BLOCK_X`, `xPos -28/-52`).
- Every live-tool op uses one global `liveTools.cross.maxRpm=6000` [UV] and one rotation `dir:'cw'`. Per-spindle maxRpm, direction (M-code) and ratio are not modelled.
- Y1 stroke is ±150 `estimated:true` [UV]. It is checked only in the simulator (`interpreter.js:147`), never at generation time.
- **Missing data:** the Var.04 layout drawing must give, for each station 31–35:
  - Y/X tool centre;
  - axis direction;
  - rotation sense of the M-code;
  - max rpm and gear ratio;
  - collet size;
  - max drill/tap size.
- **Fix:** add a per-station table in `sb20r-g.json` (`crossStations[31..35]`). Make `liveData`/`startLive` take rpm and direction from the station. Remove the T35 front-column assumption, or move it to the real front unit.
- **Tests:** station table schema; an op fails when the tool's station is outside 31–35; rpm is clamped per station.

## 1. Center / spot drill (GEN.center → drillOnSpindle) — generators.js:475-509

- **Algorithm:**
  - spot = `min(f.dia+0.4, tool.dia-0.2)` and Zend = (spot/2)/tan(tipAngle/2).
  - G99, main spindle CW, then axialDrillCycle with peck=0 (G1 to Zend, rapid back to Z−1).
- **Assessment:** The geometry is correct for a 90° tool: a Ø3 hole gives a Ø3.4 spot and Z1.7. The tool reference is assumed to be the tip [CA].
- **Problems:**
  - (LOW) There is no dwell at the bottom (G4) for a clean chamfer.
  - (LOW) The spot always equals hole Ø+0.4. If the hole has a separate chamfer feature, nothing ties the two together.
- **Severity:** LOW.
- **Missing data:** whether the tool-length offset references the tip on the shop presetter.
- **Tests:** Zend for 90°/120°/142° tools; error when spotDia ≥ tool Ø.

## 2. Axial front drill / G83 peck / deep hole (GEN.drill) — generators.js:455-503; fanucStar.js:339-342; interpreter.js:487-503

- **Algorithm:**
  - tipLen = r/tan(tipAngle/2). With 118°: Ø3 → 0.901, Ø5 → 1.502 (checked numerically).
  - Blind hole: Zend = depth + tipLen. So `f.depth` is the full-diameter depth.
  - Through hole: Zend = depth + tipLen + 0.5.
  - Peck = p.peck, or 0.4·D in the kayar dialect, or 1.5·D otherwise.
  - G83 Q is written in µm (`um()`), with R0, then G80.
  - Without cycles, explicit pecks retract fully to Z−1 and re-enter at z−0.2.
- **Assessment:** The breakthrough and tip allowance are correct. The Q unit (µm, no decimal point) is correct for 0i-TD.
- **Problems:**
  1. (MEDIUM) Simulation always uses a full-retract G83. Real 0i-TD G83 can be high-speed (chip-break, retract d) or full retract depending on parameter 5101#2 (RTR) and 5114 [CA]. Cycle time and the chip model may be wrong.
  2. (MEDIUM) The default peck is a constant 0.4·D. The flute length used for the reach check is invented: `toolGeom.rotaryProfile` uses fluteLen = 4D+6. So `frontDrillReach` [CA] can reject valid holes or allow a too-deep hole.
  3. (MEDIUM) There is no deep-hole strategy for L/D > ~5: no pilot hole, no decreasing peck, no reduced feed or rpm. A Ø2 drill 20 deep uses the same constant peck.
  4. (LOW) The feed is a single tool.feed mm/rev. The feed is not reduced at breakthrough on through holes.
  5. (MEDIUM) The hole start is at Z0 with an approach from Z−1. A previous face allowance or chamfer is not considered: if `faceStock` was not yet removed, the drill starts cutting at rapid. Check the op ordering.
- **Missing data:**
  - G83 parameters 5101/5114/5115 from the machine;
  - real flute lengths;
  - shop sample G83 lines (memory says the shop uses Q100–Q1000).
- **Fix:** model the G83 mode from a post setting. Add L/D-based peck degression and breakthrough feed reduction. Take flute length from the tool record.
- **Tests:** G83 Q µm formatting; Zend through/blind; reach error at 4D+6; high-speed vs full-retract simulation time.

## 3. Tapping, front and back (tapOnSpindle) — generators.js:512-536; fanucStar.js:331-345; interpreter.js:504-512

- **Algorithm:**
  - rpm = min(vc rpm, 800) (hard-coded) and G99.
  - Rigid mode: M29 S, then `G84 Z<depth> R0 F<pitch>`, then G80, then stop.
  - Floating mode: G32 in, M4, G32 out.
  - Default depth = depth − 2P (thread-length convention unclear). Start Z = −3P.
- **Assessment:** F = pitch in G99 is correct. M29 before G84 is correct.
- **Problems:**
  1. (HIGH) **The back tap has no `backAxialLimit` check.** `drillOnSpindle:480` has one; `tapOnSpindle` does not. The sub-spindle nut or collet can hit back-unit tools.
  2. (HIGH) There is no check for `tool.dia ≤ maxTap` and no check that a tap-drill op of sufficient depth (≥ thread depth + chamfer) precedes the tap. The tap can bottom out in a hole that is too short.
  3. (MEDIUM) Depth semantics: `depth − 2P` mixes up hole depth, full-thread length and chamfer length (form B ≈ 4–5P, form C ≈ 2–3P). There is no field for the tap chamfer.
  4. (MEDIUM) Peck tapping (G84 Q, enabled by parameter 5200#5 PCP) is not supported, although the brief says shop programs use it. G84 has no P dwell.
  5. (MEDIUM) Sub-spindle tapping uses `dir:'cw'` / M29 with the sub address. A right-hand tap facing the sub spindle needs the correct rotation sense for the opposite spindle [CA]. This is unverified.
  6. (LOW) Floating G32 reverses with M4 immediately, without M5 or dwell. Spindle overshoot is not modelled.
  7. (MEDIUM) The live cross tap (`ltap` in the library, line 174) has **no generator**. Cross tapping with G88 is unsupported, and the interpreter only knows G83/G84/G87.
- **Missing data:**
  - shop G84 program lines (Q, P, R form, M29 placement);
  - parameters 5200 and 5213 (return override);
  - the sub-spindle tap M-codes.
- **Fix:**
  - add the backAxialLimit and maxTap checks;
  - add tap-drill dependency validation;
  - add explicit fields for thread length and chamfer;
  - add optional G84 Q/P;
  - add GEN.crossTap (G88, live, C-clamped).
- **Tests:**
  - backTap deeper than backAxialLimit → error;
  - tap deeper than the preceding drill → error;
  - G84 F = pitch in G99, and F = pitch·S if G98;
  - generated G84 Q.

## 4. Cross (radial) drilling (GEN.crossDrill) — generators.js:562-588

- **Algorithm:**
  - Rloc = max r over z ± dia/2.
  - Blind bottom: X = 2(Rloc − depth − tipLen), or `depthDia − 2tipLen`.
  - Through hole: drilled from both sides (c and c+180) down to X = −2(tipLen+0.3).
  - Explicit pecks of 1.2·D, full retract to X = 2(Rloc+1), re-entry 0.2 mm radial.
  - G98 feed = fz·z·rpm. Example: ldrill Ø3 at vc 50 → 5305 rpm, 297 mm/min.
- **Assessment:** The ldrill tip geometry is applied correctly. A through hole drilled from both sides meets at the centre with 0.3 mm overlap. The two holes must be coaxial: the C180 accuracy and the tool-centre Y offset matter.
- **Problems:**
  1. (HIGH) **Off-centre cross holes are not possible:** the feature has no Y offset and goto uses Y=0. The true Y of the spindle centre depends on the Var.04 per-station tool centre (section 0).
  2. (MEDIUM) The depth reference Rloc = max radius over the hole width. On a stepped diameter, the depth is measured from the highest step, not the hole-axis surface.
  3. (MEDIUM) Each half of a through hole is drilled by a drill whose usable length is never checked against Rloc + tipLen. There is no flute-length check for cross drills.
  4. (LOW) G87 is not used (explicit pecks). This is safe but longer. The interpreter G87 path is untested by the generators.
  5. (MEDIUM) There is no check that the hole Ø ≤ the per-station collet capacity [UV maxDrill 7].
  6. (LOW) There is no entry-feed reduction on a curved surface (drill walk). A spot or flat before drilling is not suggested.
- **Missing data:** per-station tool centre Y/X, rotation sense, max rpm (Var.04).
- **Fix:** add a Y offset to crossHole, generated as a Y move with an interference check. Add a flute-length check. Optionally emit G87 with Q in µm.
- **Tests:** a through hole gives two sides with the same Y; blind depth on a stepped profile; Y offset within the Y1 stroke.

## 5. Flat milling (flatMill / flatPasses) — generators.js:590-597, 899-926

- **Algorithm:**
  - h = Rloc − depth; chord half b = √(R²−h²); Y range ±(b+0.3).
  - Tool centre Z ∈ [z0+rt, z1−rt].
  - Levels every ap down to h, with the chosen pattern (zigzag / oneway / spiral).
  - Extra end Y sweeps for Z patterns.
  - C indexed, then clamped with M6 by the post (fanucStar.js:273).
- **Assessment:** The face-milling geometry is correct: the tool axis is radial (X), the end face cuts, and the flat is perpendicular to X.
- **Problems:**
  1. (MEDIUM) Cutting direction is not controlled. Zigzag alternates climb and conventional. With C = −θ and the M36 rotation sense unknown, "oneway" does not guarantee climb.
  2. (LOW) The ends of the flat are left with a vertical wall of radius rt (end-mill side). This is acceptable but should be documented.
  3. (MEDIUM) The Y extent ±(b+0.3+rt) is not checked against the Y stroke or the neighbouring cross spindles (Var.04 geometry).
  4. (LOW) Levels start at Rloc−ap over the full Y width, so there are many air cuts.
- **Missing data:** live-tool rotation sense, Y stroke, neighbour spindle positions.
- **Fix:** add a climb/conventional parameter, resolved from the station rotation and the C sign. Clip Y moves to the region where material exists at each level (|y| ≤ √(R²−lv²)).
- **Tests:** flat width chord; error when the Y extent exceeds the stroke; climb direction for a known rotation.

## 6. Polygon milling (polygonMill) — generators.js:1046-1060

- **Algorithm:** n × flatPasses at c + 360k/n, with depth = Rloc − af/2.
- **Assessment:** Correct for across-flats polygons, and the C sign is irrelevant for a regular polygon.
- **Problems:**
  - (LOW) Each face is milled through all levels in sequence, so heavy face-by-face C indexing gives no symmetric load. The C clamp is applied for each face (good).
  - (LOW) There is no true polygon turning (synchronous polygon cutter), if the machine has that option.
- **Tests:** hex af=10 on Ø12 gives 6 faces at depth 1.0.

## 7. Area milling (areaMill) — generators.js:974-1041

- **Algorithm:**
  - Polygon region in (Z,Y) at a fixed C.
  - centerRange keeps the tool disc inside, using 17 chord samples.
  - Zig-zag lines plus an optional inset contour (convex regions only).
- **Problems:**
  1. (MEDIUM) The Y coordinate is planar, but the part is a cylinder. The depth is measured from Rloc at Y=0 only. For a large |y|, the real surface lies lower, so the cut is shallower than expected. This is acceptable for flats, but the docs do not say so.
  2. (LOW) In `centerRange`, choosing the widest interval for non-convex regions can produce gouges, for example a U-shape where the widest interval is not the one containing the tool.
  3. (LOW) The contour pass runs only at the final level h; walls at shallower levels can be left uneven.
- **Tests:** an L-shaped (concave) region gives no move outside the region; Y within the stroke.

## 8. Helical pocket G19 (pocketMill) — generators.js:599-636

- **Algorithm:**
  - G19 YZ plane with X as the helix axis; semicircle pairs, each pair dropping X by 2·stepDown (on diameter).
  - Then radial growth by stepOver (in mm, not a fraction of the diameter).
  - Final wall pass, then a 0.1 mm move inward before retract.
- **Assessment:** The arc geometry is consistent: centre Y0 and Z = f.z.
- **Problems:**
  1. (MEDIUM) `stepOver` is in mm here (default 0.5), but a fraction of the tool diameter in flatMill and backPolar. This inconsistency invites user error.
  2. (MEDIUM) The direction is always G3 (`arc(false)`). Climb vs conventional depends on the unknown live rotation and the G19 orientation on the 0i-TD (on a lathe, G19 = Y-Z with which sign?). Needs verification with a sample program.
  3. (MEDIUM) The ramp angle is not checked: with a small R and stepDown 0.5, the helix is steep. The tool must be centre-cutting, and that is not validated.
  4. (LOW) The pocket depth is measured from Rloc (max radius), not from the surface at the pocket wall.
- **Missing data:** shop G19 helical sample; Y-axis sign convention on the gang slide.
- **Fix:** normalise stepOver to a fraction; add a ramp-angle limit; add a direction parameter.
- **Tests:** the helix ends exactly at xBot; final R = dia/2 − rt; stepOver unit.

## 9. Cylindrical interpolation slot (cylSlot) — generators.js:1063-1089

- **Algorithm:**
  - Plunge at feed/2 at the slot end.
  - `G7.1 C<Rloc>` (Fanuc form, C in degrees).
  - One linear Z-C move, then G7.1 C0.
  - Reverse direction at each level.
- **Problems:**
  1. (MEDIUM) There is no plane selection before G7.1. On 0i-TD the cylindrical-interpolation plane is typically G19 (Z-C, with W/H). Without it, the control may alarm (PS0175) [CA]. Needs a shop sample.
  2. (MEDIUM) The cylinder radius = Rloc (OD), while the cut happens at depth. Fanuc defines F on the commanded radius, so the feed at the slot bottom is lower. This is acceptable, but no G41/G42 is used: slot width = tool Ø only.
  3. (LOW) The vertical plunge needs a centre-cutting end mill (not validated). Full-width slotting mixes climb and conventional on the two walls (inherent).
- **Tests:** generated `G7.1 C` then the plane; dist() in G7.1 uses the arc length (interpreter.js:632-635 — OK).

## 10. Engraving (engrave) — generators.js:1092-1126

- G7.1 per stroke, uniform depth, tool Ø ≤ height/2. The region must be cylindrical within 0.01. The plane issue is the same as section 9.
- Severity LOW, plus the MEDIUM plane issue.

## 11. Back drilling and back tapping (sub spindle) — generators.js:794-805

- Back drill: has the backAxialLimit check and the maxDrillStatic 8 limit [UV]. G83 is written incremental (`G83W`) in the kayar dialect (fanucStar.js:340).
- Back tap: missing collision limit (section 3.1).
- Rotation sense on the sub spindle: unverified.
- Severity HIGH (back tap only).

## 12. Back face slot (backSlot) — ~generators.js:1206-1228

- X2 sweep through the centre at depth steps; width = tool Ø. There is no check that ±xa lies within the X2 stroke.
- Severity LOW.

## 13. Back polar contour G12.1 (backPolar) — ~generators.js:1243-1283

- **Algorithm:** X is a diameter and C is the hypothetical axis in mm (radius); this follows the Fanuc convention. Offsets run from outside inwards. Entry and exit are on the +x axis crossing edge. The Z plunge happens inside G12.1, outside the stock.
- **Problems:**
  - (MEDIUM) The sub spindle faces the opposite direction. The polygon orientation (`f.c`) and the CCW/climb sense are mirrored relative to the main spindle. There is no mirror handling [CA].
  - (LOW) No tool radius compensation; the corners are sharp (correct for an outer polygon).
- **Tests:** a hexagon on the back face has the same angular orientation as a feature defined from the front.

## 14. Simultaneous 4-axis (simMill) — src/ops/simMill.js:330-403

- **Algorithm:**
  - Drop-cutter of a flat disc on triangles.
  - Layered roughing plus a finish pass.
  - G98 inverse-scaled F = ff · Lc/Ls, where Lc counts C degrees as mm (FANUC composite feed rule) and Ls is the true surface length at radius rr.
- **Assessment:** The feed compensation is mathematically consistent with the interpreter `dist()` (degrees counted as mm).
- **Problems:**
  1. (MEDIUM) FANUC computes composite feed with X as a **radius**. The code divides ΔX by 2 (correct) but takes rr = max |X|/2. This is acceptable, but cross-check against a real run.
  2. (MEDIUM) The tool is a flat end mill with a radial axis. Gouge checking covers the disc footprint only, not the tool shank or holder against part walls. There is also no check of the holder against neighbouring Var.04 spindles.
  3. (LOW) The C unwind on endLive is a rapid of up to N·360° (a comment acknowledges this). Use a post-side C reset (e.g. G28 C0 or a C-axis roll-over parameter).
  4. (LOW) A fixed Y (`p.y`) for the whole operation.

## 15. Live-tool start/stop (startLive/endLive/liveData) — generators.js:538-560

- **Algorithm:** X safe, main stop, C-mode on, tool, G98, live CW at min(6000 [UV], vc rpm), C rapid.
- **Problems:**
  - (MEDIUM) There is no C-axis reference/orientation after C-mode on (post template dependent).
  - (MEDIUM) Rotation is always CW for all 5 stations.
  - (LOW) The `ldrill` feed formula duplicates the endmill formula (same branch on both sides of the ternary, line 558). Harmless, but it suggests a different intent, such as fz per rev for drills.
  - (LOW) A rapid to C0 happens before C-mode off.

## Prioritized list

1. **CRITICAL** — Replace the 4-spindle T31–T34 + T35 front-column model with the Var.04 five independent stations 31–35: per-station centre, axis, rotation, rpm, capacity, collision bodies.
2. **HIGH** — Back tap: add the backAxialLimit collision check (tapOnSpindle).
3. **HIGH** — Tapping: add a maxTap check and validate the tap-drill depth/existence. Define a clear depth convention (thread length + chamfer).
4. **HIGH** — Cross hole: Y offset / per-station tool-centre support. Check flute length for the cross drill.
5. **MEDIUM** — G7.1 plane selection (G19 Z-C) and the G19 helical direction: verify with shop samples.
6. **MEDIUM** — G83 mode (high-speed vs full retract) as a post parameter. Add a deep-hole peck strategy. Use real flute lengths (replace the 4D+6 assumption).
7. **MEDIUM** — Peck tapping G84 Q/P; cross tapping G88 generator for `ltap`.
8. **MEDIUM** — Climb/conventional control from the station rotation and C=−θ (flat, polygon, area, pocket, backPolar mirror).
9. **MEDIUM** — Generation-time Y1/X2 stroke checks (Y1 ±150 is estimated).
10. **MEDIUM** — Make pocketMill stepOver units consistent; add a ramp-angle check; validate the centre-cutting tool.
11. **LOW** — Spot dwell, breakthrough feed reduction, simMill C unwind, the liveData ldrill branch.

## Data still required (from the machine or the shop)

- Var.04 layout drawing.
- Live-tool max rpm and rotation sense per station.
- Y1 stroke.
- G83/G84 parameters: 5101, 5114, 5200, 5213.
- Shop sample programs for G83, G84 (peck, M29), G87/G88, G7.1, G12.1 and G19.
- Sub-spindle tap M-codes.
- Real drill flute lengths and holder geometry.
