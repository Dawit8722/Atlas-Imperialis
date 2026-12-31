import type { CommandBatchRecord } from './commandBus';

const MAX_BATCHES = 12;          // ~12 decrees of undo, plenty
const MAX_PATCHES = 4000;        // hard ceiling on retained old-value objects

let ring: CommandBatchRecord[] = [];
let patchCount = 0;

export function pushUndoBatch(b: CommandBatchRecord, year: number, month: number) {
  // Undo is a SAME-MONTH affordance. Older history uses baseline slots.
  ring = ring.filter(x => x.year === year && x.month === month);
  ring.push(b);
  patchCount += b.inversePatches.length;
  while (ring.length > MAX_BATCHES || patchCount > MAX_PATCHES) {
    const dropped = ring.shift();
    if (!dropped) break;
    patchCount -= dropped.inversePatches.length;
  }
}
export function popUndoBatch() {
  const b = ring.pop();
  if (b) patchCount -= b.inversePatches.length;
  return b;
}
export function clearUndoRing() { ring = []; patchCount = 0; }