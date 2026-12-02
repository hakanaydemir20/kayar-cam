# Devam notu

> **DEVAM EDİYOR (2026-11-19):** Kullanıcı "devam" dedi; Codex Tauri geçişini sürdürüyor (CARGO_BUILD_JOBS=2).
> Yarım kalan: Codex Tauri geçişi `../kayar-cam-desktop` (Rust kuruldu, `src-tauri` derlemesi bellek yetersizliğinden durduruldu). Görev metni: Claude scratchpad `codex_tauri.txt` (kaynak: kayar-cam → kayar-cam-desktop; web sürümü korunur; yedek `../YEDEK/kayar-cam-web-2026-11-19`). Devam ederken önce klasördeki mevcut durumu kontrol et, baştan kopyalama.
> Geliştirme sunucusu kapalı (bellek). (Claude ⇄ Codex el değiştirme)

Son güncelleyen: Claude (Volkan, toparlama) · 2026-11-19 · Dal: `web/masaustu-oncesi` · Commit/push yapılmadı.
Belge dizini: `docs/README.md`.

## 1. Son yapılanlar
- **Elle G-kod simülasyon düzeltmeleri — BESLEME KAPAK KILIDI rev 17 (Claude yan oturum, 2026-11-20)**. Commit yok.
  1. *Sahte çarpışma* — kök neden: MCP `pipeline()` G-kodu proje **kopyasında** yorumlar, `verify.mjs` stoğu asıl projeyle kurar → `m.state.tool !== project.tools[i]`, `s.tool === act1` tutmaz, aktif takımın kesici bölgesi (T06, T31) parçaya çarpma sayılır. Düzeltme: `collision.js` `sameTool()` (kimlik ya da `id`+`num`).
  2. *Çapraz parmak freze yan kesmesi* — kök neden: `applyRadial` takımı yalnız dışarıdan dalan uç sayıyordu (cosΔ≤0 ışınları atlanır, yeni yarıçap h/cosΔ) → Y kaçıklıklı, eksenden geçen (X−7.2) yan kesmede kiriş yerine yay/oyuk. Düzeltme: düz uçlu freze için kesin ışın–takım kesişimi `Stock.applyRadialFlat` (+ hücre başına tek "iç boşluk" aralığı `hLo/hHi`: içte açılan boşluk sonraki dış kesimle birleşir). Küre/konik uç eski yolda.
  3. *compare_to_part HEDEF_YOK* — `set_manual_gcode` STEP'i korur; `mcp/target.mjs` `hasStep()`, `verify.mjs`, `step.mjs` (gcode projesinde STEP yeniden yüklenir), `workers/jobs.js` (Verify) STEP varsa karşılaştırır.
  4. *simMill* — `selRegion` r < 0.2·rmax noktalarını C aralığına katmaz; birleşik seçim tam tur ama yüzeyler tek tek dar ise her yüzey kendi C aralığında işlenir (`simMillGeom` → `regions`); tam tur olmayan bölgelerde 360° kaydırma kapalı (C birikmesi yok). Yeni strateji `flank` (yan kesme, sihirbazda "Yan kesme"): eksene paralel düzlem (`axialPlane`), sabit C = 90° − θnormal, Y = c + R (+pay), uç kirişin ötesine; oyma kontrolü bütün parça bulutuyla; düzlem değilse açık hata.
  - Değişen: `src/sim/{collision,stockSim}.js`, `src/ops/simMill.js`, `src/ui/simMillWizard.js`, `src/workers/jobs.js`, `mcp/{target,step}.mjs`, `mcp/tools/verify.mjs`; yeni testler `tests/manual-sidecut.test.js` (4), `tests/simmill_flank.test.js` (7).
  - **Selçuk doğrulaması (bağımsız kontrol)**: regresyonlar düzeltme geri alınınca başarısız, düzeltmeyle geçiyor. Rev 17 (`current.kcam`) STEP'e karşı, işaretli yüzeyler z ≥ 0.7: yüzey 9 +0.0013, 11 −0.0052, 12 +0.0009 mm; yüzey 15 eksene yakın dik kenarda radyal −0.03 (θ≈265°, normal yönde ≈0.005 mm; ızgara 1.07°). z < 0.7'de STEP zarfı ön kenarda örneklenemiyor (ölçülemeyen). Çarpışma 0. simMill rev 17: yüzey 9 flank → 17 satır, C90 Y3.568 Z4.796 (elle programla aynı); yüzey 11 (60° eğik) flank'e uygun değil → açık hata; 9+11+12+15 parallelZ 1090 satır, C −80…363° (önce 0–3603°).
  - Testler: hedefli Vitest 13 dosya 111/111 + simMill/çarpışma/MCP 49/50 (tek hata bilinen `sarmal bitiş turu`); `stock.test` "makul sürede" paralel yükte bir kez aştı, tek başına 2.5 s/8 s geçti. `node tests/realprograms.mjs` 80/80 hatasız.
  - **Rev 20 (tam P1+P2)**: yeni kodla çarpışma 0. Eşin gördüğü "parça Z9.4'te bitiyor" eski kimlik eşleşmesiyle birebir yeniden üretildi (sahte çarpışmaların `crashCut`'ı parçayı kesiyordu) → düzeldi. Ek hata: elle G-kodda örtüşen çevrim kapalıydı (koşul `pickoff` işlemi arıyordu) → P2 T21 arka deliği havada. `stockSim.js` `gcodeOverlap()`: $2'de G131'den önce G130 (G55) kesimi varsa örtüşen çevrim. Sonuç: arka delik Ø4.804 önceki parçada, atma olayı var, parça boyu 21.528 (#530+#120, bıçak ayna tarafı kenarı). Program bulguları (sim hatası değil): `X5.Z21.6` çıkışı VCGT 35° arka kenarıyla pahı oyar (z=21.0 Ø5.774; tutucu açısı kütüphane varsayımı, BİLİNMİYOR); G83 W4.859 uç derinliği → tam çap 18.1'de başlıyor, STEP z=16.7'de tam çap bekliyor (iç eksik 2.18 mm).
  - **Eşitleme (2026-11-20)**: iç boşluk işini cnc-cam-f6 oturumu `Stock.cutCell/cellInner` ile genelleştirdi (bu oturumun `hLo/hHi` mantığı oraya taşındı; korunur). Sahte çarpışma (`collision.js sameTool`), HEDEF_YOK (`mcp/{target,step}.mjs`, `mcp/tools/verify.mjs`, `workers/jobs.js`), simMill (`simMill.js`, `simMillWizard.js`) ve testler (`manual-sidecut`, `simmill_flank`) `../kayar-cam-desktop`'a da kopyalandı (fark yalnız bu değişikliklerdi). Testler: kayar-cam 36/36, kayar-cam-desktop 46/46 (radial-through dahil), realprograms 80/80, rev 20 çarpışma 0. `app.js` reviveStep değişikliğine dokunulmadı. Açık: `inspect.js` ve `compare` iç boşluğu kullanmıyor.
  - Sıradaki: çalışan MCP sunucusu eski kodla — yeniden başlatılmalı. `../kayar-cam-desktop/src` bu değişiklikleri içermiyor (ayrı kopya) — eşitlenmeli. `view3d/machineMesh.js` canlı takım vurgusu hâlâ nesne kimliğiyle (yalnız görsel).
- **Yapay zekâ köprüsü (Codex, 2026-11-19)**: Masaüstü STEP, işaret ve revizyonu `current.kcam` dosyasına yazar. MCP önerileri dosyaya atomik uygular ve eski revizyonu reddeder. Masaüstü eşitler, etiketi gösterir ve Ctrl+Z ile geri alır. `src/ui/{app,markMode,projectBridge}.js`, masaüstü `src-tauri/src/main.rs` ve Cargo dosyaları, `mcp/{server,projectFile,engine,store,step,target}.mjs`, `mcp/tools/{read,edit,marks,verify}.mjs`, `src/sim/stockSim.js`, `tests/mcp-{tools,ai-bridge}.test.js` ve kullanım/kod haritası güncellendi. Proje kökünde `.mcp.json`, Codex kullanıcı ayarında `mcp_servers.kayar-cam` eklendi.
- **Köprü doğrulaması**: Her iki klasörde hedefli Vitest 13/13 ve Vite build başarılı. Stdio `tools/list` 20 araç döndürdü. JavaScript eşitlemesi sahte Tauri IPC ile ilk kayıt, dış yükleme, bildirim ve geri almada sınandı. Selçuk incelemesinin ardından yerel kayıtta geri alma zinciri kapatıldı. Altıgen STEP'te yüz 4 için üretilen P1 freze bloğu simülasyonda kalan talaşı azalttı ve varsayılan toleranslarda fazla kesim 0 çıktı.
- **Sıradaki adım**: Claude'un paketlediği Tauri uygulamasında gerçek IPC ile aç → işaretle → öner → onayla → bildirimi gör → Ctrl+Z senaryosunu dene. STEP karşılaştırması radyal ızgara kapsamındadır. Alın ve bazı iç yüzeyler örneklenemez. T35 eşlemesi mevcut makine modelinde BİLİNMİYOR.
- **Yapay zekâ asistanı A0 + A1 (MCP, bağımsız mod)**: yeni `mcp/engine.mjs` (openProject/saveProject/newFromExample/pipeline/summarize), `mcp/store.mjs` (ProjectStore: propose/apply/reject/undo, geçmiş ≤50, `ESKI_ONERI`), `mcp/server.mjs` (stdio MCP "kayar-cam"), `mcp/tools/read.mjs` (get_machine, get_project, list_op_types, list_tools, generate_nc, explain_line), `mcp/machineStatus.json`, `mcp/codeGlossary.json` (hepsi "gözlenen"), `mcp/register.mjs` + `mcp/hooks.mjs`; testler `tests/mcp-engine.test.js` (4), `tests/mcp-tools.test.js` (5) → 9/9 geçti (`--maxWorkers=1`). Bağımlılık eklendi (onaylı): `@modelcontextprotocol/sdk` ^1.32.2, `zod` ^4.6.7. src/ değişmedi. explain_line `line` = P1/P2 dosyasında 1 tabanlı satır (`%` = 1). Kullanım: `docs/YAPAY_ZEKA_ASISTANI.md` "MCP kullanımı". Gözlem (mevcut davranış, düzeltilmedi): `splitChannels` dosya adından Türkçe harfleri siliyor ("Örnek Pim" → `RNEKPIM-P1`). Sonraki: A2 (değiştiren araçlar + apply_change/undo araçları), Selçuk özeti.
- **Donma düzeltmesi — hesap worker'ı + ilerleme çubuğu**: `src/workers/compute.worker.js` (`?worker&inline`), `computeClient.js` (`runJob`/`cancel`, tür başına tek iş, Worker yoksa senkron yedek, `cloneSafe`), `jobs.js` (`simMillAnalyze`, `stockRunAll`); `src/util/progress.js` (`report`/`phase`/`setProgressHook`); `src/ui/progressBar.js` (“Hesaplanıyor… %NN” + İptal, `.cprog` stili). Verify, Ölçüm, Koddan parça worker'da (async). Simültane sihirbaz: aşama geçişinde hesap yok, “Strateji ve ayarlar” → **Hesapla** (worker) → İşlemi oluştur; değişiklik sonucu geçersiz kılar. `simMill.js`: geometri aşaması `simMillGeom` + önbellek (`simMillGeomKey`, içerik özeti `meshHash`) → runPipeline Hesapla sonucunu yeniden kullanır. Test: `tests/worker-progress.test.js` 7/7; hedefli set yalnız bilinen `sarmal bitiş` hatası; build tamam. Kalan ana iş parçacığı yükü: `runPipeline` (önbellek ıskasında genSimMill), `buildScene` içindeki `buildTarget`, oynatmada `StockSim.seek`. Tarayıcıda elle denenmedi.
- **Düzenlenebilir Yol1/Yol2 kanal editörleri**: `src/ui/gcodeEditor.js` → `ChannelCodeEditor` (iki ayrı editör), `splitChannelLines`, `joinChannelTexts(p1, p2)`; ▶ birleşik metni yeniden yorumlar.
- **Ölçüm penceresi**: `src/sim/inspect.js` (`profileRows`, `partRange`, `profileElements`, `probeAt`, `sectionAt`, `volumes`) + `tests/inspect.test.js`.
- **Manuel mod ızgarası**: `stockSim` ızgarası program Z'sini 400 mm'ye kadar kapsar.
- **Simültane freze sihirbazı**: sıfır hareket üretildiğinde daha açık hata (`src/ui/simMillWizard.js`, kurulum `src/ops/simMillSetup.js`).
- **Selçuk QA aracı**: `tests/selcuk/simpairs.mjs` (gerçek çiftleri manuel moddaki gibi simüle eder; örnekler repoya kopyalanmaz), `dbg.mjs`/`dbg2.mjs` hata ayıklama betikleri. Sonuçlar: `docs/SELCUK_SIMULASYON_TEST.md`.
- **SÜRÜYOR (başka ajan)**: küresel uçlu parmak freze Ø2–6 — `toolLibrary.js`, `toolGeom.js`, `simMill.js`, `stockSim.js`, `toolMeshes.js`, `toolArt.js`, `app.js`, yeni `tests/ballmill.test.js`. Bu dosyalara paralel dokunma.
- Önceki: Task 03 denetimi (`MUHENDISLIK_DOGRULAMA_RAPORU.md` + `denetim/`), takım kütüphanesi gereksinimi, Beyza/Volkan rolleri, kinematik şema, web arşivi (PR #1 → `main` `ec36521`).

## 2. Açık hatalar (öncelik sırası)
**P1 — Selçuk simülasyon hataları** (`SELCUK_SIMULASYON_TEST.md`)
1. Manuel modda kesme kalemi T1 tornalama takımı gibi simüle ediliyor.
2. Ayrılma (parça kopması) görünür çubuk boyuna göre kontrol ediliyor.
3. Ön G83 delik delinmiyor.
4. Takım çapı yorum satırından alınıyor (güvenilmez).
5. P2 işlemleri stoğa uygulanmıyor.

**P1 — simMill sarmal bitiş açısı**: Z0–5, adım 2, R5 → beklenen C1260°, üretilen C1260,689654° (açısal adımla örnekleme + son 360° eklemesi). `tests/simmill_flat.test.js` başarısız; Pages yayını bu teste bağlı (çalıştırma 44467070121). Kabul: hedef açıda bitir, son tur sabit Z'de <3° adım, dışa aktarılan P1 tekrar yorumlanıp C sürekliliği karşılaştırılsın.

**P2 — Performans**: `tests/fuzz.test.js` tohum 8/16/24/29 >60 s zaman aşımı. Verify (stok+çarpışma) 14 operasyonda ~12,4 s. `npm run test:ui` Düzlük Frezeleme tıklamasında 30 s zaman aşımı.

**Onay bekleyen denetim KRİTİK'leri** (`MUHENDISLIK_DOGRULAMA_RAPORU.md`):
- K1 makine modeli 4 mil/eşit adım ↔ Var.04 beş bağımsız mil.
- K2 atölye P2: alma yokken M99 / N100 alma bloğu yok; P1 M99P99 döngüsü, iki kanalda M200 — yorumlayıcı hata vermiyor (Selçuk dışa aktar/içe al ile tekrarladı).
- K3 Star katalog profili hâlâ seçilebiliyor, kodlar bu makinede farklı işlevde.
- Sonra: kesme kalemi yaklaşması, kılavuz kontrolleri (bulgu 7, 10).

## 3. Kullanıcı onayı bekleyenler (onaysız kod düzeltmesi YOK)
- `MIMARI.md`, `makine-yapilandirma.md`, `variation04-takim-yerlesimi.md`, doğrulama raporu düzeltmeleri.
- Takım kütüphanesi kapsamı (`TAKIM_KUTUPHANESI_GEREKSINIM.md` §7: ilk takım aileleri, kalıcı kütüphane).
- Pages yayın düzeltmesi (sarmal testi) için kullanıcı yanıtı.
- Windows masaüstü önerisi (.NET/WPF, Open CASCADE) — Pages doğrulandıktan sonra ayrı dalda.

## 4. Kullanıcıdan beklenen veri
Variation 04 görseli (`makine çizimi/`), eksen strokları, T31–35 mil verileri (merkez, eksen, yön, devir, T/ofset), M kodu listesi, FANUC parametre 5101/5114/5200/5213/3403, O9012/O7000, C geri sarma ve bileşik ilerleme davranışı.

## 5. Test durumu
- Son tam Vitest: **354/359** — 1 bilinen sarmal hatası + 4 fuzz zaman aşımı. (Bellek düşük: hedefli koş, `--maxWorkers=2`.)
- `node tests/realprograms.mjs`: 80/80 çift hatasız, 4 uyarı, 25 eşsiz dosya çift testine girmez.
- `python -m pytest analiz -q`: 83 geçti. `npx vite build`: başarılı.

## 6. Notlar
- ÖNCELİK (kullanıcı): simültane işleme (`src/ops/simMill.js`). Testler `simmill`, `simmill_flat`, `simmill-setup`. Bozma.
- İncelenmedi: `local/codexAnalysis.js` (Codex vite eklentisi).
- Kısıt: Hakan — sabit Y ofsetli X–Z–C kesme doğrulandı; STEP kesitinde dar çıkıntı/C dikişi için toleranslı fazla/eksik kesim ölçümü açık.

## 7. Sıradaki adım
Küresel freze işi bitince Selçuk doğrulaması (`SELCUK_DOGRULAMA.md`). Ardından kullanıcı onayıyla: Selçuk P1 simülasyon hataları → sarmal bitişi → KRİTİK 2/3. Her düzeltmeye regresyon testi.

## Bekleyen (kullanıcı, 2026-11-20)
1. Stok iç boşluk (hLo/hHi, çok aralıklı ızgara) — başka Claude oturumu üzerinde çalışıyor (stockSim.js). Tek oturum çalışsın.
   Test: masaüstü current.kcam, T31 C270 eğik kesim (X-7.2, Y−1.578→4.9, Z−1.5→5.18): Z0.5 kesitinde yalnız dış kenar şeridi kalmalı. Hata ayıklama: tests/selcuk/dbg_radial.mjs.
2. ARDINDAN: delik delme sonrası 3D görüntü çok kötü (çapraz/radyal delik ışın ızgarasında yıldız/kama gibi görünüyor; eksenel delik kenarı). stockMesh.js'te iç boşluk ve delik duvarının düzgün çizimi + gerekirse delik için analitik silindir yüzeyi. Masaüstüne aktar, paketle, kur.
