import { CULTURAL_LINGUISTIC_FAMILIES, generateCultureAwareFirstName } from '../namingEngine';

// ============================================================================
// MINIMAL NAMING BRIDGE (AI-Studio-Safe Standalone Religion Naming Hook)
// ============================================================================

export interface ReligionNamingBridge {
  id: string;
  generateDeityName: (prng: () => number) => string;
}

const DEFAULT_DEITY_ROOTS = [
  'Solan',
  'Vaelen',
  'Morrow',
  'Kaelith',
  'Thoren',
  'Aureon',
  'Draven',
  'Seraphis',
];

export const RELIGION_NAMING_REGISTRY: Record<string, ReligionNamingBridge> = {};

export function registerReligionNamingBridge(bridge: ReligionNamingBridge): void {
  RELIGION_NAMING_REGISTRY[bridge.id] = bridge;
}

// Register bridges for all 10 linguistic families cleanly without coupling ReligionEngine to CultureEngine
for (const family of CULTURAL_LINGUISTIC_FAMILIES) {
  registerReligionNamingBridge({
    id: family,
    generateDeityName: (prng: () => number) => {
      const gender = prng() < 0.5 ? 'male' : 'female';
      const seed = `${family}_deity_${Math.floor(prng() * 1_000_000)}`;
      return generateCultureAwareFirstName(family, gender, undefined, seed);
    },
  });
}

export function getDeityName(linguisticBaseId: string | undefined, prng: () => number): string {
  const key = linguisticBaseId?.toLowerCase();
  const bridge =
    (key && RELIGION_NAMING_REGISTRY[key]) ||
    Object.values(RELIGION_NAMING_REGISTRY)[0];
  if (bridge) return bridge.generateDeityName(prng);
  return DEFAULT_DEITY_ROOTS[Math.floor(prng() * DEFAULT_DEITY_ROOTS.length)];
}
