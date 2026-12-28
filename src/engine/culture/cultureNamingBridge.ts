import {
  CULTURAL_LINGUISTIC_FAMILIES,
  cleanEuphony,
  generateCultureAwareFirstName,
  generateCultureAwareHouseName,
  generateHouseMotto,
  getCulturalBurgPools,
  getCulturalGrammarLexemes,
  getLinguisticFamilyLabel,
  hasHarshCluster,
  resolveLinguisticFamily,
} from '../namingEngine';
import { registerReligionNamingBridge } from '../religion/religionNamingBridge';

// ============================================================================
// CULTURE NAMING ENGINE BRIDGE (V17.5 — Bidirectional Naming & Phonology Hook)
// ============================================================================

export interface CultureNamingBridge {
  id: string;
  name: string;
  generateGivenName: (gender: 'male' | 'female', prng: () => number) => string;
  generateHouseName: (prng: () => number) => string;
  generateBurgName: (prng: () => number) => string;
  generateMotto: (prng: () => number) => string;
  generateEthnonymStem: (prng: () => number) => string;
}

export const CULTURE_NAMING_REGISTRY: Record<string, CultureNamingBridge> = {};

export function registerCultureNamingBridge(bridge: CultureNamingBridge): void {
  CULTURE_NAMING_REGISTRY[bridge.id] = bridge;
  registerReligionNamingBridge({
    id: bridge.id,
    generateDeityName: (prng) => bridge.generateGivenName('male', prng),
  });
}

// Pre-register all 16 linguistic families backed by namingEngine.ts
for (const family of CULTURAL_LINGUISTIC_FAMILIES) {
  const shortLabel = getLinguisticFamilyLabel(family).split('(')[0].trim();
  const pools = getCulturalBurgPools(undefined, family);
  const lexemes = getCulturalGrammarLexemes(family);
  registerCultureNamingBridge({
    id: family,
    name: shortLabel,
    generateGivenName: (gender, prng) => {
      const seed = `${family}_${gender}_${Math.floor(prng() * 1_000_000)}`;
      return generateCultureAwareFirstName(family, gender, undefined, seed);
    },
    generateHouseName: (prng) => {
      const seed = `${family}_house_${Math.floor(prng() * 1_000_000)}`;
      return generateCultureAwareHouseName(family, undefined, undefined, seed);
    },
    generateBurgName: (prng) => {
      for (let attempt = 0; attempt < 24; attempt++) {
        const prefix = pools.prefixes[Math.floor(prng() * pools.prefixes.length)] || 'Val';
        const suffix = pools.suffixes[Math.floor(prng() * pools.suffixes.length)] || 'ford';
        const pLow = prefix.toLowerCase();
        const sLow = suffix.toLowerCase();
        if (pLow === sLow || pLow.endsWith(sLow.slice(0, 2)) || sLow.startsWith(pLow.slice(-2))) continue;
        const cand = cleanEuphony(`${prefix}${sLow}`);
        if (cand.length >= 4 && cand.length <= 13 && !hasHarshCluster(cand, true)) {
          return cand;
        }
      }
      const prefix = pools.prefixes[Math.floor(prng() * pools.prefixes.length)] || 'Val';
      const suffix = pools.suffixes[Math.floor(prng() * pools.suffixes.length)] || 'ford';
      return cleanEuphony(`${prefix}${suffix.toLowerCase()}`);
    },
    generateMotto: (prng) => {
      const seed = `${family}_motto_${Math.floor(prng() * 1_000_000)}`;
      return generateHouseMotto(family, seed);
    },
    generateEthnonymStem: (prng) => {
      const onsets = lexemes.placeOnsets.length > 0 ? lexemes.placeOnsets : pools.prefixes;
      const endings = [
        ...lexemes.placeEndings.slice(0, 10),
        ...lexemes.realmEndings.slice(0, 10),
      ].filter((e) => !e.includes('-') && e.length >= 2 && e.length <= 5);
      const safeEndings = endings.length > 0 ? endings : ['an', 'ar', 'en', 'or', 'ia', 'mark', 'land'];
      for (let attempt = 0; attempt < 30; attempt++) {
        const onset = onsets[Math.floor(prng() * onsets.length)] || 'Cor';
        const ending = safeEndings[Math.floor(prng() * safeEndings.length)] || 'an';
        const raw = cleanEuphony(`${onset.replace(/[^a-zA-Z]/g, '')}${ending.toLowerCase()}`);
        const low = raw.toLowerCase();
        if (
          raw.length >= 4 &&
          raw.length <= 11 &&
          !/^(skald|valor|qadir|sylvath|kharaz|byzant|stepp|ostland|iber|marit)/i.test(low) &&
          !hasHarshCluster(raw, true)
        ) {
          return raw.charAt(0).toUpperCase() + raw.slice(1);
        }
      }
      const onset = onsets[Math.floor(prng() * onsets.length)] || 'Beren';
      return onset.replace(/[^a-zA-Z]/g, '') || 'Beren';
    },
  });
}

export function getCultureNamingBridge(linguisticBaseId?: string): CultureNamingBridge {
  const key = linguisticBaseId ? resolveLinguisticFamily(undefined, linguisticBaseId) : undefined;
  return (
    (key && CULTURE_NAMING_REGISTRY[key]) ||
    CULTURE_NAMING_REGISTRY[linguisticBaseId || ''] ||
    Object.values(CULTURE_NAMING_REGISTRY)[0]
  );
}
