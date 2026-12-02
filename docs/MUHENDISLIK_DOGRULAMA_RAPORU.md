# TASK 03 — CAM Mühendislik Doğrulama Raporu
## STAR SB-20R TYPE G / Variation 04 · FANUC 0i-TD

Durum: **YALNIZ DENETİM.** Kaynak kod, arayüz, tema, makine yapılandırması ve post çıktısı bu görevde değiştirilmedi. Düzeltmeler **onay bekliyor**.

Ayrıntılı raporlar (her işlem için: mevcut algoritma · değerlendirme · sorunlar · önem · eksik veri · düzeltme · dosya:satır · regresyon testi):
- `docs/denetim/tornalama.md` — alın, kaba/ince/profil, kanal, kesme, diş, arka tornalama
- `docs/denetim/delme-frezeleme.md` — punta, ön/gagalı/derin delme, çapraz/arka delme, kılavuz; düzlük, kanal, kontur, çokgen, C ekseni, G7.1, G12.1, simültane 4 eksen
- `docs/denetim/kayar-ve-gercek-programlar.md` — burçlu/burçsuz, ana/karşı mil, parça transferi, arka işleme, senkron; atölye programlarıyla karşılaştırma
- Codex'in bağımsız ön denetimi: `docs/MUHENDISLIK_ON_DENETIMI.md` (bulgular bu raporla örtüşüyor; ek olarak makro/alt program yürütme kanıtı ve post öz-denetiminin hareket bulunamazsa atlanması)

Bilgi düzeyleri:
- **DOĞRULANMIŞ ÖZELLİK** — kullanıcı: Ø20, ana 10 000 dev/dak 2,2 kW, karşı 9 000 dev/dak 0,55 kW, FANUC 0i-TD, Variation 04, istasyon 1–6 ve 31–35 (beş bağımsız mil).
- **ATÖLYE DAVRANIŞI** — çalışan P1/P2 programlarında gözlenen (genel doğru kabul edilmez).
- **KOD VARSAYIMI** — yazılımda kaynağı olmayan değer/kural.

Denetim sırasındaki test durumu (değişiklik yapılmadan): `npx vitest run` → **339/339**; `node tests/realprograms.mjs` → **80/80** gerçek program çifti hatasız yorumlanıyor.

---

## 1. Öncelikli bulgu listesi

| # | Önem | Konu | Bulgu (özet) | Ana dosyalar |
|---|---|---|---|---|
| 1 | **KRİTİK** | Makine modeli ↔ Variation 04 | Kod çapraz üniteyi **4 mil** (T31–T34, eşit 30 mm Y adımı, ortak paralel eksen, tek `maxRpm 6000`, hepsi CW) ve **T35'i 3 katlı ön delme kolonu** olarak modelliyor. Variation 04: 31–35 beş bağımsız mil. Takım merkezi, komşu çarpışma, devir ve ön delme istasyonu bu yanlış varsayıma dayanıyor. | `src/tools/toolLibrary.js:192-198, 307-314`; `src/machine/sb20r-g.json`; `src/sim/bodies.js` |
| 2 | **KRİTİK** | Atölye çevrim yapısı (karşı mil yoksa) | Atölye lehçesinde parça alma işlemi yoksa P2 yalnız başlıktan ibaret: **M99 yok, N100/G131 alma bloğu yok.** P1 her çevrimde `M200` beklediği için 2. çevrimde **kilitlenme**; parça tutulmadan kesiliyor. [ATÖLYE: G131 içeren 91 P2 dosyasının hepsi alma bloğu ve M99 içeriyor.] | `src/ops/program.js:148-165`; `src/ops/kayarTemplate.js` |
| 3 | **KRİTİK** | Star katalog profili | Hâlâ seçilebiliyor; kodları bu makinede **başka işlev**: M20 (atölye: tek çevrim / profil: karşı ayna kapa), M25 (yağ / karşı mil dur), M38 (tahrik dur / karşı C aç), M63 (tork kapa / arka tahrik), M6/M7 (C kilit / çubuk). Kural 3 ihlali. | `src/post/postProfile.json`; `src/project.js` |
| 4 | **YÜKSEK** | Simülasyon zamanlayıcı | Tek geçişli; M99P99/M99 döngüsünü ve çevrimler arası bekleme eşleşmesini görmüyor → #2'yi gizliyor. M82 ↔ G131 eşliği denetlenmiyor. | `src/sim/interpreter.js` (`schedule`) |
| 5 | **YÜKSEK** | Burçsuz (NGB) mod | Üretilen kod burçlu modla aynı; pens somunu çarpışması yalnız StockSim'de, işlem hatalarında görünmüyor. GB/NGB ayrımı korunmuyor. | `src/ops/program.js`; `src/sim/collision.js` |
| 6 | **YÜKSEK** | Makine verisi çelişkileri | 0i-TF ↔ 0i-TD; karşı mil 8 000 ↔ 9 000; Z1=205 "doğrulanmış" işaretli ama kaynak yok. | `src/machine/sb20r-g.json` |
| 7 | **YÜKSEK** | Kesme kalemi yaklaşması | Kaba/ince yalnız Z = L + 0,5w'ye kadar gidiyor; kalem [L, L+w] aralığını kesiyor → yarım genişlik çubuk çapında **2F** ile kesiliyor (tek taraflı yük, kırılma riski). | `src/ops/generators.js:654`; `src/ops/kayarTemplate.js:59` |
| 8 | **YÜKSEK** | Diş — hızlanma mesafesi | Giriş = max(2P, 1,5). FANUC δ1 ≈ n·P/1800·3,605: M8×1,25 @3183 dev/dak → ≈ 8 mm gerekli, kod 2,5 mm bırakıyor → diş başında hatve hatası. δ2 (çıkış) ve kanal boyu kontrolü yok. | `src/ops/generators.js:427-453` |
| 9 | **YÜKSEK** | Arka kılavuz çarpışması | `tapOnSpindle` arka eksenel erişim sınırını (`backAxialLimit`) kontrol etmiyor (arka delme ediyor) → karşı mil arka takımlara çarpabilir. | `src/ops/generators.js:512-536` |
| 10 | **YÜKSEK** | Kılavuz kontrolleri | `maxTap` sınırı, ön delik varlığı/derinliği kontrolü yok; derinlik kuralı belirsiz (uç pahı alanı yok). | `src/ops/generators.js` |
| 11 | **YÜKSEK** | Çapraz delik | Y kaydırmalı (merkez dışı) delik ve istasyon başına takım merkezi yok; çapraz matkap ağız boyu kontrolü yok. | `src/ops/generators.js` (crossDrill) |
| 12 | **YÜKSEK** | Ara bağlama | Doğrulanmamış `G10 P0 Z` iş kaydırmasına dayanıyor; atölyenin karşı mil destekli yöntemi (O7553 tipi) üretilmiyor. Atölye lehçesinde şimdilik hata veriyor. | `src/ops/generators.js` (midRechuck), `program.js` |
| 13 | **YÜKSEK** | Parça alma / kesme verisi | Tutma boyu varsayılan 6 mm ↔ atölye ≈ 0,6–0,8·L; kesme devri atölyeninkinin 2,5–3 katı; atölye şablonundaki O9012/O7000 alt programlarının içeriği bilinmiyor. | `src/ops/generators.js` (pickGrip, cutoff), `kayarTemplate.js` |
| 14 | **YÜKSEK (veri)** | Dönüş yönleri | Ana ve karşı milde tüm tornalama M3; karşı tarafta kesme yönü, tutucu eli ve bağlama yönü doğrulanmamış. | generators / post |
| 15 | ORTA-YÜKSEK | Sabit kesme hızı | Atölye postu G96'yı çubuk çapında sabit devire çeviriyor: Ø20 çubuk, vc 180 → Ø3'te gerçek vc ≈ 27 m/dak (−%85). [ATÖLYE: G97 sabit devir kullanıyor.] | `src/post/fanucStar.js:216-230` |
| 16 | ORTA | Kesme Z kuralı | Atölye kuralı Z = L + w + 0,1; kod `backStock` varsayılan 0 → 0,1 pay yok. Merkeze yaklaşırken ilerleme düşürme ve pah yok. | generators (cutoff) |
| 17 | ORTA | Kanal açma | `peck` parametresi kullanılmıyor; yan duvar payı yok; köşe radyüsü yok. | generators (groove) |
| 18 | ORTA | Profile paralel kaba | Ofset normal değil radyal → eğimde talaş 0,707·ap; son paso kontur pasosunu tekrarlıyor. | generators (roughProfile) |
| 19 | ORTA | Dalma ve güç | İç dalmalar tam F; ap ↔ kesici kenar boyu kontrolü yok; kc güç kontrolü yok (karşı mil 0,55 kW). | generators |
| 20 | ORTA | G83 modu / derin delik | Simülasyon hep tam geri çekmeli G83 varsayıyor (parametre 5101 bilinmiyor); derin delik stratejisi yok; ağız boyu 4D+6 tahmini. | interpreter, generators |
| 21 | ORTA | Kılavuz çevrimleri | Gagalı kılavuz (G84 Q) ve çapraz kılavuz (G88, `ltap` takımı) yok. | generators |
| 22 | ORTA | Frezeleme yönü | Aynı/ters yönlü kesme hiçbir frezede kontrol edilmiyor; arka alın konturu (G12.1) karşı milin ters bakışını hesaba katmıyor. | generators (flat, polygon, area, pocket, backPolar) |
| 23 | ORTA | G7.1 düzlem | Silindirik interpolasyondan önce düzlem seçimi (G19) yazılmıyor; 0i-TD alarm verebilir — doğrulanmalı. | generators (cylSlot, engrave) |
| 24 | ORTA | Strok kontrolleri | Y1 (tahmini ±150) ve X2 stroku işlem üretilirken kontrol edilmiyor (yalnız simülasyonda). | generators / program |
| 25 | ORTA | Helikal cep | Paso aralığı mm (diğerlerinde ×D); hep G3; rampa açısı ve merkezden kesen takım kontrolü yok. | generators (pocketMill) |
| 26 | ORTA | Atölye stratejisiyle fark | Çok pasolu kaba + M8 ↔ atölye tek paso F0,01–0,03; diş ve konik tanıma eksik (STEP→özellik). | generators, featureRecog |
| 27 | ORTA | Post öz-denetimi | Yorumlanan hareket bulunamazsa karşılaştırma atlanıyor; yazıcı ve okuyucu aynı varsayımı paylaşınca hata gizlenebilir. [Codex ön denetimi] | `src/project.js:112-127` |
| 28 | ORTA | Program başlığı | Ofsetlerde R = 0 olması gerektiği (uç telafisi CAM'de, G40) belirtilmiyor. | post |
| 29 | DÜŞÜK | Çeşitli | Kanal/kesmede köşe radyüsü; pay birimleri tutarsız (radyal/çap); `turningData` ölü kod; alında merkezde ilerleme düşürme yok; G92 yalnız radyal dalış; punta bekleme; delip geçmede ilerleme düşürme; simMill C geri sarma. | — |
| 30 | DÜŞÜK | Atölye dosya hataları | `GOZ-8` yazım hatası; O00200967 dosyasının içinde O00200883; her çevrimde M0. Referans alınmamalı, atölyeye bildirilmeli. | (atölye) |

**Doğru bulunan hesaplar** (değişmemeli): hayali uç yolu (uç yönü 3); allowX çap olarak; ISO diş derinliği 0,6134P ve sabit talaş alanlı paso dağılımı; G76 iki blok biçimi; G50 sınırları; alında merkezden 0,05 mm geçme; matkap uç boyu ve delip geçme payı; punta derinliği; G83 Q (µm); G84'te F = hatve + M29; çapraz delik uç geometrisi; düzlük kiriş ve çokgen derinliği; G12.1'de X çap / C hipotetik; 4 eksende döner eksen ilerleme düzeltmesi; atölye lehçesi yorumu (80/80).

---

## 2. Atölye programlarıyla karşılaştırma (özet)

| Konu | CAM çıktısı (atölye profili) | Atölye davranışı [ATÖLYE] | Değerlendirme |
|---|---|---|---|
| Takım çağırma | `T0200` + ilk harekette `T2`, `G0T0`/`G28U0` | aynı | uyumlu |
| Devir | sabit devir (G96'dan dönüştürülmüş) | G97 sabit devir, daha düşük | uyumlu biçim, değer farkı (#15) |
| C konumlama | `M36S…`, `G0G98C…T3n`, `M6`/`M7`, `M9`, `M38` | aynı | uyumlu |
| Ön delme | `T1n00`, `G0X0.Z-5.T1n`, `G83Z…Q…` | `G0X0Y0T1n`, `G83Z/W…Q` küçük gaga | büyük ölçüde uyumlu; T1n ↔ Variation 04 karşılığı bilinmiyor (#1) |
| Kaba strateji | çok pasolu | tek/az paso, çok düşük F | fark (#26) |
| Kesme | N100 makrolu blok, M82/M40/M41/M83 | aynı | parça alma yoksa eksik (#2) |
| Karşı mil | G130 arka işlem, T2900 atma, N100 G131 alma, M99 | aynı | alma yoksa eksik (#2) |
| Ara bağlama | hata (desteklenmiyor) | karşı mil destekli (O7553) | eksik (#12) |

---

## 3. Gereken eksik veriler (düzeltmelerden önce)
1. Variation 04 yerleşim görseli / çizimi (31–35 mil merkezleri, eksenleri, dönüş yönleri, maks. devir, kartuş tipi).
2. Ön delme ünitesi ve alt takım grubu istasyon numaraları (programlardaki T11–T14 karşılığı).
3. Eksen strokları (X1, Y1, Z1, X2, Z2) ve hızlı hareket hızları.
4. FANUC parametreleri: 5101 (G83 tipi), 5114, 5200, 5213 (rijit kılavuz); 3403 (yay R davranışı).
5. Star 0i-TD M kodu listesi (faz senkronu, karşı ayna, arka ünite).
6. Atölyenin O9012 ve O7000 alt programları.
7. Ana/karşı mil dönüş yönü ve tutucu eli; karşı milde tornalama örneği.
8. Atölye örnekleri: G7.1, G12.1, G87/G88, G84 Q (gagalı kılavuz).
9. Gerçek matkap ağız boyları ve tutucu geometrileri.

---

## 4. Önerilen düzeltme sırası (onaydan sonra; her adım küçük, testlerle doğrulanır)
1. **Güvenlik (veri gerektirmeyen):** #2 P2'ye her zaman alma bloğu + M99 (atölye varsayılanı) ve #4 iki çevrimli zamanlayıcı denetimi; #3 Star profilini bu makine için engelle/uyar; #7 kesme yaklaşmasını F ile; #9 arka kılavuza erişim kontrolü; #10 kılavuz kontrolleri.
2. **Veri ile:** #1 beş bağımsız mil modeli (yerleşim verisi gelince); #6 makine JSON düzeltmeleri; #14 dönüş yönleri.
3. **Teknoloji:** #8 diş δ1/δ2; #15 sabit kesme hızı için G96/G50 seçeneği (atölye onayıyla); #16–#19, #22–#25.
4. **Mimari (ayrı onay):** `docs/MIMARI.md` M1–M4.

Her düzeltme için gereken regresyon testleri ilgili ayrıntılı raporda listelenmiştir; tüm mevcut testler (339) ve gerçek program yorumu (80/80) her adımda korunmalıdır.
