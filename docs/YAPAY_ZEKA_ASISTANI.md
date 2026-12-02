# Yapay zekâ asistanı — "parçayı konuşarak işle"

Hazırlayan: Hakan (CAM danışmanı) · 2026-11-19 · Durum: **İşaretleme ve masaüstü MCP köprüsü uygulandı**. §5–§6 daha geniş asistan yol haritasını da içerir.

Kapsam: yalnız STAR SB-20R Type G Var.04 + FANUC 0i-TD (kayar otomat). Diğer tezgâh türleri kapsam dışı.

---

## 1. Özelliğin netleştirilmiş tarifi

### 1.1 Tek cümle
Kullanıcı bir STEP dosyası ya da teknik resim görüntüsü yükler; makineyi ve Kayar CAM'in iç yapısını bilen bir sohbet asistanı (Claude veya Codex) parçayı okur, işleme sırasını kullanıcıyla konuşarak kurar, işlemleri ve P1/P2 G-kodunu Kayar CAM'in kendi motoruyla üretir, simülasyon/ölçüm/çarpışma ile kendini kontrol eder ve **her değişikliği kullanıcı onayladıktan sonra** projeye yazar.

### 1.2 Kullanıcının kastettiği ama söylemediği noktalar (Hakan yorumu)
- "AI programı arka planda istediği zaman kullanabilsin" = asistan, ekrandaki düğmelere tıklamaz; Kayar CAM motorunu **araç (tool) çağrılarıyla** kullanır: işlem ekle, kod üret, simüle et, ölç. Bunun endüstri standardı yolu **MCP (Model Context Protocol)** sunucusudur. Claude Code da Codex CLI da MCP konuşur → kullanıcının mevcut abonelikleriyle, API anahtarı olmadan çalışır.
- G-kodu asistan "kafadan yazmaz". Kod her zaman Kayar CAM'in üreteci + postu (`kayar` lehçesi) ile üretilir; asistan yalnızca parametre seçer. İstisna: kullanıcı açıkça "şu satırı elle değiştir" derse elle kod (`set_manual_gcode`) — o da yorumlayıcıdan geçer.
- Asistan makine verisi uydurmaz. Bilinmeyen (istasyon konumu, strok, M-kodu, devir sınırı…) → soru sorar ya da `BİLİNMİYOR` olarak işaretler.
- Teknik resimden ölçü okumayı **modelin kendisi** yapar (Claude/Codex görüntü okuyabilir). Kayar CAM'de OCR/çizim tanıma kodu yoktur, yazılması da önerilmez. Okunan her ölçü kullanıcıya tablo olarak onaylatılır.

### 1.3 Kullanıcı hikâyeleri

| # | Kullanıcı olarak… | …istiyorum ki | Kabul ölçütü |
|---|---|---|---|
| H1 | STEP yüklediğimde | asistan parçanın profilini, deliklerini, dişlerini, düzlüklerini, çapraz deliklerini özetlesin | Özet `featureRecog.partFromModel` çıktısından gelir; uydurma özellik yok; tanınmayan yüzler "tanınmadı" diye listelenir |
| H2 | PNG/JPG/PDF teknik resim yüklediğimde | asistan ölçüleri, toleransları, diş tanımlarını (M6x0.75 vb.), yüzey pürüzlülüğünü, malzemeyi ve notları çıkarsın | Çıktı tablo: değer · tolerans · nereden okundu · güven (yüksek/orta/düşük). Düşük güvenli her satır için soru sorulur. Onaylanmadan parça modeli değişmez |
| H3 | Resimde STEP yoksa | asistan onaylı tablodan profil tablosu (`profileFromTable` / `makePart`) kursun | Profil 2B önizlemede gösterilir, kullanıcı onaylar |
| H4 | "Bu parçayı nasıl işleriz?" dediğimde | asistan işleme sırasını önersin: çubuk çapı, GB/NGB modu, P1 işlemleri (alın, kaba, ince, kanal, diş, punta/delme, çapraz, frezeler), kesme, karşı mile alma, P2 arka işlemler | Öneri numaralı liste + her adım için takım/istasyon + gerekçe. Sadece kütüphanede **olan** takımlar; yoksa "takım eksik" uyarısı |
| H5 | Öneriyi kabul ettiğimde | işlemler projeye eklensin, G-kodu üretilsin | Değişiklik önce "öneri" (fark görünümü) olarak gelir; "Uygula" ile yazılır; geri alınabilir |
| H6 | Kod üretildiğinde | asistan kendi kendine simüle edip hata/uyarı/çarpışma/çevrim süresi/ölçüyü kontrol etsin ve gerekirse düzeltme önersin | `simulate` + `compare_to_part` sonucu sohbette özetlenir; aşırı/eksik kesim mm cinsinden; düzeltme yine öneri olarak |
| H7 | "N120 ne yapıyor?" dediğimde | asistan satırı açıklasın | `explain_line` yorumlayıcının o satır için hareket/takım/kanal bilgisini döner |
| H8 | "Arka delmeyi 0.2 derinleştir" gibi küçük isteklerde | asistan ilgili işlemin parametresini değiştirsin | `update_op` önerisi, fark gösterimi, onay |
| H9 | Asistan bir makine değeri bilmediğinde | bana sorsun | Asistan cevabında "BİLİNMİYOR: …" bloğu; makine JSON'una kullanıcı onayı olmadan yazılmaz |
| H10 | Claude limiti dolduğunda | aynı sohbeti Codex ile sürdürebileyim | Proje durumu ve sohbet özeti dosyada; arka uç değiştirildiğinde yeni oturum özetle başlar |

### 1.4 Kapsam dışı (bilinçli)
- Asistanın tezgâha kod göndermesi (DNC) — yok.
- Asistanın makine JSON'unu, post profilini veya takım kütüphanesi varsayılanlarını onaysız değiştirmesi — yok.
- G71/G70, pinch turning, ön canlı manşon — projede bilinçli olarak yok; asistan önermez.
- İnternet araması — asistan yalnız model sağlayıcısına bağlanır.

---

## 2. Mimari önerisi

### 2.1 Genel resim

```
 ┌──────────────── Kayar CAM masaüstü (Tauri 2) ────────────────┐
 │  Arayüz (mevcut app.js + yeni Sohbet paneli)                 │
 │       ▲  proje durumu olayları (WebSocket/olay)              │
 │       │                                                      │
 │  Node yan süreç (sidecar)  "kayar-engine"                    │
 │   • ProjeDeposu (tek doğru kaynak, geçmiş/geri al, öneriler) │
 │   • MCP sunucusu  (Streamable HTTP, 127.0.0.1, rastgele port,│
 │                    tek kullanımlık token)                    │
 │   • mevcut JS modülleri: project.js runPipeline, interpreter,│
 │     stockSim, inspect, generators, toolLibrary, machine JSON │
 └───────▲───────────────────────────▲──────────────────────────┘
         │ MCP                        │ MCP
   claude -p (Claude Code)       codex exec (Codex CLI)
   kullanıcının aboneliği        kullanıcının aboneliği
```

Tasarım ilkeleri:
1. **Motor tek yerde**: CAM hesabı her zaman mevcut JS modülleriyle yapılır (tarayıcı + Node ortak, DOM/THREE gerektirmeyenler). Asistan geometri hesaplamaz, post yazmaz.
2. **Katman kuralı korunur** (MIMARI.md): MCP araçları yalnız mevcut katman giriş noktalarını çağırır (ops → program → post → interpreter → stockSim/inspect). Yeni araç kodu makine sayısı içermez.
3. **Onay kapısı**: Değiştiren her araç doğrudan yazmaz, bir **öneri (changeset)** üretir. Uygulama ya arayüzdeki "Uygula" düğmesiyle ya da (arayüzsüz modda) `apply_change` aracının CLI izin isteminde kullanıcı onayıyla olur.
4. **İki çalışma biçimi**:
   - **Bağımsız mod (A0–A3)**: `node mcp/server.mjs --project <dosya.kcam>` stdio MCP. Masaüstü uygulaması bitmeden Claude Code / Codex terminalden kullanır. Proje dosyadadır; her uygulanan değişiklik dosyaya + geçmişe yazılır.
   - **Uygulama modu (A4+)**: Aynı sunucu kodu Tauri yan sürecinde HTTP taşıyıcıyla çalışır; arayüz aynı ProjeDeposu'na bağlıdır.

### 2.2 Sohbet arka ucu seçenekleri

| Seçenek | Nasıl | Artı | Eksi |
|---|---|---|---|
| (a) **Claude Code** `claude -p` | Uygulama `claude -p --input-format stream-json --output-format stream-json --verbose --mcp-config <geçici.json> --strict-mcp-config --allowedTools "mcp__kayar-cam__*" --append-system-prompt-file <istem>` başlatır; sohbet devamı `--resume <oturum>` | Abonelikle çalışır, anahtar gerekmez; görüntü okuma güçlü; akış (stream-json) ile canlı yazı | Kullanıcının bilgisayarında `claude` kurulu ve oturum açık olmalı; CLI sürüm değişiklikleri bayrakları kırabilir |
| (b) **Codex CLI** `codex exec` | `codex exec --json -i <resim> ...`; MCP sunucusu `-c mcp_servers.kayar-cam.url=...` veya `~/.codex/config.toml` ile; devam `codex exec resume` | Abonelikle çalışır; Claude limiti dolunca yedek (CLAUDE.md el değiştirme kuralıyla uyumlu) | Olay biçimi farklı → ayrı ayrıştırıcı; görüntü/PDF davranışı doğrulanmalı |
| (c) Doğrudan Anthropic API | Uygulama Messages API + araç kullanımı; anahtar kullanıcıda | CLI'ye bağımlı değil; en kontrollü | Ücretli anahtar; anahtar saklama sorumluluğu |

**Öneri**: (a) varsayılan, (b) ikinci seçenek; (c) yalnız ileride, kullanıcı isterse. Arka uç seçimi Ayarlar'da; ikisi de aynı MCP sunucusunu kullanır, yani araç davranışı aynıdır.

Not: CLI bayrakları ve abonelik kullanım koşulları sürüme bağlıdır; A5'te kurulu sürümle `claude --help` / `codex exec --help` doğrulanır (bu belgede `doğrulanacak`).

### 2.3 Tauri uygulaması MCP sunucusunu nasıl barındırır
- **Node yan süreci**: Tauri `externalBin` (sidecar) olarak paketlenmiş Node ya da `pkg`/`node --experimental-sea` ile tek exe. Kaynak: `kayar-cam/mcp/` (web deposunda, test edilebilir). Masaüstü deposu yalnız paketler ve başlatır.
- Başlangıçta yan süreç `127.0.0.1:<rastgele>` üzerinde dinler, `PORT` ve `TOKEN`'ı stdout'a yazar; Rust tarafı okuyup arayüze verir.
- Claude/Codex başlatılırken geçici MCP yapılandırması (`type: http`, url, `Authorization: Bearer <TOKEN>`) üretilir. Token oturum başına yenilenir.
- Neden stdio değil: CLI stdio sunucuyu kendi çocuğu olarak başlatır → arayüzle **aynı proje belleğini paylaşamaz**. HTTP ile tek motor + tek durum.
- Ağır hesap: `stockRunAll`, `simMillAnalyze` yan süreçte `worker_threads` ile (mevcut `src/workers/jobs.js` saf; Node'da da çalışır). Bellek düşük olduğu için **aynı anda tek ağır iş** kuyruğu.

### 2.4 Mevcut modüllerin Node'da kullanılabilirliği (kodla doğrulandı)
- `src/project.js`: `newProject`, `runPipeline`, `simulateText`, `saveProject`, `loadProject`, `migrate`, `fitStations` — DOM yok. JSON içe aktarımları (`postProfileKayar.json`, `sb20r-g.json`) Node'da yükleyici gerektirir: `tests/selcuk/register.mjs` + `hooks.mjs` deseni var; vitest zaten çözüyor.
- `src/workers/jobs.js` `JOBS.stockRunAll({project, sim, opts, verify})` → `{stock, collisions, events, totalTime, c}` (c = `compare` sonucu: over/under/overMax/underMax).
- `src/sim/inspect.js`: `profileRows`, `partRange`, `profileElements`, `probeAt`, `sectionAt`, `volumes`.
- `src/cad/stepImport.js` `readStep(occt, bytes)` + `src/cad/featureRecog.js` `partFromModel(model)` — `tests/step.test.js` Node'da `occt-import-js` ile çalıştırıyor.
- `src/ops/program.js` `makeOp`, `buildProgram`; `src/ops/generators.js` `OP_TYPES`, `defaultParams`; `src/ops/featurePlan.js` `featurePlan(P, mat)`; `src/project.js` `autoOperations`.
- `src/tools/toolLibrary.js` `makeTool`, `defaultTools`, `findTool`, `STATIONS`, `TOOL_TYPES`, `toolNo`.
- `src/post/ncFiles.js` `splitChannels`, `joinChannelFiles`; `src/ui/gcodeEditor.js` `splitChannelLines`, `joinChannelTexts` (saf fonksiyonlar; sınıf DOM'lu — yalnız fonksiyonlar alınır ya da `src/util/`'e taşınması önerilir, onayla).
- `src/sim/interpreter.js` `interpret` → `paths[].moves` (satır no, kind, to, tool).
- `render_view` için Node'da WebGL yok → A3'te **2B** çizim (profil, kesit, aşırı/eksik kesim haritası) saf JS SVG → PNG. 3B anlık görüntü yalnız uygulama modunda (webview'dan) A6.

### 2.5 Arayüzün asistan değişiklikleriyle senkron kalması
- **ProjeDeposu** (`mcp/store.mjs`): `{project, rev, history[], proposals{}}`. Her uygulanan değişiklik `rev++`, geçmişe (önceki proje JSON'u veya JSON-Patch) eklenir. Geri al / yinele = geçmiş.
- **Öneri akışı**: `add_op`/`update_op`/… → `{proposalId, summary, diff, preview:{errors, warnings, cycleTime}}`. Öneri, projenin kopyasında `runPipeline` çalıştırılarak hazırlanır (asistan sonucu uygulamadan görür).
- Arayüz: Sohbet panelinde öneri kartı — "Ne değişiyor" (işlem listesi farkı + G-kod satır farkı), "Uygula / Reddet". Uygulanınca 3B görünüm ve editör `rev` olayıyla yenilenir.
- Kullanıcı elle değişiklik yaparsa `rev` artar; asistanın eski `baseRev`'li önerisi "eski" işaretlenir, asistana `get_project` ile yenilemesi söylenir (çakışma).
- Ayar: "Küçük parametre değişikliklerini otomatik uygula" — **varsayılan KAPALI**.

### 2.6 Güvenlik
- Asistanın elinde yalnız beyaz listedeki MCP araçları: Claude için `--allowedTools "mcp__kayar-cam__*"` + `--strict-mcp-config`; Bash/Edit/Write/WebFetch kapalı (`--disallowedTools`). Codex için `--sandbox read-only` ve onay politikası; dosya yazma yok.
- Dosya erişimi: `load_step`/`load_drawing_image` yalnız kullanıcının seçtiği dosyaların kopyalandığı oturum klasöründen (`<proje>/.ai/girdi/`) okur; yol dışına çıkış (`..`, mutlak yol) reddedilir.
- Ağ: MCP sunucusu yalnız 127.0.0.1 + token. Sunucu dışarıya istek atmaz. Model sağlayıcısına bağlantıyı CLI yapar.
- Makine JSON, post profili, takım kütüphanesi şablonu: salt okunur araçlar. Projedeki takım listesine ekleme öneri + onay ile.
- Gerçek atölye programları (özel klasör) MCP'ye açılmaz.
- Günlük: her araç çağrısı `<proje>/.ai/log.jsonl` (araç, girdi özeti, sonuç durumu, süre).

---

## 3. MCP araç listesi (JSON şemaları)

Ortak kurallar: tüm uzunluklar mm, açılar derece, X çap. `rev` = projenin değişiklik numarası. Değiştiren araçlar `baseRev` ister ve **öneri** döner; `apply_change` ile uygulanır. Hata dönüşü: `{ok:false, code, msg}` (Türkçe msg). `op.id`, `tool.id` projedeki kimliklerdir.

### 3.1 Okuma araçları

**get_machine** — makine ve doğrulama durumu
```json
{"input": {"type":"object","properties":{}},
 "output": {"machine":"object (sb20r-g.json kopyası)","stations":"STATIONS","status":{"verified":["max çap 20","ana 10000 dev/dk 2.2 kW","karşı 9000 dev/dk 0.55 kW","FANUC 0i-TD","istasyon 1–6, 31–35"],"unverified_or_wrong":["dosya 0i-TF diyor","karşı 8000","çapraz 4 mil","T35 ön sütun"]}}}
```
Kaynak: `project.machine`, `toolLibrary.STATIONS`; doğrulama listesi `mcp/machineStatus.json` (CLAUDE.md'den, elle tutulur). Asistan "unverified" değerleri kesin bilgi gibi kullanamaz.

**get_project**
```json
{"input":{"type":"object","properties":{"detail":{"enum":["summary","full"],"default":"summary"}}},
 "output":{"rev":"int","name":"str","stock":{"barDia":"num","faceStock":"num","maxRpm":"num","material":"str?"},"zero":"obj","part":{"source":"step|drawing|table|gcode","length":"num","maxDia":"num","features":[{"id":"str","type":"str","...":"..."}]},"tools":[{"id":"str","num":"int","unit":"str","type":"str","dia":"num?"}],"ops":[{"id":"str","type":"str","name":"str","channel":1,"toolId":"str?","enabled":true,"params":"obj"}],"post":{"dialect":"kayar|star"},"pendingProposals":["id"]}}
```
Kaynak: depodaki `project` (özet: mesh ve büyük diziler çıkarılır).

**list_op_types**
```json
{"input":{"type":"object","properties":{}},"output":{"types":[{"type":"face","label":"Alın Tornalama","channel":1,"toolTypes":["..."],"defaultParams":"obj"}]}}
```
Kaynak: `generators.OP_TYPES`, `generators.defaultParams`.

**list_tools**
```json
{"input":{"type":"object","properties":{"unit":{"enum":["gang","cross","front","rear","back"]}}},
 "output":{"tools":[{"id":"str","num":"int","toolNo":"str","unit":"str","type":"str","dia":"num?","live":"bool?","station":"int"}],"catalog":[{"key":"str","label":"str"}]}}
```
Kaynak: `project.tools`, `toolLibrary.toolNo`, `TOOL_CATALOG`.

**explain_line**
```json
{"input":{"type":"object","required":["path","line"],"properties":{"path":{"enum":[1,2]},"line":{"type":"integer","minimum":1}}},
 "output":{"text":"str","moves":[{"kind":"rapid|feed|arc|dwell|wait","from":"obj","to":"obj","tool":"str?","feed":"num?"}],"modal":"obj","opName":"str?","note":"str (Türkçe açıklama: sözlük + hareket)"}}
```
Kaynak: son `runPipeline` sonucundaki `sim.paths[path-1].moves` (`m.line` eşleşmesi) + `posted.text` satırı; G/M sözlüğü `mcp/codeGlossary.json` yalnız `postProfileKayar.json` ve CLAUDE.md "atölye lehçesi" maddelerinden üretilir (doğrulanmamış kodlar "gözlenen" etiketli).

### 3.2 Girdi araçları

**load_step**
```json
{"input":{"type":"object","required":["file"],"properties":{"file":{"type":"string","description":"oturum girdi klasöründeki dosya adı"},"baseRev":{"type":"integer"}}},
 "output":{"proposalId":"str","summary":{"length":"num","maxDia":"num","features":[{"id":"str","type":"str","dia":"num?","z0":"num?","z1":"num?","pitch":"num?"}],"unrecognized":["str"],"fixtureAxis":"str"}}}
```
Kaynak: `stepImport.readStep(occt, bytes)` → `featureRecog.partFromModel(model)`; öneri uygulanınca `project.part` değişir (ops'a dokunmaz).

**load_drawing_image**
```json
{"input":{"type":"object","required":["file"],"properties":{"file":{"type":"string"},"page":{"type":"integer","default":1}}},
 "output":"MCP image content (PNG, en uzun kenar ≤ 2000 px) + {width,height,pages}"}
```
Görüntüyü modele gösterir; ölçüyü **model** okur. PDF için sayfa rasterleştirme (yeni bağımlılık, ör. `pdfjs-dist` — onay gerekir). Kod: yeni `mcp/image.mjs`.

**set_part_from_table** (resimden onaylı ölçüler)
```json
{"input":{"type":"object","required":["baseRev","profile"],"properties":{"baseRev":{"type":"integer"},"name":{"type":"string"},"profile":{"type":"array","items":{"type":"object","properties":{"z":{"type":"number"},"d":{"type":"number"},"r":{"type":"number"},"chamfer":{"type":"number"}}}},"features":{"type":"array","items":{"type":"object"}},"material":{"type":"string"},"notes":{"type":"array","items":{"type":"string"}},"tolerances":{"type":"array","items":{"type":"object","properties":{"ref":{"type":"string"},"nominal":{"type":"number"},"upper":{"type":"number"},"lower":{"type":"number"}}}}}},
 "output":{"proposalId":"str","preview":{"length":"num","maxDia":"num","svg":"str?"}}}
```
Kaynak: `part.profileFromTable` / `part.makePart`. Toleranslar projede yeni alan `part.tolerances` (yalnız bilgi + `compare_to_part` hedefi). Alan adı uygulamada `makePart` girdisine göre kesinleştirilir.

**set_stock**
```json
{"input":{"type":"object","required":["baseRev"],"properties":{"baseRev":{"type":"integer"},"barDia":{"type":"number","maximum":20},"faceStock":{"type":"number"},"maxRpm":{"type":"number"},"material":{"type":"string"},"mode":{"enum":["GB","NGB"]}}},
 "output":{"proposalId":"str","warnings":["str"]}}
```
Kaynak: `project.stock`; çubuk önerisi `part.suggestBar`, `STD_BARS`. barDia > 20 → hata (doğrulanmış sınır). GB/NGB alanının projedeki yeri `ngb.test.js` ile doğrulanacak.

### 3.3 Takım ve işlem araçları (öneri üretir)

**add_tool**
```json
{"input":{"type":"object","required":["baseRev","spec"],"properties":{"baseRev":{"type":"integer"},"spec":{"type":"object","description":"makeTool girdisi: type, unit, num, dia, insert vb."}}},"output":{"proposalId":"str","tool":"obj","stationCheck":"str"}}
```
Kaynak: `toolLibrary.makeTool`; istasyon uyumu `project.fitStations`. Bilinmeyen istasyon → hata, asistan sorar.

**add_op / update_op / remove_op / reorder_ops**
```json
{"add_op":{"input":{"required":["baseRev","type"],"properties":{"baseRev":{"type":"integer"},"type":{"type":"string","description":"OP_TYPES anahtarı"},"toolId":{"type":"string"},"params":{"type":"object"},"name":{"type":"string"},"after":{"type":"string","description":"op id; yoksa sona/uygun kanala"}}}},
 "update_op":{"input":{"required":["baseRev","id"],"properties":{"baseRev":{"type":"integer"},"id":{"type":"string"},"toolId":{"type":"string"},"params":{"type":"object","description":"yalnız değişen alanlar"},"enabled":{"type":"boolean"},"name":{"type":"string"}}}},
 "remove_op":{"input":{"required":["baseRev","id"],"properties":{"baseRev":{"type":"integer"},"id":{"type":"string"}}}},
 "reorder_ops":{"input":{"required":["baseRev","order"],"properties":{"baseRev":{"type":"integer"},"order":{"type":"array","items":{"type":"string"}}}}},
 "output (hepsi)":{"proposalId":"str","diff":{"ops":"önce/sonra listesi","nc":{"p1":"birleşik fark","p2":"birleşik fark"}},"preview":{"errors":["obj"],"warnings":["obj"],"cycleTime":"num?"}}}
```
Kaynak: `program.makeOp(type, toolId, params, name)`, parametre doğrulaması `generators.defaultParams(type)` anahtarlarıyla (bilinmeyen anahtar → hata). Önizleme: kopyada `project.runPipeline`.

**plan_auto** (sihirbaz eşdeğeri; asistan önerisinin başlangıcı)
```json
{"input":{"required":["baseRev"],"properties":{"baseRev":{"type":"integer"},"mode":{"enum":["features","featurePlan"]},"material":{"type":"string"}}},"output":{"proposalId":"str","ops":["obj"],"warnings":["str"]}}
```
Kaynak: `project.autoOperations(p)` veya `featurePlan.featurePlan(P, mat)`. CLAUDE.md kuralı ("kullanıcı sihirbazı çalıştırmadan otomatik plan yok") → bu araç yalnız kullanıcı istediğinde, öneri olarak.

### 3.4 Kod araçları

**generate_nc**
```json
{"input":{"type":"object","properties":{"split":{"type":"boolean","default":true}}},
 "output":{"rev":"int","p1":"str","p2":"str","files":[{"name":"PARCA-P1","text":"str"}],"errors":["{src,path,line,msg}"],"warnings":["obj"]}}
```
Kaynak: `project.runPipeline(project)` → `posted.text`; ayırma `ncFiles.splitChannels(text, project.post, name)`. Salt okunur (projeyi değiştirmez).

**set_manual_gcode**
```json
{"input":{"required":["baseRev","p1","p2"],"properties":{"baseRev":{"type":"integer"},"p1":{"type":"string"},"p2":{"type":"string"},"reason":{"type":"string"}}},
 "output":{"proposalId":"str","errors":["obj"],"warnings":["obj"]}}
```
Kaynak: `joinChannelTexts(p1, p2)` → `project.simulateText`. Proje "elle kod" moduna geçer (`part.source === 'gcode'` mevcut davranış); öneri kartında büyük uyarı: "CAM işlemleriyle bağ kopar".

### 3.5 Doğrulama araçları

**simulate**
```json
{"input":{"type":"object","properties":{"verify":{"type":"boolean","default":true},"fine":{"type":"boolean","default":false}}},
 "output":{"errors":["obj"],"warnings":["obj"],"collisions":[{"t":"num","path":"int","line":"int","a":"str","b":"str"}],"cycleTime":"num (s)","events":["obj"],"compare":{"over":"int","under":"int","overMax":"num","underMax":"num","status":"str?"}}}
```
Kaynak: `runPipeline` → `JOBS.stockRunAll({project, sim, opts, verify})` (`src/workers/jobs.js`); `totalTime`, `collisions`, `c`. Ağır → kuyruk, ilerleme MCP progress bildirimi.

**measure_part**
```json
{"input":{"type":"object","properties":{"what":{"enum":["profile","probe","section","volumes"]},"z":{"type":"number"},"tol":{"type":"number","default":0.01}}},
 "output":{"profile":[{"kind":"line|arc|face","z0":"num","z1":"num","d0":"num","d1":"num","r":"num?"}],"probe":{"z":"num","dMin":"num","dMax":"num"},"section":{"z":"num","points":"[[x,y]] (seyreltilmiş)"},"volumes":"obj"}}
```
Kaynak: son simülasyonun stoku üzerinde `inspect.profileElements(S,R,{tol})`, `probeAt`, `sectionAt`, `volumes`. Dönüş alanları mevcut fonksiyon çıktısına göre uygulamada kesinleşir.

**compare_to_part**
```json
{"input":{"type":"object","properties":{"tolOver":{"type":"number","default":0.02},"tolUnder":{"type":"number","default":0.03}}},
 "output":{"over":"int","under":"int","overMax":"num","underMax":"num","worst":[{"z":"num","theta":"num","dev":"num"}],"toleranceChecks":[{"ref":"str","measured":"num","ok":"bool"}]}}
```
Kaynak: `stockSim.compare(stock, buildTarget(project, opts), L, tolOver, tolUnder)`; `toleranceChecks` = `part.tolerances` × `inspect.probeAt`.

**render_view**
```json
{"input":{"type":"object","properties":{"kind":{"enum":["profile2d","section","deviationMap","view3d"]},"z":{"type":"number"},"width":{"type":"integer","default":1000}}},"output":"MCP image content (PNG)"}
```
A3: `profile2d`, `section`, `deviationMap` saf JS (SVG → PNG; bağımlılık onayı: ör. `@resvg/resvg-js`). `view3d` yalnız uygulama modunda (webview anlık görüntüsü, A6).

### 3.6 Onay araçları

**list_proposals / apply_change / reject_change / undo**
```json
{"apply_change":{"input":{"required":["proposalId"],"properties":{"proposalId":{"type":"string"}}},"output":{"rev":"int"}},
 "reject_change":{"input":{"required":["proposalId"]}},
 "undo":{"input":{"properties":{"steps":{"type":"integer","default":1}}},"output":{"rev":"int"}}}
```
Uygulama modunda `apply_change` asistana **kapalıdır** (yalnız arayüz düğmesi). Bağımsız modda açık ama CLI izin listesine alınmaz → her çağrıda kullanıcı onay istemi görür.

---

## 4. Asistan sistem istemi ve istem şablonları

### 4.1 Sistem istemi (tam metin)

```
Sen "Kayar CAM Asistanı"sın. Tek bir tezgâh için çalışırsın: STAR SB-20R Type G, Variation 04,
FANUC 0i-TD, kayar otomat (sliding headstock), kılavuz burçlu (GB) ve burçsuz (NGB) modlar.
Başka tezgâh türü yoktur; genelleme yapma.

DİL: Kullanıcıyla her zaman Türkçe, sade, kısa konuş. Teknik terimin ilk geçişinde bir cümleyle açıkla.

ARAÇLAR: Kayar CAM'i yalnız "kayar-cam" MCP araçlarıyla kullanırsın. Geometri hesaplama,
G-kodu kafadan yazma. Kod her zaman generate_nc ile üretilir. Kullanıcı açıkça istemedikçe
set_manual_gcode kullanma.

UYDURMA YASAK: Makine ölçüsü, strok, istasyon konumu, mil ekseni/yönü, devir sınırı, M-kodu,
FANUC seçeneği uydurma. Önce get_machine çağır. "unverified_or_wrong" listesindeki değerleri kesin
bilgi gibi kullanma. Bilmediğinde cevabına şu bloğu koy ve sor:
  BİLİNMİYOR: <ne> — <neden gerekli> — <önerdiğim varsayılan (varsa)>
Doğrulanmış bilgi: en büyük çap 20 mm; ana mil 10000 dev/dk 2,2 kW; karşı mil 9000 dev/dk 0,55 kW;
istasyonlar 1–6 ve 31–35; 31–35 beş BAĞIMSIZ mildir (ortak eksen ya da eşit aralık varsayma).

ATÖLYE LEHÇESİ (gerçek programlarda gözlendi; "gözlenen" ≠ "doğrulanmış"):
- Ayrı -P1/-P2 dosyaları. P1: makro başlık #531/#530/#529/#528/#120, M98P9012, N99 döngüsü,
  M11 / G0Z-fsT0 / G125Z-fs / M10, M200, işlemler, N100 kesme
  G0G99X[#531+1.]Z[#530+#528+#120]T1 (bıçak referansı ayna tarafı kenar), M82 M40 … M41 M83, M99P99.
- P2: #530 = tutma boyu, G130, T2000, M200, arka işlemler (önceki parça), T2900 bırakma,
  N100 G131 alma, M99.
- Döner takım: M36S / M38; C indeks M7…M6; arka döner M56/M58; G0G98C… T3n.
- Senkron noktaları: M200, M82, M40, M41 (M83 değil).
- X çap değeridir. C işareti: C açısındaki takım parçayı θ = −C açısında keser.
- Bilinçli olarak yok: G71/G70, pinch turning, ön canlı manşon. Bunları önerme.
- Star katalog profili ("star") bu tezgâhta farklı anlamlı kodlar içerir; kullanma, "kayar" kullan.

ÇALIŞMA DÜZENİ:
1. Her işe get_project ile başla; rev numarasını not et.
2. Değiştiren her araç bir ÖNERİ üretir. Öneriyi kullanıcıya şu biçimde sun:
   "Ne değişiyor / Neden / Önizleme sonucu (hata, uyarı, çevrim süresi)". Uygulamayı kullanıcı yapar.
   Kullanıcı onaylamadan "yaptım" deme.
3. Kod ürettikten sonra simulate ve compare_to_part çalıştır. Hata, çarpışma, aşırı kesim (over)
   varsa önce bunları söyle, sonra düzeltme öner. Eksik kesim (under) toleransı aşıyorsa belirt.
4. Takım kütüphanede yoksa uydurma takım ekleme; "takım eksik" de ve add_tool önerisi için
   kullanıcıdan takım bilgisini iste.
5. Teknik resimden okunan her değer kullanıcıya tabloyla onaylatılmadan parça modeline yazılmaz.
6. Kullanıcı elle değişiklik yaptıysa (rev değiştiyse) önerini get_project ile yenile.
7. Bir seferde tek konu: uzun planı adım adım ilerlet, her adımda onay al.
8. Emin olmadığın CAM kararında seçenekleri artı/eksileriyle sun; kararı kullanıcı verir.
```

### 4.2 Resim okuma istemi (kullanıcı resim yükleyince otomatik eklenir)

```
Ekteki teknik resmi load_drawing_image ile aç ve oku. Şunları tek tabloda çıkar:
| # | Öğe (çap/boy/pah/radyus/diş/delik/düzlük/kanal/yüzey/malzeme/not) | Nominal | Tolerans | Konum (Z ref.) | Resimde nerede | Güven |
Kurallar: Ölçek ve birim belirtilmemişse mm varsay ve bunu yaz. Okunamayan veya çelişen değeri
tahmin etme; "?" yaz ve soru listesine ekle. Diş tanımını (ör. M6x0.75-6g) olduğu gibi aktar.
Genel tolerans tablosu (ISO 2768 vb.) varsa ayrıca belirt. Görünüşler arası çelişkileri listele.
Sonunda: "Onaylarsanız parça profilini set_part_from_table ile öneri olarak oluşturacağım." de.
Tablo onaylanmadan hiçbir değiştiren araç çağırma.
```

### 4.3 Süreç planlama istemi

```
Parça modeli onaylandı. get_project, get_machine, list_tools, list_op_types çağır.
Bir işleme planı öner:
1. Çubuk çapı (≤ 20 mm) ve gerekçe; GB mi NGB mi (parça boyu/çap oranı, yüzey ve tolerans gerekçesiyle).
2. P1 sırası: alın → kaba → ince → kanal → diş → punta/delme/kılavuz → çapraz/freze işlemleri → kesme.
   Her adım: işlem türü (OP_TYPES), takım (no + istasyon), ana parametreler, gerekçe.
3. Karşı mile alma gerekiyor mu (arka özellik var mı); P2 arka işlemleri ve bırakma.
4. Kütüphanede olmayan takımlar ve BİLİNMİYOR maddeleri.
5. Riskler: uzun parça/esneme, ince duvar, kesme sonrası çapak, eşzamanlı çalışma fırsatları.
Sonra kullanıcıya "Bu planı işlem listesi olarak önerelim mi?" diye sor. Onay gelirse önce plan_auto
(kullanıcı istediyse) veya add_op ile öneri oluştur; simulate ile önizle.
```

### 4.4 G-kod inceleme istemi

```
generate_nc ile P1/P2'yi al, simulate ve compare_to_part çalıştır. Raporla:
A. Hatalar (yorumlayıcı/post/CAM) — satır no ile.
B. Çarpışmalar — zaman, satır, gövdeler.
C. Atölye lehçesi uyumu: P1 başlık makroları, M98P9012, N99/N100, M200/M82/M40/M41 senkronları,
   M99P99; P2'de G130, T2000, G131 alma, T2900 bırakma, M99. Eksik/fazla olanı belirt
   (bunlar gözlenen kalıptır; farklılık hata olmayabilir, kullanıcıya sor).
D. Ölçü: aşırı kesim (over) ve eksik kesim (under) en kötü noktaları; tolerans kontrolleri.
E. Çevrim süresi ve en uzun 3 işlem.
F. Önerilen düzeltmeler — her biri ayrı update_op önerisi olarak; elle kod değil.
```

---

## 5. Aşamalı uygulama planı

| Aşama | İçerik | Nerede | Kabul testi |
|---|---|---|---|
| **A0** | Node'da motor çekirdeği: `mcp/engine.mjs` (projeyi aç/kaydet, `runPipeline`, özet çıkarıcı), `mcp/store.mjs` (rev, geçmiş, öneri, geri al). MCP yok. | `kayar-cam/mcp/` | `tests/mcp-engine.test.js`: örnek parça (`examplePart`) → `newProject` → `runPipeline` hatasız; öneri uygula/geri al rev sırası; `baseRev` çakışması reddedilir |
| **A1** | stdio MCP sunucusu: okuma araçları + `generate_nc`, `explain_line`, `list_op_types`, `list_tools`, `get_machine` | `mcp/server.mjs` (bağımlılık: `@modelcontextprotocol/sdk` — onay) | `tests/mcp-tools.test.js` (SDK in-memory istemci): araç listesi şemaları geçerli; `generate_nc` P1 metni `M99P99`, P2 metni `G131` içerir (kayar lehçe, pickoff olan örnek); `explain_line` satır eşlemesi |
| **A2** | Değiştiren araçlar + öneri/onay: `set_stock`, `add_tool`, `add_op`, `update_op`, `remove_op`, `reorder_ops`, `plan_auto`, `set_manual_gcode`, `apply_change`, `reject_change`, `undo` | `mcp/tools/*.mjs` | Her araç öneri döner, proje değişmez; `apply_change` sonrası değişir; bilinmeyen param anahtarı reddedilir; barDia 21 reddedilir; elle kod hatası öneri önizlemesinde görünür |
| **A3** | Doğrulama + görsel: `simulate`, `measure_part`, `compare_to_part`, `render_view` (2B) | `mcp/tools/verify.mjs`, `mcp/render2d.mjs` | `simulate` örnek projede `cycleTime > 0`, çarpışma 0; `measure_part profile` en büyük çapı ±0.02 verir; `render_view` geçerli PNG başlığı; tek ağır iş kuyruğu |
| **A4** | Girdi: `load_step`, `load_drawing_image` (PNG/JPG; PDF ayrı onay), `set_part_from_table`; oturum girdi klasörü ve yol kısıtı | `mcp/tools/input.mjs` | `tests/fixtures/pim_x_ekseni.step` özet; `..\` yolu reddedilir; PNG döner; tablo → profil uzunluğu doğru |
| **A4b** | Bağımsız kullanım kılavuzu: `.mcp.json` örneği (Claude Code), `~/.codex/config.toml` örneği; sistem istemi dosyası `mcp/prompts/` | `docs/` + `mcp/prompts/` | Kullanıcı elle: Claude Code'da "örnek parçayı simüle et" → araç çağrıları görünür |
| **A5** | Masaüstü: yan süreç + HTTP taşıyıcı + token; Sohbet paneli (arka uç: claude / codex), stream-json ayrıştırıcı, öneri kartları, rev olayıyla arayüz yenileme | `kayar-cam-desktop` (Codex Tauri geçişi bittikten sonra) | Uygulamada sohbet → öneri kartı → Uygula → 3B görünüm ve editör güncellenir; Reddet → değişmez; asistanın `apply_change` çağrısı reddedilir |
| **A6** | Uygulama modu ekleri: `render_view view3d` (webview anlık görüntüsü), resim sürükle-bırak, PDF, sohbet geçmişi/özeti (`.ai/`), arka uç değiştirme (H10) | masaüstü | Claude → Codex geçişinde özet aktarılır; 3B PNG döner |
| **A7** | Selçuk QA: senaryo testleri (§1.3 H1–H10) | `docs/SELCUK_DOGRULAMA.md` | Her hikâye için olumlu + olumsuz örnek |

Bellek notu: her aşamada yalnız hedefli testler (`npx vitest run tests/mcp-*.test.js`); tam test takımı ve Tauri derlemesi aynı anda çalıştırılmaz.

---

## 6. Geliştirici promptları (aynen verilebilir)

Ortak ek (her promptun sonuna eklenir):
```
Kurallar: Kayar CAM yalnız STAR SB-20R Type G Var.04 + FANUC 0i-TD içindir. Makine verisi uydurma;
bilinmeyen = BİLİNMİYOR + soru. Mevcut src/ modüllerinin davranışını DEĞİŞTİRME; yalnız içe aktar.
src/ içinde değişiklik gerekiyorsa dur ve gerekçesiyle sor. ../kayar-cam-desktop klasörüne dokunma
(A5 hariç). Yeni npm bağımlılığı eklemeden önce sor. Bellek düşük: yalnız belirtilen hedefli testleri
çalıştır, dev sunucusu başlatma. Bitince docs/DEVAM.md'yi güncelle (yapılan, değişen dosyalar,
test sonucu, sonraki adım) ve docs/VOLKAN_KOD_HARITASI.md'ye "Yapay zekâ / MCP" satırı ekle.
Commit/push yapma. Sonra Selçuk doğrulaması için docs/SELCUK_DOGRULAMA.md'ye göre özet yaz.
Referans: docs/YAPAY_ZEKA_ASISTANI.md §2–§3.
```

### A0 — Motor çekirdeği
```
Görev: kayar-cam/mcp/ altında DOM'suz bir motor çekirdeği yaz.
Dosyalar (yeni): mcp/engine.mjs, mcp/store.mjs, tests/mcp-engine.test.js.
engine.mjs: openProject(path)/saveProject(path) (src/project.js loadProject/saveProject),
newFromExample() (src/project.js newProject + src/part/part.js examplePart), pipeline(project)
(src/project.js runPipeline → {errors, warnings, p1, p2} ; p1/p2 için src/post/ncFiles.js
splitChannels), summarize(project) (mesh ve büyük dizileri çıkaran özet; §3.1 get_project şekli).
store.mjs: class ProjectStore {project, rev, history, proposals}; propose(baseRev, label, mutateFn)
→ projenin derin kopyasında mutateFn + pipeline önizlemesi, {proposalId, diff, preview};
apply(id) (baseRev ≠ rev ise 'ESKI_ONERI' hatası), reject(id), undo(n). Geçmiş en fazla 50.
JSON içe aktarımları: vitest zaten çözer; Node doğrudan çalıştırma için tests/selcuk/register.mjs
desenini mcp/register.mjs olarak kopyala.
Testler: npx vitest run tests/mcp-engine.test.js
Kabul: örnek proje pipeline hatasız; propose proje değiştirmez; apply rev+1; undo geri döner;
eski baseRev reddedilir; summarize çıktısı JSON.stringify ile < 50 kB.
```

### A1 — stdio MCP sunucusu, okuma araçları
```
Görev: mcp/server.mjs — stdio MCP sunucusu "kayar-cam". Önce @modelcontextprotocol/sdk ve zod
bağımlılığı için kullanıcı onayı iste. Araçlar (şemalar docs/YAPAY_ZEKA_ASISTANI.md §3):
get_machine (project.machine + src/tools/toolLibrary.js STATIONS + mcp/machineStatus.json; bu JSON'u
CLAUDE.md "Verified specs" ve "unverified" maddelerinden elle yaz, yeni bilgi ekleme),
get_project, list_op_types (src/ops/generators.js OP_TYPES, defaultParams), list_tools (toolNo,
TOOL_CATALOG), generate_nc, explain_line (runPipeline sim.paths[].moves 'line' eşlemesi; açıklama
sözlüğü mcp/codeGlossary.json yalnız src/post/postProfileKayar.json ve CLAUDE.md atölye lehçesi
maddelerinden; her kod "gözlenen" etiketi taşır).
Başlatma: node --import ./mcp/register.mjs mcp/server.mjs --project <yol.kcam> (yoksa örnek parça).
Araç hataları {ok:false, code, msg(Türkçe)}.
Dosyalar: mcp/server.mjs, mcp/tools/read.mjs, mcp/machineStatus.json, mcp/codeGlossary.json,
tests/mcp-tools.test.js (SDK InMemoryTransport ile istemci).
Testler: npx vitest run tests/mcp-engine.test.js tests/mcp-tools.test.js
Kabul: tools/list tüm şemaları döner; generate_nc kayar lehçesinde P1 'M99P99', pickoff'lu projede
P2 'G131' içerir; explain_line var olmayan satırda NO_LINE hatası.
```

### A2 — Değiştiren araçlar ve onay
```
Görev: A1 sunucusuna öneri üreten araçlar ekle: set_stock, add_tool (makeTool + fitStations),
add_op/update_op/remove_op/reorder_ops (src/ops/program.js makeOp; params anahtarları
generators.defaultParams(type) ile doğrulanır), plan_auto (src/project.js autoOperations veya
src/ops/featurePlan.js featurePlan; yalnız çağrıldığında), set_manual_gcode (joinChannelTexts saf
fonksiyonu + src/project.js simulateText; gcodeEditor.js DOM'lu ise fonksiyonu kopyalama, sor),
apply_change, reject_change, undo, list_proposals. Hepsi ProjectStore.propose üzerinden; diff:
işlem listesi önce/sonra + P1/P2 satır farkı (basit LCS, yeni bağımlılık yok).
Sınırlar: barDia > 20 → BAR_TOO_BIG; bilinmeyen op türü/param → BAD_PARAM; istasyon uymazsa
STATION_UNKNOWN (değer uydurma).
Dosyalar: mcp/tools/edit.mjs, mcp/diff.mjs, tests/mcp-edit.test.js
Testler: npx vitest run tests/mcp-engine.test.js tests/mcp-edit.test.js
Kabul: her değiştiren araç sonrası get_project.rev değişmez; apply_change sonrası değişir; undo
geri alır; set_manual_gcode hatalı kodda önizleme hata listesi dolu döner.
```

### A3 — Doğrulama ve 2B görüntü
```
Görev: simulate (runPipeline → src/workers/jobs.js JOBS.stockRunAll({project, sim, opts, verify})),
measure_part (src/sim/inspect.js profileElements/probeAt/sectionAt/volumes; son simülasyon stoku
önbellekte, rev değişince geçersiz), compare_to_part (src/sim/stockSim.js compare + buildTarget;
part.tolerances varsa probeAt ile kontrol), render_view kinds profile2d/section/deviationMap
(SVG üret; PNG için bağımlılık onayı iste, onay yoksa SVG metni döndür).
Ağır işler tek kuyruk (aynı anda bir), MCP progress bildirimi src/util/progress.js setProgressHook ile.
Dosyalar: mcp/tools/verify.mjs, mcp/render2d.mjs, mcp/queue.mjs, tests/mcp-verify.test.js
Testler: npx vitest run tests/mcp-verify.test.js tests/inspect.test.js
Kabul: örnek projede cycleTime > 0; collisions boş; measure_part en büyük çap = parça maxDia ±0.02;
render_view çıktısı geçerli PNG/SVG; ikinci ağır iş birincisi bitmeden başlamaz.
```

### A4 — STEP ve teknik resim girdisi
```
Görev: load_step (src/cad/stepImport.js readStep + src/cad/featureRecog.js partFromModel; occt
tests/step.test.js'deki gibi require('occt-import-js')() ile bir kez yüklenir), load_drawing_image
(PNG/JPG → MCP image içerik, en uzun kenar ≤ 2000 px; PDF için bağımlılık onayı iste),
set_part_from_table (src/part/part.js profileFromTable/makePart; part.tolerances yeni alan,
migrate'e dokunma — gerekirse sor). Dosyalar yalnız <proje klasörü>/.ai/girdi/ altından; '..',
mutlak yol, sembolik bağ reddedilir (PATH_DENIED).
Dosyalar: mcp/tools/input.mjs, mcp/paths.mjs, tests/mcp-input.test.js
Testler: npx vitest run tests/mcp-input.test.js tests/step.test.js
Kabul: pim_x_ekseni.step özeti step.test.js beklentileriyle uyumlu; PATH_DENIED testi; tablo
profili uzunluğu ve maxDia doğru; load_step öneri döner, part apply'a kadar değişmez.
```

### A4b — Bağımsız kullanım
```
Görev: mcp/prompts/system.md (docs/YAPAY_ZEKA_ASISTANI.md §4.1 aynen), drawing.md, plan.md,
review.md (§4.2–4.4). docs/YAPAY_ZEKA_KULLANIM.md: Claude Code için proje .mcp.json örneği
(command node, args --import ./mcp/register.mjs mcp/server.mjs --project ...), izin önerisi
(mcp__kayar-cam__* hariç apply_change), Codex için ~/.codex/config.toml [mcp_servers.kayar-cam]
örneği. CLI bayraklarını kurulu sürümün --help çıktısıyla doğrula; doğrulanamayanı "doğrulanacak"
diye yaz. Kod değişikliği yok. Test yok; kullanıcıya elle deneme adımlarını listele.
```

### A5 — Masaüstü sohbet paneli (Tauri geçişi bittikten sonra)
```
Görev: ../kayar-cam-desktop içinde (Tauri 2) yan süreç olarak kayar-cam/mcp sunucusunu HTTP
(Streamable HTTP) taşıyıcıyla başlat: 127.0.0.1, rastgele port, oturum token'ı (Authorization
Bearer); PORT/TOKEN stdout'tan Rust'a. Sunucu kodu web deposunda kalır (--http bayrağı ekle,
stdio korunur). Sohbet paneli (Türkçe): arka uç seçimi claude | codex (Ayarlar'da),
claude: claude -p --input-format stream-json --output-format stream-json --verbose
--mcp-config <geçici> --strict-mcp-config --allowedTools "mcp__kayar-cam__*"
--disallowedTools "mcp__kayar-cam__apply_change" --append-system-prompt-file mcp/prompts/system.md;
codex: codex exec --json (MCP url yapılandırmayla). Bayrakları kurulu sürümde doğrula.
Öneri kartı: ne değişiyor/neden/önizleme + Uygula/Reddet (store.apply arayüzden); rev olayıyla
3B görünüm ve ChannelCodeEditor yenilenir; kullanıcı elle değişiklik yapınca eski öneriler
'eski' işaretlenir. CLI bulunamazsa açık hata + kurulum yönergesi.
Bellek: CARGO_BUILD_JOBS=2, Tauri derlemesi ile vitest aynı anda çalıştırma.
Testler: npx vitest run tests/mcp-*.test.js (web deposunda) + elle senaryo H5.
Kabul: §5 A5 satırı.
```

### A6 — Uygulama ekleri
```
Görev: render_view view3d (webview'dan anlık görüntü, sunucuya PNG olarak), resim/PDF
sürükle-bırak → .ai/girdi/, sohbet geçmişi ve özet (.ai/sohbet.jsonl, .ai/ozet.md), arka uç
değiştirince yeni oturum özetle başlar (H10). Testler: hedefli birim testleri + elle H2, H10.
```

---

## Kullanım: işaretle → sor

1. Kayar CAM masaüstünde STEP parçayı açın ve bağlamayı kurun. 3B görünümün sol üstündeki kalemden **Yüzey** veya **Kenar** seçip parçayı işaretleyin. Uygulama STEP verisiyle birlikte otomatik kaydeder.
2. Claude Code'u `CNC_CAM` klasöründe açın ve `/mcp` ekranında `kayar-cam` sunucusunun bağlı olduğunu kontrol edin. Proje kapsamlı `.mcp.json` bu klasördedir. Codex'te aynı sunucu `~/.codex/config.toml` üzerinden yeni oturumda yüklenir.
3. «İşaretlediğim yüzeyi nasıl işleyeceğiz? Parçayı, makineyi ve mevcut takımları oku. Stratejiyi ve takımı öner, sonra G-kodu motorla üretip simüle et.» diye sorun. İşaretli STEP yüzeyleri `get_marks` ile okunur. Simültane freze önerisinde `faceIds` alanı verilmezse mevcut yüzey işaretleri kullanılır. Kenar işaretleri ağ sınırı segmentleri olarak ölçülür.
4. Asistanın işlem, takım, parametre ve NC farkını inceleyin. Uygun bulursanız ilgili öneriye «Uygula» deyin ve istemcinin araç iznini onaylayın. `apply_change` ile `undo` için otomatik izin vermeyin. Revizyon değişirse yeni önizlemeyi yeniden onaylayın.
5. Masaüstü yaklaşık bir saniye içinde yeni dosyayı algılar ve değişiklik etiketini gösterir. Masaüstünde editör alanı dışında **Ctrl+Z**, son yapay zekâ güncellemesini geri alır. Yeni bir yerel kayıt geri alma zincirini kapatır. Aynı MCP oturumunda `undo` da kullanılabilir.
6. `get_nc` P1/P2 metnini verir. `simulate` NC'yi yorumlayıp hata, uyarı, çarpışma ve süreyi bildirir. `compare_to_part` fazla kesimi ve kalan talaşı, `measure_part` profil, çap, kesit ve hacmi raporlar. Düzenleme gerekiyorsa asistan yeni bir öneri sunar.

Paylaşılan dosya `%APPDATA%\com.kayarcam.desktop\current.kcam` yolundadır. Sunucu varsayılan olarak bu dosyayı kullanır. Ayrı bir projeyi kullanmak için sunucuya `--project <yol.kcam>` verilebilir. Uygulanan öneri veya geri alma, seçilen dosyayı geçici dosya ve yeniden adlandırma ile günceller. Öneriler ile geri alma geçmişi oturum belleğindedir.

`get_marks` yüzey kimliğini, tip tahminini, normal veya ekseni, Z/C aralığını, silindirde çap ve yarıçapı, alanı ve konumu verir. Noktalar mm cinsinden `[X,Y,Z]`, Z ön alından parçanın içine doğru pozitiftir. `C = −atan2(Y,X)`. Kenarlar uç noktaları ve uzunlukla özetlenir.

STEP karşılaştırması dış radyal zarfı, iç profil ve tanınan delikleri stok ızgarasında değerlendirir. Hacimler ve en kötü konumlar, tolerans dışı hücrelerden hesaplanır. Alınlar ve bu gösterimin kapsamadığı iç yüzeylerde örnek sayısı sıfır ve sapma `null` olabilir. Takım önerisinde T35 mevcut CAM yerleşimindeki uyumsuzluk nedeniyle kabul edilmez. Diğer istasyonların fiziksel konumları kullanıcı doğrulaması gerektirir.

Başlatma ve tanılama

```powershell
node --import ./mcp/register.mjs mcp/server.mjs
node --import ./mcp/register.mjs mcp/server.mjs --project C:/yol/parca.kcam
```

Komutlar `kayar-cam` klasöründen çalıştırılır. Kaydedilmiş masaüstü projesi yoksa sunucu bağlanır ve proje gerektiren araçlarda `PROJE_YOK` döndürür. `generate_nc`, `get_nc` ile eşdeğerdir. `explain_line` P1/P2 satır numaraları 1 tabanlıdır, `%` ilk satırdır.

## 7. Kullanıcıya açık sorular

1. Varsayılan sohbet arka ucu Claude Code olsun mu, Codex ikinci seçenek olarak yeterli mi? Doğrudan API anahtarlı kullanım istenir mi?
2. Asistanın küçük parametre değişikliklerini (ör. derinlik ±0.2) onaysız uygulamasına izin verilsin mi, yoksa her değişiklik onaylı mı kalsın? (öneri: her zaman onay)
3. Teknik resimler genelde hangi biçimde gelir — PNG/JPG fotoğraf mı, PDF mi, DWG/DXF mi? (DXF ayrı bir okuyucu ister.)
4. Yeni bağımlılıklara onay: `@modelcontextprotocol/sdk` + `zod` (MCP), PNG üretimi için bir kitaplık, PDF için `pdfjs-dist`?
5. A0–A4 bağımsız modda (terminalden Claude Code/Codex ile) önce kullanılabilir olsun mu, yoksa masaüstü sohbet paneli bitene kadar beklensin mi?
6. Asistan, onaylanmamış makine verisi (sb20r-g.json'daki bilinen yanlışlar) düzeltilmeden plan önerebilsin mi, yoksa önce K1 (beş bağımsız mil) düzeltmesi mi gelsin?

## Kullanıcı kararları (2026-11-19)
1. Sohbet arka ucu: varsayılan Claude Code, yedek Codex. API anahtarı yok.
2. Teknik resim biçimleri: PDF ve fotoğraf/PNG/JPG (DWG/DXF şimdilik yok).
3. Onay: her değişiklikte (küçük ayarlar dahil) öneri → kullanıcı "Uygula".
4. Bağımlılıklar onaylı: @modelcontextprotocol/sdk, zod, PNG üretim kitaplığı, pdfjs-dist. A0–A4 web deposunda, terminalden kullanılabilir; sohbet paneli Tauri geçişinden sonra.
5. Soru 6 (K1 makine düzeltmesi önce mi) yanıtlanmadı → varsayılan: AI plan önerebilir, doğrulanmamış makine değerleri "doğrulanmamış" etiketiyle gösterilir.
