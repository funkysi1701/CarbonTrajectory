# 10 · Data portability, hosting and identity

[Backlog](README.md) · [Technical and identity decisions](../PLAN.md#technical-and-identity-decisions)

The prototype uses browser storage for household records. Aspire already runs the local app. Decide how to protect and export household data before inviting people to store records online.

## Local data portability

- [ ] Define an export format for household records, units, sources, coverage, saved plans and their original assumptions. Exclude Octopus credentials and browser keys.
- [ ] **Suggested** — implement local export and restore. Validate the file and preview conflicts before changing existing records.
- [ ] **Suggested** — verify that a round trip into a fresh browser profile preserves totals and plan history. Check that an invalid file leaves existing data intact.

## Hosted pilot decisions

- [ ] Evaluate Azure Static Web Apps and Cosmos DB against the existing ASP.NET Core endpoints, storage needs, costs and operational requirements. Record the decision and keep the calculation library independent of hosting.
- [ ] Define authentication, household access boundaries, retention, export, deletion, backup and recovery. Decide whether to support Octopus on a hosted deployment and how credentials would be handled.
- [ ] **Suggested** — before opening a hosted pilot, test that one household cannot access another's data, recovery preserves historical plans and credentials stay out of logs and exports.

## Identity

- [ ] Confirm the proposed `carbon-trajectory` slug and tagline. Document domain availability for `CarbonTrajectory.com` and the outcome of relevant trademark checks before committing to a public identity.
