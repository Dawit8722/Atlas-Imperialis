// src/engine/v17/statsAndGravitas.ts
// PERF2 extraction from v17GrandStrategyEngine.ts: Stats, traits, gravitas, and safe ID helpers.

import type {
  Character,
  OrganicGravitas,
  TerrainType,
  WorldState,
} from '../../types/world';
import { makeUniqueId } from '../../utils/uniqueId';
import { buildWorldIndex, type WorldTickIndex } from '../../utils/worldIndex';
import { recalculateFeudalDemesne } from '../feudalEngine';
import { computeHouseProfile } from '../houseEngine';
import { sanitizeHouseName } from '../namingEngine';
import { computeV17StatModifier, type V17Stat } from '../v17TraitDB';

export function generateUniqueId(prefix: string): string {
  return makeUniqueId(prefix);
}

export function getTerrainTravelModifier(terrain: TerrainType): number {
  switch (terrain) {
    case 'Plains': return 1.0;
    case 'Forest': return 1.3;
    case 'Mountains': return 1.8;
    case 'Coastal': return 1.1;
  }
}

export function collectAllCharacterTraits(char: Character): string[] {
  return Array.from(
    new Set([
      ...(char.v17Traits || []),
      ...(char.personalityTraits || []),
      ...(char.congenitalTraits || []),
      ...(char.physicalHealthTraits || []),
      ...(char.commanderTraits || []),
      ...(char.lifestyleTraits || []),
      ...(char.educationTrait ? [char.educationTrait] : []),
      ...(char.statusTrait ? [char.statusTrait] : []),
    ])
  );
}

export function getCharacterV17Stat(
  char: Character,
  stat: V17Stat,
  world?: WorldState,
  sharedIdx?: WorldTickIndex
): number {
  let base = 10;
  switch (stat) {
    case 'MARTIAL': base = char.baseMartial || 10; break;
    case 'DIPLOMACY': base = char.baseDiplomacy || 10; break;
    case 'STEWARDSHIP': base = char.baseStewardship || 10; break;
    case 'INTRIGUE': base = char.baseIntrigue || 10; break;
    case 'LEARNING': base = char.baseLearning || 10; break;
  }

  const traits = collectAllCharacterTraits(char);
  const mod = computeV17StatModifier(traits, stat);

  if (sharedIdx) {
    const ownedHoldings = sharedIdx.holdingsByOwner.get(char.id);
    if (ownedHoldings) {
      for (const h of ownedHoldings) {
        if (stat === 'LEARNING' && h.estateType === 'Temple') base += 2.0;
        else if (stat === 'MARTIAL' && h.estateType === 'Castle') base += 0.5;
        else if (stat === 'STEWARDSHIP' && h.estateType === 'City') base += 0.5;
      }
    }
  } else if (world && world.holdings) {
    for (const h of world.holdings) {
      if (h.ownerId === char.id) {
        if (stat === 'LEARNING' && h.estateType === 'Temple') base += 2.0;
        else if (stat === 'MARTIAL' && h.estateType === 'Castle') base += 0.5;
        else if (stat === 'STEWARDSHIP' && h.estateType === 'City') base += 0.5;
      }
    }
  }

  return Math.max(0, base * (1.0 + mod));
}

export function computeTotalGravitas(g: OrganicGravitas): number {
  const mil = Math.min(350, Math.round(Math.max(0, g.militaryAutonomy)));
  const econ = Math.min(250, Math.round(Math.max(0, g.economicExtraction)));
  const pop = Math.min(200, Math.round(Math.max(0, g.populistLoyalty)));
  const linRaw = Math.max(0, g.lineagePrestige);
  const lin = Math.min(180, Math.round(linRaw > 180 ? Math.log10(1 + linRaw) * 52 : linRaw));
  const debt = Math.min(120, Math.round(Math.max(0, g.sovereignDebtHeld * 0.5)));
  return Math.max(25, Math.min(1000, mil + econ + pop + lin + debt));
}

export interface GravitasBreakdown {
  total: number;
  military: number;
  economic: number;
  populist: number;
  lineage: number;
  debtLeverage: number;
  tierLabel: 'Paramount Hegemon' | 'Grand Magnate' | 'Notable Lord' | 'Minor Noble';
  councilWeight: number;
  trialShieldPct: number;
}

export function getGravitasBreakdown(char: Character): GravitasBreakdown {
  const g: OrganicGravitas = char.organicGravitas || {
    militaryAutonomy: 60,
    economicExtraction: 35,
    populistLoyalty: 65,
    lineagePrestige: 90,
    sovereignDebtHeld: 0,
  };
  const military = Math.min(350, Math.round(Math.max(0, g.militaryAutonomy)));
  const economic = Math.min(250, Math.round(Math.max(0, g.economicExtraction)));
  const populist = Math.min(200, Math.round(Math.max(0, g.populistLoyalty)));
  const linRaw = Math.max(0, g.lineagePrestige);
  const lineage = Math.min(180, Math.round(linRaw > 180 ? Math.log10(1 + linRaw) * 52 : linRaw));
  const debtLeverage = Math.min(120, Math.round(Math.max(0, g.sovereignDebtHeld * 0.5)));
  const total = Math.max(25, Math.min(1000, military + economic + populist + lineage + debtLeverage));

  const tierLabel: GravitasBreakdown['tierLabel'] =
    total >= 650 ? 'Paramount Hegemon' : total >= 450 ? 'Grand Magnate' : total >= 280 ? 'Notable Lord' : 'Minor Noble';
  const councilWeight = total >= 550 ? 3 : total >= 360 || char.role === 'Vassal Duke' || char.role === 'Chancellor' ? 2 : 1;
  const trialShieldPct = Math.round(Math.min(42, (total / 1000) * 42));

  return {
    total,
    military,
    economic,
    populist,
    lineage,
    debtLeverage,
    tierLabel,
    councilWeight,
    trialShieldPct,
  };
}

export function recalculateAllGravitas(w: WorldState, sharedIdx?: WorldTickIndex): void {
  recalculateFeudalDemesne(w);
  const idx = sharedIdx || buildWorldIndex(w);
  const houseCache = new Map<string, ReturnType<typeof computeHouseProfile>>();
  for (const c of idx.livingChars) {
    if (!c.organicGravitas) continue;
    const hKey = sanitizeHouseName(c.houseName);
    let hp = houseCache.get(hKey);
    if (!hp) {
      hp = computeHouseProfile(hKey, w, idx, { lightweight: true });
      houseCache.set(hKey, hp);
    }
    c.organicGravitas.lineagePrestige = Math.max(
      20,
      Math.round((c.prestige || 100) + hp.influenceScore * 4 + hp.negotiatingPower * 3)
    );
  }
}

export const OPPOSITE_TRAIT_PAIRS: [string, string][] = [
  ['Just', 'Arbitrary'],
  ['Honest', 'Deceitful'],
  ['Compassionate', 'Sadistic'],
  ['Compassionate', 'Callous'],
  ['Compassionate', 'Ruthless'],
  ['Brave', 'Craven'],
  ['Generous', 'Greedy'],
  ['Forgiving', 'Vengeful'],
  ['Forgiving', 'Sadistic'],
  ['Humble', 'Arrogant'],
  ['Zealous', 'Cynical'],
  ['Patient', 'Impatient'],
  ['Wrathful', 'Calm'],
  ['Wrathful', 'Patient'],
  ['Diligent', 'Lazy'],
  ['Gregarious', 'Shy'],
  ['Gregarious', 'Reclusive'],
  ['Temperate', 'Gluttonous'],
  ['Temperate', 'Drunkard'],
  ['Chaste', 'Lustful'],
  ['Content', 'Ambitious'],
  ['Trusting', 'Paranoid'],
];

export const charHasTraitFast = (c: Character, trait: string): boolean => {
  const p = c.personalityTraits;
  if (p && p.includes(trait)) return true;
  const v = c.v17Traits;
  return Boolean(v && v.includes(trait));
};

export function computeTraitAffinity(a: Character, b: Character): number {
  let score = 0;
  const aP = a.personalityTraits || [];
  const aV = a.v17Traits || [];
  const bP = b.personalityTraits || [];
  const bV = b.v17Traits || [];

  for (let i = 0; i < aP.length; i++) {
    const t = aP[i];
    if (bP.includes(t) || bV.includes(t)) score += t === 'Ambitious' ? -14 : 10;
  }
  for (let i = 0; i < aV.length; i++) {
    const t = aV[i];
    if (aP.includes(t)) continue;
    if (bP.includes(t) || bV.includes(t)) score += t === 'Ambitious' ? -14 : 10;
  }
  for (let i = 0; i < OPPOSITE_TRAIT_PAIRS.length; i++) {
    const [x, y] = OPPOSITE_TRAIT_PAIRS[i];
    if (
      (charHasTraitFast(a, x) && charHasTraitFast(b, y)) ||
      (charHasTraitFast(a, y) && charHasTraitFast(b, x))
    ) {
      score -= 16;
    }
  }
  return score;
}
