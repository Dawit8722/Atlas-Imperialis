# Changelog

## 3.0.0-p0 — Truth & Spine
- **T1**: Removed all silent array truncations, evictions, and deceased-character wipes from `src/utils/cloneWorldState.ts`.
- **T2**: Persisted events into the append-only `canonicalLedger` via `syncLedgerFromHistory` before windowing `world.history`.
- **T3**: Added `temporal_scar` immutable ledger entries on failed simulation steps and surfaced `lastSimulationWarnings` in the UI.
- **T4**: Added integer-copper `RealmFiscalSnapshot` emitter and exact identity verifier (`src/engine/fiscalSnapshotEngine.ts`).
- **T5**: Added shared invariant registry and deterministic FNV-1a idempotency keys (`src/engine/control/invariantRegistry.ts`).
- **C-core**: Added Immer-backed Command Bus (`src/engine/control/commandBus.ts`) with `dryRun` preview parity, inverse-patch undo, and two live verbs (`issue_royal_assizes`, `adjust_tax_policy`), plus `src/engine/control/playerAffordanceRegistry.ts`.
- **DOC1**: Added `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and removed empty `untitled.tsx`.

## Prior Highlights
- Unified Gold/Silver minting, logged macro-era trade swings and Silver Glut debt haircuts, and closed accounting journal/period-history gaps.
- Added 4-bus procedural Web Audio soundscape (`src/utils/soundEngine.ts`) and optional World Builder reference image overlay.
