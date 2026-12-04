import type {
  Burg,
  Character,
  County,
  Realm,
  WorldState,
} from '../types/world';
import type { PopulationStratumData, SocialStratum } from '../types/economy';
import type {
  CityBlueprint,
  CityBuildingFootprint,
  CityDistrictZone,
  CitySlotFeature,
} from './cityMapGenerator';
import type { CityFeatureSelection } from './cityMapRenderer';
import {
  buildTavernDrinkMenu,
  ensureBurgTaverns,
  generateTavernRumors,
} from './tavernEngine';

export interface CityFeatureMetric {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
}

export interface ResidentOccupantEntry {
  name: string;
  occupation: string;
  headcount: number;
  note: string;
}

export interface DistrictOverviewItem {
  id: string;
  name: string;
  kind: CityDistrictZone['kind'];
  stratumLabel: string;
  residentCount: number;
  households: number;
  sol: number;
  sentiment: string;
}

export interface CityDemographicsSummary {
  totalPopulation: number;
  strataList: PopulationStratumData[];
  overallSol: number;
  overallUnrest: number;
  foodSecurity: string;
  foodReservesMonths: number;
  garrisonCount: number;
  garrisonMax: number;
  levyPool: number;
  marketVolume: number;
  notableResidents: Character[];
  districtSummaries: DistrictOverviewItem[];
}

export interface CityFeatureDetails {
  selection: CityFeatureSelection;
  title: string;
  category: string;
  districtName: string;
  summary: string;
  hoverResidentLine: string;
  metrics: CityFeatureMetric[];
  residents: {
    totalCount: number;
    households: number;
    primaryStratum: SocialStratum | 'Soldiery' | 'Mixed';
    stratumData?: PopulationStratumData;
    occupants: ResidentOccupantEntry[];
    notableCharacters: Character[];
  };
  goods: string[];
  linkedSlot?: CitySlotFeature;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeBurgPopulation(pop?: number): number {
  if (!pop || pop <= 0) return 1500;
  return pop < 50 ? Math.round(pop * 1000) : Math.max(80, Math.round(pop));
}

function getFallbackStrata(burg: Burg): Record<SocialStratum, PopulationStratumData> {
  const existing = burg.strata as Partial<Record<SocialStratum, PopulationStratumData>> | undefined;
  const totalPop = normalizeBurgPopulation(burg.population);
  const ratios: Record<SocialStratum, number> =
    burg.type === 'Farming Village'
      ? { Peasants: 0.85, Artisans: 0.08, Merchants: 0.03, Clergy: 0.03, Nobility: 0.01 }
      : burg.type === 'Trade Port' || burg.type === 'Fishing Port'
      ? { Peasants: 0.48, Artisans: 0.22, Merchants: 0.20, Clergy: 0.06, Nobility: 0.04 }
      : burg.type === 'Capital Citadel'
      ? { Peasants: 0.36, Artisans: 0.28, Merchants: 0.16, Clergy: 0.10, Nobility: 0.10 }
      : burg.type === 'Border Fortress' || burg.type === 'Mountain Hamlet'
      ? { Peasants: 0.52, Artisans: 0.24, Merchants: 0.06, Clergy: 0.06, Nobility: 0.12 }
      : { Peasants: 0.55, Artisans: 0.25, Merchants: 0.12, Clergy: 0.05, Nobility: 0.03 };

  const baseSol = Math.max(0.65, Math.min(1.65, burg.standardOfLiving ?? 1.05));
  const baseUnrest = Math.max(0, Math.min(100, burg.unrest ?? 12));
  const sentimentFromSol = (sol: number): PopulationStratumData['sentiment'] =>
    sol >= 1.35 ? 'Thriving' : sol >= 0.95 ? 'Content' : sol >= 0.7 ? 'Struggling' : 'Rebellious';

  const makeDefault = (stratum: SocialStratum, mult: number, baseCost: number): PopulationStratumData => {
    if (existing?.[stratum]) return existing[stratum]!;
    const sol = Math.round(baseSol * mult * 100) / 100;
    return {
      stratum,
      count: Math.max(1, Math.round(totalPop * ratios[stratum])),
      averageIncome: Math.round(baseCost * sol * 10) / 10,
      livingCost: baseCost,
      standardOfLiving: sol,
      unrest: Math.max(0, Math.min(100, Math.round(baseUnrest * (2 - mult)))),
      sentiment: sentimentFromSol(sol),
    };
  };

  return {
    Nobility: makeDefault('Nobility', 1.32, 42),
    Merchants: makeDefault('Merchants', 1.15, 22),
    Artisans: makeDefault('Artisans', 1.02, 14),
    Clergy: makeDefault('Clergy', 1.08, 13),
    Peasants: makeDefault('Peasants', 0.92, 8.5),
  };
}

function getSettlementNotableCharacters(
  world: WorldState,
  burg: Burg,
  county?: County,
  realm?: Realm
): Character[] {
  const seen = new Set<string>();
  const out: Character[] = [];
  const pushChar = (c?: Character) => {
    if (!c || !c.isAlive || seen.has(c.id)) return;
    seen.add(c.id);
    out.push(c);
  };

  if (burg.ownerId) {
    pushChar(world.characters.find((c) => c.id === burg.ownerId));
  }
  if (county?.rulerId) {
    pushChar(world.characters.find((c) => c.id === county.rulerId));
  }
  if (burg.isCapital && realm?.rulerId) {
    pushChar(world.characters.find((c) => c.id === realm.rulerId));
  }
  for (const c of world.characters) {
    if (!c.isAlive || seen.has(c.id)) continue;
    if (c.countyId && c.countyId === burg.countyId) {
      pushChar(c);
    } else if (burg.isCapital && c.realmId === burg.stateId && (c.courtPosition || c.role !== 'Hedge Knight')) {
      pushChar(c);
    }
    if (out.length >= 8) break;
  }
  return out;
}

function getToneForSol(sol: number): CityFeatureMetric['tone'] {
  if (sol >= 1.25) return 'good';
  if (sol >= 0.92) return 'neutral';
  if (sol >= 0.72) return 'warn';
  return 'bad';
}

function getToneForUnrest(unrest: number): CityFeatureMetric['tone'] {
  if (unrest <= 20) return 'good';
  if (unrest <= 45) return 'neutral';
  if (unrest <= 70) return 'warn';
  return 'bad';
}

function nearestDistrictName(
  city: CityBlueprint,
  pt: { x: number; y: number },
  preferredDistrictId?: string
): string {
  if (!city.districts || city.districts.length === 0) return city.burgName;
  if (preferredDistrictId) {
    const exact = city.districts.find((d) => d.id === preferredDistrictId);
    if (exact) return exact.name;
  }
  let best = city.districts[0];
  let bestD = Math.hypot(pt.x - best.center.x, pt.y - best.center.y);
  for (let i = 1; i < city.districts.length; i++) {
    const d = Math.hypot(pt.x - city.districts[i].center.x, pt.y - city.districts[i].center.y);
    if (d < bestD) {
      best = city.districts[i];
      bestD = d;
    }
  }
  return best.name;
}

const HOUSEHOLD_SURNAMES = [
  'Alderwick', 'Bramwell', 'Corwin', 'Dunstan', 'Ellsworth', 'Fairfax',
  'Garrick', 'Halstead', 'Kestrel', 'Larkspur', 'Mercer', 'Norwood',
  'Oakhaven', 'Pembrook', 'Redmayne', 'Stoneridge', 'Thatcher', 'Vane',
  'Whitlock', 'Ashford', 'Blackthorn', 'Calder', 'Davenport', 'Fletcher',
];

const BURGHER_TRADES = [
  'Draper & Clothier',
  'Wine & Ale Factor',
  'Mercer & Silk Broker',
  'Guild Joiner & Wright',
  'Pewterer & Chandler',
  'Cordwainer & Saddler',
  'Apothecary & Spice Dealer',
  'Moneychanger & Notary',
];

const COMMONS_TRADES = [
  'Carter & Teamster',
  'Baker & Hearth-Tender',
  'Tanner’s Journeyman',
  'Quarry & Mason Laborer',
  'Dockside Porter',
  'Brewer’s Cooper',
  'Weaver & Fuller',
  'Charcoal Burner & Woodman',
];

function computeHouseOccupants(
  house: CityBuildingFootprint,
  burg: Burg,
  strata: Record<SocialStratum, PopulationStratumData>,
  notableChars: Character[],
  avgDistrictOccupants?: number
): {
  totalCount: number;
  households: number;
  primaryStratum: SocialStratum;
  stratumData: PopulationStratumData;
  occupants: ResidentOccupantEntry[];
  title: string;
  category: string;
} {
  const seed = hashString(`${burg.id}_${house.id}`);
  const surname = HOUSEHOLD_SURNAMES[seed % HOUSEHOLD_SURNAMES.length];
  const surnameB = HOUSEHOLD_SURNAMES[(seed >>> 5) % HOUSEHOLD_SURNAMES.length];
  const targetScale =
    avgDistrictOccupants && avgDistrictOccupants > 0
      ? Math.max(0.55, Math.min(3.5, avgDistrictOccupants / 8))
      : 1;

  if (house.quarterType === 'noble') {
    const nobleman = notableChars.length > 0 ? notableChars[seed % notableChars.length] : undefined;
    const familyCount = Math.max(2, Math.round((house.courtyardIsGarden ? 6 + (seed % 5) : 4 + (seed % 4)) * targetScale));
    const retainersCount = Math.max(2, Math.round((house.courtyardIsGarden ? 8 + ((seed >>> 3) % 8) : 4 + ((seed >>> 3) % 5)) * targetScale));
    const totalCount = familyCount + retainersCount;
    const isNobleLordHouse = Boolean(nobleman && seed % 3 === 0);
    const houseTitle = isNobleLordHouse && nobleman
      ? `Townhouse of ${nobleman.name}`
      : house.courtyardIsGarden
      ? `${surname} Courtyard Estate`
      : `Manor House of ${surname}`;
    return {
      title: houseTitle,
      category: 'Noble Living Quarter',
      totalCount,
      households: 1,
      primaryStratum: 'Nobility',
      stratumData: strata.Nobility,
      occupants: [
        {
          name: isNobleLordHouse && nobleman ? `${nobleman.name} & Kin` : `House ${surname} Family`,
          occupation: isNobleLordHouse && nobleman ? nobleman.title || 'Noble Lineage' : 'Patrician & Noble Kin',
          headcount: familyCount,
          note: house.courtyardIsGarden ? 'Private walled garden courtyard' : 'Stone-gabled residence',
        },
        {
          name: 'Steward, Maids & Household Guard',
          occupation: 'Domestic Retinue',
          headcount: retainersCount,
          note: `Supported on ${strata.Nobility.averageIncome.toFixed(1)}g/mo noble purse`,
        },
      ],
    };
  }

  if (house.quarterType === 'commons') {
    const families = house.courtyardHole ? 2 : 1 + (seed % 2);
    const tradeA = COMMONS_TRADES[seed % COMMONS_TRADES.length];
    const tradeB = COMMONS_TRADES[(seed >>> 4) % COMMONS_TRADES.length];
    const headA = Math.max(2, Math.round((3 + (seed % 4)) * targetScale));
    const headB = families > 1 ? Math.max(2, Math.round((3 + ((seed >>> 2) % 4)) * targetScale)) : 0;
    const occupants: ResidentOccupantEntry[] = [
      {
        name: `${surname} Household`,
        occupation: tradeA,
        headcount: headA,
        note: burg.isStarving ? 'Strained by grain shortage' : 'Suburban cottage & garden plot',
      },
    ];
    if (families > 1) {
      occupants.push({
        name: `${surnameB} Household`,
        occupation: tradeB,
        headcount: headB,
        note: 'Shared timber-framed tenement',
      });
    }
    return {
      title: house.customId
        ? `Custom Living Quarters (${surname})`
        : families > 1
        ? `${surname} & ${surnameB} Tenements`
        : `${surname} Commons Cottage`,
      category: 'Commons Living Quarters',
      totalCount: headA + headB,
      households: families,
      primaryStratum: 'Peasants',
      stratumData: strata.Peasants,
      occupants,
    };
  }

  // Burgher Living Quarters (Merchants & Artisans)
  const isMerchant = seed % 2 === 0;
  const primaryStratum: SocialStratum = isMerchant ? 'Merchants' : 'Artisans';
  const trade = isMerchant
    ? `${burg.tradeGood || 'Regional'} ${BURGHER_TRADES[seed % BURGHER_TRADES.length]}`
    : BURGHER_TRADES[(seed >>> 3) % BURGHER_TRADES.length];
  const familyHeads = Math.max(2, Math.round((4 + (seed % 4)) * targetScale));
  const apprenticeHeads = Math.max(1, Math.round((2 + ((seed >>> 4) % 5)) * targetScale));
  const totalCount = familyHeads + apprenticeHeads;
  return {
    title: house.customId
      ? `${surname} Custom ${house.courtyardIsGarden ? 'Living Quarters' : 'Townhouse'}`
      : `${surname} Burgage & Shopfront`,
    category: 'Burgher Living Quarters',
    totalCount,
    households: house.courtyardHole ? 2 : 1,
    primaryStratum,
    stratumData: strata[primaryStratum],
    occupants: [
      {
        name: `Master ${surname} & Kin`,
        occupation: trade,
        headcount: familyHeads,
        note: house.courtyardIsGarden ? 'Courtyard burgage with cellar storage' : 'Street-front guild dwelling',
      },
      {
        name: 'Journeymen, Clerks & Apprentices',
        occupation: isMerchant ? 'Counting-House Staff' : 'Workshop Hands',
        headcount: apprenticeHeads,
        note: `Avg. wage ${strata[primaryStratum].averageIncome.toFixed(1)}g/mo`,
      },
    ],
  };
}

export function buildCityDemographicsSummary(
  world: WorldState,
  burg: Burg,
  city: CityBlueprint
): CityDemographicsSummary {
  const county = world.counties.find((c) => c.id === burg.countyId);
  const realm = world.realms.find((r) => r.id === burg.stateId);
  const strata = getFallbackStrata(burg);
  const strataList: PopulationStratumData[] = [
    strata.Nobility,
    strata.Merchants,
    strata.Artisans,
    strata.Clergy,
    strata.Peasants,
  ];

  const strataSum = strataList.reduce((s, st) => s + st.count, 0);
  const totalPop = burg.population && burg.population > 0 ? normalizeBurgPopulation(burg.population) : Math.max(1, strataSum);
  const overallSol =
    burg.standardOfLiving ??
    Math.round(
      (strataList.reduce((s, st) => s + st.standardOfLiving * st.count, 0) / Math.max(1, strataSum)) * 100
    ) / 100;
  const overallUnrest = burg.unrest ?? Math.round(strata.Peasants.unrest * 0.6 + strata.Artisans.unrest * 0.4);
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const notableResidents = getSettlementNotableCharacters(world, burg, county, realm);

  const STRATUM_TO_DISTRICT_WEIGHTS: Record<
    SocialStratum,
    Partial<Record<CityDistrictZone['kind'], number>>
  > = {
    Nobility: { citadel: 0.44, noble_quarters: 0.48, temple: 0.08 },
    Merchants: { market: 0.34, living_quarters: 0.42, harbor: 0.18, artisan: 0.06 },
    Artisans: { artisan: 0.50, living_quarters: 0.32, market: 0.12, commons: 0.06 },
    Clergy: { temple: 0.78, parish_rural: 0.14, citadel: 0.08 },
    Peasants: { commons: 0.44, parish_rural: 0.42, harbor: 0.08, market: 0.06 },
  };

  const activeDistricts = city.districts || [];
  const rawShares = new Array<number>(activeDistricts.length).fill(0);
  const popScale = totalPop / Math.max(1, strataSum);

  if (activeDistricts.length > 0) {
    for (const st of strataList) {
      const scaledCount = st.count * popScale;
      const weights = STRATUM_TO_DISTRICT_WEIGHTS[st.stratum];
      let wSum = 0;
      const perDistW = activeDistricts.map((d) => {
        const w = weights[d.kind] ?? 0;
        wSum += w;
        return w;
      });
      if (wSum <= 0) {
        const eq = scaledCount / activeDistricts.length;
        for (let i = 0; i < activeDistricts.length; i++) rawShares[i] += eq;
      } else {
        for (let i = 0; i < activeDistricts.length; i++) {
          rawShares[i] += scaledCount * (perDistW[i] / wSum);
        }
      }
    }
  }

  // Exact integer conservation across activeDistricts (Hamilton largest remainder)
  const integerCounts = rawShares.map((v) => Math.floor(v));
  let remainder = totalPop - integerCounts.reduce((a, b) => a + b, 0);
  if (activeDistricts.length > 0 && remainder > 0) {
    const ranked = rawShares
      .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < remainder; k++) {
      integerCounts[ranked[k % ranked.length].idx] += 1;
    }
  }

  const houseCountsByDistrict = new Map<string, number>();
  for (const h of city.houses) {
    if (!h.districtId) continue;
    houseCountsByDistrict.set(h.districtId, (houseCountsByDistrict.get(h.districtId) || 0) + 1);
  }

  const DISTRICT_META: Record<
    CityDistrictZone['kind'],
    { stratumLabel: string; stratumKey: SocialStratum }
  > = {
    noble_quarters: { stratumLabel: 'Nobility & Retainers', stratumKey: 'Nobility' },
    living_quarters: { stratumLabel: 'Burghers & Merchants', stratumKey: 'Merchants' },
    commons: { stratumLabel: 'Smallfolk & Laborers', stratumKey: 'Peasants' },
    artisan: { stratumLabel: 'Guildsmen & Crafters', stratumKey: 'Artisans' },
    market: { stratumLabel: 'Traders & Stallholders', stratumKey: 'Merchants' },
    temple: { stratumLabel: 'Clergy & Scholars', stratumKey: 'Clergy' },
    citadel: { stratumLabel: 'Lordly Court & Garrison', stratumKey: 'Nobility' },
    harbor: { stratumLabel: 'Mariners & Stevedores', stratumKey: 'Merchants' },
    parish_rural: { stratumLabel: 'Outlying Cottagers & Plowmen', stratumKey: 'Peasants' },
  };

  const districtSummaries: DistrictOverviewItem[] = activeDistricts.map((d, idx) => {
    const residentCount = integerCounts[idx] ?? 0;
    const meta = DISTRICT_META[d.kind];
    const stData = strata[meta.stratumKey];
    const mappedHouses =
      d.kind === 'parish_rural'
        ? Math.max(2, Math.round(city.fields.length * 0.6))
        : houseCountsByDistrict.get(d.id) || 0;
    const households =
      mappedHouses > 0
        ? mappedHouses
        : d.kind === 'citadel'
        ? Math.max(1, notableResidents.length)
        : Math.max(1, Math.round(residentCount / 7));

    return {
      id: d.id,
      name: d.name,
      kind: d.kind,
      stratumLabel: meta.stratumLabel,
      residentCount,
      households,
      sol: stData.standardOfLiving,
      sentiment: stData.sentiment,
    };
  });

  return {
    totalPopulation: totalPop,
    strataList,
    overallSol,
    overallUnrest,
    foodSecurity: burg.foodSecurity || bMarket?.foodSecurity || (burg.isStarving ? 'FAMINE' : 'SECURE'),
    foodReservesMonths: Math.round((burg.monthsOfFoodReserves ?? bMarket?.monthsOfFoodReserves ?? 3.2) * 10) / 10,
    garrisonCount: burg.garrisonCount ?? 0,
    garrisonMax: burg.garrisonMax ?? Math.max(40, Math.round(totalPop * 0.05)),
    levyPool: burg.levyPool ?? Math.round(totalPop * 0.08),
    marketVolume: Math.round(bMarket?.totalMarketVolume ?? burg.tradeVolume ?? totalPop * 0.4),
    notableResidents,
    districtSummaries,
  };
}

export function inspectCityFeature(
  world: WorldState,
  burg: Burg,
  city: CityBlueprint,
  selection: CityFeatureSelection
): CityFeatureDetails | null {
  const county = world.counties.find((c) => c.id === burg.countyId);
  const realm = world.realms.find((r) => r.id === burg.stateId);
  const strata = getFallbackStrata(burg);
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const notableChars = getSettlementNotableCharacters(world, burg, county, realm);
  const exportsList = (burg.exports && burg.exports.length > 0 ? burg.exports : [burg.tradeGood]).filter(Boolean);
  const importsList = (burg.imports || []).slice(0, 4);

  if (selection.kind === 'house') {
    const house = city.houses.find((h) => h.id === selection.id);
    if (!house) return null;
    let avgDistrictOccupants: number | undefined;
    if (house.districtId) {
      const summary = buildCityDemographicsSummary(world, burg, city);
      const dItem = summary.districtSummaries.find((x) => x.id === house.districtId);
      const dHouseCount = city.houses.filter((h) => h.districtId === house.districtId).length;
      if (dItem && dHouseCount > 0) {
        avgDistrictOccupants = dItem.residentCount / dHouseCount;
      }
    }
    const hData = computeHouseOccupants(house, burg, strata, notableChars, avgDistrictOccupants);
    const distName = nearestDistrictName(city, house.center, house.districtId);
    return {
      selection,
      title: hData.title,
      category: hData.category,
      districtName: distName,
      summary: `${house.isRuined ? 'War-damaged roof' : house.courtyardIsGarden ? 'Walled garden courtyard building' : 'Active urban dwelling'} inside ${distName}.`,
      hoverResidentLine: `${hData.totalCount} residents (${hData.households} ${hData.households === 1 ? 'household' : 'households'}) · ${hData.primaryStratum} · SoL ${hData.stratumData.standardOfLiving.toFixed(2)} (${hData.stratumData.sentiment})`,
      metrics: [
        { label: 'Residents', value: `${hData.totalCount} souls`, tone: 'neutral' },
        { label: 'Social Class', value: hData.primaryStratum, tone: 'neutral' },
        {
          label: 'Living Standard',
          value: `${hData.stratumData.standardOfLiving.toFixed(2)} (${hData.stratumData.sentiment})`,
          tone: getToneForSol(hData.stratumData.standardOfLiving),
        },
        {
          label: 'Income / Basket',
          value: `${hData.stratumData.averageIncome.toFixed(1)}g / ${hData.stratumData.livingCost.toFixed(1)}g`,
          tone: 'neutral',
        },
        {
          label: 'Quarter Unrest',
          value: `${Math.round(hData.stratumData.unrest)}%`,
          tone: getToneForUnrest(hData.stratumData.unrest),
        },
        {
          label: 'Structure',
          value: house.isRuined ? 'War-Damaged' : house.courtyardIsGarden ? 'Garden Courtyard' : 'Intact Roof',
          tone: house.isRuined ? 'bad' : 'good',
        },
      ],
      residents: {
        totalCount: hData.totalCount,
        households: hData.households,
        primaryStratum: hData.primaryStratum,
        stratumData: hData.stratumData,
        occupants: hData.occupants,
        notableCharacters: house.quarterType === 'noble' ? notableChars.slice(0, 2) : [],
      },
      goods:
        hData.primaryStratum === 'Nobility'
          ? ['Wine', 'Silk', 'Fine Woolen Cloth', 'Jewelry & Regalia']
          : hData.primaryStratum === 'Peasants'
          ? ['Grain', 'Ale & Beer', 'Salt', 'Timber']
          : exportsList.slice(0, 4),
    };
  }

  if (selection.kind === 'district') {
    const distZone = (city.districts || []).find((d) => d.id === selection.id);
    if (!distZone) return null;
    const summary = buildCityDemographicsSummary(world, burg, city);
    const dItem = summary.districtSummaries.find((x) => x.id === distZone.id);
    const stratumMap: Record<CityDistrictZone['kind'], SocialStratum> = {
      noble_quarters: 'Nobility',
      living_quarters: 'Merchants',
      commons: 'Peasants',
      artisan: 'Artisans',
      market: 'Merchants',
      temple: 'Clergy',
      citadel: 'Nobility',
      harbor: 'Merchants',
      parish_rural: 'Peasants',
    };
    const pStratum = stratumMap[distZone.kind];
    const sData = strata[pStratum];
    const distCount = dItem?.residentCount ?? sData.count;
    const households = dItem?.households ?? Math.max(4, Math.round(distCount / 7));

    const occupants: ResidentOccupantEntry[] =
      distZone.kind === 'noble_quarters'
        ? [
            {
              name: 'Noble & Patrician Families',
              occupation: 'Landed Gentry & Court Kin',
              headcount: Math.round(distCount * 0.35),
              note: 'Courtyard estates near the High Citadel',
            },
            {
              name: 'Household Retainers & Servants',
              occupation: 'Stewards, Clerks & Footmen',
              headcount: Math.max(4, distCount - Math.round(distCount * 0.35)),
              note: 'Quartered in service wings and stables',
            },
          ]
        : distZone.kind === 'living_quarters'
        ? [
            {
              name: 'Merchant & Guild Households',
              occupation: `${burg.tradeGood} Factors & Shopkeepers`,
              headcount: Math.round(distCount * 0.55),
              note: 'Two-story timber & stone burgages',
            },
            {
              name: 'Journeymen & Workshop Apprentices',
              occupation: 'Artisans & Clerks',
              headcount: Math.max(4, distCount - Math.round(distCount * 0.55)),
              note: `Earning ${strata.Artisans.averageIncome.toFixed(1)}g/mo avg.`,
            },
          ]
        : distZone.kind === 'commons'
        ? [
            {
              name: 'Smallfolk & Day-Laborers',
              occupation: 'Carters, Porters & Cotters',
              headcount: Math.round(distCount * 0.72),
              note: `Food security: ${summary.foodSecurity}`,
            },
            {
              name: 'Out-Gate Cottagers & Gardeners',
              occupation: 'Parish Field Hands',
              headcount: Math.max(4, distCount - Math.round(distCount * 0.72)),
              note: 'Suburban plots along outgoing highways',
            },
          ]
        : distZone.kind === 'parish_rural'
        ? [
            {
              name: 'Tenant Plowmen & Cottagers',
              occupation: 'Arable Farmers & Shepherds',
              headcount: Math.round(distCount * 0.78),
              note: `Tending ${city.fields.length} outlying parish strips`,
            },
            {
              name: 'Orchardists & Woodsmen',
              occupation: 'Pasture, Fruit & Coppice Hands',
              headcount: Math.max(4, distCount - Math.round(distCount * 0.78)),
              note: `Food reserves: ${summary.foodReservesMonths} months`,
            },
          ]
        : [
            {
              name: `${pStratum} Residents`,
              occupation: dItem?.stratumLabel || `${distZone.name} Folk`,
              headcount: distCount,
              note: `Avg. income ${sData.averageIncome.toFixed(1)}g/mo vs ${sData.livingCost.toFixed(1)}g living cost`,
            },
          ];

    return {
      selection,
      title: distZone.name,
      category:
        distZone.kind === 'parish_rural'
          ? 'Rural Parish'
          : distZone.kind === 'noble_quarters' || distZone.kind === 'living_quarters' || distZone.kind === 'commons'
          ? 'Residential Quarter'
          : 'Urban Ward',
      districtName: distZone.name,
      summary: `${dItem?.stratumLabel || pStratum} quarter housing approximately ${distCount.toLocaleString()} residents across ${households} households.`,
      hoverResidentLine: `~${distCount.toLocaleString()} residents · ${pStratum} · SoL ${sData.standardOfLiving.toFixed(2)} (${sData.sentiment})`,
      metrics: [
        { label: 'Residents', value: `~${distCount.toLocaleString()}`, tone: 'neutral' },
        { label: 'Households', value: `${households}`, tone: 'neutral' },
        {
          label: 'Living Standard',
          value: `${sData.standardOfLiving.toFixed(2)} (${sData.sentiment})`,
          tone: getToneForSol(sData.standardOfLiving),
        },
        {
          label: 'Income / Cost',
          value: `${sData.averageIncome.toFixed(1)}g / ${sData.livingCost.toFixed(1)}g`,
          tone: 'neutral',
        },
        {
          label: 'Ward Unrest',
          value: `${Math.round(sData.unrest)}%`,
          tone: getToneForUnrest(sData.unrest),
        },
        { label: 'Density', value: city.urbanDensityLabel, tone: 'neutral' },
      ],
      residents: {
        totalCount: distCount,
        households,
        primaryStratum: pStratum,
        stratumData: sData,
        occupants,
        notableCharacters:
          distZone.kind === 'noble_quarters' || distZone.kind === 'citadel'
            ? notableChars
            : distZone.kind === 'living_quarters' || distZone.kind === 'market'
            ? notableChars.slice(0, 2)
            : [],
      },
      goods: exportsList.slice(0, 4),
    };
  }

  if (selection.kind === 'slot') {
    const slot = city.slotFeatures.find((sf) => sf.slotId === selection.id);
    if (!slot) return null;
    const roleStratum: Record<CitySlotFeature['role'], SocialStratum | 'Soldiery'> = {
      citadel: 'Nobility',
      fortification: 'Soldiery',
      garrison: 'Soldiery',
      market: 'Merchants',
      harbor: 'Merchants',
      industry: 'Artisans',
      temple: 'Clergy',
      civic: 'Merchants',
    };
    const pStratum = roleStratum[slot.role];
    const sData = pStratum === 'Soldiery' ? strata.Artisans : strata[pStratum];
    const staffCount =
      slot.level === 0
        ? 0
        : slot.role === 'garrison' || slot.role === 'fortification'
        ? Math.max(18, Math.round((burg.garrisonCount || 60) * 0.45))
        : slot.role === 'citadel'
        ? Math.max(16, Math.round(strata.Nobility.count * 0.6) + 12)
        : slot.role === 'temple'
        ? Math.max(8, Math.round(strata.Clergy.count * 0.5))
        : Math.max(12, slot.level * 18);

    const distName = nearestDistrictName(city, slot.center);
    return {
      selection,
      title: slot.level > 0 ? slot.builtName : `Open Plot: ${slot.name}`,
      category: slot.level > 0 ? `Ward Facility (Lv.${slot.level}/${slot.maxLevel})` : 'Buildable Ward Plot',
      districtName: distName,
      summary:
        slot.level > 0
          ? `${slot.dilapidated ? 'Dilapidated and requiring repair.' : 'Active civic/economic facility'} inside ${distName}.`
          : slot.isUnlocked
          ? 'Unlocked municipal plot ready for construction in Ward Slots.'
          : 'Locked plot awaiting higher settlement development.',
      hoverResidentLine:
        slot.level > 0
          ? `${staffCount} stationed ${pStratum === 'Soldiery' ? 'garrison troops' : pStratum.toLowerCase()} · Lv.${slot.level}/${slot.maxLevel}`
          : slot.isUnlocked
          ? 'Unbuilt plot · Click to inspect & construct'
          : 'Locked ward plot',
      metrics: [
        { label: 'Tier', value: `Lv.${slot.level} / ${slot.maxLevel}`, tone: slot.level > 0 ? 'good' : 'neutral' },
        {
          label: 'Stationed Folk',
          value: slot.level > 0 ? `${staffCount} souls` : 'None yet',
          tone: 'neutral',
        },
        {
          label: 'Condition',
          value: slot.dilapidated ? 'Dilapidated' : slot.level > 0 ? 'Maintained' : slot.isUnlocked ? 'Open Plot' : 'Locked',
          tone: slot.dilapidated ? 'bad' : slot.level > 0 ? 'good' : 'warn',
        },
        {
          label: 'Ward Class',
          value: pStratum,
          tone: 'neutral',
        },
      ],
      residents: {
        totalCount: staffCount,
        households: slot.level > 0 ? Math.max(1, Math.round(staffCount / 8)) : 0,
        primaryStratum: pStratum,
        stratumData: pStratum === 'Soldiery' ? undefined : sData,
        occupants:
          slot.level > 0
            ? [
                {
                  name: `${slot.builtName} Complement`,
                  occupation:
                    pStratum === 'Soldiery'
                      ? 'Men-at-Arms & Sergeants'
                      : pStratum === 'Clergy'
                      ? 'Priests, Canons & Novices'
                      : pStratum === 'Nobility'
                      ? 'Castellan, Guards & Clerks'
                      : `Master ${pStratum}`,
                  headcount: staffCount,
                  note: slot.dilapidated ? 'Output reduced until repaired' : 'Active daily operations',
                },
              ]
            : [],
        notableCharacters: slot.role === 'citadel' || slot.role === 'garrison' ? notableChars.slice(0, 3) : [],
      },
      goods: slot.role === 'market' || slot.role === 'harbor' || slot.role === 'industry' ? exportsList : [],
      linkedSlot: slot,
    };
  }

  if (selection.kind === 'plaza' || selection.kind === 'custom_plaza') {
    const isMain = selection.kind === 'plaza';
    const traders = Math.max(20, Math.round(strata.Merchants.count * 0.4));
    const grainPrice = bMarket?.markets?.Grain?.currentPrice ?? 10;
    const alePrice = bMarket?.markets?.['Ale & Beer']?.currentPrice ?? 14;
    return {
      selection,
      title: isMain ? 'Central Market Plaza' : 'Public Cobblestone Square',
      category: 'Civic & Mercantile Hub',
      districtName: nearestDistrictName(city, city.center),
      summary: isMain
        ? `Primary exchange square of ${burg.name}, hosting merchant stalls, weights, and town criers.`
        : 'Open civic square bordered by town dwellings.',
      hoverResidentLine: `~${traders} daily stallholders & factors · Market Volume ${Math.round(bMarket?.totalMarketVolume ?? burg.tradeVolume ?? 0).toLocaleString()}g`,
      metrics: [
        { label: 'Active Traders', value: `~${traders}`, tone: 'neutral' },
        { label: 'Market Volume', value: `${Math.round(bMarket?.totalMarketVolume ?? burg.tradeVolume ?? 0).toLocaleString()}g`, tone: 'good' },
        { label: 'Grain Price', value: `${grainPrice.toFixed(1)}g`, tone: grainPrice > 16 ? 'warn' : 'neutral' },
        { label: 'Ale Price', value: `${alePrice.toFixed(1)}g`, tone: 'neutral' },
        { label: 'Merchant SoL', value: `${strata.Merchants.standardOfLiving.toFixed(2)}`, tone: getToneForSol(strata.Merchants.standardOfLiving) },
        { label: 'Tariff Rate', value: `${Math.round((bMarket?.tariffRate ?? 0.05) * 100)}%`, tone: 'neutral' },
      ],
      residents: {
        totalCount: traders,
        households: Math.max(4, Math.round(traders / 4)),
        primaryStratum: 'Merchants',
        stratumData: strata.Merchants,
        occupants: [
          {
            name: 'Licensed Market Stallholders',
            occupation: `${burg.tradeGood || 'Provision'} & Cloth Vendors`,
            headcount: Math.round(traders * 0.65),
            note: `Tariff ${Math.round((bMarket?.tariffRate ?? 0.05) * 100)}% collected by town bailiff`,
          },
          {
            name: 'Caravan Brokers & Porters',
            occupation: 'Long-Distance Trade Factors',
            headcount: Math.max(4, traders - Math.round(traders * 0.65)),
            note: `${city.tradeCorridors.length} connected trade corridors`,
          },
        ],
        notableCharacters: notableChars.slice(0, 2),
      },
      goods: [...exportsList, ...importsList].slice(0, 6),
    };
  }

  if (selection.kind === 'citadel') {
    const garrison = burg.garrisonCount ?? Math.round((burg.population || 1200) * 0.04);
    const garrisonMax = burg.garrisonMax ?? Math.max(40, garrison);
    const retinue = Math.max(12, Math.round(strata.Nobility.count * 0.6));
    return {
      selection,
      title: 'Citadel Inner Ward',
      category: 'Sovereign & Lordly Keep',
      districtName: nearestDistrictName(city, city.center, 'dist_citadel'),
      summary: `Elevated keep perimeter at ${city.elevationMeters + 30}m overlooking ${burg.name}.`,
      hoverResidentLine: `${retinue} noble household & ${garrison} garrison troops · Citadel Lv.${city.citadelLevel}`,
      metrics: [
        { label: 'Garrison', value: `${garrison} / ${garrisonMax}`, tone: garrison >= garrisonMax * 0.7 ? 'good' : 'warn' },
        { label: 'Levy Pool', value: `${burg.levyPool ?? Math.round((burg.population || 1000) * 0.08)}`, tone: 'neutral' },
        { label: 'Citadel Level', value: `Lv.${city.citadelLevel}`, tone: 'neutral' },
        { label: 'Elevation', value: `${city.elevationMeters + 30}m`, tone: 'neutral' },
      ],
      residents: {
        totalCount: garrison + retinue,
        households: Math.max(1, notableChars.length),
        primaryStratum: 'Nobility',
        stratumData: strata.Nobility,
        occupants: [
          {
            name: 'Castellan & Noble Court',
            occupation: 'Administration & Chancery',
            headcount: retinue,
            note: realm ? `Sworn to ${realm.name}` : 'Independent lordship',
          },
          {
            name: 'Citadel Standing Garrison',
            occupation: 'Heavy Infantry & Crossbowmen',
            headcount: garrison,
            note: `${burg.garrisonUpkeepGold ? `${burg.garrisonUpkeepGold.toFixed(1)}g/mo upkeep` : 'Keep watch'}`,
          },
        ],
        notableCharacters: notableChars,
      },
      goods: ['Steel Arms & Armor', 'Crossbow Bolts', 'Wine', 'Parchment & Vellum'],
    };
  }

  if (selection.kind === 'gatehouse') {
    const gh = city.gatehouses.find((g) => g.id === selection.id);
    if (!gh) return null;
    const watchCount = gh.isBreached ? 4 : gh.tier * 12 + 6;
    const gateTitle = gh.name || `Gatehouse — ${gh.label}`;
    return {
      selection,
      title: gateTitle,
      category: `Tier ${gh.tier} Fortified Portal (${gh.label})`,
      districtName: nearestDistrictName(city, { x: gh.x, y: gh.y }),
      summary: `${gh.isBreached ? 'War-breached gatehouse awaiting masonry repair.' : `Guarded toll-gate controlling traffic along ${gh.label}.`}`,
      hoverResidentLine: `${watchCount} gate wardens & toll clerks · ${gh.isBreached ? 'Breached' : 'Intact Watch'}`,
      metrics: [
        { label: 'Watch Garrison', value: `${watchCount} men`, tone: gh.isBreached ? 'warn' : 'good' },
        { label: 'Gate Tier', value: `Tier ${gh.tier}`, tone: 'neutral' },
        { label: 'Condition', value: gh.isBreached ? 'War-Breached' : 'Intact Watch', tone: gh.isBreached ? 'bad' : 'good' },
        { label: 'Tariff Toll', value: `${Math.round((bMarket?.tariffRate ?? 0.05) * 100)}%`, tone: 'neutral' },
      ],
      residents: {
        totalCount: watchCount,
        households: 1,
        primaryStratum: 'Soldiery',
        occupants: [
          {
            name: `${gh.label} Watch`,
            occupation: 'Gate Sergeants & Toll Bailiffs',
            headcount: watchCount,
            note: `Inspecting wagons on ${gh.label}`,
          },
        ],
        notableCharacters: [],
      },
      goods: exportsList.slice(0, 3),
    };
  }

  if (selection.kind === 'bastion') {
    const bt = city.bastions.find((b) => b.id === selection.id);
    if (!bt) return null;
    const kindName = bt.kind === 'star' ? 'Star' : bt.kind === 'timber' ? 'Timber' : 'Round';
    const crew = bt.isBreached ? 2 : bt.kind === 'star' ? 20 : bt.kind === 'round' ? 14 : 8;
    return {
      selection,
      title: `${kindName} Curtain Bastion`,
      category: 'Defensive Flank Tower',
      districtName: nearestDistrictName(city, { x: bt.x, y: bt.y }),
      summary: `${kindName} flanking tower covering curtain wall approaches.`,
      hoverResidentLine: `${crew} sentries & crossbowmen · ${bt.isBreached ? 'Damaged' : 'Garrisoned'}`,
      metrics: [
        { label: 'Tower Garrison', value: `${crew} men`, tone: bt.isBreached ? 'warn' : 'good' },
        { label: 'Architecture', value: kindName, tone: 'neutral' },
        { label: 'Status', value: bt.isBreached ? 'Damaged' : 'Garrisoned', tone: bt.isBreached ? 'bad' : 'good' },
      ],
      residents: {
        totalCount: crew,
        households: 1,
        primaryStratum: 'Soldiery',
        occupants: [
          {
            name: 'Curtain Wall Sentries',
            occupation: 'Bowmen & Watchmen',
            headcount: crew,
            note: bt.isBreached ? 'Holding breached parapet' : 'Full flanking watch',
          },
        ],
        notableCharacters: [],
      },
      goods: ['Crossbow Bolts', 'Timber'],
    };
  }

  if (selection.kind === 'bridge') {
    const br = city.bridges.find((b) => b.id === selection.id);
    if (!br) return null;
    return {
      selection,
      title: br.name || 'Masonry River Bridge',
      category: 'Masonry River Crossing',
      districtName: nearestDistrictName(city, br.center),
      summary: `${br.name || 'Stone arch span'} with cutwater piers carrying trade across ${city.waterFeatureLabel}.`,
      hoverResidentLine: `Bridge wardens & toll-keepers (6) · Connects riverbanks`,
      metrics: [
        { label: 'Bridge Watch', value: '6 wardens', tone: 'neutral' },
        { label: 'Span', value: `${Math.round(br.length * 3.5)} ft`, tone: 'neutral' },
        { label: 'Traffic', value: `${city.tradeCorridors.length} corridors`, tone: 'neutral' },
      ],
      residents: {
        totalCount: 6,
        households: 1,
        primaryStratum: 'Merchants',
        stratumData: strata.Merchants,
        occupants: [
          {
            name: 'Bridge Toll-Keepers',
            occupation: 'Municipal Ferry & Bridge Wardens',
            headcount: 6,
            note: 'Collects cartage dues and maintains piers',
          },
        ],
        notableCharacters: [],
      },
      goods: exportsList.slice(0, 3),
    };
  }

  if (selection.kind === 'ship') {
    const ship = (city.ships || []).find((s) => s.id === selection.id);
    if (!ship) return null;
    const shipLabel =
      ship.kind === 'caravel' ? 'Merchant Caravel' : ship.kind === 'barge' ? 'River Cargo Barge' : 'Trading Cog';
    const crewCount = ship.kind === 'caravel' ? 24 : ship.kind === 'barge' ? 8 : 16;
    return {
      selection,
      title: shipLabel,
      category: ship.kind === 'barge' ? 'River Vessel' : 'Maritime Vessel',
      districtName: city.waterFeatureLabel,
      summary: `Anchored at ${burg.name} carrying regional exports and harbor provisions.`,
      hoverResidentLine: `${crewCount} mariners & cargo hands · Harbor Lv.${city.harborLevel}`,
      metrics: [
        { label: 'Crew', value: `${crewCount} sailors`, tone: 'neutral' },
        { label: 'Harbor Level', value: `Lv.${city.harborLevel}`, tone: 'neutral' },
        { label: 'Waters', value: city.waterFeatureLabel, tone: 'neutral' },
      ],
      residents: {
        totalCount: crewCount,
        households: 1,
        primaryStratum: 'Merchants',
        stratumData: strata.Merchants,
        occupants: [
          {
            name: 'Shipmaster & Mariners',
            occupation: ship.kind === 'barge' ? 'River Bargemen' : 'Deckhands & Navigator',
            headcount: crewCount,
            note: `Lading ${exportsList[0] || 'general cargo'}`,
          },
        ],
        notableCharacters: [],
      },
      goods: [...exportsList, 'Dried Fish', 'Salt', 'Rope & Cordage'].slice(0, 5),
    };
  }

  if (selection.kind === 'road') {
    const road = city.roads.find((r) => r.id === selection.id);
    if (!road) return null;
    const roadTitle =
      road.name
        ? road.destinationLabel
          ? `${road.name} (${road.destinationLabel})`
          : road.name
        : road.destinationLabel
        ? `${road.destinationLabel}`
        : road.kind === 'canal' || road.isCanal
        ? 'Civic Mill-Race Canal'
        : road.kind === 'quayside'
        ? 'Harbor Quayside Avenue'
        : road.kind === 'artery'
        ? 'King’s Highway Artery'
        : 'Ward Street';
    const isCanal = road.kind === 'canal' || road.isCanal;
    const commuters = isCanal ? 10 : road.kind === 'artery' ? 28 : road.kind === 'quayside' ? 22 : 12;
    return {
      selection,
      title: roadTitle,
      category: isCanal
        ? 'Hydraulic Canal & Mill-Race'
        : road.kind === 'artery'
        ? 'Trade Artery'
        : road.kind === 'quayside'
        ? 'Waterfront Quayside'
        : road.kind === 'lane'
        ? 'Inner Ward Lane'
        : 'Neighborhood Street',
      districtName: nearestDistrictName(city, road.points[Math.floor(road.points.length / 2)] || city.center),
      summary: isCanal
        ? `Engineered mill-race channel feeding workshops, fulling vats, and cisterns in ${burg.name}.`
        : road.destinationLabel
        ? `Main thoroughfare carrying caravans and travelers along ${road.destinationLabel}.`
        : 'Paved urban thoroughfare linking residential quarters and civic squares.',
      hoverResidentLine: isCanal
        ? `~${commuters} bargemen, millers & water-carters · Hydraulic Channel`
        : `~${commuters} daily carters, peddlers & townsfolk · ${exportsList[0] || 'Local Trade'}`,
      metrics: [
        {
          label: 'Class',
          value: isCanal ? 'Canal' : road.kind === 'artery' ? 'Highway' : road.kind === 'quayside' ? 'Quayside' : road.kind === 'lane' ? 'Lane' : 'Street',
          tone: 'neutral',
        },
        { label: 'Daily Traffic', value: `~${commuters} folk`, tone: 'neutral' },
        { label: 'Corridors', value: `${city.tradeCorridors.length} linked`, tone: 'neutral' },
      ],
      residents: {
        totalCount: commuters,
        households: 0,
        primaryStratum: 'Merchants',
        stratumData: strata.Merchants,
        occupants: [
          {
            name: 'Teamsters, Peddlers & Town Watch',
            occupation: 'Street Commerce & Patrol',
            headcount: commuters,
            note: road.destinationLabel || 'Intra-ward circulation',
          },
        ],
        notableCharacters: [],
      },
      goods: exportsList.slice(0, 4),
    };
  }

  if (selection.kind === 'field') {
    const field = city.fields.find((f) => f.id === selection.id);
    if (!field) return null;
    const kindLabel =
      field.kind === 'pasture' ? 'Parish Pasture' : field.kind === 'orchard' ? 'Parish Orchard' : 'Arable Crop Strip';
    const workers = Math.max(8, Math.round(strata.Peasants.count / Math.max(6, city.fields.length)));
    const grainPrice = bMarket?.markets?.Grain?.currentPrice ?? 10;
    const distName = nearestDistrictName(city, city.center, field.districtId);
    return {
      selection,
      title: kindLabel,
      category: 'Rural Parish Agriculture',
      districtName: distName === city.burgName ? 'Outlying Parish & Glebe' : distName,
      summary: `${city.biomeName} farmland supporting ${burg.name}’s granaries and carrying capacity.`,
      hoverResidentLine: `~${workers} tenant farmers & herdsmen · Food Security: ${burg.foodSecurity || bMarket?.foodSecurity || 'SECURE'}`,
      metrics: [
        { label: 'Parish Hands', value: `~${workers} peasants`, tone: 'neutral' },
        { label: 'Food Security', value: burg.foodSecurity || bMarket?.foodSecurity || 'SECURE', tone: burg.isStarving ? 'bad' : 'good' },
        { label: 'Food Surplus', value: `${Math.round(burg.foodSurplus ?? 0)} units`, tone: (burg.foodSurplus ?? 0) >= 0 ? 'good' : 'warn' },
        { label: 'Grain Price', value: `${grainPrice.toFixed(1)}g`, tone: 'neutral' },
        { label: 'Peasant SoL', value: `${strata.Peasants.standardOfLiving.toFixed(2)}`, tone: getToneForSol(strata.Peasants.standardOfLiving) },
      ],
      residents: {
        totalCount: workers,
        households: Math.max(2, Math.round(workers / 5)),
        primaryStratum: 'Peasants',
        stratumData: strata.Peasants,
        occupants: [
          {
            name: 'Parish Tenant Farmers',
            occupation: field.kind === 'pasture' ? 'Shepherds & Drovers' : field.kind === 'orchard' ? 'Orchardists & Pruners' : 'Ploughmen & Reapers',
            headcount: workers,
            note: `Carrying capacity ${Math.round(burg.carryingCapacity ?? burg.population * 1.2).toLocaleString()}`,
          },
        ],
        notableCharacters: [],
      },
      goods:
        field.kind === 'pasture'
          ? ['Livestock', 'Wool', 'Cheese', 'Tanned Leather']
          : field.kind === 'orchard'
          ? ['Orchard Fruit', 'Honey', 'Wine']
          : ['Grain', 'Linen & Flax', 'Ale & Beer'],
    };
  }

  if (selection.kind === 'water' || selection.kind === 'river') {
    const isRiv = selection.kind === 'river';
    const workers = Math.max(12, Math.round((strata.Peasants.count + strata.Merchants.count) * 0.08));
    return {
      selection,
      title: isRiv ? 'Navigable River Channel' : city.waterFeatureLabel,
      category: isRiv ? 'Freshwater & Barge Artery' : 'Harbor & Coastal Waters',
      districtName: city.waterFeatureLabel,
      summary: isRiv
        ? `Supplies fresh water, mills, and river barge commerce to ${burg.name}.`
        : `${
            city.waterKind === 'lake'
              ? 'Freshwater basin'
              : city.waterKind === 'inland_sea'
              ? 'Inland sea waters'
              : 'Coastal waters'
          } supporting fishing fleets and sea trade.`,
      hoverResidentLine: `~${workers} boatmen, fishermen & water-carriers · Harbor Lv.${city.harborLevel}`,
      metrics: [
        { label: 'Waterfolk', value: `~${workers}`, tone: 'neutral' },
        { label: 'Harbor Level', value: `Lv.${city.harborLevel}`, tone: 'neutral' },
        { label: 'Vessels Moored', value: `${city.ships?.length || 0}`, tone: 'neutral' },
      ],
      residents: {
        totalCount: workers,
        households: Math.max(2, Math.round(workers / 5)),
        primaryStratum: 'Peasants',
        stratumData: strata.Peasants,
        occupants: [
          {
            name: 'Fishermen & River Boatmen',
            occupation: 'Harbor & Ferry Labor',
            headcount: workers,
            note: isRiv ? 'Operates river barges & watermills' : 'Works coastal fisheries & quays',
          },
        ],
        notableCharacters: [],
      },
      goods: ['Dried Fish', 'Salt', 'Timber'],
    };
  }

  if (selection.kind === 'custom_pin' || selection.kind === 'pin') {
    const cp = selection.kind === 'custom_pin' ? (city.customPins || []).find((p) => p.id === selection.id) : undefined;
    const pf = selection.kind === 'pin' ? (city.pinFeatures || []).find((p) => p.id === selection.id) : undefined;
    const label = cp?.label || pf?.label;
    if (!label) return null;
    const centerPt = cp?.center || pf?.center || city.center;
    const isTavern = cp?.kind === 'tavern';
    const isShrine = cp?.kind === 'shrine';

    if (isTavern && cp) {
      const taverns = ensureBurgTaverns(burg, world);
      const tv = taverns.find((t) => t.id === cp.id || t.name === cp.label);
      if (tv) {
        const menu = buildTavernDrinkMenu(tv, burg, world);
        const rumors = tv.rumorTags.length > 0 ? tv.rumorTags : generateTavernRumors(tv, burg, world, 3);
        const count = tv.tier === 'coaching_inn' ? 22 : tv.tier === 'guild_hall' ? 18 : 14;
        const tierName =
          tv.tier === 'coaching_inn'
            ? 'Coaching Inn'
            : tv.tier === 'guild_hall'
            ? 'Guild Tavern'
            : 'Neighborhood Alehouse';
        return {
          selection,
          title: tv.name,
          category: `${tierName} · Keeper ${tv.keeperName}`,
          districtName: nearestDistrictName(city, centerPt),
          summary: rumors[0] || `Warm hearth and tapped casks serving ${tv.specialtyDrink} in ${burg.name}.`,
          hoverResidentLine: `${tv.keeperName} · ${tv.monthlyRevenue.toFixed(1)}g/mo · ${nearestDistrictName(city, centerPt)}`,
          metrics: [
            { label: 'Monthly Revenue', value: `+${tv.monthlyRevenue.toFixed(1)}g`, tone: 'good' },
            { label: 'House Specialty', value: tv.specialtyDrink, tone: 'neutral' },
            ...menu.slice(0, 4).map((m) => ({
              label: m.commodity,
              value: `${m.unitPrice.toFixed(1)}g${m.isScarce ? ' (Scarce)' : ''}`,
              tone: (m.isScarce ? 'warn' : 'good') as 'warn' | 'good',
            })),
          ],
          residents: {
            totalCount: count,
            households: 1,
            primaryStratum: 'Merchants',
            stratumData: strata.Merchants,
            occupants: [
              {
                name: tv.keeperName,
                occupation: 'Innkeeper & Cellar Master',
                headcount: count,
                note: `Pours ${tv.specialtyDrink} (${menu[0]?.unitPrice.toFixed(1) || '2.0'}g Ale)`,
              },
              ...rumors.map((r, rIdx) => ({
                name: `Taproom Rumor #${rIdx + 1}`,
                occupation: 'Hearthside Whisper',
                headcount: 1,
                note: r,
              })),
            ],
            notableCharacters: [],
          },
          goods: menu.map((m) => `${m.commodity} (${m.unitPrice.toFixed(1)}g)`),
        };
      }
    }

    const sub = cp
      ? `Custom ${cp.kind.charAt(0).toUpperCase() + cp.kind.slice(1)} Marker`
      : pf?.notes || `${pf?.category || 'World'} Landmark`;
    const count = isTavern ? 14 : isShrine ? 6 : 8;
    const pStrat: SocialStratum = isShrine ? 'Clergy' : 'Merchants';
    return {
      selection,
      title: label,
      category: sub,
      districtName: nearestDistrictName(city, centerPt),
      summary: pf?.notes || `Keyed city landmark located in ${nearestDistrictName(city, centerPt)}.`,
      hoverResidentLine: `${count} keepers & regulars · ${nearestDistrictName(city, centerPt)}`,
      metrics: [
        { label: 'Keepers & Patrons', value: `~${count}`, tone: 'neutral' },
        { label: 'District', value: nearestDistrictName(city, centerPt), tone: 'neutral' },
      ],
      residents: {
        totalCount: count,
        households: 1,
        primaryStratum: pStrat,
        stratumData: strata[pStrat],
        occupants: [
          {
            name: `${label} Keepers`,
            occupation: isTavern ? 'Innkeeper, Tapsters & Patrons' : isShrine ? 'Chaplain & Acolytes' : 'Custodians',
            headcount: count,
            note: sub,
          },
        ],
        notableCharacters: [],
      },
      goods: isTavern ? ['Ale & Beer', 'Wine', 'Cheese'] : [],
    };
  }

  return null;
}
