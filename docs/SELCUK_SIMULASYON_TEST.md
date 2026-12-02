# Selçuk — G-kod simülasyon motoru testi (gerçek atölye programları)

Tarih: 2026-11-19 · Rol: bağımsız QA (docs/SELCUK_DOGRULAMA.md) · `src/` değiştirilmedi.

## 1. Yöntem

- Kaynak: `../örnek cam dosyaları/` (yalnız okundu, repoya kopyalanmadı). `MAIN TARAFI` / `SUB TARAFI` başlığına göre eşlenen **80 P1/P2 çiftinin tamamı** simüle edildi.
- Manuel mod kullanıcı akışının birebir taklidi (`openBlankGcode` + `runManual` + `openInspect`):
  `makePart(source:'gcode', L=30 "görünen çubuk boyu")` → `newProject` (varsayılan takımlar/post/makine) → `P.ops=[]`, `P.stock.barDia = #531−1` →
  `joinChannelTexts(P1,P2)` → `simulateText` → `new StockSim(P, sim).runAll()` → `profileElements / probeAt / sectionAt / volumes` + `derivePart`.
- Kabuk: `tests/selcuk/simpairs.mjs` (+ `register.mjs`/`hooks.mjs`: Node'da JSON importu için), hata ayıklama: `tests/selcuk/dbg.mjs`, `dbg2.mjs`.
  Çalıştırma: `node --import ./tests/selcuk/register.mjs tests/selcuk/simpairs.mjs [--fine] [--only=K1,K2]`; ortam: `TOOLS=auto` (T1'i C/OFF kesici yapar), `LEN=530` (görünen boy = #530).
- Karşılaştırma ölçütü: parça boyu ↔ `#530`, bitirme çapları ↔ P1'deki `G1 X` değerleri (X çap), delikler ↔ takım yorumu (Q5.5 MAT vb.), ayrılma/transfer/atma olayları.
- Önceden belirlenen tolerans: boy ±0.10 mm (ızgara dz 0.05 + kesme kenarı), çap ±0.02 mm.

Ek komutlar:
- `npx vitest run tests/inspect.test.js tests/channel-view.test.js` → **2 dosya, 6 test geçti** (12.6 s).
- `node tests/realprograms.mjs` → **80 çift, 80 hatasız** (yalnız 4 uyarı grubu: yay R küçük ×2, G2/G3 R/I/K yok ×1, "O" harfi sıfır ×1; 25 tek dosya eşsiz).
  Not: bu betik `tools: []` ile çalışır; manuel modda projenin varsayılan takımları kullanıldığı için aynı programlarda 19 çiftte hata çıkıyor (bkz. H-3).

## 2. Özet sonuç (80 çift, varsayılan manuel mod)

| Ölçüt | Sonuç |
|---|---|
| Yorumlayıcı istisnası | 0 |
| Senkron kilitlenme (M200/M82/M40/M41) | 0 — tüm çiftlerde P1/P2 süreleri 0.3–0.4 s farkla bitiyor |
| Hata içeren çift | 19 (hepsi `Y1 strok dışı −2xx` veya `X1 strok dışı 206`) |
| Çarpışma bildiren çift | 78 / 80 (çoğu 14–35 adet; O7553-0005: 303) |
| Parça ayrıldı (`separated`) | **0 / 80** |
| Alt iş miline transfer / P2 arka işlem uygulanan | **0 / 80** |
| Eksenel delik (iç çap) bulunan | **0 / 80** (en az 10 programda kesilmemiş `/` olmayan G83 var) |
| Boy − #530 | 64 çiftte **+1.08…+1.32 mm** (sistematik), 6 çiftte negatif (−9.4…−0.95), 2 çiftte "malzemeye dokunmuyor" |
| Çevrim süresi | 49.6 s – 732.5 s (O1616, Ø15×104 mm); uzun parçalarla orantılı, makul |
| Izgara kapsamı | `dMax = max(L+w+12, zmax+w+2)` → en uzun OMENTESEPIM (#530=195): dMax 201.1 ✓; tüm çiftlerde P1 en uzak Z kapsandı |
| Performans (StockSim.runAll) | medyan 0.79 s, maks **79.2 s** (O553867), toplam 492 s; 8 çift > 10 s |
| İnce ızgara (dz 0.02, nth 720) | O00152801: boy 1.750 → 1.760 (Δ0.01), süre aynı (~75 ms); fark ızgara adımı içinde |

## 3. Çift tablosu (seçme 24 çift; tamamı `tests/selcuk/simpairs.mjs` çıktısında)

Boy = `profileElements` aralığı (ön alından ayrılmaya). Δ = boy − #530. "Çap ✓" = bitirme `G1 X` değeri profil silindirinde bulundu.

| Çift | Ø çubuk | #530 | Boy | Δ | H/U | Çarp. | Delik | Çevrim s | Stok ms | Not |
|---|---|---|---|---|---|---|---|---|---|---|
| O00152801 | 7 | 4.65 | 5.95 | +1.30 | 0/0 | 30 | – | 66.3 | 670 | Ø2.92 ✓ (X2.4 kesme hazırlığı); uçta V-uç izi |
| O001361 | 5 | 6.05 | 7.35 | +1.30 | 0/0 | 17 | G83 var, 0 | 76.7 | 502 | Ø2.98 ✓ (X1.98 değil: o pah) |
| O00020732 | 15 | 16.5 | 17.6 | +1.10 | 0/0 | 1 | – | 178.7 | 23 258 | yavaş; düzlük (`*`) görünür |
| O00088732 | 5 | 38 | 39.1 | +1.10 | 0/0 | 1 | G83 var, 0 | 148.3 | 9 584 | 158 dönmeyen satır (C ekseni) |
| O00173817 | 11 | 34 | 30.25 | −3.75 | 5/0 | 4 | Q5.5 G83 Z5 → 0 | 120.6 | 895 | X1 strok 206; ön delik yok |
| O00200967 | 5 | 46.98 | 47.6 | +0.62 | 0/0 | 32 | – | 184.8 | 539 | ön alın T0.105 (sivri uç) |
| O00240486 | 7 | 68 | 69.2 | +1.20 | 0/0 | 7 | – | 244.6 | 739 | Ø5.85 ✓ |
| O00271804 | 15 | 41 | 42.1 | +1.10 | 0/0 | 22 | – | 172.5 | 750 | Ø10.376 ✓ (X10.375) |
| O00329149 | 7 | 16 | 17.1 | +1.10 | 0/0 | 14 | – | 117.0 | 4 446 | Ø2.951/Ø5.401 ✓, 203 dönmeyen satır |
| O10091417-7 | 7 | 11.5 | 12.6 | +1.10 | 0/0 | 33 | – | 133.8 | 5 496 | |
| O101786 | 11 | 57 | 56.05 | −0.95 | 6/1 | 11 | – | 319.3 | 47 765 | Y1 strok −204; çok yavaş |
| O102643 | 11 | 57 | 58.1 | +1.10 | 6/1 | 8 | – | 197.5 | 737 | Y1 strok −236 |
| O109960 | 7 | 16 | 6.6 | −9.40 | 0/0 | 19 | – | 151.2 | 6 393 | erken "kesik" algısı |
| O1616 | 15 | 104 | 104.1 | +0.10 | 0/5 | 8 | – | 732.5 | 1 004 | G2/G3 R yok uyarısı |
| O553867 | 17 | 51 | 52.1 | +1.10 | 0/0 | 29 | – | 381.9 | **79 160** | en yavaş |
| O7553-0005 | 7 | 50.3 | 51.4 | +1.10 | 0/0 | **303** | – | 387.6 | 23 514 | |
| ODERLINBORU | 7.5 | 21.65 | – | – | 6/0 | 6 | G83 Z23 → 0 | 114.2 | 1 166 | "kod malzemeye dokunmuyor" |
| OSD-BESLKPGIANAPIMBRCKCK | 11 | 4.2 | – | – | 0/0 | 16 | – | 144.5 | 19 499 | "kod malzemeye dokunmuyor" |
| OMM-0000-20934 | 5 | 2.05 | 0.10 | −1.95 | 0/0 | 30 | G83 Z3 → 0 | 100.2 | 739 | parça kaybolmuş |
| OM10 | 9 | 31 | 21.6 | −9.40 | 0/0 | 20 | – | 135.1 | 4 894 | |
| ONEVPAPIM | 11 | 33.5 | 29.75 | −3.75 | 0/0 | 2 | – | 105.9 | 429 | |
| OMENTESEPIM | 14 | 195 | 196.1 | +1.10 | 0/0 | 8 | – | 355.6 | 821 | ızgara kapsamı ✓ |
| OQ12.7x10.4Q1.6 | 15.8 | 10.32 | 11.4 | +1.08 | 0/0 | 17 | – | 148.3 | 46 531 | |
| OSD-KESIKIGNE | 11 | 40 | 41.0 | +1.00 | 0/0 | 0 | – | 124.8 | 590 | Ø9.775 ✓ |

Kontrol deneyi (`TOOLS=auto`, T1 = C/OFF kesici, genişlik #528): O00152801 boy **4.75** (Δ+0.10), O00200902 12.6 (+0.10), OSD-KESIKIGNE 40.0 (0), O001361 6.15 (+0.10); stok süresi 5–6× kısaldı. Yine de `separated=false`.
Kontrol deneyi 2 (`TOOLS=auto LEN=530`): 4/4 çiftte ayrılma + `pick` olayı oluştu; fakat O00152801 boyu 4.75 → **1.75** (H-4).

## 4. Bulgular (önem sırasıyla)

### KRİTİK-1 — Manuel modda atölye kesicisi T100 (C/OFF) tornalama takımı olarak simüle ediliyor
- Kaynak: `src/sim/interpreter.js:64-70` (`getTool`: önce `toolByNum`, proje takımı varsa `autoTool` hiç çağrılmaz) + `src/project.js` varsayılan takım listesi (T1 = `turn`, kesici T5). Atölye programlarının 115'inde `T100(C/OFF)`.
- Repro: `node --import ./tests/selcuk/register.mjs tests/selcuk/simpairs.mjs --only=O00152801` → boy 5.95, son eleman `T2.968-0.153` (V uç izi), `separated:false`.
- Beklenen: kesme genişliği #528 olan C/OFF; boy ≈ #530 (4.65). Gerçek: 64/80 çiftte boy +1.1…+1.3 mm, parça hiçbir zaman ayrılmıyor, ölçüm penceresi yanlış boy/uç profili gösteriyor; stok simülasyonu 5–6× yavaş (V uç 0.0125 mm adımla süpürülüyor).
- Kök neden: manuel modda proje takımları (CAM varsayılanı) programın yorum/numara kuralının (autoTool: `C/OFF`, `num===1 → cutoff`) önüne geçiyor.
- Düzeltme önerisi: `source==='gcode'` (manuel) projede proje takımı yalnız kullanıcı açıkça tanımladıysa kullanılsın; aksi halde `autoTool(num, yorum)`; ya da yorumdaki tür (`C/OFF`, `MAT`, `Q5.5`) proje takımıyla çelişirse uyarı. Regresyon: `T100(C/OFF)` içeren mini P1 → `profileElements` boyu = kesme Z ± dz, `separated=true`.

### KRİTİK-2 — Ayrılma kontrolü manuel modda gerçek kesme konumunu değil "görünen çubuk boyu"nu kullanıyor; P2 arka işlemler/transfer hiç uygulanmıyor
- Kaynak: `src/sim/stockSim.js:502-517` (`checkSeparation`: `this.L + this.bs` … `+ cutW`), `this.L = project.part.length` (`:232`). Manuel modda L = 30 (openBlankGcode varsayılanı, `src/ui/app.js:1435`).
- Repro: `TOOLS=auto` ile 5 çift → `separated:false`, `subStock()=null`, olay yok. `LEN=530` ile aynı çiftler → `pick` olayı ve alt iş mili stoku oluşuyor.
- Beklenen: kesici hangi Z'de malzemeyi tamamen ayırırsa orada ayrılma; P2 G55 işlemleri parçaya uygulanmalı; T2900/M-atma ile `eject`. Gerçek: 80/80 çiftte transfer, arka işlem ve atma yok (`stockSim.js:445-447` P2 kesimi `subStock()` null → 0).
- Düzeltme: `checkSeparation` kesici takımın o anki kesik aralığında (dünya→parça d) tam kesilmiş satır arasın; `this.L` yalnız CAM modunda ipucu olsun. Regresyon: L=30 projede #530=5 programı → `separated` ve `events` içinde `pick`.

### YÜKSEK-3 — Varsayılan proje takımları atölye programında strok hatası ve yanlış takım çapı üretiyor
- Kaynak: `src/sim/interpreter.js:66-68` (T11–T19 → proje T35 kolonu, ofset k), `interpreter.js:145-147` strok denetimi; varsayılan T3x/T35 konumları (`src/machine/sb20r-g.json`, doğrulanmamış).
- Repro: `--only=O00173817` → `X1 strok dışı: 206.000` (T13 HAVSA), 16 çiftte `Y1 strok dışı: −220`. `node tests/realprograms.mjs` (tools:[]) aynı çiftlerde 0 hata.
- Beklenen: kullanıcı manuel modda aynı programı yapıştırınca `realprograms.mjs` ile aynı sonuç. Gerçek: 19 çiftte kırmızı hata; T12 "Q5.5 MAT" Ø4 (T35 ofset 2) olarak kullanılıyor.
- Düzeltme: KRİTİK-1 ile aynı kural; ayrıca yorumdaki Q çapı ile proje takım çapı farkını uyar. Regresyon: realprograms betiğine "manuel mod (newProject takımları)" ikinci geçişi.

### YÜKSEK-4 — Ön eksenel delik (G83) atölye yazımında hiç delik açmıyor
- Kaynak: `src/sim/stockSim.js:425-431` (`front` takımda `|X|>0.05` → yalnız `axialOffCenter`). Atölye yazımında `T1200 / T12` öncesi `G28U0`; X modal 50'de kalıyor (dbg çıktısı: `G83Z5Q1000F0.01 → to.X=50`).
- Repro: `node --import ./tests/selcuk/register.mjs tests/selcuk/dbg.mjs x O00173817-P1.txt O00173817-P2.txt`.
- Beklenen: Ø5.5×5 delik (`rin`>0, `derivePart` → `axialHole`). Gerçek: 80/80 çiftte iç çap 0; `derivePart.features=[]`.
- Kök neden (olası): ön kolon takımı seçilince X1'in eksene oturması (takım ofseti/kolon konumu) yorumlayıcıda modellenmiyor. Makine kuralı BİLİNMİYOR — kullanıcıdan doğrulama gerekir (T11–T19 seçiminde X ekseni nereye gider?).
- Regresyon: `G28U0` + `T1200` + `G83Z5` mini programı → `probeAt(2).dIn ≈ takım çapı`.

### YÜKSEK-5 — Ayrılmadan sonra senkron kesmede parça boyu yanlış (4.75 → 1.75)
- Kaynak: `src/sim/stockSim.js:414-416` (ayrılmadan sonra P1 için boş `if` bloğu — kalan çubuk/parça ayrımı yapılmıyor) ve `checkSeparation` M40 senkron hareketi sırasında.
- Repro: `node --import ./tests/selcuk/register.mjs tests/selcuk/dbg2.mjs O00152801-P1.txt O00152801-P2.txt 7 4.65 2` → `$2 M41` anında `sep true sub len 1.75`.
- Beklenen: 4.65 (+kesik payı). Gerçek: 1.75; ince ızgarada 1.76 (çözünürlük sorunu değil).
- Kök neden (olası): ayrılmadan sonra aynı ızgara hem alt iş milindeki parçayı hem kalan çubuğu temsil ediyor; P1 kesici X−0.5'e inerken parçayı da kesiyor / M40 sırasında Z1 kayması d'ye yanlış yansıyor. Düzeltme: ayrılmada parça satırlarını ayrı `Stock`'a kopyalamak; P1 hareketleri yalnız çubuğa uygulansın.

### ORTA-6 — Bazı programlarda "kod malzemeye dokunmuyor" / parça kayboluyor
- ODERLINBORU, OSD-BESLKPGIANAPIMBRCKCK (`range` yok), OMM-0000-20934 (boy 0.10), O109960 / OM10 (Δ −9.4).
- Olası neden: KRİTİK-1/YÜKSEK-4 ile birlikte `partRange`/`derivePart` "ilk boş satır = kesik" kuralı (`src/sim/inspect.js:22-25`, `derivePart.js:36-38`) — dar kanal veya delik delinmediğinden tamamen kesilmiş satır erken bulunuyor. KRİTİK-1/2 düzeltildikten sonra yeniden ölçülmeli.

### ORTA-7 — Performans: bazı çiftlerde StockSim 20–80 s
- O553867 79.2 s, O310-23033 59.1 s, OQ12.7x12Q1.6666 50.4 s, O101786 47.8 s, OQ12.7x10.4Q1.6 46.5 s, ONAMLUKILIDI 30.6 s, O00020732 23.3 s, O7553-0005 23.5 s (Node, düşük bellekli makine). Tarayıcıda `runVerify`/ölçüm penceresi bu süre kadar UI'yi kilitler (ana iş parçacığı).
- Kaynak: `src/sim/stockSim.js:339-341` (gang 0.0125 mm, diş 0.005 mm adım) + KRİTİK-1 (kesicinin V uçla süpürülmesi). Öneri: ölçüm/doğrulama için Web Worker; uzun G1'lerde adımı kesilen satır sayısına göre sınırla. Regresyon: 80 çift toplam < 60 s eşiği (perf testi, CI dışı).

### ORTA-8 — Çarpışma raporu gürültülü (78/80 çiftte, O7553-0005'te 303)
- Kaynak: `src/sim/collision.js` + doğrulanmamış gövde/istasyon ölçüleri (`sb20r-g.json`). Manuel modda kesici yanlış tür/genişlikte olduğu için de artıyor (TOOLS=auto ile O00200902: 14 → 0). Gerçek atölyede çarpışmasız çalışan programlar → yanlış pozitif. Makine ölçüleri kullanıcıdan alınmadan çarpışma sonuçları "doğrulanmamış" etiketiyle gösterilmeli.

### DÜŞÜK-9 — #531 ondalık yuvarlama, eşleme
- `#531=8.2` → çubuk `7.199999999999999` (harness tarafı, ama UI'de `STD_BARS` seçimi zorunlu olduğundan kullanıcı Ø7.2 seçemez — `src/ui/app.js:1423`). Bilgi.
- P2'de yorumdan sonra gelen `#530=10` (`(PARCA YAKALAMA)#530=10`) atama olarak işleniyor — FANUC'ta da böyle; doğru davranış, not olarak.

## 5. Başarılı / başarısız / ölçülemeyen

- **Başarılı:** yorumlayıcı (0 istisna), kanal birleştirme (`joinChannelTexts`), senkron (0 kilitlenme), ızgara kapsamı (195 mm parça dahil), bitirme çapları (X değerleri ±0.002 mm içinde: Ø2.921, Ø5.85, Ø10.376, Ø9.775…), dönmeyen işlemlerin (`nonRound`) işaretlenmesi, ince/normal ızgara farkı ≤ 0.01 mm, inspect/channel-view testleri.
- **Başarısız:** parça boyu (KRİTİK-1), ayrılma/transfer/P2/atma (KRİTİK-2), ön delik (YÜKSEK-4), boy ayrılma sonrası (YÜKSEK-5), strok hataları (YÜKSEK-3).
- **Ölçülemeyen:** diş profili (diş takımı adımı doğrulanamadı, STEP hedefi yok), çapraz delik/düzlük ölçüleri (C-ekseni izleri `sectionAt`'ta görünüyor ama hedef ölçü yok), çarpışmaların gerçekliği (makine ölçüleri BİLİNMİYOR).

## 6. Geliştiriciye görev metni (onay sonrası)

Kapsam: manuel (source='gcode') modda takım çözümleme ve ayrılma. 1) `getTool`: manuel projede yorum/numara kuralı (autoTool) öncelikli, proje takımıyla çelişkide uyarı. 2) `checkSeparation`: kesicinin gerçek kesik aralığına göre; ayrılmada parça ayrı stoka. 3) Ön kolon (T11–T19) seçiminde X ekseni konumu — kullanıcıdan makine kuralı alınmadan uygulanmaz.
Korunacak davranış: CAM modunda mevcut testler (`npx vitest run`) ve `tests/realprograms.mjs` 80/80.
Kabul testi: `tests/selcuk/simpairs.mjs` ile 80 çiftte |boy − #530| ≤ 0.15 mm (ölçü/kanal farkı açıklanan istisnalar hariç), `separated=true` ≥ 75 çift, G83'lü çiftlerde iç çap > 0, toplam stok süresi raporlanır.
