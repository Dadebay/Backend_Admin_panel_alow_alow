export const orderDeliveryFeeRu = {
  "deliveryFee.edit": "Изменить доставку",
  "deliveryFee.title": "Доставка · заказ №{number}",
  "deliveryFee.description":
    "Изменится только доставка и итоговая сумма. Блюда, скидка и курьер сохранятся.",
  "deliveryFee.current": "Текущая доставка",
  "deliveryFee.amount": "Новая стоимость доставки",
  "deliveryFee.total": "Новая сумма заказа",
  "deliveryFee.reason": "Причина исправления",
  "deliveryFee.reasonHint":
    "От 5 до 200 символов. Старый и новый тариф, причина и сотрудник сохранятся в истории.",
  "deliveryFee.reasonPlaceholder":
    "Например: уточнили стоимость доставки по адресу",
  "deliveryFee.invalidAmount":
    "Укажите сумму от 0 до 10 000 TMT, не более двух знаков после запятой",
  "deliveryFee.invalidReason": "Укажите причину: от 5 до 200 символов",
  "deliveryFee.save": "Сохранить доставку",
  "deliveryFee.saving": "Сохраняем…",
  "deliveryFee.cancel": "Отмена",
  "deliveryFee.close": "Закрыть",
  "deliveryFee.saved": "Доставка заказа №{number} обновлена.",
  "deliveryFee.conflict":
    "Заказ или его чек изменились. Закройте окно, проверьте свежие данные и повторите.",
} as const;
export const orderDeliveryFeeTk = {
  "deliveryFee.edit": "Eltip beriş bahasyny üýtgetmek",
  "deliveryFee.title": "Eltip bermek · sargyt №{number}",
  "deliveryFee.description":
    "Diňe eltip beriş bahasy we jemi baha üýtgär. Tagamlar, arzanladyş we kurýer üýtgemez.",
  "deliveryFee.current": "Häzirki eltip beriş bahasy",
  "deliveryFee.amount": "Eltip bermegiň täze bahasy",
  "deliveryFee.total": "Sargydyň täze jemi bahasy",
  "deliveryFee.reason": "Düzedişiň sebäbi",
  "deliveryFee.reasonHint":
    "5–200 nyşan ýazyň. Öňki we täze baha, sebäp we işgäriň ady taryhda saklanar.",
  "deliveryFee.reasonPlaceholder":
    "Mysal üçin: salgy boýunça eltip beriş bahasy anyklandy",
  "deliveryFee.invalidAmount":
    "0–10 000 TMT aralygynda, oturdan soň iň köp iki belgili baha ýazyň",
  "deliveryFee.invalidReason": "5–200 nyşandan ybarat sebäp ýazyň",
  "deliveryFee.save": "Eltip beriş bahasyny saklamak",
  "deliveryFee.saving": "Ýatda saklanýar…",
  "deliveryFee.cancel": "Ýatyrmak",
  "deliveryFee.close": "Ýapmak",
  "deliveryFee.saved": "№{number} sargydyň eltip beriş bahasy täzelendi.",
  "deliveryFee.conflict":
    "Sargyt ýa-da onuň çeki üýtgedi. Penjiräni ýapyň, täze maglumatlary barlaň we gaýtadan synanyşyň.",
} satisfies Record<keyof typeof orderDeliveryFeeRu, string>;
export const orderDeliveryFeeTr = {
  "deliveryFee.edit": "Teslimat ücretini düzenle",
  "deliveryFee.title": "Teslimat · sipariş №{number}",
  "deliveryFee.description":
    "Yalnızca teslimat ücreti ve toplam değişir. Yemekler, indirim ve kurye korunur.",
  "deliveryFee.current": "Mevcut teslimat ücreti",
  "deliveryFee.amount": "Yeni teslimat ücreti",
  "deliveryFee.total": "Yeni sipariş toplamı",
  "deliveryFee.reason": "Düzeltme gerekçesi",
  "deliveryFee.reasonHint":
    "5–200 karakter yazın. Eski ve yeni ücret, gerekçe ve işlemi yapan kişi geçmişe kaydedilir.",
  "deliveryFee.reasonPlaceholder":
    "Örneğin: adresin teslimat ücreti doğrulandı",
  "deliveryFee.invalidAmount":
    "0–10.000 TMT arasında, en fazla iki ondalık basamaklı tutar girin",
  "deliveryFee.invalidReason": "5–200 karakter arasında bir gerekçe girin",
  "deliveryFee.save": "Teslimat ücretini kaydet",
  "deliveryFee.saving": "Kaydediliyor…",
  "deliveryFee.cancel": "Vazgeç",
  "deliveryFee.close": "Kapat",
  "deliveryFee.saved": "№{number} siparişin teslimat ücreti güncellendi.",
  "deliveryFee.conflict":
    "Sipariş veya fişi değişti. Pencereyi kapatıp güncel bilgileri kontrol ederek tekrar deneyin.",
} satisfies Record<keyof typeof orderDeliveryFeeRu, string>;
