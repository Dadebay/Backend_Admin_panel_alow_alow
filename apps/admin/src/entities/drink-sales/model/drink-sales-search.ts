export type DrinkSalesQuery = {
  fromDate: string;
  toDate: string;
  fromTime?: string;
  toTime?: string;
};

export function drinkSalesSearch(query: DrinkSalesQuery) {
  const search = new URLSearchParams({
    fromDate: query.fromDate,
    toDate: query.toDate,
  });
  if (query.fromTime) search.set("fromTime", query.fromTime);
  if (query.toTime) search.set("toTime", query.toTime);
  return search.toString();
}
