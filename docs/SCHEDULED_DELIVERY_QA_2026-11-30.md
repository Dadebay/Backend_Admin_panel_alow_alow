# Planlı sipariş ve gerçek çek ajanı doğrulaması — 30 Kasım 2026

Sonuç: başarılı. Sistem saati değiştirilmeden, `alofood_test` / Redis 15 üzerinde
tek bir sipariş için gerçek NestJS API, üretim derlemesi admin arayüzü ve güncel
Go çek ajanı birlikte çalıştırıldı. Sipariş uygulama müşterisinin gerçek
`POST /orders` endpointinden oluşturuldu; admin yanıtları taklit edilmedi.

Bugünkü 11:00–12:00 aralığı API'den seçildi. Birkaç dakika içinde gerçek saatle
sınırı gözlemek için yalnızca yalıtılmış test ürününün hazırlık süresi 187 dakika
olarak oluşturuldu: 187 dakika + 30 dakika teslimat payı = 07:23 hazırlık başlangıcı.
Mevcut ürünler, içe aktarılmış yerel veritabanı, çalışma saatleri ve üretim
ayarları değiştirilmedi.

Tüm saatler Asia/Ashgabat (UTC+5):

| Aşama | Gözlem |
| --- | --- |
| 07:19 | #1 siparişi adminde `Planly sargyt`; teslimat 11:00–12:00, hazırlık 07:23 |
| Hazırlık öncesi | Gerçek ajan 69 kez kuyruğu sorguladı; 0 erken basım, görevlerde 0 deneme |
| 07:23:00.747 | İlk ana çekin 68.187 baytı TCP yazıcı emülatörüne ulaştı; sınırdan 747 ms sonra |
| 07:23:02.305 | Mutfak çekinin 66.603 baytı ulaştı |
| 07:23:05.400 | İkinci ana çekin 68.187 baytı ulaştı |
| 07:23:14 | Adminde `Taýýarlanýar`, paketleme alanı açık, `Çek printere iberildi` |

Üç kopya iki kalıcı kuyruk göreviyle taşındı: ilk görev ana + mutfak, ikinci görev
ikinci ana kopya. İki görev de birer denemede `DELIVERED` oldu. Siparişin kendi
statusü `COOKING` kaldı; teslimat yapılmış gibi işaretlenmedi. Alınan üç akışta
ESC/POS raster ve kesme komutları doğrulandı. Tarayıcıda JavaScript hatası yoktu.

Bu test gerçek ajan/TCP gönderimini doğrular. Hedef fiziksel yazıcı yerine
bu bilgisayardaki TCP emülatörüydü; kağıdın çıktığına dair bir iddia yoktur.

## Kanıtlar ve tekrar çalıştırma

İsteğe bağlı doğrulama testleri:

- `apps/api/test/scheduled-live-proof.e2e.spec.ts`
- `apps/admin/tests/browser/scheduled-print-real-api.spec.ts`

API testi normal koşuda atlanır; `SCHEDULED_LIVE_QA_ENABLED=1`, özel API anahtarı,
ajan ikilisi ve özel geçici config ile etkinleşir. Veritabanının `alofood_test`,
Redis'in DB15 olduğunu doğrular. Global test kurulumu bu test veritabanını yeniden
oluşturur; başka testlerle aynı anda çalıştırılmamalıdır.

Bu koşuda Go ajanı mevcut `golang:1.27.3-alpine` imajıyla kaynak koddan macOS ARM64
olarak derlendi. Ajan yalnızca test API'si ve test yazıcı adresini kullandı. Yeni
paket veya ürün kodu değişikliği gerekmedi. İki yeni test dosyasının lint kontrolü,
API canlı doğrulaması (1 test) ve gerçek admin tarayıcı doğrulaması (1 test) geçti.

Gizli oturum/config verileri, günlükler, `report.json`, `printer-received.json`,
`planned-before.png` ve `preparing-and-printed.png`, Git'in yok saydığı
`work/scheduled-live-proof/` altında. Ham tokenlar bu belgeye alınmadı.

Doğrulama sonunda test ajanı, TCP emülatörü ve geçici API/admin durduruldu;
test veritabanı standart test temizliğiyle kaldırıldı. Kullanıcının API4000 ve
admin5173 süreçleri açık kaldı ve ikisi de 200 yanıtı verdi.
