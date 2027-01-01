# 03 · Compare the same month across years

[Backlog](README.md) · [Calculation rules](../PLAN.md#calculation-rules)

The dashboard defaults to the same calendar month last year. See [Compare seasons](../README.md#compare-seasons) for rolling comparisons and weather adjustment.

## Tasks

- [x] Show year-on-year changes in electricity and gas kWh, petrol litres and mileage alongside kg CO₂e. Keep mileage as supporting information when litres determine emissions.
- [x] Compare shared complete categories for the same calendar month and name the included categories. Keep the full statement total separate. Explain when no comparison is possible.
- [x] Show each period's factor and edition so a change in emissions can be understood when usage stays constant.
- [x] **Suggested** — use absolute differences for a zero baseline and show variable cost changes when both prices are available.

## Acceptance checks

- [x] At 200 kWh in both months, electricity usage changes by 0%. With the 2025 and 2026 catalogue factors, emissions fall from 35.4 to 26.2 kg CO₂e at display precision.
- [x] If driving is missing in one year, comparable energy figures remain visible. Never subtract litres from miles.
- [x] A missing prior month, partial meter coverage and an explicit zero each produce distinct results.

Start in [dashboard.js](../src/CarbonTrajectory.Web/wwwroot/dashboard.js) and [Factors.cs](../src/CarbonTrajectory.Core/Factors.cs).
