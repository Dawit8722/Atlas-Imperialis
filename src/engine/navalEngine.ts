import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import type {
  Burg,
  Character,
  ConstructionProject,
  Realm,
  WorldState,
} from '../types/world';
import type {
  ActiveWar,
  NavalBattleRoundReport,
  NavalFleet,
  ShipClass,
  WarBattleRecord,
} from '../types/warfare';
import type { CommodityType } from '../types/economy';
import { buildWorldIndex, type WorldTickIndex } from '../utils/worldIndex';
import { PRNG } from '../utils/proceduralNoise';
import { generateShipName } from './namingEngine';
import { recordRealmBudgetExtra } from './economyEngine';
import { getArmyPositionAtProgress } from './armyPathfinding';
import { counterUnit, worldRand } from './proceduralDepthCore';
import {
  rollOpposedBattleDice2d10,
  rollOpposedSkillCheck,
  statToDiceModifier,
  type DiceRollMode,
} from './diceEngine';

export interface ShipClassSpec {
  id: ShipClass;
  label: string;
  pluralLabel: string;
  power: number;
  goldCost: number;
  monthlyUpkeep: number;
  baseBuildMonths: number;
  crewSize: number;
  materials: Partial<Record<CommodityType, number>>;
}

export const SHIP_CLASS_SPECS: Record<ShipClass, ShipClassSpec> = {
  galley: {
    id: 'galley',
    label: 'War Galley',
    pluralLabel: 'War Galleys',
    power: 22,
    goldCost: 38,
    monthlyUpkeep: 1.4,
    baseBuildMonths: 4,
    crewSize: 65,
    materials: { Timber: 12, 'Tar & Pitch': 4, 'Rope & Cordage': 4 },
  },
  cog: {
    id: 'cog',
    label: 'Armed Cog',
    pluralLabel: 'Armed Cogs',
    power: 15,
    goldCost: 30,
    monthlyUpkeep: 1.0,
    baseBuildMonths: 5,
    crewSize: 45,
    materials: { Timber: 14, 'Tar & Pitch': 3, 'Rope & Cordage': 3 },
  },
  carrack: {
    id: 'carrack',
    label: 'Royal Carrack',
    pluralLabel: 'Royal Carracks',
    power: 45,
    goldCost: 85,
    monthlyUpkeep: 3.2,
    baseBuildMonths: 10,
    crewSize: 140,
    materials: { Timber: 26, 'Tar & Pitch': 10, 'Rope & Cordage': 8, Iron: 8 },
  },
  fireship: {
    id: 'fireship',
    label: 'Fire-Ship',
    pluralLabel: 'Fire-Ships',
    power: 16,
    goldCost: 28,
    monthlyUpkeep: 0.9,
    baseBuildMonths: 3,
    crewSize: 18,
    materials: { Timber: 8, 'Tar & Pitch': 10, 'Rope & Cordage': 3 },
  },
};

export function getMaxFireshipsForFleet(ships: Partial<Record<ShipClass, number>> | undefined): number {
  const realHulls = (ships?.galley || 0) + (ships?.cog || 0) + (ships?.carrack || 0);
  if (realHulls < 3) return 0;
  return Math.max(1, Math.floor(realHulls * 0.25)); // <= 20% of total fleet hulls
}

let _navalIdSeq = 0;
function makeNavalId(prefix: string): string {
  _navalIdSeq = (_navalIdSeq + 1) % 1000000;
  const suffix = Math.floor(counterUnit('naval_id', prefix, _navalIdSeq, 0, 's') * 1679616)
    .toString(36)
    .padStart(4, '0');
  return `${prefix}_${_navalIdSeq}_${suffix}`;
}

export function isCoastalPortBurg(b: Burg | undefined): boolean {
  if (!b) return false;
  if (b.type === 'Trade Port' || b.type === 'Fishing Port' || b.tier === 'port') return true;
  if (b.cachedExtractionProfile?.isCoastal) return true;
  const slotKeys = Object.keys(b.buildingSlots || {});
  return slotKeys.some((k) => /harbor|shipyard|dock|quay|port|seawall|tp_/i.test(k));
}

export function getBurgShipyardLevel(b: Burg | undefined): number {
  if (!b) return 0;
  let maxLvl = 0;
  for (const [k, v] of Object.entries(b.buildingSlots || {})) {
    if (/shipyard|harbor|drydock|dock|tp_harbor|tp_shipyard/i.test(k) && v && !v.dilapidated) {
      maxLvl = Math.max(maxLvl, v.level || 0);
    }
  }
  for (const bld of b.buildings || []) {
    if (/shipyard|drydock|grand_harbor/i.test(bld)) {
      maxLvl = Math.max(maxLvl, 2);
    } else if (/harbor|port|dock/i.test(bld)) {
      maxLvl = Math.max(maxLvl, 1);
    }
  }
  return maxLvl;
}

export function countTotalShips(ships: Record<ShipClass, number>): number {
  return Math.max(
    0,
    (ships.galley || 0) + (ships.cog || 0) + (ships.carrack || 0) + (ships.fireship || 0)
  );
}

export function formatFleetComposition(ships: Record<ShipClass, number>): string {
  const parts: string[] = [];
  if (ships.carrack > 0) parts.push(`${ships.carrack} carrack${ships.carrack === 1 ? '' : 's'}`);
  if (ships.galley > 0) parts.push(`${ships.galley} galle${ships.galley === 1 ? 'y' : 'ys'}`);
  if (ships.cog > 0) parts.push(`${ships.cog} cog${ships.cog === 1 ? '' : 's'}`);
  if (ships.fireship > 0) parts.push(`${ships.fireship} fire-ship${ships.fireship === 1 ? '' : 's'}`);
  return parts.length > 0 ? parts.join(', ') : 'no ships';
}

export function calculateFleetStrength(fleet: NavalFleet): number {
  const s = fleet.ships;
  const raw =
    (s.carrack || 0) * SHIP_CLASS_SPECS.carrack.power +
    (s.galley || 0) * SHIP_CLASS_SPECS.galley.power +
    (s.cog || 0) * SHIP_CLASS_SPECS.cog.power +
    (s.fireship || 0) * SHIP_CLASS_SPECS.fireship.power;
  const hullFactor = 0.45 + 0.55 * (Math.max(10, fleet.hullIntegrity || 100) / 100);
  const moraleFactor = 0.6 + 0.4 * (Math.max(10, fleet.morale || 100) / 100);
  return Math.round(raw * hullFactor * moraleFactor);
}

export function calculateFleetUpkeep(fleet: NavalFleet, homeBurg?: Burg): number {
  const s = fleet.ships;
  const raw =
    (s.carrack || 0) * SHIP_CLASS_SPECS.carrack.monthlyUpkeep +
    (s.galley || 0) * SHIP_CLASS_SPECS.galley.monthlyUpkeep +
    (s.cog || 0) * SHIP_CLASS_SPECS.cog.monthlyUpkeep +
    (s.fireship || 0) * SHIP_CLASS_SPECS.fireship.monthlyUpkeep;
  const isDocked = fleet.status === 'docked' || fleet.status === 'repairing';
  const shipyardDiscount = getBurgShipyardLevel(homeBurg) >= 2 ? 0.8 : 1.0;
  return Math.round(raw * (isDocked ? 0.55 : 1.0) * shipyardDiscount * 10) / 10;
}

export function pickRealmAdmiral(realm: Realm, idx: WorldTickIndex): Character | undefined {
  const chars = idx.livingByRealm.get(realm.id) || [];
  const candidates = chars
    .filter(
      (c) =>
        c.isAlive !== false &&
        !c.isImprisoned &&
        !c.isMonk &&
        c.age >= 18 &&
        c.role !== 'Monarch' &&
        c.role !== 'Consort'
    )
    .sort(
      (a, b) =>
        (b.baseMartial || 8) +
        (b.baseStewardship || 8) * 0.6 -
        ((a.baseMartial || 8) + (a.baseStewardship || 8) * 0.6)
    );
  return candidates[0];
}

function getCultureNavalBonus(world: WorldState, realm: Realm | undefined): number {
  if (!realm) return 0;
  const cult = (world.cultures || []).find(
    (c) => c.id === realm.cultureId || c.name === realm.culture
  );
  if (!cult) return 0;
  const text = `${cult.ethos || ''} ${cult.heritage || ''} ${cult.martialTradition || ''} ${(cult.customs || []).join(' ')}`;
  let bonus = 0;
  if (/maritime|seafar|naval|sailor|coastal|island|pirat|corsair|shipwright|viking|skaldic/i.test(text)) {
    bonus += 2;
  }
  return bonus;
}

export function ensureStartingNavies(world: WorldState): void {
  if (!world.realms || !world.burgs) return;
  if (!world.fleets) world.fleets = [];
  if (world.fleets.length > 0) return;

  const idx = buildWorldIndex(world);
  const prng = new PRNG(`navies_${world.settings?.seed || 'w'}`);

  for (const realm of world.realms) {
    const realmBurgs = (idx.burgsByRealm.get(realm.id) || []).filter(isCoastalPortBurg);
    if (realmBurgs.length === 0) continue;

    realmBurgs.sort(
      (a, b) =>
        getBurgShipyardLevel(b) * 10000 +
        (b.population || 0) -
        (getBurgShipyardLevel(a) * 10000 + (a.population || 0))
    );
    const homePort = realmBurgs[0];
    const portCount = realmBurgs.length;
    const isMajorMaritime =
      portCount >= 3 ||
      (realm.countyIds?.length || 0) >= 8 ||
      /\b(Empire|Kingdom|Tsardom|Sultanate|Caliphate|Grand Principality)\b/i.test(realm.name || '');
    const ships: Record<ShipClass, number> = {
      galley: Math.min(8, Math.max(2, portCount + (isMajorMaritime ? 2 : 0))),
      cog: Math.min(6, Math.max(1, Math.ceil(portCount * 0.7))),
      carrack: isMajorMaritime ? Math.min(4, Math.max(1, Math.floor(portCount / 2))) : 0,
      fireship: isMajorMaritime ? 1 : 0,
    };
    const admiral = pickRealmAdmiral(realm, idx);
    const flagshipName = generateShipName(realm.culture || 'valorian', 'warship', `${realm.id}_${prng.next()}`);
    const fleetName = isMajorMaritime
      ? `Royal Squadron of ${homePort.name} (${flagshipName})`
      : `${homePort.name} Coast Guard`;

    const fleet: NavalFleet = {
      id: makeNavalId('fleet'),
      name: fleetName,
      realmId: realm.id,
      commanderId: admiral?.id,
      commanderName: admiral?.name || `${realm.name} Captain`,
      homeBurgId: homePort.id,
      x: homePort.x,
      y: homePort.y,
      ships,
      totalShips: countTotalShips(ships),
      morale: 92,
      hullIntegrity: 96,
      status: 'docked',
      monthlyUpkeep: 0,
      battlesWon: 0,
      shipsSunk: 0,
      createdYear: world.currentYear || 1042,
    };
    fleet.monthlyUpkeep = calculateFleetUpkeep(fleet, homePort);
    world.fleets.push(fleet);
  }
}

export function estimateShipBuildMonths(shipClass: ShipClass, count: number, burg: Burg): number {
  const spec = SHIP_CLASS_SPECS[shipClass];
  const shipyardLvl = getBurgShipyardLevel(burg);
  const shipyardSpeedMult = Math.max(0.65, 1 - shipyardLvl * 0.1);
  // Multiple hulls share slips partially, adding ~35% time per additional hull
  const batchMult = 1 + Math.max(0, count - 1) * 0.35;
  const devPenalty = (burg.devastation || 0) >= 25 ? 1.25 : 1.0;
  return Math.max(2, Math.round(spec.baseBuildMonths * batchMult * shipyardSpeedMult * devPenalty));
}

export function commissionShipsAtPort(
  world: WorldState,
  realmId: string,
  burgId: string,
  shipClass: ShipClass,
  count: number = 1
): { success: boolean; message: string; project?: ConstructionProject; goldSpent?: number } {
  const realm = (world.realms || []).find((r) => r.id === realmId);
  const burg = (world.burgs || []).find((b) => b.id === burgId && b.stateId === realmId);
  if (!realm || !burg) return { success: false, message: 'Coastal port not found for realm.' };
  if (!isCoastalPortBurg(burg)) {
    return { success: false, message: `${burg.name} lacks coastal harbor access to lay down keels.` };
  }
  const safeCount = Math.max(1, Math.min(4, Math.round(count)));
  const spec = SHIP_CLASS_SPECS[shipClass];
  if (shipClass === 'fireship') {
    const realmFleet = (world.fleets || []).find((f) => f.realmId === realmId);
    const currentFireships = realmFleet?.ships.fireship || 0;
    const queuedFireships = (world.burgs || [])
      .filter((b) => b.stateId === realmId)
      .reduce(
        (sum, b) =>
          sum +
          (b.constructionQueue || [])
            .filter((p) => p.kind === 'ship' && p.shipClass === 'fireship')
            .reduce((s, p) => s + (p.shipCount || 1), 0),
        0
      );
    const maxFireships = getMaxFireshipsForFleet(realmFleet?.ships);
    if (currentFireships + queuedFireships + safeCount > maxFireships) {
      return {
        success: false,
        message: `Fire-Ship quota reached (max ${maxFireships} expendable hulls, ≤20% of fleet; requires at least 3 warships per Fire-Ship).`,
      };
    }
  }
  const market = world.economy?.burgMarkets?.[burg.id];
  let importSurcharge = 0;
  const toConsume: Array<{ key: CommodityType; amt: number }> = [];

  for (const [k, reqAmt] of Object.entries(spec.materials)) {
    const key = k as CommodityType;
    const needed = (reqAmt || 0) * safeCount;
    if (needed <= 0) continue;
    const cm = market?.markets?.[key];
    const avail = cm ? Math.max(0, cm.stockpile || 0) : 0;
    const usedLocal = Math.min(avail, needed);
    const missing = needed - usedLocal;
    if (usedLocal > 0) toConsume.push({ key, amt: usedLocal });
    if (missing > 0) {
      importSurcharge += Math.round(missing * (cm?.currentPrice || 12) * 0.45 * 1.4);
    }
  }

  const totalGoldCost = Math.round(spec.goldCost * safeCount + importSurcharge);
  const crownGold = Math.max(0, realm.treasury || 0);
  if (crownGold < totalGoldCost) {
    return {
      success: false,
      message: `Insufficient treasury for ${safeCount} ${safeCount === 1 ? spec.label : spec.pluralLabel}: requires ${totalGoldCost}g (${Math.round(crownGold)}g available).`,
    };
  }

  realm.treasury = Math.round((crownGold - totalGoldCost) * 10) / 10;
  recordRealmBudgetExtra(realm, world, 'fleetCharter', totalGoldCost);
  if (market) {
    for (const item of toConsume) {
      const cm = market.markets[item.key];
      if (cm) cm.stockpile = Math.max(0, Math.round((cm.stockpile - item.amt) * 10) / 10);
    }
  }

  const totalMonths = estimateShipBuildMonths(shipClass, safeCount, burg);
  const curYear = world.currentYear || 1042;
  const curMonth = ((Math.max(1, world.month || 1) - 1) % 12) + 1;
  const project: ConstructionProject = {
    id: makeNavalId('shipproj'),
    burgId: burg.id,
    kind: 'ship',
    name: `${safeCount} ${safeCount === 1 ? spec.label : spec.pluralLabel}`,
    category: 'maritime',
    shipClass,
    shipCount: safeCount,
    totalMonths,
    monthsRemaining: totalMonths,
    progressPct: 0,
    startedYear: curYear,
    startedMonth: curMonth,
    estimatedEndYear: curYear + Math.floor((curMonth - 1 + Math.ceil(totalMonths)) / 12),
    totalGoldCost,
    fundedByRealmId: realm.id,
  };
  if (!burg.constructionQueue) burg.constructionQueue = [];
  burg.constructionQueue.push(project);

  // Recirculate 58% as shipyard carpenter, smith, and rope-maker wages
  const wageRecirc = Math.round(totalGoldCost * 0.58 * 10) / 10;
  burg.treasury = Math.round(((burg.treasury || 0) + wageRecirc) * 10) / 10;
  if (market) market.treasury = burg.treasury;

  return {
    success: true,
    goldSpent: totalGoldCost,
    project,
    message: `Laid keel for ${project.name} at ${burg.name} (${totalGoldCost}g, est. ${totalMonths} months, ready ca. ${project.estimatedEndYear} AC).`,
  };
}

export function addShipsToRealmPort(
  world: WorldState,
  realmId: string,
  burg: Burg,
  shipClass: ShipClass,
  count: number
): NavalFleet {
  if (!world.fleets) world.fleets = [];
  let fleet = world.fleets.find(
    (f) => f.realmId === realmId && f.homeBurgId === burg.id
  ) || world.fleets.find((f) => f.realmId === realmId);

  if (!fleet) {
    const realm = (world.realms || []).find((r) => r.id === realmId);
    const idx = buildWorldIndex(world);
    const admiral = realm ? pickRealmAdmiral(realm, idx) : undefined;
    const shipName = generateShipName(
      realm?.culture || 'valorian',
      'warship',
      `${world.settings?.seed ?? 'w'}_${burg.id}_${world.currentYear ?? 1042}_${world.month ?? 1}_${world.fleets.length}`
    );
    fleet = {
      id: makeNavalId('fleet'),
      name: `${burg.name} Squadron (${shipName})`,
      realmId,
      commanderId: admiral?.id,
      commanderName: admiral?.name || `${realm?.name || 'Royal'} Captain`,
      homeBurgId: burg.id,
      x: burg.x,
      y: burg.y,
      ships: { galley: 0, cog: 0, carrack: 0, fireship: 0 },
      totalShips: 0,
      morale: 90,
      hullIntegrity: 100,
      status: 'docked',
      monthlyUpkeep: 0,
      battlesWon: 0,
      shipsSunk: 0,
      createdYear: world.currentYear || 1042,
    };
    world.fleets.push(fleet);
  }

  fleet.ships[shipClass] = (fleet.ships[shipClass] || 0) + count;
  fleet.totalShips = countTotalShips(fleet.ships);
  fleet.hullIntegrity = Math.min(100, Math.round((fleet.hullIntegrity + 8) * 10) / 10);
  fleet.monthlyUpkeep = calculateFleetUpkeep(fleet, burg);
  return fleet;
}

export function getFriendlyNavalEscortBonus(
  world: WorldState,
  realmId: string | undefined,
  x: number,
  y: number
): { bonusMult: number; escortFleet?: NavalFleet } {
  if (!realmId || !world.fleets || world.fleets.length === 0) return { bonusMult: 1.0 };
  const nearby = world.fleets.find(
    (f) => f.realmId === realmId && f.totalShips > 0 && Math.hypot(f.x - x, f.y - y) <= 130
  );
  if (!nearby) return { bonusMult: 1.0 };
  const str = calculateFleetStrength(nearby);
  return {
    bonusMult: Math.min(1.42, 1.08 + str / 900),
    escortFleet: nearby,
  };
}

function applyShipLosses(
  ships: Record<ShipClass, number>,
  lossFraction: number,
  preferFireshipsBurned: boolean
): number {
  const startTotal = countTotalShips(ships);
  if (startTotal <= 0) return 0;
  let lost = 0;

  if (preferFireshipsBurned && ships.fireship > 0) {
    // Fire-ships are single-use expendable assault hulls: all deployed fire-ships burn on commitment.
    const burned = ships.fireship;
    ships.fireship = 0;
    lost += burned;
  }

  const targetTotalLoss = Math.min(
    Math.max(1, startTotal - 1),
    Math.max(lost, Math.round(startTotal * lossFraction))
  );
  const order: ShipClass[] = ['cog', 'galley', 'fireship', 'carrack'];
  let safety = 0;
  while (lost < targetTotalLoss && safety++ < 40) {
    let removedOne = false;
    for (const sc of order) {
      if (lost >= targetTotalLoss) break;
      if ((ships[sc] || 0) > 0 && countTotalShips(ships) > 1) {
        ships[sc] -= 1;
        lost += 1;
        removedOne = true;
      }
    }
    if (!removedOne) break;
  }
  return lost;
}

export function resolveTacticalNavalBattle(params: {
  world: WorldState;
  attacker: NavalFleet;
  defender: NavalFleet;
  atkCmd?: Character;
  defCmd?: Character;
  seaLocationName: string;
  war?: ActiveWar;
}): {
  attackerWon: boolean;
  attackerCasualties: number;
  defenderCasualties: number;
  shipsLostAttacker: number;
  shipsLostDefender: number;
  tacticalSummary: string;
  navalReport: NavalBattleRoundReport;
  battleRecord: WarBattleRecord;
} {
  const { world, attacker, defender, atkCmd, defCmd, seaLocationName, war } = params;
  const atkRealm = (world.realms || []).find((r) => r.id === attacker.realmId);
  const defRealm = (world.realms || []).find((r) => r.id === defender.realmId);
  const atkHome = (world.burgs || []).find((b) => b.id === attacker.homeBurgId);
  const defHome = (world.burgs || []).find((b) => b.id === defender.homeBurgId);

  const atkComp = formatFleetComposition(attacker.ships);
  const defComp = formatFleetComposition(defender.ships);

  const weatherLabel = world.activeWeather?.title || world.activeWeather?.type || 'Clear & Fair';
  const isStorm = Boolean(
    world.activeWeather?.frozenSeaLanes || /Gale|Tempest|Storm|Blizzard|Squall/i.test(weatherLabel)
  );
  const isCalm = /Calm|Clear|Fair|Mist|Fog/i.test(weatherLabel);
  const isFog = /Fog|Mist/i.test(weatherLabel);

  const atkCultBonus = getCultureNavalBonus(world, atkRealm);
  const defCultBonus = getCultureNavalBonus(world, defRealm);
  const atkSeamanshipMod =
    statToDiceModifier(atkCmd?.baseMartial ?? 10) +
    Math.round(statToDiceModifier(atkCmd?.baseStewardship ?? 9) * 0.5) +
    atkCultBonus;
  const defSeamanshipMod =
    statToDiceModifier(defCmd?.baseMartial ?? 10) +
    Math.round(statToDiceModifier(defCmd?.baseStewardship ?? 9) * 0.5) +
    defCultBonus;
  const windRoll = rollOpposedSkillCheck({
    actorStatName: 'Seamanship',
    actorMod: atkSeamanshipMod,
    opponentStatName: 'Seamanship',
    opponentMod: defSeamanshipMod,
  });
  const windAdvantage: 'attacker' | 'defender' | 'none' =
    windRoll.margin >= 2 ? 'attacker' : windRoll.margin <= -2 ? 'defender' : 'none';

  // Phase 1: Opening Broadside & Wind Gauge
  const atkBroadside =
    (attacker.ships.carrack || 0) * 52 +
    (attacker.ships.galley || 0) * 14 +
    (attacker.ships.cog || 0) * 8 +
    (windAdvantage === 'attacker' ? 45 : 0) +
    (isStorm ? (attacker.ships.carrack || 0) * 14 : 0) +
    getCultureNavalBonus(world, atkRealm) * 12;
  const defBroadside =
    (defender.ships.carrack || 0) * 52 +
    (defender.ships.galley || 0) * 14 +
    (defender.ships.cog || 0) * 8 +
    (windAdvantage === 'defender' ? 45 : 0) +
    (isStorm ? (defender.ships.carrack || 0) * 14 : 0) +
    getCultureNavalBonus(world, defRealm) * 12;

  const windNote =
    windAdvantage === 'attacker'
      ? `${attacker.name} claimed the weather gauge`
      : windAdvantage === 'defender'
      ? `${defender.name} held the weather gauge`
      : 'Both squadrons beat into shifting crosswinds';
  const openingVolleySummary = `${windNote} amid ${weatherLabel}; broadside ordnance and stone-casters traded thunderous opening volleys (${atkBroadside >= defBroadside ? attacker.commanderName || 'attacker' : defender.commanderName || 'defender'} seized early range advantage).`;

  // Phase 2: Oar-Ram, Fire-Ships & Boarding Melee
  const atkSkill = (atkCmd?.baseMartial || 10) * 1.6 + (atkCmd?.baseStewardship || 9) * 0.9;
  const defSkill = (defCmd?.baseMartial || 10) * 1.6 + (defCmd?.baseStewardship || 9) * 0.9;
  const atkFireBonus =
    (attacker.ships.fireship || 0) *
    (defender.ships.carrack > 0 ? 54 : 32) *
    (isFog ? 1.35 : 1.0);
  const defFireBonus =
    (defender.ships.fireship || 0) *
    (attacker.ships.carrack > 0 ? 54 : 32) *
    (isFog ? 1.35 : 1.0);
  const fireshipImpact =
    atkFireBonus > 0 || defFireBonus > 0
      ? atkFireBonus >= defFireBonus
        ? `Burning fire-ships from ${attacker.name} drifted into ${defender.name}'s line, forcing heavy hulls to cut anchor cables and break formation.`
        : `Blazing fire-ships launched by ${defender.name} scattered ${attacker.name}'s heavy vessels before grapnels could lock.`
      : undefined;

  const atkMelee =
    (attacker.ships.galley || 0) * (isCalm ? 34 : 20) +
    (attacker.ships.carrack || 0) * 28 +
    (attacker.ships.cog || 0) * 16 +
    atkSkill * 3.5 +
    atkFireBonus;
  const defMelee =
    (defender.ships.galley || 0) * (isCalm ? 34 : 20) +
    (defender.ships.carrack || 0) * 28 +
    (defender.ships.cog || 0) * 16 +
    defSkill * 3.5 +
    defFireBonus;

  const boardingActionSummary = fireshipImpact
    ? `${fireshipImpact} Oared galleys then surged forward with bronze rams and grappling hooks as marines fought deck-to-deck.`
    : `As sails fouled in the smoke, ${isCalm ? 'swift war galleys rowed inside the arc of broadsides to ram oars and board' : 'heavy decks locked beneath grappling irons in brutal hand-to-hand melee'}.`;

  // Phase 3: Decisive Turn via Opposed 2d10 Fate Dice
  const atkShipyardSup = getBurgShipyardLevel(atkHome) >= 2 ? 1.08 : 1.0;
  const defShipyardSup = getBurgShipyardLevel(defHome) >= 2 ? 1.08 : 1.0;
  const atkRawPower =
    (calculateFleetStrength(attacker) * 0.55 + atkBroadside * 0.35 + atkMelee * 0.55) * atkShipyardSup;
  const defRawPower =
    (calculateFleetStrength(defender) * 0.55 + defBroadside * 0.35 + defMelee * 0.55) * defShipyardSup;
  const powerRatioBonus = Math.max(
    -6,
    Math.min(6, Math.round(Math.log2(Math.max(0.25, atkRawPower) / Math.max(0.25, defRawPower)) * 4))
  );
  const atkDiceMod = atkSeamanshipMod + (windAdvantage === 'attacker' ? 2 : 0) + (powerRatioBonus > 0 ? powerRatioBonus : 0);
  const defDiceMod = defSeamanshipMod + (windAdvantage === 'defender' ? 2 : 0) + (powerRatioBonus < 0 ? -powerRatioBonus : 0);
  const atkMode: DiceRollMode =
    windAdvantage === 'attacker' || (isFog && atkFireBonus > defFireBonus) ? 'advantage' : 'normal';
  const defMode: DiceRollMode =
    windAdvantage === 'defender' || (isFog && defFireBonus > atkFireBonus) ? 'advantage' : 'normal';
  const navalClash = rollOpposedBattleDice2d10(atkDiceMod, defDiceMod, undefined, { attMode: atkMode, defMode });
  const attackerWon =
    navalClash.margin > 0 || (navalClash.margin === 0 && atkRawPower >= defRawPower);

  const winner = attackerWon ? attacker : defender;
  const loser = attackerWon ? defender : attacker;
  const tempestMult = isStorm ? 1.25 : 1.0;
  const critLossBump =
    navalClash.tier === 'critical_triumph' || navalClash.tier === 'critical_blunder' ? 1.18 : 1.0;

  const atkLossFrac = Math.min(0.68, (attackerWon ? 0.14 : 0.38 * critLossBump) * tempestMult);
  const defLossFrac = Math.min(0.68, (attackerWon ? 0.38 * critLossBump : 0.14) * tempestMult);

  const shipsLostAttacker = applyShipLosses(attacker.ships, atkLossFrac, attacker.ships.fireship > 0);
  const shipsLostDefender = applyShipLosses(defender.ships, defLossFrac, defender.ships.fireship > 0);
  attacker.totalShips = countTotalShips(attacker.ships);
  defender.totalShips = countTotalShips(defender.ships);

  const attackerCasualties = Math.max(
    18,
    Math.round(shipsLostAttacker * 62 + (attackerWon ? 28 : 95) * tempestMult)
  );
  const defenderCasualties = Math.max(
    18,
    Math.round(shipsLostDefender * 62 + (attackerWon ? 95 : 28) * tempestMult)
  );

  winner.morale = Math.min(100, Math.round(winner.morale + 10));
  winner.hullIntegrity = Math.max(30, Math.round(winner.hullIntegrity - (isStorm ? 16 : 9)));
  winner.battlesWon += 1;
  winner.shipsSunk += attackerWon ? shipsLostDefender : shipsLostAttacker;

  loser.morale = Math.max(15, Math.round(loser.morale - 24));
  loser.hullIntegrity = Math.max(15, Math.round(loser.hullIntegrity - (isStorm ? 28 : 20)));
  loser.shipsSunk += attackerWon ? shipsLostAttacker : shipsLostDefender;
  loser.status = 'repairing';
  loser.targetBurgId = loser.homeBurgId;
  const loserHome = (world.burgs || []).find((b) => b.id === loser.homeBurgId);
  if (loserHome) {
    loser.targetX = loserHome.x;
    loser.targetY = loserHome.y;
  }

  let flagshipEvent: string | undefined;
  const totalLost = shipsLostAttacker + shipsLostDefender;
  const flagshipEventCheck = rollOpposedSkillCheck({
    actorStatName: 'Hull Strain',
    actorMod: totalLost * 2 + (isStorm ? 2 : 0),
    opponentStatName: 'Damage Control',
    opponentMod: Math.round((loser.hullIntegrity || 50) / 15),
  });
  if (totalLost >= 4 || flagshipEventCheck.actorWon) {
    const loserLeader = attackerWon ? defCmd?.name || defender.commanderName : atkCmd?.name || attacker.commanderName;
    flagshipEvent = `The ${loser.name} flagship took heavy water during the retreat, forcing ${loserLeader || 'her captain'} to shift colors aboard a tender.`;
  }

  const decisiveTurnSummary = `${winner.name} broke the enemy line in ${seaLocationName}, sending ${attackerWon ? shipsLostDefender : shipsLostAttacker} enemy hull${(attackerWon ? shipsLostDefender : shipsLostAttacker) === 1 ? '' : 's'} beneath the waves while ${loser.name} limped homeward for drydock repair.${flagshipEvent ? ` ${flagshipEvent}` : ''}`;

  const tacticalSummary = `${winner.commanderName || winner.name} won mastery over ${seaLocationName} (${navalClash.tierLabel}), defeating ${loser.commanderName || loser.name} (${attackerCasualties} vs ${defenderCasualties} sailors lost; ${shipsLostAttacker} vs ${shipsLostDefender} ships sunk).`;

  const navalReport: NavalBattleRoundReport = {
    windAdvantage,
    weatherCondition: weatherLabel,
    openingVolleySummary,
    boardingActionSummary,
    decisiveTurnSummary,
    shipsLostAttacker,
    shipsLostDefender,
    fireshipImpact,
    flagshipEvent,
    attackerComposition: atkComp,
    defenderComposition: defComp,
  };

  const battleRecord: WarBattleRecord = {
    id: makeNavalId('bat_naval'),
    year: world.currentYear || 1042,
    holdingName: seaLocationName,
    x: (attacker.x + defender.x) / 2,
    y: (attacker.y + defender.y) / 2,
    terrain: 'High Seas',
    weatherCondition: weatherLabel,
    attackerCommanderId: atkCmd?.id,
    attackerCommanderName: atkCmd?.name || attacker.commanderName || 'Admiral',
    defenderCommanderId: defCmd?.id,
    defenderCommanderName: defCmd?.name || defender.commanderName || 'Admiral',
    attackerWon,
    attackerTactic: 'Standard Line',
    defenderTactic: 'Standard Line',
    attackerCasualties,
    defenderCasualties,
    tacticalSummary,
    tacticalNarrative: `${openingVolleySummary} ${boardingActionSummary} ${decisiveTurnSummary}`,
    turningPoint: decisiveTurnSummary,
    navalReport,
    isNavalBattle: true,
  };

  if (war) {
    war.battlesFought += 1;
    war.battleWarScore = Math.max(
      -65,
      Math.min(65, (war.battleWarScore ?? 0) + (attackerWon ? 16 : -16))
    );
    war.battleLog = [battleRecord, ...(war.battleLog || [])].slice(0, 120);
  }

  return {
    attackerWon,
    attackerCasualties,
    defenderCasualties,
    shipsLostAttacker,
    shipsLostDefender,
    tacticalSummary,
    navalReport,
    battleRecord,
  };
}

export function stepNavalOperations(
  world: WorldState,
  monthsDelta: number = 1,
  sharedIdx?: WorldTickIndex
): void {
  ensureStartingNavies(world);
  if (!world.fleets || world.fleets.length === 0) return;
  const idx = sharedIdx || buildWorldIndex(world);
  const stepM = Math.max(1, Math.min(12, monthsDelta));
  const activeWars = world.activeWars || [];
  const fleetSpeed = 42 * stepM;

  const seaLevel = world.settings?.seaLevel ?? 0.28;
  const cells = world.cells || [];

  // Fast coarse water lookup to prevent fleets from sailing straight across continents
  const isWaterPoint = (px: number, py: number): boolean => {
    if (cells.length === 0) return true;
    let bestD = Infinity;
    let bestEl = seaLevel;
    // Stride-sample for speed on large maps while remaining accurate near coastlines
    const stride = cells.length > 1800 ? 3 : 1;
    for (let k = 0; k < cells.length; k += stride) {
      const c = cells[k];
      const dx = c.x - px;
      const dy = c.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) {
        bestD = d2;
        bestEl = c.elevation ?? seaLevel;
        if (d2 < 225) break;
      }
    }
    return bestEl < seaLevel + 0.03;
  };

  const stepFleetTowardTarget = (fleet: NavalFleet, tx: number, ty: number, speed: number): void => {
    const dist = Math.hypot(tx - fleet.x, ty - fleet.y);
    if (dist <= 1) return;
    const move = Math.min(dist, speed);
    const baseAngle = Math.atan2(ty - fleet.y, tx - fleet.x);
    if (cells.length === 0) {
      fleet.x += Math.cos(baseAngle) * move;
      fleet.y += Math.sin(baseAngle) * move;
      return;
    }
    // Prefer heading angles that keep the hull over sea or coastal water
    const offsets = [0, 0.35, -0.35, 0.72, -0.72, 1.15, -1.15, 1.57, -1.57];
    for (const off of offsets) {
      const nx = fleet.x + Math.cos(baseAngle + off) * move;
      const ny = fleet.y + Math.sin(baseAngle + off) * move;
      if (isWaterPoint(nx, ny) || Math.hypot(tx - nx, ty - ny) < 38) {
        fleet.x = nx;
        fleet.y = ny;
        return;
      }
    }
    // Fallback slight drift toward target if boxed inside a tight bay
    fleet.x += Math.cos(baseAngle) * (move * 0.45);
    fleet.y += Math.sin(baseAngle) * (move * 0.45);
  };

  // 1. Upkeep, repair, admiral continuity, annexation cleanup & war mission assignment
  for (let fi = world.fleets.length - 1; fi >= 0; fi--) {
    const fleet = world.fleets[fi];
    if (fleet.totalShips <= 0) {
      world.fleets.splice(fi, 1);
      continue;
    }
    let realm = idx.realmById.get(fleet.realmId);
    const homeBurg = idx.burgById.get(fleet.homeBurgId);
    if (!realm) {
      // Transfer orphaned fleet to the annexing realm holding its home port, or disband
      const annexRealm = homeBurg?.stateId ? idx.realmById.get(homeBurg.stateId) : undefined;
      if (annexRealm) {
        fleet.realmId = annexRealm.id;
        realm = annexRealm;
      } else {
        world.fleets.splice(fi, 1);
        continue;
      }
    }

    // Replace deceased/imprisoned admiral
    const curAdm = fleet.commanderId ? idx.charById.get(fleet.commanderId) : undefined;
    if (!curAdm || curAdm.isAlive === false || curAdm.isImprisoned) {
      const nextAdm = pickRealmAdmiral(realm, idx);
      fleet.commanderId = nextAdm?.id;
      fleet.commanderName = nextAdm?.name || `${realm.name} Captain`;
    }

    // Pay fleet upkeep
    fleet.monthlyUpkeep = calculateFleetUpkeep(fleet, homeBurg);
    const upkeepCost = Math.round(fleet.monthlyUpkeep * stepM * 10) / 10;
    if ((realm.treasury || 0) >= upkeepCost) {
      realm.treasury = Math.round(((realm.treasury || 0) - upkeepCost) * 10) / 10;
      recordRealmBudgetExtra(realm, world, 'fleetCharter', upkeepCost);
    } else {
      fleet.morale = Math.max(25, fleet.morale - 6 * stepM);
    }

    // Find an active war involving this realm
    const war = activeWars.find(
      (wr) =>
        wr.attackerRealmId === realm.id ||
        wr.defenderRealmId === realm.id ||
        (wr.attackerAlliedRealmIds || []).includes(realm.id) ||
        (wr.defenderAlliedRealmIds || []).includes(realm.id)
    );

    // AI Shipyard commissioning during both peace (up to 6) and war (up to 12)
    const desiredShipCap = war ? 12 : 6;
    const shipBudgetFloor = war ? 170 : 220;
    const shipBuildChance = (war ? 0.085 : 0.04) * stepM;
    if (
      homeBurg &&
      (homeBurg.constructionQueue?.filter((p) => p.kind === 'ship').length || 0) === 0 &&
      fleet.totalShips < desiredShipCap &&
      (realm.treasury || 0) > shipBudgetFloor &&
      worldRand(world, 'naval_ai', fleet.id, 'ship_build') < shipBuildChance
    ) {
      const maxAiFireships = getMaxFireshipsForFleet(fleet.ships);
      const desiredClass: ShipClass =
        getBurgShipyardLevel(homeBurg) >= 2 && fleet.ships.carrack < (war ? 4 : 2)
          ? 'carrack'
          : fleet.ships.fireship < Math.min(maxAiFireships, war ? 2 : 1)
          ? 'fireship'
          : fleet.ships.galley < (war ? 6 : 4)
          ? 'galley'
          : 'cog';
      commissionShipsAtPort(world, realm.id, homeBurg.id, desiredClass, 1);
    }

    if (!war || fleet.status === 'repairing') {
      if (homeBurg) {
        const distHome = Math.hypot(homeBurg.x - fleet.x, homeBurg.y - fleet.y);
        if (distHome > 18) {
          stepFleetTowardTarget(fleet, homeBurg.x, homeBurg.y, fleetSpeed);
        } else {
          fleet.x = homeBurg.x;
          fleet.y = homeBurg.y;
          const repairRate = (getBurgShipyardLevel(homeBurg) >= 2 ? 14 : 8) * stepM;
          fleet.hullIntegrity = Math.min(100, Math.round(fleet.hullIntegrity + repairRate));
          fleet.morale = Math.min(100, Math.round(fleet.morale + 8 * stepM));
          fleet.status = fleet.hullIntegrity >= 85 ? 'docked' : 'repairing';
          fleet.warId = undefined;
          fleet.targetBurgId = undefined;
        }
      }
      // Peacetime corsair raiding vs anti-piracy coastal patrol
      if (!war && homeBurg && fleet.hullIntegrity >= 75 && worldRand(world, 'naval_ai', fleet.id, 'corsair_raid') < 0.025 * stepM) {
        const isCorsairCulture = getCultureNavalBonus(world, realm) > 0;
        if (isCorsairCulture) {
          const rivalId = realm.enemyRealmIds?.[0];
          const rivalBurg = rivalId
            ? (world.burgs || []).find((b) => b.stateId === rivalId && isCoastalPortBurg(b))
            : undefined;
          const rivalGuarded = rivalId
            ? world.fleets.some(
                (rf) => rf.realmId === rivalId && rf.totalShips > 0 && rf.status === 'patrolling'
              )
            : false;
          if (rivalBurg && !rivalGuarded && worldRand(world, 'naval_ai', fleet.id, `raid:${rivalBurg.id}`) < 0.55) {
            const loot = Math.min(45, Math.max(12, Math.round((rivalBurg.treasury || 30) * 0.12)));
            rivalBurg.treasury = Math.max(0, Math.round(((rivalBurg.treasury || 0) - loot) * 10) / 10);
            realm.treasury = Math.round(((realm.treasury || 0) + loot) * 10) / 10;
            recordRealmBudgetExtra(realm, world, 'plunderAndIndemnityIncome', loot);
            if (!world.history) world.history = [];
            pushHistoricalEvent(world, {
              id: makeNavalId('hist_corsair_raid'),
              year: world.currentYear || 1042,
              title: `Corsair Raid off ${rivalBurg.name}`,
              category: 'Diplomacy',
              description: `Raiders from ${fleet.name} harried unguarded merchant shipping off ${rivalBurg.name}, carrying off ${loot}g in cargoes.`,
              primaryActorId: fleet.commanderId,
              realmId: realm.id,
            });
          }
        }
      }
      continue;
    }

    // Active war: blockade enemy coastal port or patrol enemy fleet
    fleet.warId = war.id;
    const isAtkSide =
      war.attackerRealmId === realm.id || (war.attackerAlliedRealmIds || []).includes(realm.id);
    const enemyRealmIds = new Set<string>(
      isAtkSide
        ? [war.defenderRealmId, ...(war.defenderAlliedRealmIds || [])]
        : [war.attackerRealmId, ...(war.attackerAlliedRealmIds || [])]
    );
    const enemyPorts = (world.burgs || []).filter(
      (b) => enemyRealmIds.has(b.stateId) && isCoastalPortBurg(b)
    );
    if (enemyPorts.length > 0) {
      let targetPort = fleet.targetBurgId ? idx.burgById.get(fleet.targetBurgId) : undefined;
      if (!targetPort || !enemyRealmIds.has(targetPort.stateId)) {
        enemyPorts.sort(
          (a, b) => Math.hypot(a.x - fleet.x, a.y - fleet.y) - Math.hypot(b.x - fleet.x, b.y - fleet.y)
        );
        targetPort = enemyPorts[0];
        fleet.targetBurgId = targetPort.id;
      }
      fleet.targetX = targetPort.x;
      fleet.targetY = targetPort.y;
      const dist = Math.hypot(targetPort.x - fleet.x, targetPort.y - fleet.y);
      if (dist > 45) {
        fleet.status = 'patrolling';
        stepFleetTowardTarget(fleet, targetPort.x, targetPort.y, fleetSpeed);
      } else {
        fleet.status = 'blockading';
        if (!war.blockadedBurgIds) war.blockadedBurgIds = [];
        if (!war.blockadedBurgIds.includes(targetPort.id)) {
          war.blockadedBurgIds.push(targetPort.id);
        }
      }
    } else if (homeBurg) {
      fleet.status = 'patrolling';
    }
  }

  // 1B. Intercept Enemy Embarked Armies at Sea
  if (world.armies && world.armies.length > 0) {
    for (const fleet of world.fleets) {
      if (fleet.totalShips <= 0 || !fleet.warId || fleet.status === 'docked' || fleet.status === 'repairing') {
        continue;
      }
      const war = activeWars.find((wr) => wr.id === fleet.warId);
      if (!war) continue;
      const fIsAtk =
        war.attackerRealmId === fleet.realmId || (war.attackerAlliedRealmIds || []).includes(fleet.realmId);
      const enemyRealmIds = new Set<string>(
        fIsAtk
          ? [war.defenderRealmId, ...(war.defenderAlliedRealmIds || [])]
          : [war.attackerRealmId, ...(war.attackerAlliedRealmIds || [])]
      );
      const curMonthAbs = (world.currentYear || 1042) * 12 + (world.month || 1);
      for (const army of world.armies) {
        if (!army.isEmbarked || army.strength <= 0 || !army.realmId || !enemyRealmIds.has(army.realmId)) {
          continue;
        }
        // Cooldown: prevent the same crossing army from being farmed multiple times per season
        if (army.lastNavalInterceptMonthAbs !== undefined && curMonthAbs - army.lastNavalInterceptMonthAbs < 4) {
          continue;
        }
        const aPos = getArmyPositionAtProgress(army);
        if (Math.hypot(aPos.x - fleet.x, aPos.y - fleet.y) > 78) continue;
        const fleetStr = calculateFleetStrength(fleet);
        const casualties = Math.min(
          Math.max(0, army.strength - 25),
          Math.max(35, Math.round(army.strength * Math.min(0.32, 0.08 + fleetStr / 900)))
        );
        if (casualties <= 0) continue;
        army.lastNavalInterceptMonthAbs = curMonthAbs;
        army.strength = Math.max(0, army.strength - casualties);
        army.discipline = Math.max(20, (army.discipline ?? 80) - 10);
        const lostTransports = Math.max(1, Math.round(casualties / 180));
        if (army.shipsChartered) {
          army.shipsChartered = Math.max(0, army.shipsChartered - lostTransports);
        }
        fleet.shipsSunk += lostTransports;
        war.battlesFought = (war.battlesFought || 0) + 1;
        war.battleWarScore = Math.max(
          -65,
          Math.min(65, (war.battleWarScore ?? 0) + (fIsAtk ? 10 : -10))
        );

        const cleanFleetName = fleet.name.replace(/\)([A-Za-z])/g, ') $1');
        const interceptEvId = makeNavalId('hist_naval_intercept');
        const escortLosses = Math.max(4, Math.min(Math.round(casualties * 0.12), Math.round(casualties * (0.04 + Math.min(0.04, (army.discipline ?? 70) / 2500)))));
        const totalInterceptLosses = casualties + escortLosses;
        const interceptDesc = `${cleanFleetName} caught an enemy expedition at sea, sinking transports and drowning ${casualties.toLocaleString()} soldiers while taking ${escortLosses.toLocaleString()} boarding and escort casualties.`;

        // Log battle into the active war's permanent battleLog so peace treaties inherit the casualties
        const interceptRecord: WarBattleRecord = {
          id: interceptEvId,
          year: world.currentYear || 1042,
          holdingName: `${cleanFleetName} Patrol Waters`,
          x: fleet.x,
          y: fleet.y,
          terrain: 'High Seas',
          weatherCondition: world.activeWeather?.title || 'Open Sea',
          attackerCommanderName: cleanFleetName,
          defenderCommanderName: army.commanderName || 'Transport Fleet',
          attackerWon: fIsAtk,
          attackerTactic: 'Standard Line',
          defenderTactic: 'Standard Line',
          attackerCasualties: fIsAtk ? escortLosses : casualties,
          defenderCasualties: fIsAtk ? casualties : escortLosses,
          tacticalSummary: interceptDesc,
          isNavalBattle: true,
        };
        war.battleLog = [interceptRecord, ...(war.battleLog || [])].slice(0, 120);

        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: interceptEvId,
          year: world.currentYear || 1042,
          title: `Troop Transports Intercepted by ${cleanFleetName}`,
          category: 'Battle',
          description: interceptDesc,
          primaryActorId: fleet.commanderId,
          secondaryActorId: army.commanderId,
          realmId: fleet.realmId,
          meta: {
            isNavalBattle: true,
            totalCasualties: totalInterceptLosses,
            attackerLosses: fIsAtk ? escortLosses : casualties,
            defenderLosses: fIsAtk ? casualties : escortLosses,
          },
        });
        break;
      }
    }
  }

  // 2. Fleet-vs-Fleet Naval Engagements
  const engagedIds = new Set<string>();
  for (let i = 0; i < world.fleets.length; i++) {
    const fA = world.fleets[i];
    if (!fA || fA.totalShips <= 0 || fA.status === 'docked' || fA.status === 'repairing' || engagedIds.has(fA.id)) {
      continue;
    }
    if (!fA.warId) continue;
    const war = activeWars.find((wr) => wr.id === fA.warId);
    if (!war) continue;

    const aIsAtk = war.attackerRealmId === fA.realmId || (war.attackerAlliedRealmIds || []).includes(fA.realmId);
    for (let j = i + 1; j < world.fleets.length; j++) {
      const fB = world.fleets[j];
      if (!fB || fB.totalShips <= 0 || fB.status === 'docked' || fB.status === 'repairing' || engagedIds.has(fB.id)) {
        continue;
      }
      if (fB.warId !== war.id) continue;
      const bIsAtk = war.attackerRealmId === fB.realmId || (war.attackerAlliedRealmIds || []).includes(fB.realmId);
      if (aIsAtk === bIsAtk) continue;

      const dist = Math.hypot(fA.x - fB.x, fA.y - fB.y);
      if (dist > 85) continue;

      engagedIds.add(fA.id);
      engagedIds.add(fB.id);
      const nearestBurg = idx.burgById.get(fA.targetBurgId || fB.targetBurgId || fA.homeBurgId);
      const seaName = nearestBurg ? `Waters off ${nearestBurg.name}` : 'the Open Sea';
      const atkFleet = aIsAtk ? fA : fB;
      const defFleet = aIsAtk ? fB : fA;
      const atkCmd = atkFleet.commanderId ? idx.charById.get(atkFleet.commanderId) : undefined;
      const defCmd = defFleet.commanderId ? idx.charById.get(defFleet.commanderId) : undefined;
      const atkRealm = idx.realmById.get(atkFleet.realmId);
      const defRealm = idx.realmById.get(defFleet.realmId);

      const res = resolveTacticalNavalBattle({
        world,
        attacker: atkFleet,
        defender: defFleet,
        atkCmd,
        defCmd,
        seaLocationName: seaName,
        war,
      });

      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: makeNavalId('hist_naval_fleet'),
        year: world.currentYear || 1042,
        title: `Naval Battle: ${seaName} (${res.attackerWon ? atkRealm?.name || 'Attacker' : defRealm?.name || 'Defender'} Victory)`,
        category: 'Battle',
        description: `${res.tacticalSummary} ${res.navalReport.openingVolleySummary} ${res.navalReport.decisiveTurnSummary}`,
        primaryActorId: res.attackerWon ? atkCmd?.id : defCmd?.id,
        secondaryActorId: res.attackerWon ? defCmd?.id : atkCmd?.id,
        realmId: res.attackerWon ? atkFleet.realmId : defFleet.realmId,
        meta: {
          isNavalBattle: true,
          shipsLostAttacker: res.shipsLostAttacker,
          shipsLostDefender: res.shipsLostDefender,
          casualties: res.attackerCasualties + res.defenderCasualties,
        },
      });

      if (!world.recentBattles) world.recentBattles = [];
      world.recentBattles = [
        {
          id: res.battleRecord.id,
          warId: war.id,
          x: res.battleRecord.x || atkFleet.x,
          y: res.battleRecord.y || atkFleet.y,
          holdingName: seaName,
          year: world.currentYear || 1042,
          attackerRealmId: atkFleet.realmId,
          defenderRealmId: defFleet.realmId,
          attackerColor: atkRealm?.color,
          defenderColor: defRealm?.color,
          attackerCommanderName: atkCmd?.name || atkFleet.commanderName || 'Admiral',
          defenderCommanderName: defCmd?.name || defFleet.commanderName || 'Admiral',
          attackerWon: res.attackerWon,
          attackerCasualties: res.attackerCasualties,
          defenderCasualties: res.defenderCasualties,
          winnerColor: res.attackerWon ? atkRealm?.color : defRealm?.color,
          ttlMonths: 14,
          isNavalBattle: true,
        },
        ...world.recentBattles,
      ].slice(0, 30);
    }
  }
}
