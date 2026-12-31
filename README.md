# Carbon Trajectory

A local prototype for comparing household emissions and spending in the UK. See the [product plan](PLAN.md) and [outstanding tasks](tasks/README.md).

## Run locally

Install the .NET 10 SDK or a compatible newer SDK with the .NET 10 runtime, plus the [Aspire 17 CLI](https://aspire.dev/get-started/install-cli/). From the repository root, run

```sh
aspire run
```

Aspire starts the web app at [localhost:5187](http://localhost:5187) and prints a link to the Aspire dashboard. The dashboard shows the `web` resource, its health and logs. Press Ctrl+C to stop both. If you already have the web app running separately, stop it first to free port 5187.

The first visit opens a fictional demo household with 12 months of usage. Select **Demo household → My household** to start empty, or choose **Add usage** to enter your own records directly. **Edit usage** changes the displayed household's figures.

Data stays in browser local storage for this site and browser profile. Clearing site data removes both households and their plans. The ASP.NET Core calculation endpoint receives the household's monthly entries and returns results without saving them. Keep the prototype on localhost. It has no accounts, cloud sync or backups.

## Import Octopus Energy usage

1. Open **Ledger → Import from Octopus** on localhost. Have your Octopus account number and an API key from [Developer settings](https://octopus.energy/dashboard/developer/) ready. Enter them only in the local app.
2. Pick the last completed month and a period of 1, 3, 6 or 12 months. Choose **Direct Debit** (the default), **Non-Direct Debit** or **Skip prices**. Pick the payment method that applied during that period. Choose the gas meter type or skip gas if unsure.
3. Select **Preview usage**. Check kWh and £/kWh against a bill, then **Save selected**. Readings and rates have separate tick boxes. To add missing rates to earlier imports, repeat the import for those months and leave saved readings unticked. Saved values are replaced only when selected. The import goes into **My household** and preserves driving records and plans.

The app matches each supply's tariff agreements to [Octopus historical unit rates](https://docs.octopus.energy/rest/guides/endpoints/#price-endpoints). It divides VAT-inclusive pence by 100 to get £/kWh. Standing charges are excluded. A single price covering the whole month can be applied to existing usage even if meter readings are missing.

When rates change, **Weighted** means the sum of consumption times the applicable price for each interval, divided by total consumption. For example, 1 kWh at 10p and 3 kWh at 30p give £0.25/kWh. The rate applies to the matching readings only. Costs can differ from bills due to rounding, discounts or extra smart charging periods.

**Rate unavailable** means the published data could not establish a price. This includes Economy 7 dual registers, conflicting rates and daily readings spanning multiple prices. Usage can still be imported. Set or correct £/kWh in **Edit usage**.

The [Octopus consumption API](https://docs.octopus.energy/rest/guides/endpoints/) reports electricity and SMETS1 gas in kWh. For SMETS2 gas it reports m³. Enter the calorific value from your bill in MJ/m³. The app estimates gas kWh for the selected period using m³ × 1.02264 × calorific value ÷ 3.6, following the [Octopus billing example](https://octopus.energy/documents/2634/Annotated_Statement_rebranded.pdf). This value can vary between bills. Replace estimates with billed kWh when available.

The import requires one current property and at most one import supply per selected fuel. It ignores electricity exports and checks each UK calendar month separately for each fuel.

- **Partial** shows how many half-hours are covered. Expand the missing count in the preview for the start and end of each gap in UK time. The kWh reflect only usable readings. Gaps can make usage and emissions look lower.
- The importer requests individual UK months so a full month fits on one page even in October. If an older import showed partial months, preview them again and tick the corrected kWh and rates to replace the saved figures.
- **Unverified** means longer intervals cover the month, but the underlying half-hourly data cannot be checked. If no readings come back for the entire period, the app tries the API's daily grouping for that supply.
- You can tick individual partial or unverified figures to save them. They are flagged in the ledger and excluded from savings comparisons until you replace them with complete readings or correct the kWh manually.
- **No readings** means no data for that fuel and month. Check your dates and [Octopus meter reading frequency](https://octopus.energy/blog/track-my-energy-use/). **Conflicting readings** indicates overlapping intervals. Neither case is treated as zero.

**Remember my Octopus details in this browser** is on by default. After a successful preview, the next import fills in your account number and masked API key. Choose **Forget details** to remove both immediately without affecting household records. Unticking the option removes any saved details after the next successful preview.

Use this only in a trusted browser profile. The app stores the encrypted details and a non-exportable browser key together in IndexedDB, separately from household records. Anyone using this browser profile or code running on this site can reuse the credentials. Each preview sends them to the local server, which uses the [Octopus REST API](https://docs.octopus.energy/rest/guides/api-basics/) over HTTPS to discover meters and fetch readings. The server does not save credentials or raw readings.

## Build and test

```sh
dotnet restore CarbonTrajectory.slnx
dotnet build CarbonTrajectory.slnx --no-restore
dotnet test CarbonTrajectory.slnx --no-build
```

To run the web project on its own, use `dotnet run --project src/CarbonTrajectory.Web`.

## Try one statement

Enter 200 kWh of electricity at £0.25/kWh, 500 kWh of gas at £0.06/kWh and 40 litres of petrol at £1.50/litre for a month in 2026. The statement should show £140.00 and 200.3 kg CO₂e. Entering 300 miles alongside the fuel should leave the totals unchanged.

- Use billed kWh and decimal pounds per unit. Leave unknown values blank. Explicit zeroes count as recorded usage.
- For a single petrol car, fuel takes priority. Mileage alone uses an average petrol car and leaves fuel cost unknown. Mark fuel purchases when receipts stand in for consumption.
- Select a category to inspect the factors. The chart covers recorded categories only. Gaps indicate missing months. Different months can have different coverage.
- The change versus last month compares categories with complete readings in both months. If either month lacks driving data, the comparison uses the shared energy categories. The tracked total still includes everything recorded for the selected month. If the previous total was zero, the change is shown in kg.
- In **Scenarios**, compare percentage reductions and change the £500 budget. The calculation uses a rolling year when all selected categories have 12 consecutive months. Otherwise it shows one month. Simple payback assumes the same average net savings continue.
- Save an option to set a target against the selected month's physical usage. Select a later month with the same measurement unit to review progress. A change in usage alone does not establish what caused it.

## Calculation sources

The [factor catalogue](src/CarbonTrajectory.Core/Factors.cs) uses the UK government flat files for [2025 v1](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025) and [2026 v1.2](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026). The table gives worksheet row numbers in **Factors by Category** and kg CO₂e per unit. Years outside this range use the nearest available year with a notice.

| Activity | Row | Unit | 2025 | 2026 |
| --- | ---: | --- | ---: | ---: |
| UK electricity generation | 3066 | kWh | 0.17700 | 0.13096 |
| Natural gas | 83 | gross kWh | 0.18296 | 0.18231 |
| Petrol, average biofuel blend | 283 | litre | 2.06916 | 2.07500 |
| Average petrol car | 1832 | vehicle mile | 0.26187 | 0.25993 |

These estimates cover grid generation and direct fuel combustion. They exclude supply chains, vehicle manufacture and electricity transmission losses. Costs exclude standing charges and fixed ownership costs.

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

## Project layout

- `aspire.config.json` points the Aspire CLI to `src/CarbonTrajectory.AppHost`, which starts and monitors the web app.
- `src/CarbonTrajectory.Core` implements monthly statements and scenario comparisons with decimal arithmetic.
- `src/CarbonTrajectory.Web` serves the dashboard and the stateless `POST /api/ledger` and `POST /api/octopus/preview` endpoints. The browser uses native JavaScript modules without a Node build step.
- `tests/CarbonTrajectory.Core.Tests` checks the worked examples, published factors, missing data and budget boundaries.
- `tests/CarbonTrajectory.Web.Tests` checks the import with simulated Octopus responses and no live credentials.
