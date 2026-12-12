# Decisions

The owner approves each line. One decision for each line.

- 2026-12-11: Tech stack is TypeScript on Node.js.
- 2026-12-11: Mode is LITE, plus two FULL rules: (1) raw records never change; (2) the same input gives the same hours and the same pay.
- 2026-12-11: Signals are the nanny's own report, home camera events, and car trip records. A manual entry covers a trip that has no car record.
- 2026-12-11: The system does not infer the number of children from the day of the week. It uses signals only.
- 2026-12-11: One flat pay rate. The number of children and the place do not change it.
- 2026-12-12: Repository is public, so that branch protection works on GitHub Free. The repository names no person, place, device, or vendor account of the family.
- 2026-12-11: Fixtures, logs, and prompts to outside models hold synthetic data only.
