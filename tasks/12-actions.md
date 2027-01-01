# 12 · Recommend and review an action

[Backlog](README.md) · [Home Assistant evidence](11-home-assistant.md) · [Pilot checks](05-pilot.md)

Answer “What can I do this week?” with one recommended action and up to two alternatives. Keep the existing scenario editor for exploring other assumptions.

## Build a shortlist

- [x] Ask which routines can change, what the household has already done, what it can spend and which options are impractical. Allow £0, skipping a category and dismissing a suggestion with a reason.
- [x] Use the household's records to identify the largest sources of tracked emissions. For each, estimate only the part the household could change. If an important source is missing, name it and explain which reading would improve the comparison.
- [x] Start with the following trials. For each, show the evidence, a concrete first step and what to check. Ask for missing assumptions. Never present a default percentage as measured potential.

| Trial | First step | Estimate and review |
| --- | --- | --- |
| Office screens | Enable sleep after work on agreed days. | Compare out-of-hours kWh on similar workdays. Allow for remaining sleep consumption. |
| Heating | Review the timer for an unoccupied period and try a schedule that maintains comfort. | Compare heating kWh per heating degree day, allowing for hot water and cooking. Without a defensible estimate, offer a measurement trial. |
| Driving | Pick a recurring return trip that can be walked or cycled and schedule the first replacement. | Use distance, frequency and the same car's fuel records. Log trips actually replaced and check later mileage or litres. |

## Choose and follow through

- [x] Rank feasible options within budget by absolute kg CO₂e avoided over the same period. Show physical units, share of tracked emissions, upfront cost, net £ savings, effort and uncertainty. Explain why the first option ranks highest. Keep unknowns visible and unquantified trials separate.
- [x] Use the [existing calculation rules](../PLAN.md#calculation-rules). Show how results vary with realistic frequencies or consumption assumptions. Cite any external estimate with its scope and date. Do not annualise a short sample, add overlapping savings or credit load shifting as reduced kWh.
- [x] Save the action, first step, schedule, original evidence, prediction and review date with the plan. Preserve older plans. Let the household record what it actually did, including skipped days and barriers.
- [x] At review, compare equivalent windows and show predicted versus observed change. Separate the device or journey result from the monthly household trend. Flag gaps, changed routines, weather, prices and factor changes. Avoid claiming causation. Offer a choice to keep, adapt, stop or try another action.

## Acceptance checks

- [x] Using the [fictional factors](../PLAN.md#acceptance-example), screens drawing 0.30 kWh per idle window with expected sleep use of 0.05 kWh could save 5 kWh over 20 comparable days, or 1 kg CO₂e and £1.25. Show the 20 days as an assumption.
- [x] Over the same month, replacing 30 miles at 480 litres per 3,600 miles avoids an estimated 4 litres, or 9.2 kg CO₂e and £6. With both options free and feasible, recommend the journey. If cycling is impractical, offer the screens instead. If prices are missing, retain the carbon comparison.
- [x] After five matched windows at 0.10 kWh each, report 1.00 kWh less than baseline against 1.25 kWh predicted for those five windows. Leave the remaining days unreported. A missing window never counts as success.
- [x] If no saving can be supported, give the household a specific measurement to take and a review date. If an action has already been completed, move on to another opportunity.

## Verification

[Action tests](../tests/actions.test.mjs) cover fictional records, eligibility, missing evidence, matching windows and weather-adjusted reviews. [Ledger tests](../tests/CarbonTrajectory.Core.Tests/LedgerTests.cs) check the carbon and cost examples with fictional factors. The running app uses its published factor editions. [Real-household validation](05-pilot.md) remains open.
