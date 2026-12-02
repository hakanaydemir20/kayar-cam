# docs/ dizini

Durum: **onaylı** = kullanıcı onayladı · **onay bekliyor** = taslak, uygulama onaysız yapılmaz · **bilgi** = rapor/araştırma/rol tanımı (onay gerektirmez, ama içindeki düzeltme önerileri onay bekler).

## Çalışma durumu
| Belge | Amaç | Durum |
|---|---|---|
| `DEVAM.md` | Claude ⇄ Codex el değiştirme notu: son durum, açık hatalar, onaylar, test durumu | bilgi (her görev sonunda güncellenir) |
| `README.md` | Bu dizin | bilgi |

## Mimari ve makine şartnamesi
| Belge | Amaç | Durum |
|---|---|---|
| `MIMARI.md` | 7 katmanlı mimari, sözleşmeler, koordinat sistemi, kinematik ağaç, yol haritası M0–M7 | onay bekliyor |
| `makine-yapilandirma.md` | Makine yapılandırma şeması (KULLANICI / PROGRAM / BİLİNMİYOR) | onay bekliyor |
| `variation04-takim-yerlesimi.md` | Variation 04 takım yerleşimi; referans görsel bekleniyor | onay bekliyor (Taslak 0) |
| `beyza-makine-kinematigi.svg` | Ölçeksiz 2B eksen/takım bölgesi şeması (Beyza) | bilgi |

## Denetim ve doğrulama raporları
| Belge | Amaç | Durum |
|---|---|---|
| `MUHENDISLIK_DOGRULAMA_RAPORU.md` + `denetim/*.md` | Task 03 mühendislik denetimi: 30 bulgu, 3 KRİTİK (tornalama, delme-frezeleme, gerçek programlar) | onay bekliyor (düzeltmeler) |
| `MUHENDISLIK_ON_DENETIMI.md` | Codex ön denetimi (CAD→NC→sim zinciri) | bilgi |
| `SELCUK_SIMULASYON_TEST.md` | Gerçek atölye P1/P2 çiftleriyle simülasyon motoru testi ve hata listesi | bilgi |
| `SIMULASYON_ARASTIRMA.md` | Talaş kaldırma / G-kod doğrulama araştırması ve öneriler (Hakan) | bilgi (öneriler onay bekliyor) |
| `TAKIM_KUTUPHANESI_GEREKSINIM.md` | Takım kütüphanesi / takım oluşturma gereksinimi (Hakan), açık sorular §7 | onay bekliyor |

## Ajan rol tanımları
| Belge | Amaç | Durum |
|---|---|---|
| `HAKAN_CAM_DANISMANI.md` | Hakan: yeni CAM özelliği öncesi mühendislik gereksinimi | bilgi |
| `SELCUK_DOGRULAMA.md` | Selçuk: her teslimden sonra bağımsız QA | bilgi |
| `BEYZA_GORSEL_TEKNIK_CIZIM.md` | Beyza: makine görseli, kinematik şema, teknik resim | bilgi |
| `VOLKAN_KOD_HARITASI.md` | Volkan: göreve göre kod haritası, dar okuma/test listesi | bilgi |

Not: Şu an hiçbir belge "onaylı" değildir; kullanıcı onayı geldiğinde bu tabloda işaretleyin.
