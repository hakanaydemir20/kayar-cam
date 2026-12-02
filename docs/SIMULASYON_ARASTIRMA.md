# Simülasyon Araştırması — G-kod doğrulama / talaş kaldırma (Hakan)

Kapsam: STAR SB-20R Type G (Var.04), FANUC 0i-TD, iki yollu (P1/P2) kayar otomat. Bu belge yalnızca araştırma ve öneridir; kaynak kod değiştirilmedi. Uygulama için kullanıcı onayı gerekir (CLAUDE.md, faz: denetim ve tanımlama).

Statü etiketleri: **[KAYNAK]** yayın veya üretici belgesine dayanır. **[GENEL]** sektörde bilinen genel bilgidir; bu makinede ölçülmedi. **[ÖNERİ]** Hakan'ın önerisidir. **[BİLİNMİYOR]** makine verisi eksik.

---

## 1. Özet

1. Ticari doğrulama araçları (Vericut, NCSIMUL, Eureka, ModuleWorks) iki işi ayrı yapar. **Makine simülasyonu** kinematik ve çarpışmayı denetler. **Malzeme kaldırma simülasyonu** stok modelini günceller. Tasarım modeliyle karşılaştırma (fazla/eksik, "gouge/excess") stok modeli üzerinden yapılır.
2. Freze dünyasında baskın stok gösterimi **tri-dexel**dir. Bunu octree/voksel ve Z-map izler. Torna için 2B kesit (döner profil) gösterimi hem kesin hem ucuzdur. Kayar otomatta parça çoğunlukla dönerek işlenir, döner olmayan özellikler (çapraz delik, düzlük, kanal, poligon) azınlıktadır.
3. Bizim mevcut `z × θ` radyal ızgaramız (silindirik yükseklik haritası, `dz = 0.05`, `nth` 120–360) aslında **eksene göre radyal dexel** gösterimidir. Kayar otomat için doğru bir temeldir. Zayıf yanları şunlardır: iç boşlukta yalnızca bir eksenel delik yarıçapı `rin(d)` tutulur. Çapraz delik içi, alt kesik ve yan cepler temsil edilemez. Z yönündeki çözünürlük ±dz/2 ile sınırlıdır. Pah ve konik ölçümleri ızgaraya kuantalanır.
4. **Öneri:** Hibrit bir model kullanılsın. (a) Dönen iş mili altındaki tüm tornalama/delme/kanal/vida/kesme işlemleri için **kesin 2B döner profil boolean** kullanılsın (poligon, yay destekli; ölçüm hatası yalnız kayan nokta hatası düzeyinde kalır). (b) Döner olmayan frezeleme ve çapraz delik için mevcut **radyal ızgara** korunsun, ama "çok aralıklı" (multi-interval) radyal dexel'e yükseltilsin. (c) Görüntü ve karşılaştırma, iki katmanın kesişimiyle hesaplansın. İki kanal zamanlaması ve çarpışma ayrı katmanda kalsın (MIMARI.md katman kuralı).

---

## 2. Stok gösterim yöntemleri

### 2.1 Z-map / yükseklik alanı
- Düzlemsel ızgaranın her hücresinde tek bir yükseklik değeri tutulur. Takım yalnızca yukarıdan iniyorsa (3 eksen) basit ve hızlıdır. [GENEL]
- Hata: yatayda ızgara adımı, düşeyde ise eğim × adım kadardır. Dik duvarlarda hata büyür. Alt kesik (undercut) temsil edilemez. TU Dresden 5 eksen çalışması Z-map, dexel ve "lawnmower" yöntemlerini çizgi tabanlı yöntemler olarak gruplar. [KAYNAK: [Lee vd., ZCU](https://dspace5old.zcu.cz/bitstream/11025/11132/1/Lee.pdf)]
- **Bizdeki karşılığı:** `r(d, θ)` silindirik bir Z-map'tir. Burada "yükseklik" yarıçaptır, ışınlar eksenden dışarı doğru gider.

### 2.2 Dexel ve tri-dexel
- Dexel (depth element) Van Hook (1986) tarafından önerildi. Genişletilmiş Z-buffer'dır ve her ışın boyunca malzeme aralıklarının [giriş, çıkış] listesini tutar. Bu yüzden boşluk ve alt kesik temsil edilebilir. [KAYNAK: T. Van Hook, "Real-time shaded NC milling display", SIGGRAPH 1986; özet: [Moreno vd. 2006](https://scitepress.org/Papers/2006/13515/pdf/index.html)]
- Kaldırma işlemi her ışını takımın taranan hacmiyle kesip aralığı kırpar. [KAYNAK: [WCE2016](https://www.iaeng.org/publication/WCE2016/WCE2016_pp796-801.pdf)]
- Tri-dexel üç eksen yönünde dexel tutar. Işına paralel yüzlerdeki örnekleme açığını kapatır ve yüzey çıkarmada (dual contouring/marching) iyi sonuç verir. Güncel yüksek hassasiyetli çalışmaların çoğu tri-dexel seçer. Büyük parçada talaş geometrisi hesabı pahalıdır. [KAYNAK: [Springer 2021, s00170-021-07001-w](https://link.springer.com/article/10.1007/s00170-021-07001-w)]
- Uyarlamalı dexel yoğunluğu: tolerans beklentisine göre yerel olarak sıklaştırılır. [KAYNAK: [Özcan vd., euspen 2024](https://euspen.eu/knowledge-base/ICE24301.pdf)]
- GPU üzerinde paralel takım–dexel kesişimi kullanılabilir. [KAYNAK: [IJAT, Fuji Press](https://www.fujipress.jp/ijat/au/ijate002000010078/?full=1)]
- Patent literatürüne göre tek yönlü dexel, ışın dışındaki eksenlerde sınırlı çözünürlüğe sahiptir. [KAYNAK: [US 2013/0262065](https://patents.justia.com/patent/20130262065), [US 5,710,709 dexel ile boyutsal doğrulama](https://patents.justia.com/patent/5710709)]

### 2.3 Voksel / seyrek octree
- Uzay küplere bölünür. Octree yalnız yüzey yakınını böler. Boolean işlemi basittir, bellek ise çözünürlüğün küpüyle (octree'de yaklaşık karesiyle) büyür. Görüntü için marching cubes veya dual contouring gerekir. Hata yaklaşık hücre boyu kadardır.
- Açık kaynak örnek: `aewallin/cutsim` / `libcutsim` (octree stok, uzaklık alanı, isosurface). [KAYNAK: [github.com/aewallin/cutsim](https://github.com/aewallin/cutsim), [libcutsim](https://uithub.com/aewallin/libcutsim)]

### 2.4 Uyarlamalı uzaklık alanı (ADF / SDF)
- MERL'in ADF yaklaşımı: stok ve takımın taranan hacmi işaretli uzaklık fonksiyonu olarak tutulur, boolean işlemi `min/max` ile yapılır, alan uyarlamalı octree'de saklanır. Yüksek hassasiyet (µm düzeyi) iddia edilir. [KAYNAK: [MERL TR2012-093, Sullivan/Erdim/Perry/Frisken](https://shadow.merl.com/publications/docs/TR2012-093.pdf)]
- Tarayıcıda uygulanması ağırdır. Bizim için gerekli değildir.

### 2.5 B-rep / CSG boolean
- Kesin geometri sağlar. Binlerce hareket sonrası boolean sağlamlığı ve hız sorunları çıkar. Ticari araçlar bunu genellikle yalnızca son karşılaştırmada veya model dışa aktarmada kullanır. [GENEL]

### 2.6 2B profil boolean (torna)
- Dönen iş milinde takımın parçadan kaldırdığı bölge eksene göre dönel simetriktir. Bu yüzden yarım düzlemde (Z, R) takım ucu silüetinin taranan alanını profil poligonundan çıkarmak **kesin** sonuç verir. Ticari torna simülasyonlarının (ModuleWorks turning, CAM'lerin "turning stock" modeli) temeli budur. [GENEL; ModuleWorks turning/MillTurn: [simulation portfolio](https://www.moduleworks.com/software-components/simulation-portfolio/)]
- Hata, poligonun yay yaklaşımıyla sınırlıdır. Yaylar kesin saklanırsa hata kayan nokta düzeyine iner.

### 2.7 Karşılaştırma tablosu

| Yöntem | Doğruluk | Hız | Bellek | Alt kesik / iç boşluk | Kayar otomat uygunluğu |
|---|---|---|---|---|---|
| Z-map (düzlemsel) | adım + eğim×adım | çok hızlı | n² | yok | düşük |
| **Radyal Z-map (bizim r(d,θ))** | Z: ±dz/2, çevre: ±πØ/nth/2 | hızlı | nz·nth (20 mm, L=60 → ~1 600×208 ≈ 330k float) | yalnız tek eksenel delik | **orta-iyi** |
| Radyal çok aralıklı dexel | aynı + boşluk desteği | hızlı | ~2–4 kat | var | **iyi** |
| Tri-dexel | ~adım, yüzey kaliteli | orta | 3·n² · aralık | var | iyi ama fazla |
| Octree/voksel | hücre boyu | orta-yavaş | yüksek | var | gereksiz |
| ADF/SDF | çok yüksek | yavaş (JS) | orta | var | gereksiz |
| B-rep boolean | kesin | çok yavaş, kırılgan | düşük | var | yalnız son kontrol |
| **2B döner profil boolean** | **kesin (kayan nokta)** | **çok hızlı** | çok düşük | eksenel boşluk var, dönmeyen yok | **torna için en iyi** |

---

## 3. Taranan hacim ve takım şekilleri

- **Doğrusal hareket:** Dönel simetrik takım (matkap, parmak freze) için taranan hacim, kapsül veya silindir ⊕ doğru parçası olarak kapalı formda yazılır. Bizde `applyAxialCapsule` bunu yapar. [KOD]
- **Dairesel hareket (G2/G3):** Yay, açısal tolerans ε'a göre parçalanır. Kiriş hatası `R(1−cos(Δφ/2))` olur. Bunun ≤ tol/4 olması önerilir. Bizde `machAt` yayda program noktası + sabit ofset kullanır.
- **Dönen C ekseni + radyal ofset (G12.1 polar, G7.1 silindirik):** Parça dönerken takım ekseni parçaya göre spiral çizer. Parça çerçevesine dönüştürülüp (`toPart`) küçük açısal adımlarla örneklenmelidir. Adım ölçütü şudur: takım ucunun parça çerçevesindeki yay boyu ≤ ızgara çevre adımının yarısı. [ÖNERİ]
- **Torna ucu:** Uç silüeti (köşe yarıçapı rε, uç açısı, yaklaşma açısı) yarım düzlemde bir poligon/yay zinciridir. Doğrusal harekette taranan alan, `Minkowski(silüet, hareket doğrusu)` olarak tanımlanır. Dışbükey silüette bu, iki uç poligonun dışbükey zarfıdır. Dışbükey olmayan uçlar (kanal/kesme bıçağı ve profil uçları) dışbükey parçalara ayrılır. Bizde `turnLower` yalnız "alt sınır fonksiyonu" kullanır. Yan kenar ile arka kesme açısındaki temas (ters yönde dalma) kaybolabilir. [KOD: `stockSim.js` turnLower/insertLowerTable]
- **Vida (G92/G76):** Kesin model, vida profilinin helis boyunca taranmasıdır. Pratikte döner profilde "diş kök çapı" + 60° yan kenar kullanılır, görüntüde helis çizilir. Bizim `threadLower` ±1.2 mm sabit üçgen kullanır. Hatve ve diş yüksekliğine bağlı değildir. **Düzeltilmeli.** [KOD]
- **Kesme (cutoff):** Bıçak genişliği w, `zRef` (ön/arka kenar) **[BİLİNMİYOR: atölye ofset alışkanlığı kullanıcıdan doğrulanmalı]**. Parçanın ayrılma anı, profilin R=0'a (veya varsa delik yarıçapına) indiği an olarak tespit edilir.
- **Canlı takım (çapraz delik, düzlük, poligon):** Dönmeyen iş milinde C sabittir. Takım hacmi parça çerçevesine dönüştürülür ve radyal ışınlarla kesilir.

---

## 4. İki yollu (Swiss) simülasyon

- **Senkronizasyon:** FANUC iki yollu kontrolde bekleme M-kodları (atölye programlarında gözlenen M200, M82, M40, M41 ve `profile.waitCode` deseni; gözlem doğrulanmış spesifikasyon değildir) iki kanalda eşleşir. PartMaker/CIMCO aynı mantıkla kanalları hizalar. [KAYNAK: [Autodesk PartMaker multi-channel](https://help.autodesk.com/cloudhelp/2018/ITA/PMAKER-ReferenceHelp/files/GUID-29935E0B-DA4B-401A-BAC6-30B0D1AA1F3B.htm), [CIMCO Edit multi-channel](https://www.cimco.com/docs/cimco_edit/v7/en/SetupMultiChannel.html)]. Vericut'ta "Channels" sekmesi senkron alt sistemleri kurar. [KAYNAK: [Vericut control settings](https://help.vericut.com/vdaf_help/92.06_control_settings_window), [G-code processing](https://help.vericut.com/vdaf_help/92.05_g_code_processing)]
- **Bizim `schedule()`** (interpreter.js ~639) bekleme numaralarını eşler ve iki kanalı en geç kanala hizalar. Eksikler şunlardır: eşleşmeyen bekleme kodu tespiti açık hata olmalı (CIMCO bunu mor renkle gösterir). Bekleme sırasındaki iş mili/eksen durum devri ve ortak eksen (superimposed/senkron iş mili, M-kodla eşleme) zaman modeline alınmalı.
- **Parça transferi:** Karşı mil yaklaşır, sıkar, kesme yapılır ve parça karşı mil çerçevesine geçer. Stok nesnesi kopyalanmamalı. Aynı stok yeni çerçeveye **referansla taşınmalıdır** (dönüşüm: Z ayna, karşı mil sıkma konumu). Bizde `overlap` dalı önceki parçayı ayrı `StockSim` ile hesaplıyor. Mantık doğru, ancak çerçeve dönüşümü `frames.js`'de tek kaynaktan gelmelidir.
- **Çarpışma:** Ticari araçlar makine bileşenlerini (burç, gang, karşı mil, arka ünite) kinematik ağaçta tutar. Her zaman adımında BVH (kutu/silindir/OBB) ile yakınlık sorgusu yapılır ve hızlı harekette (G0) taranan hacim kontrol edilir. Bizim `collision.js` kutu/silindir/koni primitifleri ve AABB ile bu yaklaşımın sade bir sürümüdür. Eksik olanlar: G0 hareketinde sürekli (swept) kontrol, güvenlik payı katmanları (uyarı/hata) ve makine gövde ölçüleri **[BİLİNMİYOR: sb20r-g.json doğrulanmamış]**.

---

## 5. Ticari araçların doğrulama özellikleri

| Özellik | Vericut | NCSIMUL | Eureka | CAMplete | ModuleWorks SDK | Bizde |
|---|---|---|---|---|---|---|
| Kontrolör emülasyonu (FANUC çevrimleri, makrolar) | var | var | var | kısmi | entegratöre bağlı | G92/G76, G83/G84, makrolar (G71/G70 bilerek yok) |
| Çok kanal + bekleme kodu | var | var | var | var | var (MillTurn) | var (`schedule`) |
| Tasarım modeliyle fazla/eksik (gouge/excess) | AUTO-DIFF | var | var | var | var | `compare()` profil ile |
| Ölçüm: kesit, mesafe, çap | var | var | var | var | API | `inspect.js` (yeni) |
| Çevrim süresi (ivme dahil) | var | var | var | var | – | sürat/ilerleme, ivme yok |
| Makine çarpışması | var | var | var | var | var | var (basit) |

Not: Vericut AUTO-DIFF ve NCSIMUL ayrıntıları üretici belgelerinden bu oturumda doğrulanamadı. Satırlar [GENEL] kabul edilmelidir. ModuleWorks'te MillTurn ve U ekseni tornalaması var. Creo entegrasyonunda ise tornalama simülasyonu yok. Bu, "SDK'da var" demenin "her üründe var" anlamına gelmediğini gösterir. [KAYNAK: [ModuleWorks](https://www.moduleworks.com/software-components/simulation-portfolio/), [PTC Creo](https://support.ptc.com/help/creo/creo_plus/usascii/whats_new/mfg_machine_tool_simulation.html), [Doosan/ModuleWorks](https://www.moduleworks.com/doosan-chooses-moduleworks-cutting-simulation-technology/)]

---

## 6. Açık kaynak projeler

| Proje | Yaklaşım | Bize alınacak fikir |
|---|---|---|
| [CAMotics](https://github.com/CauldronDevelopmentLLC/CAMotics) (GPLv2) | 3 eksen. Takım hacmi uzaklık fonksiyonu, stok uyarlamalı yüzey çıkarma ile örneklenir (`src/camotics/sim/`, `cutsim/`) | Takım şekli SDF'i, iş parçacıklı yeniden örnekleme |
| [aewallin/cutsim / libcutsim](https://github.com/aewallin/cutsim) | Octree + uzaklık alanı, marching cubes. Freze, torna ve 3B baskı | Takım "hacim" arayüzü (`dist(p)`); tornada dönel takım hacmi fikri |
| OpenCAMLib | Drop-cutter, push-cutter (takım yolu, simülasyon değil) | Bizde zaten `simMill.js` drop-cutter |
| FreeCAD [CAM SimulatorGL](https://wiki.freecad.org/CAM_SimulatorGL) (1.0+) | GPU / OpenGL tabanlı, yükseklik alanı + ekran uzayı. Eski [CAM Simulator](https://wiki.freecad.org/CAM_Simulator) mesh boolean | Ekran uzayında hızlı görüntü; doğrulama için değil |
| LinuxCNC gremlin | Yalnız takım yolu çizimi | Hata/yay görselleştirme |
| gamerpaddy/CNCAM | Tarayıcı CAM | Web worker ve yay sığdırma (proje belleğinde zaten kayıtlı) |

Not: Bu oturum ~40 araç çağrısıyla sınırlıydı. Dosya yolları CAMotics/cutsim depolarının genel düzenine dayanır. Kod satır düzeyinde incelenmedi. Uygulama aşamasında ilgili dosyalar açılarak doğrulanmalıdır.

---

## 7. Mevcut uygulamanın değerlendirmesi

| Dosya | Durum | Sorun / risk |
|---|---|---|
| `src/sim/stockSim.js` | `Stock`: r(d,θ) Float32, `rin(d)`, `rowMax`, `crash` maskesi. Dönen milde `applyRotCap` (satır başına tavan), `applyInner`, `applyAxialCapsule` | (1) İç boşluk tek değer: çapraz delik derinliği, iç kanal ve arka delik üst üste binince yanlış sonuç verir. (2) Tornalama ızgara üzerinde yapılıyor: pah/konik ölçüsü dz'ye kuantalanıyor. (3) `threadLower` sabit ±1.2 mm. (4) Ön alın d<0 bölgesi `faceStock+1` ile sınırlı. |
| `src/sim/interpreter.js` | Kanal başına yorum, bekleme eşleme (`schedule`), yay noktası | Eşleşmeyen bekleme kodu yalnız `break` ile çıkıyor; açık tanı mesajı gerekli. İvme/servo gecikmesi yok, süre iyimser. |
| `src/sim/inspect.js` | Satır tabanlı profil öğeleri, Ø, uzunluk, belirsizlik raporu (`resolution`) | Doğru yaklaşım. Ancak ölçüm ızgaradan geldiği için ±dz/2'den iyi olamaz. Kesin profil katmanı gelince ölçüm oradan alınmalı. |
| `src/sim/collision.js` | Primitif gövdeler, AABB, TOL 0.05 | Ayrık zaman örneklemesi: hızlı G0'da ince gövdeler atlanabilir. Gövde ölçüleri doğrulanmamış. |
| `src/sim/derivePart.js` | Izgaradan RDP ile profil çıkarır | Kesin profil gelince gereksizleşir (doğrudan profil kullanılır). |

---

## 8. Önerilen mimari [ÖNERİ]

```
Yorumlayıcı (kanal başına hareket listesi, t0/t1)  ─┐
Zamanlayıcı (bekleme eşleme, transfer olayları)     ─┤→ olay akışı (zaman sıralı)
                                                     │
            ┌────────────────────────────────────────┴───────┐
            │ İş mili durumu: döner mü? (S, M3/M4, M5, C-mod)│
            └───────┬───────────────────────────┬────────────┘
       döner        │                    dönmez │ (C indeksli / G12.1 / G7.1)
  ┌─────────────────▼──────────┐   ┌────────────▼─────────────────────┐
  │ KATMAN A: 2B döner profil  │   │ KATMAN B: radyal çok aralıklı    │
  │ dış zarf + iç zarf         │   │ dexel r(d,θ) → [aralık listesi]  │
  │ poligon+yay, kesin boolean │   │ çapraz delik, düzlük, poligon,   │
  │ (Clipper tarzı kırpma)     │   │ kanal, gravür                    │
  └─────────────┬──────────────┘   └────────────┬─────────────────────┘
                └──────── Stok = A ∩ B ──────────┘
                     │                  │
          Ölçüm (inspect: A kesin,   Görüntü (Three.js, satır sürümü)
          B ±ızgara)                  Karşılaştırma (hedef profil/STEP)
```

1. **Katman A (kesin döner profil):** Yarım düzlemde (z, r) poligon kümesi tutulur. Her dönen-mil hareketinde takım silüetinin taranan alanı (dışbükey zarf parçaları) çıkarılır. Boolean için tamsayı ölçekli (1 µm) Clipper2 tarzı poligon kırpma kullanılır. Yaylar 0.5 µm kiriş toleransıyla parçalanır. **Hata sınırı:** ≤ 1 µm (ölçekleme) + kiriş toleransı. Eksenel delikler ve iç tornalama da bu katmana girer (iç zarf).
2. **Katman B (radyal dexel):** Mevcut `r(d,θ)` korunur. Her ışında "dış yarıçap" yerine sıralı aralık listesi `[(r_in, r_out), ...]` tutulur. Çoğu hücrede tek aralık kalır. Bellekte sabit 2 aralık + taşma tablosu yeterlidir. Döner işlemler bu katmana `min(r, profil(d))` olarak yansıtılır (yalnız kesişim için). **Hata sınırı:** Z ±dz/2, çevre ±πØ/(2·nth), radyal kesin.
3. **Görüntüleme:** Dönmeyen değişiklik olmayan satırlar katman A'dan döner yüzey (lathe geometry) olarak çizilir. Değişen satırlar ızgaradan çizilir. Bu, hem hızı hem görünür doğruluğu artırır.
4. **Ölçüm:** `inspect.js` önce katman A'yı sorgular (kesin Ø, konik açısı, pah). Dönmeyen özellik için katman B'yi kullanır ve belirsizliği raporlar (mevcut `resolution` sözleşmesi korunur).
5. **Karşılaştırma:** Hedef (STEP'ten döner profil + özellikler) ile katman A arasında kesin profil farkı alınır (fazla/eksik bölgeler, mm²). Katman B için hücre bazında fark hesaplanır. Toleranslar mevcut `compare(tolOver 0.02, tolUnder 0.03)` ile aynı kalır.
6. **Transfer:** Stok nesnesi (A+B) ana milden karşı mile çerçeve dönüşümüyle geçer: `z' = Lcut − z`, θ' = −θ + offset **[BİLİNMİYOR: karşı mil C sıfırı ve dönüş yönü]**.
7. **Çarpışma:** G0 için sürekli kontrol yapılır: hareket, gövde AABB'leri arasında taranan AABB ile ön elenir, ardından adım ≤ min(gövde kalınlığı)/2 ile örneklenir. Seviyeler: temas (hata), < güvenlik payı (uyarı). Pay değeri makine JSON'unda tutulur.

### Performans hedefleri (tarayıcı, orta düzey dizüstü)
- 10 000 satırlık iki yollu program: tam simülasyon ≤ 2 s (Web Worker'da), arayüz takılmadan.
- Oynatma: 60 fps, karede ≤ 4 ms stok güncellemesi.
- Bellek: Ø20 × 100 mm parça için stok ≤ 20 MB.
- Ölçüm sorgusu ≤ 10 ms.

---

## 9. Yol haritası ve kabul testleri

| Adım | İş | Kabul testi (Selçuk için) |
|---|---|---|
| S0 | Referans test seti: 6 nötr G-kod (silindir+pah, konik, R köşe, iç delik+iç pah, vida M6×1, kesme) + elle hesaplanmış beklenen profil | Test dosyaları ve beklenen değerler belgelenir |
| S1 | Katman A: 2B profil boolean modülü (`src/sim/profile2d.js`), yalnız saf fonksiyonlar | Ø ±0.001, pah boyu ±0.001, R köşe sapması ≤ 0.002 mm. Negatif test: kesilmemiş stok değişmez |
| S2 | Torna ucu silüeti → taranan alan (köşe yarıçapı, uç açısı, arka kesme). Kanal/kesme bıçağı iki köşe | Ters yönde dalmada arka kenar teması doğru kesilir. 35° uçla 30° pah sınırı uyarısı |
| S3 | Vida: hatve + diş derinliği + 60° profil (G92/G76 parametrelerinden) | M6×1 kök Ø = 4.773 (±0.005). Yanlış hatvede uyarı |
| S4 | Katman B çok aralıklı dexel: çapraz delik + eksenel delik kesişimi | Çapraz delik eksenel deliğe açılınca aradaki duvar doğru kalır (önceden yanlış) |
| S5 | A∩B birleşik görüntü ve `inspect.js` kesin ölçüm yolu | Ölçüm raporu katman kaynağını ve belirsizliği gösterir |
| S6 | Bekleme kodu tanıları: eşleşmeyen veya sırası farklı bekleme kodu için satır numaralı hata | Bir kanalda M-kod silinince açık hata verilir, kilitlenme olmaz |
| S7 | Transfer çerçevesi tek kaynaktan (`frames.js`) | Karşı milde arka delik konumu ana millde ölçülenle uyumlu (±0.01) |
| S8 | G0 sürekli çarpışma kontrolü | 0.5 mm kalınlığında gövdeye hızlı G0 çarpması yakalanır |
| S9 | Süre modeli: ivme/sarsıntı parametreleri makine JSON'unda **[BİLİNMİYOR]** | Gerçek çevrim süresiyle karşılaştırma (atölye ölçümü gelince) |
| S10 | Web Worker + performans hedefleri | §8 hedefleri ölçülür |

Her adım ayrı onaya tabidir (CLAUDE.md faz kuralı).

---

## 10. Riskler

- **Makine verisi eksik:** Gövde ölçüleri, karşı mil yönü, bekleme M-kod aralığı ve ivmeler doğrulanmamış. Simülasyon "doğru" görünse bile çarpışma sonucu güvenilir değildir. Bu değerler `BİLİNMİYOR` olarak işaretli kalmalıdır.
- **Uç geometrisi:** Takım kütüphanesindeki silüet gerçek uçla aynı değilse kesin boolean "kesin ama yanlış" sonuç verir. Uç verisi (ISO kodu → silüet) doğrulanmalıdır.
- **Kontrolör farkları:** FANUC 0i-TD çevrim davranışı (G71 tip I/II, G76 ilk kesme derinliği, G83 geri çekilme `d` parametresi) parametre ayarlarına bağlıdır. Emülasyon gerçek makine parametreleriyle doğrulanmalıdır (gerçek P1/P2 programları).
- **Hibrit tutarlılık:** A ve B arasında sınır hücrelerinde ±dz/2 uyumsuzluk görüntüde dikiş oluşturabilir. Kesişim kuralı (B ≤ A) her zaman uygulanmalıdır.
- **Performans:** Poligon boolean'ın karmaşıklığı binlerce küçük harekette artar. Ardışık hareketler birleştirilmeli (aynı takım, aynı yön) ve profil periyodik olarak sadeleştirilmelidir (≤ 0.5 µm).
- **Kapsam kayması:** 5 eksen/tri-dexel/ADF gibi genel çözümlere gidilmemeli. Program yalnız kayar otomat içindir.

---

## Kaynaklar

- Van Hook, T. (1986). Real-time shaded NC milling display. SIGGRAPH '86. Özetleyen: [Moreno vd. 2006](https://scitepress.org/Papers/2006/13515/pdf/index.html)
- [Tri-dexel tabanlı simülasyon sınırları, Springer IJAMT 2021](https://link.springer.com/article/10.1007/s00170-021-07001-w)
- [Uyarlamalı tri-dexel, euspen 2024](https://euspen.eu/knowledge-base/ICE24301.pdf)
- [Dexel / swept volume, WCE 2016](https://www.iaeng.org/publication/WCE2016/WCE2016_pp796-801.pdf)
- [GPU tabanlı 5 eksen malzeme kaldırma, Lee vd.](https://dspace5old.zcu.cz/bitstream/11025/11132/1/Lee.pdf)
- [Dexel GPU hava kesimi, IJAT](https://www.fujipress.jp/ijat/au/ijate002000010078/?full=1)
- [MERL ADF frezeleme simülasyonu TR2012-093](https://shadow.merl.com/publications/docs/TR2012-093.pdf)
- [Ray casting ile kaldırılan hacim, patent](https://patents.justia.com/patent/20130262065) · [Dexel ile boyutsal doğrulama, US5710709](https://patents.justia.com/patent/5710709) · [Dexel çarpışma, US10140395](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10140395)
- [Vericut kontrol ayarları / kanallar](https://help.vericut.com/vdaf_help/92.06_control_settings_window), [G-kod işleme](https://help.vericut.com/vdaf_help/92.05_g_code_processing)
- [PartMaker çok kanal](https://help.autodesk.com/cloudhelp/2018/ITA/PMAKER-ReferenceHelp/files/GUID-29935E0B-DA4B-401A-BAC6-30B0D1AA1F3B.htm), [CIMCO çok kanal](https://www.cimco.com/docs/cimco_edit/v7/en/SetupMultiChannel.html)
- [ModuleWorks simülasyon](https://www.moduleworks.com/software-components/simulation-portfolio/), [PTC Creo makine simülasyonu](https://support.ptc.com/help/creo/creo_plus/usascii/whats_new/mfg_machine_tool_simulation.html)
- [CAMotics](https://github.com/CauldronDevelopmentLLC/CAMotics), [cutsim](https://github.com/aewallin/cutsim), [FreeCAD CAM SimulatorGL](https://wiki.freecad.org/CAM_SimulatorGL)
