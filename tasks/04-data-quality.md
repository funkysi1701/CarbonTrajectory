# 04 · Explain records and factors

[Backlog](README.md) · [Calculation rules](../PLAN.md#calculation-rules)

The entry form has a shared estimate checkbox plus special handling for Octopus gas and fuel receipts. A single statement can contain both measured and estimated figures.

## Tasks

- [ ] Record source and measured or estimated status per activity. Preserve Octopus provenance, coverage warnings, gas conversion details and fuel purchase flags when unrelated entries change.
- [ ] Record the vehicle and fuel type explicitly within the single petrol car scope. Associate mileage and litres with the same vehicle and period.
- [ ] Preserve existing browser records and historical plan snapshots. Keep unknown sources identifiable when old entries lack detail.
- [ ] Make factor source, edition, worksheet row, scope, unit and value available in the calculation details. Retain earlier editions, fallback notices and full calculation precision.
- [ ] When a new factor edition is available, verify the relevant rows against its published source and add regression tests for both new and historical statements.

## Acceptance checks

- [ ] Save measured electricity, estimated gas and receipt-based petrol together. Reload, correct only the gas and verify the other sources and flags are unchanged.
- [ ] Entering mileage alongside petrol does not increase emissions. A mileage-only record explains the estimate.
- [ ] A historical plan retains its original factors after a catalogue update. An unsupported year identifies the edition actually used.

Start in [Statement.cs](../src/CarbonTrajectory.Core/Statement.cs), [Factors.cs](../src/CarbonTrajectory.Core/Factors.cs), [app.js](../src/CarbonTrajectory.Web/wwwroot/app.js) and [octopus.js](../src/CarbonTrajectory.Web/wwwroot/octopus.js).
