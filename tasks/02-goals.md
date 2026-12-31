# 02 · Save goals and track progress

[Backlog](README.md) · [MVP](../PLAN.md#mvp)

Plans already preserve the original statements and selected option. The progress view currently applies the final baseline month's target to every later month, even for annual plans.

## Tasks

- [ ] Let the household choose a start date. Default to the next month and explain how the first reporting month is determined.
- [ ] Store the start date, difficulty and the original reduction input with the existing snapshot. Keep older plans readable using their original next-month start rule.
- [ ] Show saved assumptions, baseline period, target, budget, upfront and recurring costs, expected savings and payback for current and earlier plans.
- [ ] **Suggested** — for an annual plan, match each reported month to the same calendar month in the saved baseline. For an absolute annual reduction, explain how it is allocated across months. Keep single-month targets clearly labelled.
- [ ] **Suggested** — plot target and reported usage over time. Show cumulative differences in usage, emissions and variable cost for comparable months. Identify gaps, incompatible units and unknown prices. Explain that other factors can affect results.

## Acceptance checks

- [ ] With December gas at 1,000 kWh and July at 200 kWh in the saved year, a 10% annual reduction gives a July target of 180 kWh under the suggested method. A July bill of 190 kWh is 10 kWh above target.
- [ ] Months before the start date and incomplete readings do not count towards progress. A missing bill never counts as zero usage.
- [ ] Correcting a baseline entry updates the ledger. Reloading and saving a second goal leaves the first goal's figures and assumptions unchanged.

Start in [app.js](../src/CarbonTrajectory.Web/wwwroot/app.js) and [scenarios.js](../src/CarbonTrajectory.Web/wwwroot/scenarios.js).
