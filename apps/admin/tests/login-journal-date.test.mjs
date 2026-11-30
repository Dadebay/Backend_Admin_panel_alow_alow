import assert from "node:assert/strict";
import test from "node:test";
import { formatAshgabatDateTime, ashgabatDateTimeInput, ashgabatInputToIso } from "../src/widgets/login-attempt-manager/model/journal-date.ts";

test("journal dates use 24-hour Ashgabat time across the UTC day boundary", () => {
  assert.equal(formatAshgabatDateTime("2026-11-29T20:30:00Z"), "30.11.2026, 01:30");
  assert.equal(formatAshgabatDateTime("2026-11-29T15:58:00Z"), "29.11.2026, 20:58");
  assert.equal(ashgabatDateTimeInput("2026-11-29T20:30:00Z"), "2026-11-30T01:30");
});

test("journal filters round-trip through UTC independently of the workstation timezone", () => {
  assert.equal(ashgabatInputToIso("2026-11-29T20:00"), "2026-11-29T15:00:00.000Z");
  assert.equal(ashgabatDateTimeInput(ashgabatInputToIso("2026-11-30T01:30")), "2026-11-30T01:30");
  assert.equal(ashgabatInputToIso(""), undefined);
  assert.equal(ashgabatDateTimeInput(undefined), "");
  assert.equal(formatAshgabatDateTime("invalid"), "—");
});
