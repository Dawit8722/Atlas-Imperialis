# Contributing

1. Run `npm run lint`, `npm run build`, and `npm test` before submitting changes.
2. Keep `src/utils/cloneWorldState.ts` strictly lossless — place retention or windowing logic only in explicit archive passes.
3. Route new player/AI mutations through `src/engine/control/commandBus.ts` with invariants registered in `src/engine/control/invariantRegistry.ts`.
4. Always log crown treasury mutations via `recordRealmBudgetExtra` and `recordRealmJournalEntry` so realm ledgers reconcile cleanly.
5. Add a headless check in `scripts/engineAudit.ts` whenever introducing a new invariant or fiscal line.
