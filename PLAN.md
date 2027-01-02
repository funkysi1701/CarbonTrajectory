# Carbon Trajectory

*Change your direction. Reduce your impact.*

> What can I do about climate change this week, how much difference could it make, and how will I know?

Help a UK household pick one change it can make, try it and decide whether to keep it. Lead with the action, its likely impact and the evidence behind it. Keep the statement available for anyone who wants to check the numbers. **No guilt, just progress.**

## How Carbon Trajectory complements Home Assistant

| Household question | Where to answer it |
| --- | --- |
| What's running, when is the grid cleaner, and which socket can I switch off? | Home Assistant Climate, Appliances and Use less. Keep live readings, controls, notifications and daily plug goals there. |
| What did the house and individual devices use and cost? | Home Assistant Energy for monitoring and history. Use bills or Octopus for the reconciled monthly ledger. |
| Which change is worth my time and money? | Carbon Trajectory compares feasible changes across electricity, heating and travel in kg CO₂e and £ over the same period. |
| Did the change stick and what should I try next? | Carbon Trajectory checks the saved prediction against later readings and the household's experience. |

## Next pilot

1. **Find a changeable use.** Start with one completed month and one monitored device. For example, check what the office screens draw outside working hours. Ask which hours the household could actually avoid. Use [read-only Home Assistant evidence](tasks/11-home-assistant.md) alongside the ledger. Keep manual entry available.
2. **Compare real choices.** Offer a [shortlist of practical actions](tasks/12-actions.md), including free options where feasible. Ask about routines, comfort, travel options and budget. Rank by estimated absolute carbon reduction over a common period. A recurring car journey may matter more than the appliance with the most visible data.
3. **Make one commitment.** Give a first step, frequency, start date, expected change, assumptions and review date. For example, enable sleep on the office screens today and check the next week's out-of-hours kWh. Let the household edit, decline or choose a different action.
4. **Review the evidence.** Compare similar days before and after, then check the next complete monthly statement. Show what changed, what remains uncertain and whether to keep, adapt or replace the action. [Validate with one household](tasks/05-pilot.md) before expanding the catalogue.

Success means the household can explain why it chose an action, actually tries it and can make a follow-up decision. A result of “too little evidence” should say exactly what to measure next. Track confirmed changes separately from projected savings.

## MVP

| Principle | Household task | Result |
| --- | --- | --- |
| Measure | Enter electricity and gas in kWh, petrol in litres and car mileage for a month. Add unit prices when known. | A monthly statement of tracked emissions and variable costs, split by home energy and driving. |
| Simulate | Try using less electricity or gas, or replacing car journeys with walking or cycling. Adjust the quantities and costs. | See the baseline and each alternative side by side, with assumptions and estimated changes in kg CO₂e and £. |
| Act | Enter an upfront budget, compare feasible options and save one action with a start date and reduction target. | A plan showing expected impact, upfront cost, running savings, simple payback and practical difficulty. |
| Track | Add the next month’s figures and review the trend. | Compare recorded consumption with the saved plan. Show year-on-year changes when matching periods are available. |

Call the total **tracked household emissions**. The first release covers electricity, gas and petrol driving. Make missing categories and months visible. A household can start with one bill and add the rest later.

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

- **Expand the actions that matter.** Use trial results and declined actions to identify gaps. Where heating dominates, compare practical changes such as heating schedules, draught proofing, insulation or a heat pump with weather-adjusted demand and household quotes. Include any increase in electricity use.
- **Use Home Assistant where it improves a decision.** Consider repeat imports after testing the file workflow. Evaluate shifting flexible demand separately from reducing consumption. A cheaper tariff or cleaner-looking time slot alone earns no carbon saving in the annual ledger.
- **Electric car versus keeping the existing car.** Compare the same annual mileage, charging costs and incremental purchase cost. Distinguish running emissions from manufacturing impacts.
- **Solar panels.** Model generation, self-consumption, exports and installation cost. Show how assumptions affect payback.
- **Food and other categories.** Add a dietary scenario such as halving meat consumption once there is a credible baseline and evidence for substitutions.
- **Greener Choices.** Help households decide [which companies to use or avoid](#greener-choices) when choosing a bank or energy supplier.
- **Wider influence.** Where a household cannot make a change directly, offer a concrete next step such as requesting an insulation assessment from a landlord or proposing a workplace travel change. Track the response separately from measured household reductions.
- **Easier data entry.** Prioritise missing evidence that could change a decision. Keep any spending estimates clearly labelled and prevent overlap with recorded consumption.

## Greener Choices

“Should I stay with my provider, ask it to change or switch?” Give readers a searchable public directory they can use without an account or household records. Start with [five UK banks and five energy suppliers](tasks/13-greener-choices.md). Use comparison guides to explain the trade-offs and link to personal blog posts about investigating a choice and following it up.

Each profile should explain what the company does well, where it falls short and which alternatives are worth considering. Publish the evidence, review date and criteria behind each recommendation. Show whether the company is improving separately from how it compares with its peers today.

Let a household save one next step in **Actions** and review the outcome. A decision to stay, a reply from a provider or a completed switch can all be useful results. Keep these outcomes separate from the household's measured emissions and projected savings.

## Technical and identity decisions

Use **Carbon Trajectory** in the interface and the [supplied mark](assets/carbon-trajectory.svg) on a dark background. The tagline and `CarbonTrajectory` namespace are proposed. The current repository is `funkysi1701/CarbonTrajectory`. The proposed slug is `carbon-trajectory`. Domain availability and trademark checks for `CarbonTrajectory.com` remain open.

Keep the calculation library independent of storage and hosting. Start with a local single-household prototype. Evaluate .NET Aspire, Azure Static Web Apps and Cosmos DB when the pilot needs a hosted app. Decide how household data will be protected and exported before inviting users to store records online.
