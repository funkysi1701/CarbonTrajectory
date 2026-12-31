# 01 · Compare actions within a budget

[Backlog](README.md) · [Acceptance example](../PLAN.md#acceptance-example)

The current comparison accepts percentages and ranks actions by carbon or money saved. A household should also be able to ask what changing a specific journey or amount of energy would save.

## Tasks

- [ ] Accept a percentage or a quantity for each reduction. Show the unit and whether it applies to one month or a full year. Reject reductions above the baseline.
- [ ] For the same car and period, use recorded litres divided by miles to estimate fuel avoided by walking or cycling. Explain the assumption. Handle missing or zero mileage without dividing by zero. Keep mileage-only emissions estimated and fuel cost unknown.
- [ ] Show the baseline and each independent alternative side by side, including usage, kg CO₂e, variable cost, upfront cost, recurring costs, net savings and payback.
- [ ] Let the household set practical difficulty and filter to affordable options. Keep the existing carbon and money sorts. Separate unknown savings from known zero savings.
- [ ] Show first-year cash benefit as annual net savings minus upfront cost when an annual baseline is available.
- [ ] Review monthly payback. Keep a single month's savings monthly and avoid presenting a winter bill as a reliable annual forecast. **Suggested** — withhold a payback period until annual savings are available.
- [ ] **Suggested** — offer an explicitly labelled household estimate of annual usage when a full year is unavailable. Keep it separate from recorded usage.

## Acceptance checks

Use the fictional factors in the [core tests](../tests/CarbonTrajectory.Core.Tests/LedgerTests.cs). Keep the baseline at 2,784 kg CO₂e and £1,680 throughout.

| Change | Annual reduction | Annual net savings | First-year cash benefit | Payback |
| --- | ---: | ---: | ---: | ---: |
| Cycle 360 of 3,600 miles, avoiding 48 of 480 litres, £120 upfront | 110.4 kg CO₂e | £72 | −£48 | 20 months |
| Save 240 of 2,400 kWh of electricity, £0 upfront | 48 kg CO₂e | £60 | £60 | Immediate |

- [ ] Both quantity inputs match their 10% equivalents. Cycling ranks first for carbon at £500, qualifies at £120 and disappears from the affordable list at £100.
- [ ] A paid action with zero or negative net savings has no financial payback. A missing price leaves savings unknown.

Start in [Comparison.cs](../src/CarbonTrajectory.Core/Comparison.cs) and [scenarios.js](../src/CarbonTrajectory.Web/wwwroot/scenarios.js).
