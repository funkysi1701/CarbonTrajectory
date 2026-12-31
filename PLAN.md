# Carbon Trajectory

*Change your direction. Reduce your impact.*

Help UK individuals and households understand, manage and reduce their carbon footprint through measurable progress and evidence-based decisions. **No guilt, just progress.**

## The first decision

> With £500 available, which change could cut our household emissions the most, what would it save us, and how would we know if it worked?

Combine the household records from **Climate Ledger** with the decision tools from **Green Decisions**. Start with one household using its own bills and driving records. The [personal finance analogy](https://github.com/funkysi1701/CarbonTrajectory) should feel familiar. Review a statement, compare options within a budget, choose a goal and check the next statement.

[WWF UK](https://www.wwf.org.uk/act/ways-to-take-action-for-climate) covers several footprint categories and offers challenges. [Cambridge Carbon Footprint](https://cambridgecarbonfootprint.org/charter/select-individual-actions/) highlights personalised actions. [Carbon Footprint Ltd](https://www.carbonfootprint.com/calculator.aspx?lang=en-GB&tab=3) supports annual comparisons. The opportunity to test is whether combining a household’s own consumption, spending limit and follow-up results helps people make a decision they would otherwise put off.

## MVP

| Principle | Household task | Result |
| --- | --- | --- |
| Measure | Enter electricity and gas in kWh, petrol in litres and car mileage for a month. Add unit prices when known. | A monthly statement of tracked emissions and variable costs, split by home energy and driving. |
| Simulate | Try using less electricity or gas, or replacing car journeys with walking or cycling. Adjust the quantities and costs. | See the baseline and each alternative side by side, with assumptions and estimated changes in kg CO₂e and £. |
| Act | Enter an upfront budget, compare feasible options and save one action with a start date and reduction target. | A plan showing expected impact, upfront cost, running savings, simple payback and practical difficulty. |
| Track | Add the next month’s figures and review the trend. | Compare recorded consumption with the saved plan. Show year-on-year changes when matching periods are available. |

Call the total **tracked household emissions**. The first release covers electricity, gas and petrol driving. Make missing categories and months visible. A household can start with one bill and add the rest later.

## First build sequence

1. **Sketch three screens.** Use the example below to draw a monthly statement, an option comparison with a budget control and a progress view. Check that someone can explain what is included, pick an action and say what they would record next month.
2. **Build the calculation library and tests.** Use a small .NET solution with `CarbonTrajectory.Core` and `CarbonTrajectory.Core.Tests`. Start with the illustrative example below. Then verify and import the required rows from the [UK government conversion factors](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026) for the applicable reporting year. Keep data separate from formulas.
3. **Deliver one working statement.** Add a mobile-friendly .NET web app. Support entering, saving, correcting and deleting monthly figures for one household. Show how each amount was calculated. Verify a saved statement against a manual calculation from a bill and fuel record.
4. **Make the £500 decision work.** Add the three scenario types above. Let the household change the assumptions, filter by upfront cost and sort by estimated carbon savings or financial savings. Saving a plan must preserve the original figures and assumptions.
5. **Close the loop.** Enter a second month, show plan versus reported usage and allow a new goal without changing history. Try the full flow with personal records before inviting other UK households to test it.

## Calculation rules

- **Record quantities first.** Store month, category, quantity, unit, source and whether the entry was measured or estimated. Use billed gas kWh. Record vehicle and fuel type for driving. Keep prices optional and distinguish missing inputs from zero.
- **Count driving once.** Prefer litres consumed. If only mileage is available, use a matching vehicle-mile factor and label the result as estimated. When both are available for the same car and period, use miles to estimate fuel efficiency for scenarios. Never add both emissions estimates. Flag fuel purchases used as a proxy for consumption.
- **Explain the factors.** Multiply activity by the matching kg CO₂e per unit. Start with purchased grid electricity and direct gas and petrol combustion. Record source URL, edition, row, unit, value and scope. Preserve historical factors when adding a new edition. Label any fallback year. Round only for display.
- **Compare like periods.** Show monthly results immediately. Use a complete 12-month baseline for annual savings, or clearly label a user-supplied annual estimate. Avoid projecting a single winter gas bill across the year. Compare the same months and categories year on year. Show changes in physical usage alongside emissions so changes in conversion factors are visible.
- **Keep choices transparent.** Let users specify a change in units or percent, upfront cost, recurring costs and difficulty. Exclude options over budget from the affordable ranking. Show unknown costs separately. Annual net savings equal avoided variable costs less extra running costs. Exclude unchanged standing charges. Divide upfront cost by positive annual net savings for simple payback. Show no financial payback when a paid option has zero or negative savings.
- **Protect the baseline.** Scenarios never change recorded activity. Compare alternatives independently in the first version. Report the difference between actual usage and the plan without assuming the action caused every change.

## Acceptance example

All values below are **fictional test inputs**. Use verified factors and the household’s own prices in the live app.

| Activity over 12 months | Quantity | Test factor in kg CO₂e per unit | Unit price | kg CO₂e | Variable cost |
| --- | ---: | ---: | ---: | ---: | ---: |
| Electricity | 2,400 kWh | 0.20 | £0.25 | 480 | £600 |
| Gas | 6,000 kWh | 0.20 | £0.06 | 1,200 | £360 |
| Petrol | 480 litres | 2.30 | £1.50 | 1,104 | £720 |
| **Tracked total** | | | | **2,784** | **£1,680** |

The car also travelled 3,600 miles. Adding that mileage must leave the total unchanged. Assume unchanged prices, no extra running costs and fuel use proportional to miles driven.

| Alternative | Upfront cost | Annual reduction | Annual net savings | Simple payback |
| --- | ---: | ---: | ---: | ---: |
| Cycle 360 miles instead of driving, avoiding 48 litres of petrol | £120 | 110.4 kg CO₂e | £72 | 20 months |
| Reduce electricity use by 240 kWh through a change in routine | £0 | 48 kg CO₂e | £60 | Immediate |

With **£500**, cycling ranks first for carbon reduction among these two options. With **£100**, only the electricity change fits. The household can see that cycling saves more carbon while the electricity change leaves more money in hand in year one. Choosing either must leave the baseline intact.

Test missing prices, an explicit zero, a missing month, duplicate fuel and mileage coverage, a revised factor, a cost exactly at the budget limit and an action with negative financial savings. Verify that correcting a record updates the statement while the original plan remains available.

## What follows the pilot

- **Electric car versus keeping the existing car.** Compare the same annual mileage, charging costs and incremental purchase cost. Distinguish running emissions from manufacturing impacts.
- **Solar panels.** Model generation, self-consumption, exports and installation cost. Show how assumptions affect payback.
- **Food and other categories.** Add a dietary scenario such as halving meat consumption once there is a credible baseline and evidence for substitutions.
- **Easier data entry.** Review the existing money app for reusable integrations. Prioritise meter, utility and fuel data. Keep any Monzo spending estimates clearly labelled and prevent overlap with recorded consumption.

## Technical and identity decisions

Use **Carbon Trajectory** in the interface and the [supplied mark](assets/carbon-trajectory.svg) on a dark background. The tagline and `CarbonTrajectory` namespace are proposed. The current repository is `funkysi1701/CarbonTrajectory`. The proposed slug is `carbon-trajectory`. Domain availability and trademark checks for `CarbonTrajectory.com` remain open.

Keep the calculation library independent of storage and hosting. Start with a local single-household prototype. Evaluate .NET Aspire, Azure Static Web Apps and Cosmos DB when the pilot needs a hosted app. Decide how household data will be protected and exported before inviting users to store records online.
