# 11 · Use Home Assistant evidence

[Backlog](README.md) · [Next pilot](../PLAN.md#next-pilot) · [Next task](12-actions.md)

Answer one question first. How much electricity do the office screens use when nobody needs them? Let the household select another device or enter measurements manually. Leave live monitoring and switching in Home Assistant.

## First usable result

- [x] Inspect the [Energy exporter](https://github.com/home-assistant/frontend/blob/dev/src/data/energy.ts) and a [fictional Energy download](../tests/fixtures/energy-fictional.csv). Check its units, time zone, interval size, coverage and whether values are cumulative or per interval. Document a supported sample using fictional data. If the export only contains daily totals, ask for start and end meter readings for an agreed idle window. Daily totals alone cannot establish overnight use.
- [x] Preview the selected device, dates, idle hours, observed kWh and gaps locally before saving. Allow correction or cancellation. Store only the evidence needed for comparison in the selected household. Keep private exports, identifiers and credentials out of fixtures and logs.
- [x] Prefer measured device energy totals over estimates derived from instantaneous power. Handle counter resets, missing samples, stale readings, UK clock changes and late Octopus data. Mark uncertain windows unusable and explain how to repeat the measurement.
- [x] Keep a single whole-home value per fuel and month. Reconcile Home Assistant totals with Octopus or bills for matching periods and units. Show conflicts for review. Preserve the existing ledger by default. Plug readings explain part of electricity use and never increase the household total.
- [x] Pass the measured window, baseline kWh, source, coverage and any household assumptions to [action comparison](12-actions.md). Support repeating the same measurement after a change.

## Acceptance checks

- [x] A 200 kWh electricity bill, the same 200 kWh in Home Assistant and a 12 kWh screen reading produce 200 kWh in the ledger. Reimporting the file changes neither the total nor the number of observations.
- [x] A counter rising from 41.2 to 41.5 kWh over the selected window gives 0.3 kWh. A reset, unavailable device or missing boundary reading prompts another measurement. A verified zero stays zero.
- [x] A stale high kettle power reading cannot create a large saving when its energy counter barely moved. A late whole-home reading cannot turn an incomplete day into a zero-use day.
- [x] A household without Home Assistant can still plan a change using bills, Octopus or driving records. Cancelling a preview leaves existing records and goals untouched.

## Verification

On 1 January 2027, the [automated checks](../tests/energy.test.mjs) and an isolated Chromium session at desktop and phone widths used fictional data. See [the supported file format and walkthrough](../README.md#use-home-assistant-evidence).

- A 200 kWh bill stayed at 200 kWh with a matching grid total and a 12 kWh device measurement. A 202 kWh grid preview flagged the 2 kWh difference. Cancelling it left the ledger and saved goal unchanged.
- Three hourly screen readings gave 0.30 kWh. A repeated import replaced the same observation. A fourth missing interval blocked saving. The 0.30 kWh baseline, 0.05 kWh expected remaining use and 20 assumed windows produced a 5 kWh reduction and £1.25 net saving at £0.25/kWh.
- A later 0.10 kWh window showed 0.20 kWh less. Switching households and reloading preserved the separate histories.

The [real-household pilot](05-pilot.md) still needs a check against the household's own device and bill. No private export or live Home Assistant connection was used.
