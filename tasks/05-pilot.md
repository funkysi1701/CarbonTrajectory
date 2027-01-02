# 05 · Validate the pilot

[Backlog](README.md) · [Next pilot](../PLAN.md#next-pilot) · [Local setup](../README.md#run-locally)

Confirm the full journey with one household before inviting others. Record what was checked and any discrepancies. Keep bills, account details and API keys out of the repository.

## Test one real decision

- [ ] Ask the household what it would try before opening the app. Record its budget and practical constraints. Check [one Home Assistant measurement](11-home-assistant.md) against the source and confirm that importing it leaves the statement total unchanged.
- [ ] Review the [shortlist](12-actions.md) together. Ask the household to explain the recommendation, its expected impact and the biggest uncertainty. Record what it chose or declined and why. Check whether the evidence changed the decision.
- [ ] Agree a specific first step and review date. At the first review, record what happened, the comparable readings and any barriers. Check whether the household could decide to keep, adapt or stop the action.
- [ ] Revisit the next full reporting month. Compare actual usage with the saved target and explain any differences between the short trial and whole-household results. Record gaps or other plausible explanations.

The pilot succeeds when the household tries a change and can use the evidence to decide what to do next. Record a small, absent or uncertain effect honestly. If no suggestion was useful, capture why and revise the shortlist before expanding it.

## Check the underlying figures

- [ ] Compare a saved statement with independent calculations from a real electricity or gas bill and fuel record. Check units, prices, the applicable factor edition, variable costs and rounding. Exclude standing charges.
- [ ] Reconcile an Octopus preview and saved readings with the corresponding bill. Document differences such as estimated gas conversion, missing intervals or a tariff change.
- [ ] On a phone and a desktop, ask someone to explain what the statement includes, choose an affordable action and identify what they would record next month. Note any unclear labels or controls.
- [ ] Save a goal, enter a later month and check the reported difference by hand. Correct a record, reload and confirm the original plan remains available.

## Suggested browser regression tests

- [x] Use fictional records in an isolated browser profile. Start with one bill, add driving and verify missing categories, zero usage and missing prices.
- [x] Compare actions at £500, £120 and £100. Save one, edit its baseline, reload and verify the statement changes while the saved snapshot stays fixed.
- [x] Add a second goal, switch households and return. Confirm histories remain separate and the earlier goal is accessible.
- [x] Test a partial Octopus import using simulated responses. Confirm partial figures are excluded from comparisons until corrected.
- [x] Repeat the [action examples](12-actions.md#acceptance-checks) with a missing device reading, a £0 budget and a declined journey. Verify that editing the source later leaves the saved prediction intact.

## Evidence

For each run, record the date, revision, browser or device, expected result, observed result and follow-up tasks. Use the [existing test commands](../README.md#build-and-test) for the .NET suites. The [fictional example](../PLAN.md#acceptance-example) uses different factors from the live app.

### Fictional browser run · 2 January 2027

The [Playwright suite](../tests/browser/pilot.spec.js) exercised app revision `144c545` on Windows with Chrome 139.0.7258.139 and Playwright 1.65.1. All five checks passed on both desktop (1280 × 900) and an emulated touch phone (390 × 844). The browser clock was fixed at 10 February 2027 so January was a completed reporting month. The ledger used UK 2026 v1.2 factors for the 2026 records.

| Check | Expected | Observed at both sizes |
| --- | --- | --- |
| Bill and driving | Distinguish missing values from zero. Count fuel only once. | At 200 kWh the bill showed £50 and 26.2 kg CO₂e. Zero gas cost £0. Adding 40 litres left total cost unknown until priced. Adding mileage and price gave £110 and left emissions at 109.2 kg CO₂e. |
| Budget and baseline | A £120 journey fits £500 and £120. Only the free change fits £100. Preserve the original target after a correction. | The journey ranked first at both eligible budgets. The annual baseline showed £1,680 and 2,404.2 kg CO₂e. Correcting December moved annual fuel from 480 to 490 litres. The saved goal retained 480 litres and a 432-litre target. January’s 38 litres were 2 above target. |
| Household separation | Switching households and reloading preserves each history. | My household retained one month and both plans, including the earlier electricity goal. Demo retained a separate 24-month ledger and its own journey goal. |
| Simulated Octopus | Omit incomplete electricity while keeping complete gas. Include electricity after repair. | The 199 kWh reading covered 1,487 of 1,488 intervals and was unticked by default. After explicit import, only gas appeared in Scenarios. Replacing electricity with the complete 200 kWh restored both categories. |
| £0 trial | Declining the journey promotes screen sleep. Count five matched windows and preserve the prediction after replacing the source. | The journey saved an estimated 4 litres and £6. Screen sleep predicted 5 kWh and £1.25. Five matched windows showed 1 kWh less against 1.25 predicted. A missing reading added no savings. Replacing the original 0.30 kWh with 0.80 left the saved prediction intact. |

No application discrepancies were observed. [Repeat the suite](../README.md#pilot-browser-checks) after changes to these flows. The real decision, bill reconciliation and usability checks above still require household evidence.
