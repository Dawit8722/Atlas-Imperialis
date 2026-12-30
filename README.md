# Atlas Imperialis (RealmSmith)

A procedural fantasy cartography studio and grand strategy world simulator built with React, TypeScript, Vite, Express, and optional Electron desktop packaging.

## Quick Start

```bash
bun install   # or npm install
bun run dev   # starts Express + bundled dist or Vite dev middleware on port 3000
```

Other scripts:

- `npm run build` — compiles the production web bundle into `dist/`
- `npm run lint` — runs `tsc --noEmit`
- `npm test` — executes headless engine & P0 truth-layer checks (`scripts/engineAudit.ts`)

## Architecture Overview

- `src/engine/` — Simulation engines covering geography, economy, mining, banking, warfare, navies, diplomacy, religion, culture, law, dynasties, justice, and narrative chronicles.
- `src/engine/canonicalLedgerEngine.ts` — Strictly append-only, indexed canonical event ledger (macro canon preserved uncapped).
- `src/engine/fiscalSnapshotEngine.ts` — Integer-copper `RealmFiscalSnapshot` schema and exact accounting identity verifier.
- `src/engine/control/` — Immer-backed Command Bus (`commandBus.ts`), shared invariant registry & deterministic idempotency keys (`invariantRegistry.ts`), and player actions rail registry (`playerAffordanceRegistry.ts`).
- `src/components/` — Interactive cartography canvas, World Builder, Royal Budget & Ledger, Chronicles, Compendium, and optional 4-bus procedural audio (`src/utils/soundEngine.ts`).
- `server.ts` — Express server serving the built bundle (or Vite middleware when `dist/` is absent) and server-side API proxy routes.

## Truth-Layer Guarantees (v3.0 P0)

1. **Lossless cloning** (`src/utils/cloneWorldState.ts`) — copying world state never truncates histories, council logs, legislative bills, battles, discovery logs, or judicial records.
2. **Archive before windowing** (`src/engine/timelineSimulation.ts`) — `syncLedgerFromHistory` persists every historical event to the append-only canonical ledger before `world.history` is windowed.
3. **Fail-loud simulation scars** — failed simulation steps log both `lastSimulationWarnings` and an immutable `temporal_scar` entry in the canonical ledger.
4. **Integer-copper fiscal snapshots** — exact `revenue - expense === net` and `opening + net + transfers === closing` identities with zero tolerance.
