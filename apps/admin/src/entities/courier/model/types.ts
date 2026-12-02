import type { components } from "@alowalow/api-contract";

export type DispatchSnapshot =
  components["schemas"]["DispatchSnapshotDto"];
export type DispatchCourier =
  components["schemas"]["DispatchCourierDto"];
export type DispatchOrder = components["schemas"]["DispatchOrderDto"];
export type CourierLocation =
  components["schemas"]["CourierLocationDto"];
export type CourierRoute =
  components["schemas"]["CourierRouteResponseDto"];

export type CourierStats = components["schemas"]["CourierStatsResponseDto"];
export type CourierStatsRow = components["schemas"]["CourierStatsRowDto"];
