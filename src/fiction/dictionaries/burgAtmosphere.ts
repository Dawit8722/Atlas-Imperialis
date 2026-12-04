import type { Burg } from '../../types/world';
import type { GrammarExpanderApi } from '../types';

const SMELL_BY_STAPLE: Record<string, string> = {
  Wool: 'damp lanolin and dye-house lye',
  Textiles: 'indigo dye-vats and wet flax looms',
  Wine: 'crushed pomace and vinegar-sour oak casks',
  Iron: 'coal-smoke and hot quenching oil',
  'Ironware & Tools': 'forged slag, hot oil, and coal-ash',
  'Dried Fish': 'salt brine, tarred hemp rope, and cured cod',
  Salt: 'crusty brine pans and sweat-soaked pack-saddles',
  Dyes: 'crushed murex, madder root, and boiling alum',
  Timber: 'fresh pine shavings, pitch, and wet bark',
  'Medicinal Leeches': 'black marsh-peat and stagnant reeds',
  Grain: 'warm chaff, mill-dust, and damp granary straw',
  Livestock: 'trampled straw, wet wool, and cattle dung',
  Furs: 'cured pelts, pine-smoke, and tallow',
  Spices: 'crushed cloves, pepper sacks, and camel-hide panniers',
  Gold: 'charcoal crucibles and acid-washed slag',
  Silver: 'cupellation lead fumes and cold stone vaults',
};

const LANDMARK_POOL_BY_TYPE: Record<string, string[]> = {
  'Capital Citadel': ['High Keep Gate', 'Royal Mint Courtyard', 'Bronze Chancery Steps'],
  'Royal Metropolis': ['Old Market Cross', 'Cathedral Ambulatory', 'River Wharf Steps'],
  'Border Fortress': ['Watchtower Barbican', 'Iron Portcullis Yard', 'Signal Beacon Rampart'],
  'Trade Port': ['Salt-Rusted Quay', 'Admiralty Slipway', 'Customs Weigh-House'],
  'Market Town': ['Clothiers’ Hall', 'Cobbled Guild Square', 'Bell-Foundry Lane'],
};

function resolveBurgLandmarks(burg: Burg): string[] {
  const list: string[] = [];
  if (burg.taverns && burg.taverns.length > 0) {
    for (const tv of burg.taverns) {
      if (tv.name) list.push(tv.name);
    }
  }
  const typeList = LANDMARK_POOL_BY_TYPE[burg.type || 'Market Town'] || ['market cross', 'watchtower well'];
  list.push(...typeList);
  if (burg.settlementSite === 'Estuary Harbor') list.push('tidal breakwater');
  else if (burg.settlementSite === 'Mountain Pass') list.push('granite toll-arch');
  else if (burg.settlementSite === 'River Confluence') list.push('timber toll-bridge');
  return list;
}

export function renderBurgSetting(burg: Burg | undefined, g: GrammarExpanderApi): string {
  if (!burg) {
    return 'Across the cold slate flagstones of the forward camp, lanterns swung in sharp gusts of mountain rain.';
  }

  const landmarks = resolveBurgLandmarks(burg);
  const landmark = g.pick(landmarks, `landmark_${burg.id}`);
  const stapleKey = Object.keys(SMELL_BY_STAPLE).find(
    (k) => k.toLowerCase() === (burg.tradeGood || '').toLowerCase()
  );
  const smell =
    (stapleKey ? SMELL_BY_STAPLE[stapleKey] : undefined) ||
    'wet river stone, stable straw, and damp hearth-smoke';

  const popNum = burg.population < 50 ? Math.round(burg.population * 1000) : Math.round(burg.population || 2400);

  const cleanLandmark = landmark.replace(/^the\s+/i, '');
  const burgLink = `[[lore_burg_${burg.id}|${burg.name}]]`;

  if (burg.isStarving) {
    return `Below the ${cleanLandmark} of ${burgLink}, ${popNum.toLocaleString()} hollow-eyed souls breathed air thick with ${smell} and boiled turnip-skins.`;
  }
  if ((burg.devastation || 0) >= 30) {
    return `Blackened rafters jutted above ${burgLink}’s ${cleanLandmark} like splintered ribs, reeking of ${smell} and cold hearth-ash.`;
  }
  if ((burg.unrest || 0) >= 40) {
    return `Around ${burgLink}’s crowded ${cleanLandmark}, muttered knots of townsfolk glared past pike-patrols through air sharp with ${smell}.`;
  }
  return `Across ${burgLink}’s narrow lanes around the ${cleanLandmark}, the wind carried the heavy tang of ${smell}.`;
}
