# Audit: turning operations, Kayar CAM (STAR SB-20R G / Var.04 / FANUC 0i-TD)

Audit only. No repo files were changed. Paths are relative to `kayar-cam/`.

Legend: **[VERIFIED]** = a machine spec the user stated (max Ø20, main 10000 rpm 2.2 kW, sub 9000 rpm 0.55 kW). **[UNVERIFIED]** = a value from sb20r-g.json or STATIONS. **[ASSUMPTION]** = a convention in the code that no machine document backs up.

## 0. Common conventions (shared by all turning operations)

- **Coordinates:** z is measured from the front face of the part, positive towards the headstock/chuck. X is a diameter (`emitSegments` writes 2·r). Back operations use G55 with z' = L − z, the depth from the back face (`context.js:35-40`).
- **Tool reference point:** compensation is done on the CAM side. `noseTipPath` (`geom/sampled.js:85-112`) builds the Minkowski envelope of the nose centre c(z), then the imaginary tip P(z) = c(z − rn) − rn. That is tip direction 3: the tip sits +rn in Z (leading edge) and −rn in X from the nose centre. The math is correct. I checked it against the `insertOutline` origin (`toolLibrary.js:73-110`). The post emits only G40 (`fanucStar.js:156`) and never G41/G42. **[ASSUMPTION]** The operator must set the offset with R = 0 (or T = 3 with no G41/G42) and touch off on the imaginary tip. This is not stated in the program header. **MEDIUM:** add a header comment along the lines of "OFS R0 – CAM COMPENSATED".
- **Spindle direction:** every main-spindle turning operation uses `dir:'cw'` → M3, and the sub spindle also uses M3 (`generators.js:100-102, 1135, 410, 645`). The shop template also uses `M3S#529` (`kayarTemplate.js:56`), so this is consistent with shop practice. The relation between holder hand (SVJCR/SDJCR = R-hand) and the gang mounting orientation (insert up or down) is **[UNVERIFIED]**. For the sub spindle, M3 seen from the opposite side means the cutting direction is reversed. Whether the back tools (station 31-35) are mounted mirror-image is not documented. **HIGH (data gap):** confirm with the sample programs.
- **CSS / G50:** `startTurning` uses maxRpm = min(main 10000 [VERIFIED], stock.maxRpm, op.maxRpm) and emits G50 + G96 (`generators.js:96-102`, `fanucStar.js:236-238`). That part is correct. **But in the shop (kayar, K) post, G96 is dropped:** rpm is fixed at the bar diameter, `vc·1000/(π·barDia)` (`fanucStar.js:216-230`). Example: Ø20 bar, finishing vc 180 → 2865 rpm. On a Ø3 section the real vc is about 27 m/min (−85 %). Surface finish and BUE suffer, and so does facing to the centre. **MEDIUM-HIGH**
- **Power check:** none. `cuttingData.js` has no kc·Q calculation. Example: rough on main, vc 160, ap 1 (radial), f 0.12 → Q = 19.2 cm³/min → steel kc ≈ 2000 → about 0.64 kW (0.8 kW with η = 0.8). That is under 2.2 kW [VERIFIED]. On the sub (0.55 kW [VERIFIED]), backTurn with ap 0.5 and roughFeed set by the user can exceed the limit, and nothing warns. **MEDIUM**
- `turningData` (`cuttingData.js:42-46`): `Math.min(machineMax, need>0?machineMax:machineMax)` is dead logic and the minDia check does nothing. **LOW**

---

## 1. Facing (GEN.face)

- **Algorithm** (`generators.js:136-157`): fs = faceStock, al = min(0.3, allow). n = ceil((fs − al)/ap). Pass k at z = −fs + (fs − al)·k/n. Each pass: G1 X(−2rn − 0.1), then rapid Z − 0.5, then rapid X(barDia + 1).
- **Assessment:** the end X of −2rn − 0.1 puts the imaginary tip rn + 0.05 past the centre on radius, which leaves the nose centre 0.05 past the centre. The face is clean with no pip, so this is correct. Cutting goes towards the centre (−X), which is normal. Equal division of the passes is correct.
- **Problems:**
  - No feed reduction near the centre. Under G96 the rpm hits the 10000 cap; in K mode the rpm is fixed. **LOW**
  - The **retract is Z − 0.5 only, then rapid X to barDia + 1**. The tool is only 0.5 mm in front of the face, which is fine in theory. With the guide bush the part is unsupported, but this is acceptable. **LOW**
  - Parameter ap is axial here. In rough it is radial. The UI label does not make the difference clear. **LOW**
- **Missing data:** chip breaking and kc for the material.
- **Test:** for fs = 0.5, ap = 0.15, al = 0, check that the last pass Z is 0, the final X is −2rn − 0.1, and the number of passes is 4.

## 2. Rough turning (GEN.rough + roughLevels / roughProfile / roughFace)

- **Algorithm** (`generators.js:179-297`): env = turnableEnvelope(real, back − 2°, front). A = dilate(env, allowZ, **allowX/2**), then P = noseTipPath(A, rn). Treating allowX as a diameter is correct: a radial offset of allowX/2. I checked this.
  - **roughLevels (z):** levels at R0 − k·ap (ap = **radial** depth) plus a final level minP. For each z interval where P < lv: plunge G1 X, cut G1 along Z (+Z, towards the chuck), then a 45° retract (X + 2·retract, Z − retract), then rapid out.
  - **roughProfile:** P + o, o = (k − 1)·ap. **This is a radial offset, not a normal offset.** The chip thickness on a slope is ap·cosα: on a 45° slope that is 0.707·ap, and on a vertical wall the offset is 0. The comment "sabit talaş kalınlığı" (constant chip thickness) is wrong. The last pass (o = 0) is the same path as contourPass, so it is cut **twice**. **MEDIUM**
  - **roughFace:** Z slices of width ap. Each slice is a radial plunge down to max(P) in that slice. The insert's minor edge (κr = 93° → 3°) engages ap axially. There is no check that ap is less than the usable minor-edge length. With a 35° V insert and ap = 1 this is risky. **MEDIUM**
- **Problems:**
  - In roughLevels, interior plunges (`a ≠ iStart`) run at the full feed F. The comment says the slope is within the back clearance, but plunge feed is normally 0.3–0.5·F. **MEDIUM**
  - The rough ap default is 1.0 **radial** (= 2 mm on diameter). That is plausible for Ø20, but the unit is not shown in the UI or the parameter. **LOW**
  - Neighbouring gang tools and holder collision: the holder is not modelled in the envelope. Only the insert is (insertEdges). **[UNVERIFIED]** STATIONS yPos and holder dimensions. **MEDIUM**
- **Tests:** a 45° taper with roughProfile, ap = 1: the normal distance between passes should be ≥ 0.9·ap (it fails today). Plunge feed < F. In roughFace, ap must not exceed the edge length.

## 3. Finish turning / profile turning (GEN.finish)

- **Algorithm** (`generators.js:299-317`): P = noseTipPath(env, rn) with no allowance. contourEntry: rapid at Z −0.5 to X = 2·P(−0.5), which is near the centre. Then the contour runs out from the centre: the front face is cut in +X, then the OD in +Z. fitSegments uses tol 0.002 and fits G2/G3 arcs. The pass ends with G1 X(barDia + 0.6) at zEnd = L + 0.5w.
- **Assessment:** the imaginary tip path is correct for arcs and tapers. The Minkowski max over sampled data at 0.001 mm is accurate enough. The front face is cut from the centre outwards (+X). Under G96 the rpm starts at maximum. That is acceptable, but at the centre vc = 0 in practice.
- **Problems:**
  - **The finish pass ends at zEnd = L + 0.5w** and, in the cutoff zone, rises at G1 to X barDia + 0.6. The bar wall is at L + 0.6w, so with w = 2 the gap is 0.2 mm, and only on the nose. If the cutoff width changes, or the rough insert has a larger rn, the margin shrinks (allowZ = 0.05 with rn 0.4 is still positive). **LOW-MEDIUM**
  - In K mode the fixed rpm (section 0) hurts finish quality on small diameters. **MEDIUM-HIGH** (repeated from section 0)
- **Test:** for a Ø10→Ø6 R1 profile, compare the finish path against the analytic imaginary-tip path (error < 0.003). Check the end-of-pass clearance against the cutoff zone for w ∈ {1.2, 3}.

## 4. Grooving (GEN.groove / findGrooves)

- **Algorithm** (`generators.js:320-391`): hAt(Z) = maximum real profile under [Z, Z + w], with the front-edge reference (in the post, zRef 'back' adds +w: `fanucStar.js:166`, and the sim is consistent: `stockSim.js:199-203`). Rough plunges step at ≤ 0.8w, going down to h + allow (**allow is radial**). The finish plunges at z0, then side-turns the floor in +Z, then retracts at span.
- **Problems:**
  - The **`peck` parameter is defined (defaultParams) but not used.** Deep grooves get no chip breaking or pecking. **MEDIUM**
  - **There is no side-wall allowance.** The first and last rough plunges go exactly to z0 and z1 − w, so the walls are cut to final size during roughing, and the finish only cleans the floor. Blade deflection shows up directly as wall error. **MEDIUM**
  - The blade corner radius (noseR 0.1) is ignored in hAt and in the sim. Fillets of rn remain in the groove corners and the bottom profile is off by rn. **LOW**
  - groove `allow` is radial while rough `allowX` is a diameter. The units are inconsistent. **LOW**
  - In `GEN.groove`, `findGrooves(ctx)` takes no turnTool argument, so it uses a default 35° envelope. If the real finishing tool is different, a groove can be missed or mislabelled. **LOW**
- **Tests:** with peck > 0, check for a peck retract. With wall allowance, the first plunge Z should be z0 + allowZ. A test covering a corner radius.

## 5. Threading (GEN.thread / threadPasses / threadStartZ)

- **Algorithm** (`generators.js:393-453`, `cuttingData.js:56`): h = 0.6134·P. The final X is d − 2h. For M6×1 that gives 4.773, which equals the ISO 68-1 external minor diameter d3 = d − 1.22687P. **Correct.**
  - threadPasses: N = max(4, ceil((h/first)²)), d_i = h·√(i/N). This is constant chip area, and the first pass is ≤ first. **Correct.** Spring passes repeat h.
  - G76: P(m)(00)(60), Q dmin µm, R allow; second block X Z R0 P(h µm) Q(d1 µm) F. **The format matches FANUC 0i two-block G76.** m = spring + 1. The 60° angle means flank infeed. Chamfer r = 00 means no pull-out.
  - G92: **radial** infeed. For P ≥ 1.5 this is prone to chatter. **LOW-MEDIUM**
  - rpm: constant G97 from vc·1000/(π·d), capped at 10000 [VERIFIED].
- **Problems:**
  - **The acceleration distance is too short. HIGH.** The start is z0 − max(2P, 1.5). The usual FANUC estimate is δ1 ≈ n·P/1800 × 3.605 (servo time constant 0.033 s **[ASSUMPTION]**, parameter unknown). For M8×1.25 at vc 80: n = 3183, δ1 ≈ 7.97 mm, but the code allows 2.5 mm. **The pitch at the start of the thread will be wrong.** Either lower n so that δ1 ≤ the available run-up, or extend the start.
  - **The deceleration distance δ2 at the thread end is not modelled.** The thread ends exactly at f.z1 with no pull-out (r = 00), and the relief-groove check only looks for a shoulder (`generators.js:446-449`). It does not require that the relief groove length be ≥ δ2. **MEDIUM**
  - The thread major diameter is the nominal d. Practice (6g) turns the OD 0.1–0.2 mm under. That belongs to the envelope/feature, not to the thread operation, but the user is not warned. **LOW**
  - There is no check of rpm·P against the maximum cutting feed (**[UNVERIFIED]**, parameter 1430/1432). **LOW**
  - The sim threadLower models a sharp 60° V with a fixed ±1.2 width and ignores the tip radius. **LOW**
- **Missing data:** the 0i-TD servo time constant and thread acceleration parameters, and the thread insert profile (partial vs full profile).
- **Tests:** δ1 ≤ available run-up (verify numerically). G76 block string for M6×1: `G76 P020060 Q50 R0.05` and `G76 X4.773 Z.. R0. P613 Q150 F1.`. The pass count and depth series for M8×1.25 with first = 0.15.

## 6. Parting off (GEN.cutoff, kayar p1Cut)

- **Algorithm** (`generators.js:638-659`, `kayarTemplate.js:51-66`): Z = L + backStock (front-edge reference). With `bladeRef='back'` the post adds +w, giving **Z = L + w + backStock** (`fanucStar.js:166`, `project.js:138`). G1 runs to cutX0 = 2·r(L) + 0.4 at **2F**, then to endX = −0.4 at F. rpm is constant at the bar diameter. With pickoff: M82/M40 synchronisation and WAITs.
- **Shop rule (user):** chuck-side edge, Z = L + w + 0.1. **The code gives L + w + backStock, and backStock defaults to 0.** The 0.1 face allowance only appears if the user enters backStock = 0.1 and adds backTurn (`program.js:163` errors when backTurn is missing). **MEDIUM.** The default should match the shop rule, or the UI should explain it.
- **Problems:**
  - **The 2F approach cuts real material. HIGH.** Rough/finish only reach zEnd = L + 0.5w. The blade spans [L, L + w], so on [L + 0.5w, L + w] the stock is still at R0 (bar). Between barDia and cutX0 the blade cuts with half its width at **double feed**. Example: Ø20 bar, Ø6 part end → 7 mm radial at half width and 2F. That is an asymmetric load on the blade, risking deflection or breakage and an angled back face.
  - No feed reduction near the centre (usually 50 % below about Ø1–2). No front or back chamfer option. **MEDIUM**
  - The throw when backStock > 0.5w is an arbitrary rule. **LOW**
  - Without a part catcher or pickoff, the pip and the drop are not handled (only endX). **LOW**
- **Tests:** the cutoff Z in the post for bladeRef = 'back' and w = 2 must be L + 2 + 0.1 (the shop rule). In the 2F segment, simulate removed volume = 0 (fails today). The feed is reduced over the last ~1 mm.

## 7. Back turning (GEN.backTurn)

- **Algorithm** (`generators.js:1129-1176`): G55, sub M3 + G96, maxRpm = min(9000 [VERIFIED], stock). The mirrored profile goes through turnableEnvelope and noseTipPath, the same as the front. Face passes: n = ceil(bs/ap), with X ending at −2rn − 0.1. Then roughLevels (retract 0.3), then a finish pass made of lines only (no arcs, which avoids G2/G3 direction ambiguity in the mirrored frame, a reasonable choice). zLim = L − grip − nut.len − 1.
- **Problems:**
  - Sub spindle M3 and back-tool mounting orientation are **[UNVERIFIED]** (see section 0). **HIGH (data)**
  - Power on the sub at 0.55 kW [VERIFIED] is not checked. **MEDIUM**
  - Collet nut dimensions and the 1 mm clearance are **[UNVERIFIED]**. **MEDIUM**
  - Approximating arcs with lines only (tol 0.002) produces long programs, but this is acceptable. **LOW**
- **Tests:** with bs = 0.1 and ap = 0.5, one face pass ending at Z = 0. zLim against the nut clearance. Sub rpm never above 9000.

---

## Prioritised list

1. **HIGH:** Cutoff 2F approach: half the blade width cuts bar material at double feed (`generators.js:654`, `kayarTemplate.js:59`). Fix: run the approach at F, or extend rough/finish to L + w, or rapid only down to barDia + 1.
2. **HIGH:** Thread acceleration distance of 2P/1.5 mm is too short (δ1 ≈ 8 mm for M8×1.25 at 3183 rpm). Fix: add a δ1/δ2 check and lower rpm or extend the start (`generators.js:427-453`).
3. **HIGH (data):** M3 direction and holder hand / mounting orientation for main and sub are unverified. Confirm with the sample programs.
4. **MEDIUM-HIGH:** The K post converts G96 to a fixed rpm at the bar diameter, so vc collapses on small diameters (`fanucStar.js:216-230`).
5. **MEDIUM:** The cutoff Z default does not apply the shop rule L + w + 0.1 (backStock defaults to 0).
6. **MEDIUM:** Grooving: `peck` is unused, there is no wall allowance, and the walls are cut to final size during roughing.
7. **MEDIUM:** roughProfile uses a radial offset where it claims a normal offset (thin chips on slopes), and its last pass duplicates contourPass.
8. **MEDIUM:** Plunge at full F (roughLevels interior plunges, roughFace) and no check of ap against the edge length.
9. **MEDIUM:** No kc power check (sub 0.55 kW). No δ2 / relief groove length check at the thread end.
10. **MEDIUM:** The program header does not say that offsets must use R = 0 (CAM compensation, G40).
11. **LOW:** Corner radius ignored in grooving and parting, inconsistent allowance units (radial vs diameter), dead code in turningData, no feed reduction at the facing centre, G92 radial infeed.
