# Carbon Trajectory

A local prototype for comparing UK household emissions, spending and reduction plans. The [next pilot](tasks/README.md#next-pilot) will use Home Assistant data to help choose a practical climate action and check the result. See the [product plan](PLAN.md).

## Run locally

Install the .NET 10 SDK or a compatible newer SDK with the .NET 10 runtime, plus the [Aspire 17 CLI](https://aspire.dev/get-started/install-cli/). From the repository root, run

```sh
aspire run
```

Aspire starts the web app at [localhost:5187](http://localhost:5187) and prints a link to the Aspire dashboard. The dashboard shows the `web` resource, its health and logs. Press Ctrl+C to stop both. If you already have the web app running separately, stop it first to free port 5187.

The first visit opens a fictional demo household with 24 months of usage. Select **Demo household → My household** to start empty, or choose **Add usage** to enter your own records directly. **Edit usage** changes the displayed household's figures.

Data stays in browser local storage for this site and browser profile. Clearing site data removes both households and their plans. The ASP.NET Core calculation endpoint receives the household's monthly entries and returns results without saving them. Keep the prototype on localhost or the trusted LAN. It has no accounts, cloud sync or automatic backups.

## Back up or restore a household

1. Select the household you want to save. Open its menu again and choose **Back up or restore → Download backup**. Store the unencrypted JSON privately. It includes personal notes, routines and household usage. Octopus credentials and browser keys stay out of the file.
2. In the destination browser, select the matching household. Open **Back up or restore** and choose the file under **Preview a backup**. Check the counts and expand any lists of months that would be added, overwritten or removed. Download the current household first if you want to keep a copy.
3. Tick the confirmation and choose **Restore backup**. This replaces all records, plans, measurements, weather settings and action history for that household. The other household and any remembered Octopus details stay unchanged.

Preview runs locally. Confirmation sends just the monthly entries to the existing ledger endpoint for recalculation. Saved plan assumptions and original factors remain as recorded. See the [version 1 file format](tasks/10-hosting.md#backup-format).

## Local Kubernetes deployment

Open [Carbon Trajectory](https://carbontrajectory.funkysi1701.com) on the LAN. Octopus imports work here and on localhost. Each site has its own browser storage, so saved readings, plans and Octopus details do not sync between them.

The deployment sets `Octopus__HttpsHost` to the LAN hostname. Traefik terminates HTTPS and sets `X-Forwarded-Proto`. Keep the ingress NetworkPolicy in place so only Traefik can reach the pod. Without this setting the preview API accepts only loopback requests.

The [main overlay](k8s/overlays/main/kustomization.yaml) runs one stateless web pod on the same k3s cluster as Money. It uses the existing `main/registry-secret`, Traefik's `nginx` ingress class and the `letsencrypt-prod` issuer. The Pi-hole record points to `192.168.2.7`. Keep this hostname private.

### Automatic deployments

Each push to `main` starts [Deploy](https://github.com/funkysi1701/CarbonTrajectory/actions/workflows/deploy.yml). After the .NET and JavaScript tests pass, the dedicated cluster runner builds and pushes an image tagged with the commit SHA and run attempt. It checks that the commit is still the tip of `main`, updates the overlay in its checkout, applies it and verifies the rollout and HTTPS health endpoint. Re-run a failed workflow from GitHub Actions to retry the current commit.

The runner, push-only job hook and Kubernetes permissions live in `cluster-config`. The runner uses the registry login mounted by Kubernetes and a service account scoped to the existing Deployment, Service, Ingress and NetworkPolicy. It cannot create missing resources. Keep pull request jobs on GitHub-hosted runners.

### Manual deployment

For initial setup or recovery, set a fresh image tag in the overlay's `newTag` field. Check that the `default` context points to the LAN cluster. Run these commands from the repository root in PowerShell 7.

```powershell
$tag = (Select-String 'newTag: (\S+)' k8s/overlays/main/kustomization.yaml).Matches.Groups[1].Value
$image = "registry.funkysi1701.com/funkysi1701/carbontrajectory:$tag"
docker login registry.funkysi1701.com &&
    docker build --platform linux/amd64 -t $image . &&
    docker push $image &&
    kubectl --context default apply -k k8s/overlays/main &&
    kubectl --context default -n main rollout status deployment/carbontrajectory --timeout=180s &&
    Invoke-RestMethod https://carbontrajectory.funkysi1701.com/healthz
```

## Import Octopus Energy usage

1. Open **Ledger → Import from Octopus** on the [LAN site](https://carbontrajectory.funkysi1701.com/#ledger) or [localhost](http://localhost:5187/#ledger). Enter your Octopus account number and an API key from [Developer settings](https://octopus.energy/dashboard/developer/).
2. Pick an end month and a period of 1, 3, 6, 12, 24, 36 or 60 completed months, or **All available history**. The default 24 months covers two consecutive years. Choose **Direct Debit** (the default), **Non-Direct Debit** or **Skip prices**. Pick the payment method that applied during that period. Choose the gas meter type or skip gas if unsure.
3. Select **Preview usage**. Check kWh and £/kWh against a bill, then **Save selected**. Readings and rates have separate tick boxes. To add missing rates to earlier imports, repeat the import for those months and leave saved readings unticked. Saved values are replaced only when selected. The import goes into **My household** and preserves driving records and plans.

**All available history** asks each selected meter for its earliest reading at the current property through the chosen end month. The search goes back to move-in or January 2000, whichever is later. The app then reads the period in batches of up to a year. Availability depends on Octopus and the meter history. For a long history, allow a few minutes. Use smaller periods if Octopus limits requests or your payment method or gas meter type changed.

New complete readings and applicable missing prices are selected automatically. Use **Select complete replacements** to repair saved partial or unverified readings when complete data becomes available. Check the preview before saving. **Select all** also selects replacements for existing values and partial readings.

The app matches each supply's tariff agreements to [Octopus historical unit rates](https://docs.octopus.energy/rest/guides/endpoints/#price-endpoints). It divides VAT-inclusive pence by 100 to get £/kWh. Standing charges are excluded. A single price covering the whole month can be applied to existing usage even if meter readings are missing.

When rates change, **Weighted** means the sum of consumption times the applicable price for each interval, divided by total consumption. For example, 1 kWh at 10p and 3 kWh at 30p give £0.25/kWh. The rate applies to the matching readings only. Costs can differ from bills due to rounding, discounts or extra smart charging periods.

**Rate unavailable** means the published data could not establish a price. This includes Economy 7 dual registers, conflicting rates and daily readings spanning multiple prices. Usage can still be imported. Set or correct £/kWh in **Edit usage**.

The [Octopus consumption API](https://docs.octopus.energy/rest/guides/endpoints/) reports electricity and SMETS1 gas in kWh. For SMETS2 gas it reports m³. Enter the calorific value from your bill in MJ/m³. The app estimates gas kWh for the selected period using m³ × 1.02264 × calorific value ÷ 3.6, following the [Octopus billing example](https://octopus.energy/documents/2634/Annotated_Statement_rebranded.pdf). This value can vary between bills. Replace estimates with billed kWh when available.

The import requires one current property and at most one import supply per selected fuel. It ignores electricity exports and checks each UK calendar month separately for each fuel.

- **Partial** shows how many half-hours are covered. Expand the missing count in the preview for the start and end of each gap in UK time. The kWh reflect only usable readings. Gaps can make usage and emissions look lower.
- The importer requests individual UK months so a full month fits on one page even in October. If an older import showed partial months, preview them again and tick the corrected kWh and rates to replace the saved figures.
- **Unverified** means longer intervals cover the month, but the underlying half-hourly data cannot be checked. If no readings come back for a month, the app tries the API's daily grouping for that supply.
- You can tick individual partial or unverified figures to save them. They are flagged in the ledger and excluded from savings comparisons until you replace them with complete readings or correct the kWh manually.
- **No readings** means no data for that fuel and month. Check your dates and [Octopus meter reading frequency](https://octopus.energy/blog/track-my-energy-use/). **Conflicting readings** indicates overlapping intervals. Neither case is treated as zero.

**Remember my Octopus details in this browser** is on by default. After a successful preview, the next import fills in your account number and masked API key. Choose **Forget details** to remove both immediately without affecting household records. Unticking the option removes any saved details after the next successful preview.

Use this only in a trusted browser profile. The app stores the encrypted details and a non-exportable browser key together in IndexedDB, separately from household records. Anyone using this browser profile or code running on this site can reuse the credentials. Each preview sends them to the server running Carbon Trajectory (the LAN server over HTTPS or localhost), which uses the [Octopus REST API](https://docs.octopus.energy/rest/guides/api-basics/) over HTTPS to discover meters and fetch readings. The server does not save credentials or raw readings.

## Use Home Assistant evidence

Choose the household first, then **Ledger → Add measurement**. Check a device during hours when nobody needs it, or check a whole month of grid imports against an electricity bill. Measurements stay in this browser, separate from the monthly ledger. You can keep using bills, Octopus and scenarios without Home Assistant.

### Try a fictional download

1. Choose **Home Assistant Energy CSV** and open [energy-fictional.csv](tests/fixtures/energy-fictional.csv). Select the screens and use **Office screens** as the local label.
2. Choose 5 January 2026 from 18:00 to 21:00 UK time. Confirm coverage and select **Preview measurement**. The three hourly changes of 0.08, 0.12 and 0.10 kWh give **0.30 kWh**. The end time is excluded.
3. Correct the inputs and preview again, cancel, or save. Saving the same device label and window again replaces the observation. The selected household keeps the label, UK window, duration, source, coverage and kWh. File contents and entity IDs stay out of storage. Use different labels for different plugs.

The supported [Home Assistant Energy export](https://github.com/home-assistant/frontend/blob/dev/src/data/energy.ts) has a header starting with `entity_id,type,unit` followed by UTC interval starts such as `2026-01-05T18:00:00.000Z`. Each row contains **changes per interval**. Choose a `device_consumption` or `grid_consumption` row in Wh or kWh. Power, costs, exports and calculated totals are ignored. Use a small CSV up to 2 MB with at least two timestamps. The browser checks hourly coverage and also accepts UK daily grid totals for complete calendar months.

### Measure and repeat

If you have daily device totals, take a cumulative kWh reading at each end of the idle window instead. Under **Start and end counter readings**, 41.2 to 41.5 gives 0.30 kWh. **Measured energy total** accepts a meter's own total for the exact period. Use the following date for an overnight end. UK clock changes affect elapsed hours. Avoid ambiguous or skipped boundaries.

Confirm that both boundaries were fresh and the meter stayed available. A file cannot reveal every outage or reset. Repeat uncertain measurements. Missing intervals, a falling counter and unfinished periods cannot be saved. A verified zero is valid. For grid checks, use the total imported from the grid over the UK calendar month. Wait for complete Octopus coverage before comparing. Review differences against the bill. Neither grid nor plug readings add to the ledger.

With complete electricity usage selected, open **Scenarios** and choose a positive device measurement under **Electricity reduction**. Enter expected remaining kWh per window and the number of similar windows in the displayed period. For example, (0.30 − 0.05) × 20 gives 5 kWh. Both inputs are household assumptions. Only the reduction goes to the calculation endpoint. Saving the electricity plan keeps a local snapshot of the measurement and assumptions.

After a change, choose **Repeat** in the ledger and adjust the dates. The app compares the last earlier window with the same label, local hours and duration. Check whether routines were comparable before drawing conclusions.

## Choose and review an action

Open **Actions** and select a reference month. Set your upfront budget, including £0, and choose which routines can change. Expand **Costs and effort** to edit the zero-cost assumptions. Mark completed or impractical changes, skip a category or dismiss a suggestion with a reason.

- For screens, select a saved idle window and enter the expected kWh during sleep and number of comparable days. Exclude activity that simply moves to another time.
- For heating, allow for daily hot water and cooking use. Enter heating kWh per heating degree day from a comparable, comfortable trial. Check **Overview** for weather coverage.
- For travel, enter the distance and frequency of a return journey you could walk or cycle. The selected month needs litres and mileage for the same car.

Select **Compare actions** to rank changes by estimated kg CO₂e avoided over one month like the selected month. Each alternative starts from the same record. Missing prices leave the cash saving unknown. When evidence is missing, choose **Plan measurement** for a specific check. Choose **Plan this change** to save a prediction. Set the first step, schedule, start and review dates. Quantified plans also appear in **Scenarios**.

Use **Log day** to record what happened, including barriers. For screens, save a repeat measurement in **Ledger**, then select it for the day the window started. Only matching device labels, UK hours and durations count. For journeys, log trips replaced. The fuel saving remains an estimate. Select a later full month to check household usage separately. **Review action** lets you keep, adapt, stop or try another change. Preferences, schedule, log and review notes stay in this browser.

## Build and test

```sh
dotnet restore CarbonTrajectory.slnx
dotnet build CarbonTrajectory.slnx --no-restore
dotnet test CarbonTrajectory.slnx --no-build
```

Run the dashboard, weather, scenario, goal, record, energy, action and backup tests with Node.js 22.18 or later using `node --test tests/*.test.mjs`. No npm packages are required.

To run the web project on its own, use `dotnet run --project src/CarbonTrajectory.Web`.

### Pilot browser checks

After restoring the .NET solution, run the [five fictional household checks](tasks/05-pilot.md#suggested-browser-regression-tests) and [backup checks](tests/browser/backup.spec.js) from the repository root.

```sh
cd tests/browser
npm ci
npx playwright install chromium --only-shell
npm test
```

To use an installed Chrome instead, skip the browser download and set `$env:PILOT_CHANNEL = 'chrome'` in PowerShell before running `npm test`. Playwright starts and stops the Release web app on `127.0.0.1:5293`. Leave that port free. Each test gets a fresh browser context and runs at desktop and emulated phone sizes. The tests use the local ledger and simulate Octopus previews. They require no personal records or credentials.

## Try one statement

Enter 200 kWh of electricity at £0.25/kWh, 500 kWh of gas at £0.06/kWh and 40 litres of petrol at £1.50/litre for a month in 2026. The statement should show £140.00 and 200.3 kg CO₂e. Entering 300 miles alongside the fuel should leave the totals unchanged.

- Use billed kWh and decimal pounds per unit. Leave unknown values blank. Explicit zeroes count as recorded usage.
- Enter petrol and mileage for the same car and month. Litres take priority. Mileage alone uses an average petrol car and leaves fuel cost unknown.
- Select a category to inspect the factors. The chart covers recorded categories only. Gaps indicate missing months. Different months can have different coverage.
- The overview defaults to **vs last year**. Select **vs last month** for a shorter comparison. The changes use only categories complete in both periods. The tracked total still includes all recorded categories. Zero baselines show an absolute difference.

## Check sources and calculations

In **Add usage** or **Edit usage**, choose a source and tick **Estimated** separately for electricity, gas, petrol and mileage. Choose **Receipts** for fuel purchases. Receipts and gas converted from cubic metres count as estimates. An odometer reading can be measured even when emissions are estimated from mileage alone.

Changing a price or another activity keeps the original Octopus source, coverage and gas conversion details. Entering corrected kWh replaces those details for that fuel. Choose **Bill** when you have checked the value against your statement. Older entries retain their original estimate flags and show **Source unknown** where no source was recorded.

Select a category in **Overview** to see how the result was calculated. The details include the government publication, edition, flat-file worksheet row, scope, unit and factor value. **Saved plan details** uses the factors stored with the plan. Older plans may lack row numbers or the original decimal text.

## Compare changes within a budget

In **Scenarios**, choose a percentage, kWh, litres or miles for each change. Enter 0 to skip an action. Set the upfront cost, extra monthly cost and practical difficulty, then select **Compare options**. Each action starts from the same baseline. Sort by carbon or money saved and select **Within budget only** to hide actions above the upfront budget.

The form shows the period before you compare. Reductions apply to a rolling year when every selected category has 12 consecutive complete months in matching units. Otherwise they apply to the selected month. The table includes unchanged categories with comparable records over that period. Reductions apply proportionally across the period using each month's factors and prices.

For one petrol car, the calculation multiplies miles replaced by total litres divided by total miles. With litres recorded, reducing miles requires mileage for the whole period and a positive total. With mileage alone, emissions use the average petrol car factor and fuel savings are unknown.

If a full year is unavailable, you can enter your own annual totals for the selected actions. This comparison uses the selected month's prices and factors, is labelled as a household estimate and leaves the ledger unchanged.

Net savings deduct extra running costs from avoided variable costs. Only annual comparisons show first-year cash benefit (net savings less upfront cost) and simple payback (upfront cost divided by positive annual net savings, shown in months). Payback assumes those savings continue.

## Save a goal and check progress

Choose a **Plan start date** in **Scenarios**, then select **Save plan** on an affordable action. The default is the first day after the baseline month. Reporting starts with the first full calendar month. A start on 1 March includes March. A start on 2 March begins reporting in April. Older plans keep their original next-month start.

Select a reporting month to see the target and reported usage. Expand **Saved plan details** for the original reduction, difficulty, baseline, budget, costs, expected savings and payback. **Earlier plans** keeps previous goals available. Ledger corrections update reported figures and leave the saved baseline and assumptions unchanged.

- A recorded year uses each matching calendar month in the saved year. A quantity reduction uses the same percentage of each month's baseline, so higher-use months take a larger share. For example, a 10% reduction on July's 200 kWh gives a 180 kWh target. Reporting 190 kWh is 10 kWh above target.
- A single-month plan repeats its fixed target. A household annual estimate is divided evenly over 12 months because it has no monthly pattern.
- When petrol litres determine emissions, driving progress is measured in litres. A reduction in miles uses the equivalent percentage of fuel saved for the same car.

The chart shows up to 12 reporting months. **Monthly reports** and cumulative differences cover the first reporting month through the selected month. Differences are reported values minus targets, using each report's factors and prices and the saved baseline's factors and prices for targets. Costs exclude upfront and extra running costs. Missing, incomplete or incompatible readings are skipped. A missing price leaves the cost difference unknown. Weather, travel and changing prices or factors can affect results independently of a plan.

## Compare seasons

Select a month in **Overview**. The dashed trend overlays the previous year's emissions on months with the same complete category coverage. The statement shows changes in usage, emissions and known variable costs. The same-month table lists historical readings and conversion factors. The rolling comparison needs 24 consecutive months of complete readings per category and compares the latest 12 with the preceding 12.

**Weather-adjusted gas use** divides estimated heating kWh by heating degree days (HDD). The [UK weather series](https://www.gov.uk/government/statistics/energy-trends-section-7-weather) is bundled for offline use. It covers January 2002 through November 2026. The [December 2026 Energy Trends workbook](https://assets.publishing.service.gov.uk/media/6b22636fe5a4867a05ed270f/ET_7.1_DEC_26.xlsx) gives daily averages in **Data Heating Degree Days**. Multiply by the actual days in the month to obtain HDD. Missing months stay blank.

For more local results, select a CSV file of daily mean temperatures in °C. Include one row per UK calendar day for each month being compared. For example, a file could start with

```csv
date,mean_c
2025-01-01,4.2
2025-01-02,5.1
```

The browser sums `max(0, 15.5 − daily mean °C)` for each complete month. Local data replaces the UK series until you choose **Use UK data**. No location or file is sent to a weather provider. The browser saves monthly HDD and the non-heating gas estimate separately for each household.

The default non-heating estimate is zero. Enter estimated kWh/day for hot water and cooking to subtract that use before dividing by HDD. The result is sensitive to this assumption, especially in warm months. Incomplete gas readings, missing weather, zero HDD or an estimate exceeding consumption cannot yield a meaningful comparison. This indicator does not change the ledger or establish the cause of an efficiency change.

## Calculation sources

The [factor catalogue](src/CarbonTrajectory.Core/Factors.cs) uses [UK government flat files from 2016 onwards](https://www.gov.uk/government/collections/government-conversion-factors-for-company-reporting). The two most recent editions are [2025 v1](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025) and [2026 v1.2](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026). Earlier editions and their worksheet rows are listed in the catalogue. The table gives 2025 and 2026 worksheet row numbers in **Factors by Category** and kg CO₂e per unit. Years outside this range use the nearest available year with a notice.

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
