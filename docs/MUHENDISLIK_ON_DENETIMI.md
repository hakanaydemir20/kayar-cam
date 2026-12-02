# STAR SB-20R Type G Variation 04 — Mühendislik ön denetimi

## Kapsam ve kanıt

Denetim yerel çalışma ağacını esas alır. HEAD c930a16, üzerinde önceden mevcut yerel değişiklikler var. Kapsam CAD içe aktarma, takım geometrisi, CAM, ara temsil, makine dönüşümleri, NC yazıcı ve okuyucu, stok ve çarpışma, görüntüleme ve test altyapısıdır. Bu fazın teslimatı bu rapordur.

Çalışma alanında PROJECT_CONTEXT.md veya test-data klasörü bulunamadı. Proje bağlamı için CLAUDE.md, docs/MIMARI.md, docs/makine-yapilandirma.md ve docs/variation04-takim-yerlesimi.md mevcut. Nötr geometriler tests/fixtures altında. Atölye dosyaları çalışma alanındaki ayrı örnek klasöründe. Parçaya özgü silah bileşeni üretim doğrulaması bu denetime dahil edilmedi. Bağımsız boyut ve üretim karşılaştırması için silahla ilgisiz, eşleşen CAD/P1/P2 ve ölçüm kaydı gerekir.

| Bilgi düzeyi | Dayanak |
|---|---|
| Kullanıcının teyit ettiği konfigürasyon | STAR SB-20R Type G Variation 04, FANUC 0i-TD, kartuş tipi beş çapraz mil, istasyonlar 1–6 ve 31–35 |
| Atölye davranışı olarak önceki incelemede kaydedilen | Ayrı P1/P2, iki aşamalı T çağrısı, M200 ve transfer çevriminde tekrarlanan eşleme blokları. Blokların sırası gözlemdir. Kontrolün iç sinyalleri ve faz kilidi ayrıca belgelenmeli. |
| Yazılım varsayımı | Aktif JSON 0i-TF Plus ve dört çapraz mil içeriyor. T35 ön kolon yorumu ve istasyon koordinatları takım kütüphanesinde. Bunlar Variation 04 ölçümü olarak kullanılamaz. |
| Bilinmeyen | Beş milin ayrı yerel eksenleri ve merkezleri, dönüş yönleri, devir limitleri, kartuş ve tutucu geometrileri, fiziksel ofset tablosu, yumuşak strok limitleri, referans noktaları, pens sensörleri, alt programlar ve NC/PLC seçenekleri. |

## Öncelikli bulgular

| Öncelik | Bulgu ve kaynak | Önerilen düzeltme ve kabul testi |
|---|---|---|
| CRITICAL | src/machine/sb20r-g.json:4 ve :68, src/tools/toolLibrary.js:192 ve :198. Çalışan tanım ile Variation 04 şartnamesi farklı. T35 rol çakışması takım seçimine, koordinata ve çarpışmaya yansır. | Onaylı istasyon kimliği ve ayrı beş mil çerçevesi tek kaynaktan okunmalı. Eksik geometrili istasyon için makineye özgü doğrulama açık kalmalı. T31–35 her biri ayrı eksen ve gövdeyle sınansın. |
| CRITICAL | src/ops/kayarTemplate.js, src/sim/interpreter.js:314 ve :639. Çift taraflı blokları zamanlayıcı eşliyor. Bu model PLC tarafından doğrulanan tutma, devir/faz kilidi ve fiziksel ayrılma sinyallerini temsil etmiyor. | Transfer durum geçişleri açıkça tanımlansın. Sentetik testte eksik/yanlış sıradaki eş, tutmadan kesme, ayırmadan çekme ve erken ana pens açma ayrı hata olsun. Örtüşen çevrimin ilk ve kararlı çevrimleri ayrı sınansın. |
| HIGH | src/sim/gcodeParser.js:49 ve :66, src/sim/interpreter.js. Makro açılımı ve doğrusal yorum bir kontrol ünitesinin tam program yürütmesi değildir. Yazım değişikliği uyarıyla gerçekleşebilir. Şablondaki M98/M99 çağrı ve dönüş davranışı için yürütme kanıtı gerekir. | Orijinal blok izini, genişletilmiş blok ve uyarıyı birlikte kaydet. Bilinmeyen alt programı ve desteklenmeyen kontrol akışını eksik yürütme say. Ayrı kanal makroları, iç içe ifade, tanımsız değişken, blok atlama ve çağrı dönüşü için sentetik örnekler ekle. |
| HIGH | src/project.js:112–127. Post öz-denetimi yorumlanan hareket bulunamadığında karşılaştırmayı atlıyor. Ortak yorumlayıcı varsayımları yazıcı ile okuyucuda aynı hatayı gizleyebilir. | Beklenen hareketin eksikliği hata olsun. Bağımsız beklenen uç noktalarla X çap/yarıçap, Z iş sıfırı ve ofset, W/H artımsal hareket, IJK/R ve modal devralma sınansın. |
| HIGH | src/tools/toolLibrary.js, src/ops/generators.js, src/sim/stockSim.js. Uç dış hattı tornalama stok hesabına bağlı, fakat gerçek ofset, tutucu yönü, kesici kenar ve stok payı bilinmeden CAD–NC eşleşmesi kanıtlanamaz. | Nötr parçada ön alın ve eksen işaretini bağımsız hizala. Aynı parçayı çevrilmiş STEP ile tekrar al. Omuz, konik, iç/dış yay, kanal ve kesmede hedefi bağımsız geometriyle karşılaştır. Uç merkezi ve hayali uç konumunu ayrı raporla. |
| HIGH | src/ops/simMill.js, src/sim/stockSim.js. Üçgen-takım diski üzerinden takım yüksekliği hesaplanırken stok ve doğrulama ayrık ızgaralarda yürütülüyor. Aynı geometri işleme ve hedef için tekrar kullanılınca bağımsız hata ölçüsü zayıflar. | Bağımsız ölçüm ağıyla asimetrik yüzey, C dikişi, Y kaydırma, takım gövdesi, model boşluğu ve sarmal geri sarma testleri. |
| HIGH | src/post/postProfileKayar.json:5. Genel doğrulama bayrağı, örnekten gözlenen kodları kontrol ünitesi ve fiziksel makine doğrulamasıyla aynı statüye taşıyor. | Kod/özellik başına kanıt ve kapsam kaydı tut. Özellikle C kilidi, faz, G125/G130/G131, alt program yan etkileri ve kanal bekleme davranışını belgeyle karşılaştır. |
| MEDIUM | src/ui/app.js:298, :383, :450 ve src/sim/stockSim.js:245. Görsel ayar ve çarpışma oluşturma ayrı yollardan gidiyor. Gövde denetimi ayrıca simülasyon seçeneğiyle devre dışı kalabiliyor. | Aynı sentetik çarpışmayı gövde/tutucu görünür ve gizliyken çalıştır. Olay kimliği ve zamanı aynı olmalı. Operatör doğrulama yolu gövde kontrolü kapalı ön hesap ile karıştırılmamalı. |

## İşlem grupları ve regresyon kapsamı

| Grup | Mevcut hesap | Testin doğrulayacağı sonuç |
|---|---|---|
| Alın, kaba, finiş ve profil | Örneklenmiş kesit, erişilebilir profil zarfı, burun radyüsü telafisi, paylı kaba katlar | Silindir, pah, içbükey omuz ve stok çıkıntısı. Kesim yönü, omuz erişimi, radyal/eksenel pay ve güvenli geri çekme. |
| Kanal, kesme ve diş | Bıçak genişliği ve kenar referansı, G92/G76 paso hesabı, diş giriş/çıkış boşluğu | Ön/arka bıçak referansı, son ligament ayrılması, gerçek diş formu ve omuzlu çıkış. |
| Ön/arka delme ve kılavuz | Uç konisi ile toplam derinlik, erişim ve çap sınırı, açık gagalama veya çevrim, hatveye bağlı ilerleme | Kör/boydan ölçü farkı, pozitif Q ve birimi, geri dönüş düzlemi, karşı pens boşluğu, devir yönü ve modal çevrim iptali. |
| Çapraz delme ve freze | C indeksleme, X radyal derinlik, Y/Z kesişimi, bölgesel yollar, silindirik/polar dönüşüm | Aynalanmamış C yönü, komşu takım açıklığı, kapalı C ile indeksleme, birden çok derinlik ve yanal adım, polar merkez ve çevrim sonrası modal durum. |
| GB/NGB, transfer ve arka işleme | Çerçeve dönüşümleri, çubuk kayması, karşı mil erişimi, iki stok ve eşleme zamanlaması | Burçlu/burçsuz açıklık, eşleme öncesi hareket, iki taraf kavrama, kesme ve ayrılma, ilk çevrim, arka işlem ve bırakma. |

## Doğrulama planı

1. **P0 — Referans paketi.** Onaylı Variation 04 çizimi ve tezgâh ölçüleri, takım/ofset listesi, kontrol dokümanı ve nötr üretim referansı. Her alan için kaynak ve güven durumu. Bilinmeyen değerler boş bırakılır.
2. **P0 — NC yürütme izi.** Nötr P1/P2 için kaynak blokları ve beklenen modal/koordinat durumlarını elle etiketle. Eşleme geliş/bırakma, makro kapsamı, yerel alt program ve transfer durumlarını bağımsız bir beklenti tablosuyla karşılaştır.
3. **P1 — Geometri ve kinematik.** CAD eksenini ve ön alnını makine sıfırına açık dönüşümle bağla. Takım ucunu ve ofseti ölçümden al. Beklenen stok kesitlerini, strok ihlallerini ve takım tutucu açıklıklarını bağımsız örneklerle denetle.
4. **P1 — Post ve simülasyon.** Ayrı P1/P2 dışa aktarımı ve yeniden okuma, kanal işaretleri ve blok kimlikleri, desteklenmeyen özellik hata yolları, gizli gövdelerde çarpışma testi.
5. **P2 — Kabul.** Mevcut regresyon grubunu ve nötr referans paketini yeniden çalıştır. Kontrol ünitesi davranışı için operatör doğrulamasını yazılım testlerinden ayrı kaydet. Uygulama değişiklikleri için rapor onayı alınır.

## Çalıştırılan kontroller

Odaklı Vitest çalıştırması: step_pipeline, kayar-dialect, collision ve simmill_flat. **40/40 geçti.** Bunlar STEP hattı, yorumlayıcı, çarpışma ve asimetrik freze örneklerini kapsıyor. Mevcut çalışma için tam takım ve makine testi yeniden yürütülmedi.

## Bağımsız sentetik denetimde yeniden üretilen bulgular

| Öncelik | Sonuç | Kaynak ve regresyon |
|---|---|---|
| CRITICAL | Uyumsuz beklemelerden sonra zamanlayıcı sonraki hareketleri zamanlıyor. | interpreter.js:665. Farklı beklemelerden sonraki hareket zamanlanmamalı. |
| CRITICAL | Bekleme M kodu iş mili komutuyla çakışırsa yanlış işleve dönüşebiliyor. | fanucStar.js:44, interpreter.js:327. Kanal geçersiz kılmaları ve ayrılan kod aralığı çakışma testine girsin. |
| CRITICAL | Atlanan blokta durdurma, sonraki koşulsuz iş mili/soğutma kapatmasını bastırabiliyor. | fanucStar.js:176. Atlanan kapatmadan sonra koşulsuz kapatma üretilsin. |
| HIGH | Tek P2 dosyası P1 olarak yorumlanabiliyor. Hatalı makro bloğu kalan sözcüklerle hareket üretebiliyor. | ncFiles.js:33, interpreter.js:80 ve :166, gcodeParser.js:83. Kanal kimliği ve hata halinde blok atomikliği test edilsin. |
| HIGH | Arka G55 yaylarında sabit ofset yaklaşımı, X ölçeği ve Z işaret dönüşümünü kaybediyor. | frames.js:28, pose.js:16, stockSim.js:206. Makine yay başlangıcı, orta noktası ve sonu bağımsız dönüşümle eşleşsin. |
| HIGH | GLB karşı mil kızağı ile çarpışma vekili aynı ebeveyn dönüşümünü paylaşmıyor. | machineGlb.js:127, bodies.js:150, collision.js:179. Saf Z2 hareketinde sabit taban ve X2 kızağı beklenen konumda kalsın. |
| HIGH | Kesme şablonu takım tipi/kanal ve arka pay doğrulamasının bir kısmını atlıyor. Sıfır paso sınırsız döngüye yol açabiliyor. | program.js:123, generators.js:215 ve :394. Her lehçede geçersiz girişte hızlı hata ve sıfır kesme bloğu. |
| MEDIUM | Yay iç ekstremumu strok dışına çıkabiliyor. İçbükey bölge frezeleme dar, erişilebilir kolu atlayabiliyor. | interpreter.js:378, generators.js:941. Uçları limit içinde olan yay ve iki kollu C-biçimli cep ile sınansın. |
| MEDIUM | Post yuvarlama sınırında hareketi atabiliyor veya eksik sayısal alanı NaN olarak yazabiliyor. | fanucStar.js:121 ve :337. Yuvarlanmış sözcükler kıyaslansın, eksik sayısal alan NC üretimini durdursun. |

Selçuk için tekrar kullanılabilir bağımsız doğrulama görevi docs/SELCUK_DOGRULAMA.md dosyasındadır.
