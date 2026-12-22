# A7-tagam fiş uygulaması — güncel entegrasyon ve kontrol notları

Tarih: **2 Aralık 2026, Asia/Ashgabat (UTC+5)**.

Bu belge Windows fiş uygulamasını geliştiren Claude/ekip içindir. Mevcut ajanı
incele; aşağıdaki özellikler zaten varsa yeniden yazmak yerine test et. Kullanıcının
mevcut yazıcı ayarlarını, kalıcı ajan kimliğini ve gönderim journal'ını koru.
Üretimde kendiliğinden deneme siparişi, geçmiş görevleri yeniden basma veya
journal temizleme işlemi yapma. Gerçek yazıcı testi kontrollü yapılmalı.

## 1. Şu an hangi taraf hazır?

- Production API: `https://a7-tagam.com.tm/api/v1`.
- Canlı backend imajı: `ad027e054732d0a11ef537d17fac50505c9ac9db`.
- Ürün bazlı fiş raporları ve kategori baskı modları 2 Aralık'ta production'a
  alınmıştır. Bugün canlı `/docs-json` sözleşmesinden alanlar tekrar doğrulandı.
- Mobil sürüm: **2.0.4 (24)**. Android AAB hazırlandı; aynı kaynakla iOS build'i
  App Store Connect'e yüklendi. Bu bilgi, her iki mağazada herkese açık yayın
  tamamlandı anlamına gelmez.
- Windows v13 geliştiricisi `groupKey` ve journal uyumluluğu eklediğini bildirdi.
  O EXE'nin gerçek yazıcı/üretim testi bu belge hazırlanırken yapılmadı.

**Önceki “backend outcome yalnızca claimToken/outcome/errorCode kabul ediyor”
notu artık güncel değildir.** Üretim API'si aşağıdaki kopya/ürün raporunu kabul
ediyor; bu geliştirme için backend DTO değişikliğini beklemek gerekmiyor.

## 2. Son mobil/admin düzenlemelerinin ajana etkisi

| Düzenleme | Fiş uygulamasının yapacağı |
| --- | --- |
| Haritadan adres arama, mevcut konumu kullanma, kayıtlı adres seçme ve yeni sipariş onay ekranları | Yeni bir fiş endpoint'i yok. Backend'in fiş planındaki adres/not alanlarını kullan. |
| Tek teslimat saati seçimi | `plan.metadata.scheduledDeliveryAt` alanını oku; yalnızca seçilen saati UTC+5 göster. |
| Zamanlanmış siparişlerin hemen basılması | Backend'den claim edilen görevi teslimat saatini bekleterek geciktirme. |
| Kategori GROUPED / SEPARATE / NONE | Her `jobs[]` kaydını ayrı iş olarak koru; aynı yazıcıya giden işleri birleştirme. |
| Admin'de ürün yanında fiş durumu | Gerçek kopya/ürün gönderim sonuçlarını outcome ile raporla. |
| Mobil güncelleme penceresi, kullanıcı/Android/iOS istatistikleri, kurye sıralaması ve rapor tasarımları | Yeni ajan protokolü veya baskı tetikleyicisi gerektirmez. |
| Haftalık sunucu yedeklemesi | Windows'taki yerel journal'ın yedeği değildir; ajan kimliğini/journal'ı silmek için gerekçe değildir. |

Fiş basımını admin sayfasının açık olmasına, yeni sipariş sesine veya mobil
sürüm numarasına bağlama. Ajan backend'in kalıcı fiş kuyruğunu tüketir.

## 3. Kuyruk bağlantısı ve kimlikler

Her istekte:

```http
Authorization: Bearer <RECEIPT_AGENT_API_TOKEN>
X-Receipt-Agent-Id: <mevcut kalıcı UUID-v4>
Content-Type: application/json
```

Anahtarı bu MD'ye, loglara veya kaynak koduna yazma. Tarayıcı kullanıcısının
access token'ı yerine ayrı ajan anahtarı kullanılır.

| İstek | Body / sonuç |
| --- | --- |
| POST `/receipt-agent/tasks/claim` | `{}`; yanıt `{ "task": null }` veya görevi içeren `{ "task": {...} }`. |
| POST `/receipt-agent/tasks/:id/heartbeat` | `{ "claimToken": "<güncel claim UUID>" }`. |
| POST `/receipt-agent/tasks/:id/outcome` | Bölüm 7'deki sonuç raporu. |

Bu yollar API köküne eklenir. Başarılı POST yanıtları 201 olabilir; yalnızca
200 bekleyerek başarıyı hata sayma. `task: null` hata değildir. Yaklaşık 3 saniye
poll, 180 saniye lease ve 30 saniye heartbeat akışını koru.

- API yolundaki `:id` = **`task.id`**.
- Journal / tekrar baskıyı engelleme kimliği = **`task.dispatchId`**.
- `task.orderId`, `orderNumber`, `dispatchId` ve `claimToken` birbirinin yerine
  kullanılamaz. Bir siparişin birden fazla fiş görevi olabilir.
- Yeni claim'de token değişebilir; aynı dispatch'in gönderilmiş kopyaları yeniden
  basılmaz. Eski/başka istasyona ait token ile sonucu zorla kabul ettirmeye çalışma.

## 4. Teslimat saati: doğru alan ve baskı zamanı

Tek doğru fiş alanı: **`task.plan.metadata.scheduledDeliveryAt`**.

Örnek: `2026-12-02T17:00:00.000Z` → **22:00 Asia/Ashgabat**.
Fişte `Время доставки: 22:00` veya `Eltip bermeli wagt: 22:00` göster.

- Bilgisayarın Windows saat dilimine güvenme; UTC ISO değerini açıkça
  `Asia/Ashgabat`/UTC+5'e çevir. UTC değerine iki defa +5 ekleme.
- `22:00–23:00` aralığı oluşturma. Hazırlık/baskı başlangıcı açıklaması ekleme.
- `createdAt` siparişin oluşturulma zamanıdır; teslimat saati değildir.
- Alan `null` olabilir; eski dondurulmuş planlarda hiç bulunmayabilir. Bu durumda
  saat uydurma; mevcut ASAP gösterimini kullan veya teslimat saati satırını gizle.
- **Zamanlanmış siparişin ana ve mutfak fişleri artık hemen claim edilebilir.**
  Claim edilen işi bu tarihe kadar bekletme. Hazırlık veya teslimat durumlarını
  fiş uygulaması yönetmez; sunucu kendi iş kurallarını korur.
- Diğer görevlerin uygunluk/backoff zamanlarını da backend yönetir. Claim akışını
  atlayıp tüm görevleri listeden çekerek basma.

## 5. Adres ve notlar: yeni mobil ekranlarla uyumluluk

Fişte şu hazır metinleri kullan:

| Alan | Anlamı |
| --- | --- |
| `metadata.customerName`, `customerPhone` | Müşteri adı/telefonu. Ad `null` olabilir. |
| `metadata.address` | Siparişte kaydedilmiş adres satırı. |
| `metadata.addressDetails` | **String veya null**; giriş, kat, daire, yön tarifi ve konum doğrulama açıklamalarının sunucuda hazırlanmış birleşimi. |
| `metadata.customerNote` | Sipariş notu ve adres/teslimat notunun birleşimi; satır sonlarını koru. |
| `metadata.branchName`, `businessPhone` | Şube ve işletme telefonu; null olabilir, sabit eski numara/başlık basma. |

`addressDetails` bir JSON nesnesi değildir; `addressDetails.entrance` diye alan
arama. Güncel fiş metadata'sında ayrı `house`, `entrance`, `floor`, `apartment`,
`isCurrentLocation`, `latitude` veya `longitude` alanları yoktur.

Yeni mobil ekran bütün adresi tek satırda tutabilir; ev numarası ayrı gelmek
zorunda değildir. Coğrafi adres çözülemezse adres metni örneğin
`37.95000, 58.38000` olabilir. Bunu kırpma, boş adres sanma veya sahte sokak adına
çevirme. Ajan kendi başına geocoding çağrısıyla sipariş adresini değiştirmesin.
Dar kağıtta uzun adres/notları satıra böl; giriş/kat/daireyi kaybetme.

## 6. Ayrı kategori fişleri, NONE ve ana kopyalar

- **GROUPED:** backend aynı hedefe ait uygun ürünleri gruplayıp `jobs[]` verir.
- **SEPARATE:** kategoriye ait ayrı işte `groupKey: "category:<uuid>"` bulunur.
  Aynı IP/port/transport için iki ayrı `jobs[]` kaydı gelmesi geçerlidir; iki fiş bas.
- **NONE:** ürün mutfak işine girmez; ana fişte görünmeye devam eder. Ürüne özel
  açık yazıcı override'ı varsa backend bunu GROUPED olarak çözmüş olabilir;
  ajan yeniden kategori kararı vermez, hazır planı uygular.
- `mainJob` dolu ve `jobs: []` ise yalnızca ana fişi bas. Bu durum tüm ürünler
  NONE olduğunda normaldir; `NO_PRINTERS` hatası değildir.
- `mainJob: null` ise ana kopya yoktur; mutfak işleri ilk indeksten başlar.
- Kuyruk her ana kopyayı ayrı göreve böler. Claim edilmiş planın `mainJob`'ını
  **bir defa** bas; normal ayardaki 1–3 ana kopyayı ajan tekrar çoğaltmasın.
- Ana ve mutfak işi aynı yazıcıya gidebilir; yine ayrı kopyalardır. Aynı RAW TCP
  yazıcıya ardışık kopyalar arasındaki mevcut en az 1,5 saniye beklemeyi koru.
- `unassignedItems` yanlışlıkla baskı hedefi atanmamış ürünlerdir. NONE ile
  karıştırma; gönderilmemiş satırlar için başarı/tick uydurma.

**`groupKey` kategori adı değildir.** Şu an `jobs[].categoryName` alanı yoktur.
UUID'yi başlık diye basma; isim almak için ajan anahtarıyla katalog/admin
endpoint'leri çağırma. Kategori adı başlığı istenirse bunun için ayrıca backend
gösterim alanı üzerinde anlaşılması gerekir.

### Plan örneği

Aşağıdaki JSON yalnızca örnektir; kimlikler, IP'ler ve müşteri verileri üretim
verisi değildir. İki mutfak işi özellikle aynı yazıcıya yönlendirilmiştir.

```json
{
  "task": {
    "id": "11111111-1111-4111-8111-111111111111",
    "orderId": "22222222-2222-4222-8222-222222222222",
    "orderNumber": 9001,
    "itemNames": ["Pepsi", "Örnek yemek"],
    "documentType": "ORDER",
    "status": "PROCESSING",
    "attempts": 1,
    "createdAt": "2026-12-02T10:00:00.000Z",
    "nextAttemptAt": "2026-12-02T10:00:00.000Z",
    "stationId": "33333333-3333-4333-8333-333333333333",
    "lastError": null,
    "deliveredAt": null,
    "dispatchId": "44444444-4444-4444-8444-444444444444",
    "claimToken": "55555555-5555-4555-8555-555555555555",
    "leaseExpiresAt": "2026-12-02T10:03:00.000Z",
    "plan": {
      "orderId": "22222222-2222-4222-8222-222222222222",
      "orderNumber": 9001,
      "documentType": "ORDER",
      "cancellationReason": null,
      "metadata": {
        "createdAt": "2026-12-02T10:00:00.000Z",
        "scheduledDeliveryAt": "2026-12-02T17:00:00.000Z",
        "businessPhone": null,
        "branchName": "Örnek şube",
        "customerName": "Örnek müşteri",
        "customerPhone": "+9936XXXXXXX",
        "address": "Örnek sokak, bina 12",
        "addressDetails": "Подъезд: 2 · Этаж: 3 · Кв.: 4",
        "customerNote": "Домофон 4\nОстрый соус отдельно"
      },
      "summary": {"subtotal": 34, "discount": 0, "deliveryFee": 15, "total": 49, "deliveryAreaName": "Örnek bölge"},
      "mainCopies": 1,
      "mainJob": {
        "printerIp": "192.168.10.10", "printerPort": 9100, "transport": "RAW_TCP",
        "items": [
          {"id": "66666666-6666-4666-8666-666666666666", "name": "Pepsi", "quantity": 2, "unitPrice": 7},
          {"id": "77777777-7777-4777-8777-777777777777", "name": "Örnek yemek", "quantity": 1, "unitPrice": 20}
        ]
      },
      "jobs": [
        {
          "printerIp": "192.168.10.11", "printerPort": 9100, "transport": "RAW_TCP",
          "groupKey": "category:88888888-8888-4888-8888-888888888888",
          "items": [{"id": "66666666-6666-4666-8666-666666666666", "name": "Pepsi", "quantity": 2, "unitPrice": 7}]
        },
        {
          "printerIp": "192.168.10.11", "printerPort": 9100, "transport": "RAW_TCP",
          "groupKey": "category:99999999-9999-4999-8999-999999999999",
          "items": [{"id": "77777777-7777-4777-8777-777777777777", "name": "Örnek yemek", "quantity": 1, "unitPrice": 20}]
        }
      ],
      "unassignedItems": []
    }
  }
}
```

`summary` sunucunun finansal değerleridir; ajan indirim, teslimat veya genel
toplamı yeniden hesaplayıp değiştirmesin. Hediye satırları ana fişte sıfır para
fiyatıyla gelebilir. Bunlar siparişin normal mutfak ürünleri değildir; backend
hediye UUID'sini `OrderItem` kanıtına dönüştürmez.

## 7. Ürün/kopya sonuç raporu — admin tick'leri için gerekli

Fiziksel iş sırası ve indeksler:

```text
copies = (mainJob varsa [MAIN]) + jobs[] sırasıyla KITCHEN
```

Yukarıdaki örnekte MAIN = 0, ilk mutfak = 1, ikinci mutfak = 2. `mainJob` yoksa
ilk mutfak = 0. Yazıcıya göre yeniden sıralama/birleştirme yapma. Ürün kimliği
`plan` içindeki satırın `items[].id` değeridir; productId veya variantId değildir.

Aşağıda ana fiş ve ilk mutfak gönderilmiş; ikinci mutfakta bağlantı kurulamadığı
için **kesin olarak gönderilmemiş** bir kopya vardır. Yalnızca o kopya tekrar
denenebilir. Daha önce SENT olan kopyalar yeniden yazıcıya yollanmaz.

```json
{
  "claimToken": "55555555-5555-4555-8555-555555555555",
  "outcome": "RETRY",
  "errorCode": "PRINTER_UNAVAILABLE",
  "reportedAt": "2026-12-02T10:00:05.000Z",
  "copies": [
    {"index": 0, "copyType": "MAIN", "printerIp": "192.168.10.10", "printerPort": 9100, "status": "SENT"},
    {"index": 1, "copyType": "KITCHEN", "printerIp": "192.168.10.11", "printerPort": 9100, "status": "SENT", "groupKey": "category:88888888-8888-4888-8888-888888888888"},
    {"index": 2, "copyType": "KITCHEN", "printerIp": "192.168.10.11", "printerPort": 9100, "status": "FAILED", "groupKey": "category:99999999-9999-4999-8999-999999999999"}
  ],
  "items": [
    {
      "itemId": "66666666-6666-4666-8666-666666666666",
      "printed": true,
      "copies": [
        {"copyIndex": 0, "copyType": "MAIN", "status": "SENT"},
        {"copyIndex": 1, "copyType": "KITCHEN", "status": "SENT", "groupKey": "category:88888888-8888-4888-8888-888888888888"}
      ]
    },
    {
      "itemId": "77777777-7777-4777-8777-777777777777",
      "printed": true,
      "copies": [
        {"copyIndex": 0, "copyType": "MAIN", "status": "SENT"},
        {"copyIndex": 2, "copyType": "KITCHEN", "status": "FAILED", "groupKey": "category:99999999-9999-4999-8999-999999999999"}
      ]
    }
  ]
}
```

Sözleşme ayrıntıları:

- Görev sonucu `DELIVERED`, `RETRY`, `UNCERTAIN` veya `FAILED`.
- Kopya sonucu `SENT`, `FAILED`, `UNCERTAIN`, `NOT_ATTEMPTED` veya
  `SKIPPED_ON_MAIN`. Başarı yerine rastgele skip veya SENT gönderme.
- `copies[].index` ile `items[].copies[].copyIndex` alan adları farklıdır.
- `groupKey` her iki kopya seviyesinde isteğe bağlı string, en fazla 80 karakter.
  Eski planlarda yoksa gönderme. Kopya indeksi ve ürün üyeliği asıl eşleştirmedir.
- `copies`, `items` ve her ürünün `copies` dizisi en fazla 200 eleman;
  indeksler 0–199. `reportedAt` geçerli ISO zamanıdır.
- `items[].printed` gönderiliyorsa boolean zorunludur; sunucu buna güvenmez,
  geçerli SENT kanıtından kendisi hesaplar. Ana kopyası gönderilen ama mutfağı
  başarısız bir ürün örnekteki gibi kısmi başarılıdır.
- Yabancı ürün/sipariş kimliği veya yanlış işe ait indeks tick oluşturmaz.
  Geçmiş SENT kanıtı sonraki başarısız raporla geri alınmaz.
- `CANCELLATION` raporları normal ürün tick'lerini değiştirmez. İptal fişinin
  `documentType` ve `cancellationReason` alanlarını koru.
- **SENT / görev DELIVERED, yazıcıya byte gönderiminin bildirildiği anlamına
  gelir; fiziksel kağıt çıktısının doğrulandığı anlamına gelmez.**
- Eski ajanlar yalnızca claimToken/outcome/errorCode gönderebilir; bu durumda
  basım çalışabilir ama ürün kanıtı yoktur (`receiptPrint: null`). Yeni ajan
  raporsuz görevi başarılı diye işaretleyerek ürün tick'i uydurmasın.

Geçerli hata kodları: `AGENT_UNAVAILABLE`, `PRINTER_UNAVAILABLE`,
`DELIVERY_UNCERTAIN`, `NO_PRINTERS`, `JOURNAL_UNAVAILABLE`, `INVALID_PLAN`.

V13'teki “raporu çıkarıp sade outcome ile yeniden gönder” uyumluluk fallback'i
güncel production'da normal yol olmamalı. Her 400 hatasını eski sunucu sanarak
gerçek DTO/indeks hatalarını gizleme. Eski API desteği gerekiyorsa yalnızca
tanınan unsupported-field yanıtında kullan; kağıdı tekrar basma, journal'daki
kanıtı koru ve rapor gönderilemediğini görünür kıl.

## 8. Journal, tekrar deneme ve EXE güncelleme güvenliği

Windows v13 geliştiricisinin bildirdiği uyumluluk yaklaşımını doğrula:
`scheduledDeliveryAt` ve `groupKey` eklenmesi tek başına aynı dispatch'in eski
journal kaydıyla “başka fiş” çakışması üretmemeli. Bu metadata alanları eski
hash sözleşmesine sonradan körlemesine eklenmemeli.

Bu, `groupKey`'yi yok sayıp işleri birleştirmek demek değildir. İş dizisi,
kopya sayısı/sırası, ürünler, miktarlar, fiyatlar, gerçek baskı hedefleri veya
diğer esas içerik değiştiğinde aynı ID için mevcut conflict koruması sürmeli.
Eski gerçek journal fixture'ı ile geçişi kanıtla; çözüm olarak journal'ı silme,
yeni rastgele ajan kimliği üretme veya bütün işleri yeniden deneme.

- Her kopya için yazıcı I/O'sundan **önce** kalıcı started kaydı; ardından gerçek
  sent / kesin gönderilmedi / belirsiz sonucu tutulmalı.
- API outcome yanıtı kaybolursa aynı gönderim kanıtını yeniden bildir; tekrar
  yazıcıya gönderme. İstek tekrarları aynı kimlikle idempotent kalmalı.
- Kısmi write, gönderim sırasında çökme veya sonuç bilinmiyorsa UNCERTAIN:
  otomatik tekrar durmalı; kağıt kontrolü gerekir.
- Aynı iş ID'siyle değişen ürün/fiyat/hedef konfliktir; otomatik kabul edilmez.
- Manuel yeniden basım kullanıcı kararıyla backend'den yeni görev/dispatch alır.
  İptal veya düzenleme için eski dondurulmuş planı ajan kendi başına yeniden kurmaz.
- Site kapalı, internet kesik veya uygulama yeniden başlamış olsa da kimlik ve
  gönderilmiş kopyalar korunmalı. Log rotasyonu/export journal'ı temizlememeli.

## 9. Geliştiricinin çalıştıracağı kabul testleri

| Senaryo | Beklenen |
| --- | --- |
| Saat 22:00 seçilmiş sipariş | Fiş hemen çıkar; üzerinde yalnızca 22:00 teslimat saati vardır. |
| Windows UTC, farklı yerel saat dilimi | Aynı UTC örneği yine 22:00 basılır. |
| `scheduledDeliveryAt` null veya eksik | Çökmez, saat uydurmaz, eski plan çalışır. |
| İki SEPARATE kategori aynı IP/port | İki ayrı mutfak fişi; doğru groupKey ve indeks raporu. |
| Ana ve mutfak aynı IP/port | Ayrı kopyalar ve yazıcı bekleme aralığı korunur. |
| Tüm ürünler NONE, mainJob dolu, jobs boş | Ana fiş çıkar; sahte mutfak hatası oluşmaz. |
| mainJob null | İlk mutfak copyIndex 0; sahte MAIN raporu yok. |
| İki veya üç ana kopya ayarı | Backend'in ayrı görevleri birer kez basılır; ajan ayrıca çarpmaz. |
| Ana başarılı, bir mutfak kesin gönderilmedi | Kısmi rapor saklanır; yalnızca gönderilmeyen kopya denenir. |
| Write sonrası API ACK kaybı / EXE restart | Daha önce gönderilen kopyalar tekrar basılmaz. |
| Started kaydı var, sonuç yok | UNCERTAIN ve manuel kontrol; otomatik tekrar yok. |
| Eski journal + yeni metadata alanları | Upgrade sonrası salt metadata yüzünden conflict/tekrar basım yok. |
| Aynı dispatch ID, farklı ürün/miktar/fiyat/hedef | Gerçek conflict devam eder. |
| Uzun adres, kat/daire, çok satırlı not ve koordinat fallback'i | Metin kaybolmaz; dar kağıda doğru sarılır. |
| CANCELLATION | İptal başlığı/nedeni doğru; normal ürün tick'i değiştirilmez. |
| Rapor ve admin detayı | Gerçek SENT/kısmi/belirsiz durumlar görülür; sahte fiziksel çıktı onayı yok. |

Önce birim/entegrasyon testlerini çalıştır, sonra gerçek yazıcıda kontrollü
deneme yap. Sonuçta değişen dosyaları, üretilen EXE yolunu/sürümünü, eski journal
fixture sonucunu, örnek outcome'u ve gerçek yazıcı testi yapılıp yapılmadığını
bildir. Log/raporda anahtar, müşteri telefonu/adresi veya fiş içeriği paylaşma.

## 10. Kontrol edilen kaynaklar

- Canlı sözleşme: `https://a7-tagam.com.tm/docs-json` (bu görevde sunucu içinden
  aynı API'nin `/docs-json` çıktısı okunarak doğrulandı).
- Backend: `apps/api/src/orders/receipt-print-plan.ts`, `receipt-queue.dto.ts`,
  `receipt-agent.controller.ts`, `receipt-item-results.ts` ve `receipt-queue.service.ts`.
- Ayrıntılı mevcut belgeler: `docs/RECEIPT_ITEM_DELIVERY.md`, `docs/PROJECT_CONTEXT.md`,
  `docs/RECEIPT_PRODUCTION_RELEASE_2026-12-02.md`.
- Backend/admin GitHub: `Dadebay/Backend_Admin_panel_alow_alow`,
  `codex/weekly-production-backups` (`72de88b`; canlı API uygulama kodu `ad027e0`).
- Mobil GitHub: `Dadebay/A7-TAGAM-food-delivery`,
  `codex/android-release-2.0.4-24` (`fc7d49a`; paket kaynak commit'i `41379b9`).

Bu belge teslim içindir; hazırlanırken üretimde sipariş, claim, outcome, yeniden
basım veya sürüm politikası değişikliği yapılmadı. Fiziksel Windows/yazıcı
başarısı, yalnızca backend sözleşmesinin doğrulanmasından çıkarılamaz.

Belgedeki iki JSON örneği ayrıca yerelde kontrol edildi: yanıt şeması, strict
outcome DTO whitelist/alan doğrulaması, ürün-kopya üyeliği ve UTC → 22:00
Asia/Ashgabat dönüşümü geçti. Bu kontrol üretime örnek POST göndermedi.
