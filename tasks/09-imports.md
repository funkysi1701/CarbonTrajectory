# 09 · Reduce manual data entry

[Backlog](README.md) · [Post-pilot plan](../PLAN.md#what-follows-the-pilot) · [Existing Octopus workflow](../README.md#import-octopus-energy-usage)

Octopus already imports electricity, gas and historical rates. The [Home Assistant pilot](11-home-assistant.md) tests a small local import first. Use pilot findings to decide which repeated measurements justify automation.

## Tasks

- [ ] If repeat downloads hinder reviews, evaluate a read-only Home Assistant connection for selected statistics. Document access, credential handling, retention, disconnection and a manual fallback. Keep device controls and automations in Home Assistant.
- [ ] Review the existing money app for reusable integrations where a missing quantity or price affects an action. Document what each source provides, including physical quantities, units, dates and prices.
- [ ] Prioritise additional meter, utility and fuel records that provide measured quantities. Track the source, period, vehicle or supply and coverage.
- [ ] Preview overlaps with manual entries and existing imports. Let the household select corrections without losing other categories or plans.
- [ ] If Monzo spending estimates are introduced, explain their assumptions and keep them separate from measured consumption. Resolve overlap before including an estimate in a total.

## Acceptance checks

- [ ] Importing the same period twice leaves totals unchanged. Replacing estimated usage with measured usage counts the activity once.
- [ ] Importing a petrol receipt preserves mileage and flags the purchase as a proxy for consumption.
- [ ] A new utility import leaves unrelated driving data and saved plan snapshots intact.
