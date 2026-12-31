# 05 · Validate the pilot

[Backlog](README.md) · [First build sequence](../PLAN.md#first-build-sequence) · [Local setup](../README.md#run-locally)

Confirm the full journey with one household before inviting others. Record what was checked and any discrepancies. Keep bills, account details and API keys out of the repository.

## Manual checks

- [ ] Compare a saved statement with independent calculations from a real electricity or gas bill and fuel record. Check units, prices, the applicable factor edition, variable costs and rounding. Exclude standing charges.
- [ ] Reconcile an Octopus preview and saved readings with the corresponding bill. Document differences such as estimated gas conversion, missing intervals or a tariff change.
- [ ] On a phone and a desktop, ask someone to explain what the statement includes, choose an affordable action and identify what they would record next month. Note any unclear labels or controls.
- [ ] Save a goal, enter a later month and check the reported difference by hand. Correct a record, reload and confirm the original plan remains available.

## Suggested browser regression tests

- [ ] Use fictional records in an isolated browser profile. Start with one bill, add driving and verify missing categories, zero usage and missing prices.
- [ ] Compare actions at £500, £120 and £100. Save one, edit its baseline, reload and verify the statement changes while the saved snapshot stays fixed.
- [ ] Add a second goal, switch households and return. Confirm histories remain separate and the earlier goal is accessible.
- [ ] Test a partial Octopus import using simulated responses. Confirm partial figures are excluded from comparisons until corrected.

## Evidence

For each run, record the date, revision, browser or device, expected result, observed result and follow-up tasks. Use the [existing test commands](../README.md#build-and-test) for the .NET suites. The [fictional example](../PLAN.md#acceptance-example) uses different factors from the live app.
