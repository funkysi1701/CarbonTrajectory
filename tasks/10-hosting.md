# 10 · Data portability, hosting and identity

[Backlog](README.md) · [Technical and identity decisions](../PLAN.md#technical-and-identity-decisions)

The prototype uses browser storage for household records. Aspire already runs the local app. Decide how to protect and export household data before inviting people to store records online.

## Local data portability

- [x] Define an export format for household records, units, sources, coverage, saved plans and their original assumptions. Exclude Octopus credentials and browser keys.
- [x] Implement [local export and restore](../README.md#back-up-or-restore-a-household). Validate the file and preview conflicts before changing existing records.
- [x] Verify that a round trip into a fresh browser profile preserves totals and plan history. Check that an invalid file leaves existing data intact.

### Backup format

Version 1 is a UTF-8 JSON object for one household. The [validator](../src/CarbonTrajectory.Web/wwwroot/backup-format.js) defines the accepted fields for both export and restore. Restore accepts files up to 20 MB, subject to the destination browser’s storage quota.

| Field | Meaning |
| --- | --- |
| `format`, `version`, `household`, `exportedAt` | `Carbon Trajectory`, integer `1`, `home` or `demo`, and the UTC export timestamp. Restore requires a matching household. |
| `units` | Electricity, gas and device energy in kWh, petrol in litres, distance in miles, emissions in kg CO₂e and money in GBP. Prices are per kWh or litre. Weather uses heating degree days and local times use Europe/London. |
| `book.entries` | Up to 1,200 distinct calendar months keyed by first-day dates such as `2026-01-01`. Readings retain sources, estimate flags, covered and expected intervals, gas conversion details, prices and vehicle information. Missing readings remain distinct from zero. |
| `book.plans` | Ordered historical snapshots including statements, factors, targets, budgets, costs and any original device or action evidence. Measurement trials may have no prediction. Action logs, reviews and decisions stay with the plan. |
| `book.actionPreferences` | Optional household choices and assumptions from Actions. |
| `measurements`, `weather` | Verified device and grid observations, monthly local heating degree days and the daily non-heating gas allowance where supplied. Raw source files are excluded. |

The [browser checks](../tests/browser/backup.spec.js) use a fresh profile and fictional data. They check the corrected statement (£145.00 and 203.0 kg CO₂e), the earlier 200 kWh baseline, action history, measurements and weather preference. [File and storage tests](../tests/backup.test.mjs) cover legacy plans, rejected fields, bad dates, duplicate readings and rollback after a failed write.

## Hosted pilot decisions

- [ ] Evaluate Azure Static Web Apps and Cosmos DB against the existing ASP.NET Core endpoints, storage needs, costs and operational requirements. Record the decision and keep the calculation library independent of hosting.
- [ ] Define authentication, household access boundaries, retention, export, deletion, backup and recovery. Decide whether to support Octopus on a hosted deployment and how credentials would be handled.
- [ ] **Suggested** — before opening a hosted pilot, test that one household cannot access another's data, recovery preserves historical plans and credentials stay out of logs and exports.

## Identity

- [ ] Confirm the proposed `carbon-trajectory` slug and tagline. Document domain availability for `CarbonTrajectory.com` and the outcome of relevant trademark checks before committing to a public identity.
