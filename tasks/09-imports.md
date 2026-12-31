# 09 · Reduce manual data entry

[Backlog](README.md) · [Post-pilot plan](../PLAN.md#what-follows-the-pilot) · [Existing Octopus workflow](../README.md#import-octopus-energy-usage)

Octopus already imports electricity, gas and historical rates. Build on the preview and selective save behaviour for additional sources.

## Tasks

- [ ] Review the existing money app for reusable integrations. Document what each source provides, including physical quantities, units, dates and prices.
- [ ] Prioritise additional meter, utility and fuel records that provide measured quantities. Track the source, period, vehicle or supply and coverage.
- [ ] Preview overlaps with manual entries and existing imports. Let the household select corrections without losing other categories or plans.
- [ ] If Monzo spending estimates are introduced, explain their assumptions and keep them separate from measured consumption. Resolve overlap before including an estimate in a total.

## Acceptance checks

- [ ] Importing the same period twice leaves totals unchanged. Replacing estimated usage with measured usage counts the activity once.
- [ ] Importing a petrol receipt preserves mileage and flags the purchase as a proxy for consumption.
- [ ] A new utility import leaves unrelated driving data and saved plan snapshots intact.
