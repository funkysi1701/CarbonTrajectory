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

- [ ] Use fictional records in an isolated browser profile. Start with one bill, add driving and verify missing categories, zero usage and missing prices.
- [ ] Compare actions at £500, £120 and £100. Save one, edit its baseline, reload and verify the statement changes while the saved snapshot stays fixed.
- [ ] Add a second goal, switch households and return. Confirm histories remain separate and the earlier goal is accessible.
- [ ] Test a partial Octopus import using simulated responses. Confirm partial figures are excluded from comparisons until corrected.
- [ ] Repeat the [action examples](12-actions.md#acceptance-checks) with a missing device reading, a £0 budget and a declined journey. Verify that editing the source later leaves the saved prediction intact.

## Evidence

For each run, record the date, revision, browser or device, expected result, observed result and follow-up tasks. Use the [existing test commands](../README.md#build-and-test) for the .NET suites. The [fictional example](../PLAN.md#acceptance-example) uses different factors from the live app.
