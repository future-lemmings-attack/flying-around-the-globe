# Data Model: Logic Coverage Ratchet

## Coverage measurement

- Aggregate line and branch percentages for `src/flight.ts` and `src/trail.ts`.
- Uncovered included files remain in the denominator.

## Threshold baseline

- Two finite integer percentages: `lines` and `branches`, each between 0 and 100 inclusive.
- First baseline is the floor of the first measurement for each dimension.
- A proposed baseline must be greater than or equal to the corresponding baseline-revision value.
