# Key invariants (confirmed by the owner, 2026-12-12)

Build step 3 turns each line into a property test in `tests/invariants/`.

1. Hours are never negative.
2. No two shifts overlap.
3. Each paid hour links to the nanny's report and to the signals that confirm it.
4. Pay equals confirmed hours times the one flat rate.
5. Raw records never change after the system stores them.
6. The same input records give the same hours and the same pay.
