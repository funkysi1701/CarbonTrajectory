# 04 · Explain records and factors

[Backlog](README.md) · [Calculation rules](../PLAN.md#calculation-rules)

[Record sources](../README.md#check-sources-and-calculations) are stored separately for electricity, gas, petrol and mileage. See the [browser record tests](../tests/records.test.mjs) and [ledger tests](../tests/CarbonTrajectory.Core.Tests/LedgerTests.cs).

## Tasks

- [x] Record source and measured or estimated status per activity. Preserve Octopus provenance, coverage warnings, gas conversion details and fuel purchase flags when unrelated entries change.
- [x] Record the vehicle and fuel type explicitly within the single petrol car scope. Associate mileage and litres with the same vehicle and period.
- [x] Preserve existing browser records and historical plan snapshots. Keep unknown sources identifiable when old entries lack detail.
- [x] Make factor source, edition, worksheet row, scope, unit and value available in the calculation details. Retain earlier editions, fallback notices and full calculation precision.
- [x] Verify the four published rows in each available edition and test current and historical statements. Checked 2016–2026 on 1 January 2027. Repeat this check when the [UK government catalogue](https://www.gov.uk/government/collections/government-conversion-factors-for-company-reporting) adds an edition.

## Acceptance checks

- [x] Save measured electricity, estimated gas and receipt-based petrol together. Reload, correct only the gas and verify the other sources and flags are unchanged.
- [x] Entering mileage alongside petrol does not increase emissions. A mileage-only record explains the estimate.
- [x] A historical plan retains its original factors after a catalogue update. An unsupported year identifies the edition actually used.

Start in [Statement.cs](../src/CarbonTrajectory.Core/Statement.cs), [Factors.cs](../src/CarbonTrajectory.Core/Factors.cs), [app.js](../src/CarbonTrajectory.Web/wwwroot/app.js) and [octopus.js](../src/CarbonTrajectory.Web/wwwroot/octopus.js).
