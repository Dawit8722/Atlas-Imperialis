// scripts/generateNidalsundDemo.ts
// Generates a deterministic, pre-settled Nidalsund campaign save bundled at public/demo/nidalsund-demo.json.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateWorld } from '../src/engine/worldGenerator';
import { advanceTimelineMonths } from '../src/engine/timelineSimulation';
import { dehydrateWorldForStorage } from '../src/engine/storageManager';
import type { WorldSettings } from '../src/types/world';

const settings: WorldSettings = {
  name: 'Nidalsund',
  seed: 'nidalsund-sovereign-demo',
  year: 1042,
  eraName: 'The Crown Charter Era',
  loreTheme: 'gritty-medieval',
  template: 'Continents',
  climateTemplate: 'Nordic Boreal',
  realmCount: 5,
  duchiesPerRealm: 2,
  countiesPerRealm: 4,
  cultureCount: 4,
  controlProfile: 'sovereign',
  terrainSim: {
    windAngleDeg: 45,
    raininess: 0.68,
    seaLevel: 0.28,
    minRiverFlow: 7.5,
    brushMode: 'inspect',
    brushSize: 40,
    brushStrength: 0.5,
    brushFalloff: 'medium',
  },
};

let world = generateWorld(settings);
// Name the primary realm Nidalsund for authentic demo identity
if (world.realms[0]) {
  world.realms[0].name = 'Nidalsund';
  world.playerRealmId = world.realms[0].id;
}
// Advance 12 months so every realm has settled computed fiscal snapshots and living history
world = advanceTimelineMonths(world, 12, { mutateInPlace: true });

const archive = {
  format: 'realmsmith-world',
  version: 1,
  exportedAt: new Date().toISOString(),
  world: dehydrateWorldForStorage(world),
};

const outPath = resolve(process.cwd(), 'public/demo/nidalsund-demo.json');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(archive), 'utf8');
console.log('Generated Nidalsund demo save:', outPath, {
  year: world.currentYear,
  realms: world.realms.length,
  burgs: world.burgs.length,
  ledgerEntries: world.canonicalLedger?.length || 0,
  warnings: world.lastSimulationWarnings?.length || 0,
});
