export function deliveryTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ashgabat", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(value));
}

