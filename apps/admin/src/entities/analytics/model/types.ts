import type { components, paths } from "@alowalow/api-contract";

export type AnalyticsOverview =
  components["schemas"]["AnalyticsOverviewResponseDto"];
export type AnalyticsProduct =
  components["schemas"]["AnalyticsProductResponseDto"];
export type AnalyticsLocation =
  components["schemas"]["AnalyticsLocationResponseDto"];
export type AnalyticsEvent = components["schemas"]["AnalyticsStoredEventDto"];
export type AnalyticsEventType = AnalyticsEvent["type"];
export type AnalyticsResponses = {
  overview: AnalyticsOverview;
  products: components["schemas"]["AnalyticsProductPageDto"];
  locations: components["schemas"]["AnalyticsLocationPageDto"];
  events: components["schemas"]["AnalyticsEventPageDto"];
};
export type AnalyticsRange = NonNullable<
  paths["/api/v1/analytics/overview"]["get"]["parameters"]["query"]
>;
export type AnalyticsProductSort = NonNullable<
  NonNullable<
    paths["/api/v1/analytics/products"]["get"]["parameters"]["query"]
  >["sort"]
>;
