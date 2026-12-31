import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  ActiveDisaster,
  Burg,
  Character,
  ClimateEpochState,
  HistoricalEvent,
  PendingWorldEvent,
  Realm,
  WorldEventChoice,
  WorldState,
} from '../types/world';
import { recordRealmBudgetExtra } from './economyEngine';
import { computeCharacterStats } from './fantasyTables';
import {
  DiceCheckOdds,
  DiceOutcomeTier,
  DiceRollMode,
  DiceRollResult,
  getDiceCheckProbabilities,
  rollDiceCheck,
} from './diceEngine';
import { nextDeterministicId, worldRand } from './proceduralDepthCore';

interface EventBuildResult {
  templateId: string;
  category: PendingWorldEvent['category'];
  title: string;
  description: string;
  burg?: Burg;
  neighborRealm?: Realm;
  choices: WorldEventChoice[];
}

export interface ResolvedWorldEventChoiceCheck {
  statName: 'Diplomacy' | 'Martial' | 'Stewardship' | 'Intrigue' | 'Learning' | 'Prowess';
  statValue: number;
  baseModifier: number;
  traitBonus: number;
  matchedTraits: string[];
  totalModifier: number;
  dc: number;
  rollMode: DiceRollMode;
  probabilities: DiceCheckOdds;
}

function collectTraits(char?: Character): string[] {
  if (!char) return [];
  return Array.from(
    new Set([
      ...(char.personalityTraits || []),
      ...(char.v17Traits || []),
      ...(char.lifestyleTraits || []),
      ...(char.commanderTraits || []),
      char.educationTrait || '',
    ].filter(Boolean))
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function defaultStatForCategory(
  cat: PendingWorldEvent['category']
): NonNullable<WorldEventChoice['diceCheck']>['statName'] {
  switch (cat) {
    case 'Economy':
    case 'Society':
      return 'Stewardship';
    case 'Governance':
    case 'Diplomacy':
      return 'Diplomacy';
    case 'Religion':
      return 'Learning';
    case 'Military':
      return 'Martial';
    default:
      return 'Diplomacy';
  }
}

export function computeWorldEventChoiceCheck(
  event: PendingWorldEvent,
  choice: WorldEventChoice,
  monarch?: Character
): ResolvedWorldEventChoiceCheck {
  const statName = choice.diceCheck?.statName || defaultStatForCategory(event.category);
  const dc = choice.diceCheck?.dc ?? 11;
  const advantagePool = Array.from(
    new Set([...(choice.diceCheck?.advantageTraits || []), ...(choice.aiWeightTags || [])])
  );

  let statValue = 10;
  if (monarch) {
    const computed = computeCharacterStats(monarch);
    switch (statName) {
      case 'Diplomacy':
        statValue = computed.diplomacy;
        break;
      case 'Martial':
        statValue = computed.martial;
        break;
      case 'Stewardship':
        statValue = computed.stewardship;
        break;
      case 'Intrigue':
        statValue = computed.intrigue;
        break;
      case 'Learning':
        statValue = computed.learning;
        break;
      case 'Prowess':
        statValue = computed.prowess;
        break;
    }
  }

  const baseModifier = Math.round((statValue - 10) * 0.5);
  const ownedLower = new Set(collectTraits(monarch).map((t) => t.trim().toLowerCase()));
  const matchedTraits = advantagePool.filter((t) => ownedLower.has(t.trim().toLowerCase()));
  const traitBonus = matchedTraits.length >= 2 ? 3 : matchedTraits.length === 1 ? 2 : 0;
  const totalModifier = baseModifier + traitBonus;
  const rollMode: DiceRollMode = matchedTraits.length >= 2 ? 'advantage' : 'normal';
  const probabilities = getDiceCheckProbabilities({
    sides: 10,
    count: 2,
    modifier: totalModifier,
    dc,
    rollMode,
  });

  return {
    statName,
    statValue,
    baseModifier,
    traitBonus,
    matchedTraits,
    totalModifier,
    dc,
    rollMode,
    probabilities,
  };
}

function getGainMultiplier(tier: DiceOutcomeTier): number {
  switch (tier) {
    case 'critical_success':
      return 1.5;
    case 'success':
      return 1.0;
    case 'partial':
      return 0.65;
    case 'failure':
      return 0.3;
    case 'critical_failure':
      return 0;
  }
}

function getReliefMultiplier(tier: DiceOutcomeTier): number {
  switch (tier) {
    case 'critical_success':
      return 1.4;
    case 'success':
      return 1.0;
    case 'partial':
      return 0.65;
    case 'failure':
      return 0.25;
    case 'critical_failure':
      return -0.45;
  }
}

function getCostPenaltyMultiplier(tier: DiceOutcomeTier): number {
  switch (tier) {
    case 'critical_success':
      return 0.5;
    case 'success':
      return 1.0;
    case 'partial':
      return 1.15;
    case 'failure':
      return 1.35;
    case 'critical_failure':
      return 1.75;
  }
}

function computeRealmEventWealthScale(realm: Realm): number {
  const rep = realm.budget?.lastReport;
  const monthlyRev = rep
    ? (rep.domainTax || 0) + (rep.vassalTax || 0) + (rep.customsTariffs || 0) + (rep.mintingIncome || 0)
    : Math.max(25, (realm.treasury || 100) * 0.15);
  return Math.max(0.75, Math.min(4.0, monthlyRev / 60));
}

function adjustRealmTreasury(
  realm: Realm,
  monarch: Character | undefined,
  delta: number,
  world: WorldState,
  incomeField: 'scutageAndAidsIncome' | 'mintingIncome' = 'scutageAndAidsIncome',
  expenseField: 'diplomacyAndPatronage' | 'buildingSubsidies' = 'diplomacyAndPatronage'
): void {
  const scaledDelta = Math.round(delta * computeRealmEventWealthScale(realm) * 10) / 10;
  const cur = realm.treasury ?? monarch?.treasury ?? 100;
  const next = Math.max(0, Math.round((cur + scaledDelta) * 10) / 10);
  const actualDelta = Math.round((next - cur) * 10) / 10;
  if (realm.treasury !== undefined || !monarch) {
    realm.treasury = next;
    if (actualDelta > 0) {
      recordRealmBudgetExtra(realm, world, incomeField, actualDelta);
    } else if (actualDelta < 0) {
      recordRealmBudgetExtra(realm, world, expenseField, Math.abs(actualDelta));
    }
  } else {
    monarch.treasury = next;
  }
}

function adjustRealmVassalLoyalty(world: WorldState, realmId: string, monarchId: string | undefined, delta: number): void {
  if (delta === 0) return;
  for (const ch of world.characters || []) {
    if (ch.isAlive === false || ch.realmId !== realmId || ch.id === monarchId) continue;
    if (ch.role === 'Vassal Duke' || ch.role === 'Vassal Count' || ch.role === 'Vassal Baron' || ch.liegeId === monarchId) {
      ch.loyalty = clamp((ch.loyalty ?? 55) + delta, 0, 100);
      if (monarchId) {
        if (!ch.opinions) ch.opinions = {};
        ch.opinions[monarchId] = clamp((ch.opinions[monarchId] ?? 0) + Math.round(delta * 0.8), -100, 100);
      }
    }
  }
}

function findNeighborRealm(world: WorldState, realm: Realm): Realm | undefined {
  const ownProvs = new Set<string>();
  const neighborProvIds = new Set<string>();
  for (const p of world.provinces || []) {
    if (p.realmId === realm.id) {
      ownProvs.add(p.id);
      for (const nid of p.neighbors || []) neighborProvIds.add(nid);
    }
  }
  for (const p of world.provinces || []) {
    if (!ownProvs.has(p.id) && neighborProvIds.has(p.id) && p.realmId && p.realmId !== realm.id) {
      const nr = world.realms?.find((r) => r.id === p.realmId);
      if (nr) return nr;
    }
  }
  return world.realms?.find((r) => r.id !== realm.id);
}

function buildEligibleEventCandidates(world: WorldState, realm: Realm, monarch?: Character): EventBuildResult[] {
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  if (realmBurgs.length === 0) return [];
  const capBurg = realmBurgs.find((b) => b.id === realm.capitalBurgId) || realmBurgs[0];
  const treasury = realm.treasury ?? monarch?.treasury ?? 100;
  const season = world.currentSeason || 'Spring';
  const results: EventBuildResult[] = [];

  // 1. Mining Vein / Seam Discovery
  const minedBurg = realmBurgs.find((b) => b.mines && b.mines.some((m) => !m.exhausted));
  if (minedBurg) {
    const mine = minedBurg.mines!.find((m) => !m.exhausted) || minedBurg.mines![0];
    results.push({
      templateId: 'mine_vein_discovery',
      category: 'Economy',
      burg: minedBurg,
      title: `Rich ${mine.commodity} Seam Struck in ${minedBurg.name}`,
      description: `Surveyors beneath ${minedBurg.name} have breached an unworked vein of ${mine.commodity.toLowerCase()}. Both the local delvers' guild and treasury bailiffs await royal letters patent determining who controls the shaft.`,
      choices: [
        {
          id: 'grant_guild_charter',
          label: 'Grant Free Guild Assay Charter',
          summary: `Lease the seam to sworn miners of ${minedBurg.name} in return for steady royalty tenths.`,
          consequencesLabel: '+22g Treasury · +2 Development · +10 Prestige',
          aiWeightTags: ['Just', 'Stewardship', 'Merchant'],
          diceCheck: { statName: 'Stewardship', dc: 11, advantageTraits: ['Just', 'Diligent', 'Merchant'] },
        },
        {
          id: 'crown_monopoly',
          label: 'Proclaim Direct Crown Monopoly',
          summary: `Seize the shafts under royal wardens to extract immediate bullion for the Crown Fisc.`,
          consequencesLabel: '+45g Treasury · +8 Unrest in Burg · +3 Tyranny',
          aiWeightTags: ['Greedy', 'Arbitrary', 'Ambitious'],
          diceCheck: { statName: 'Intrigue', dc: 12, advantageTraits: ['Greedy', 'Arbitrary', 'Ambitious', 'Deceitful'] },
        },
        {
          id: 'invest_timber_shoring',
          label: 'Subsidize Deep Timber Shoring',
          summary: `Advance treasury coin to sink deeper drainage galleries and fortify long-term output.`,
          consequencesLabel: '-25g Treasury · +4 Development · +18 Prestige',
          aiWeightTags: ['Diligent', 'Patient', 'Architect'],
          diceCheck: { statName: 'Stewardship', dc: 12, advantageTraits: ['Diligent', 'Patient', 'Architect', 'Stubborn'] },
        },
      ],
    });
  }

  // 2. Harvest Shortfall / Granary Stress
  const stressedBurg =
    realmBurgs.find((b) => b.isStarving || b.foodSecurity === 'FAMINE' || b.foodSecurity === 'STRAINED') ||
    ((season === 'Winter' || season === 'Autumn') ? realmBurgs.find((b) => (b.unrest || 0) >= 20) : undefined);
  if (stressedBurg) {
    results.push({
      templateId: 'harvest_shortfall',
      category: 'Society',
      burg: stressedBurg,
      title: `Lean Granaries in ${stressedBurg.name}`,
      description: `Prolonged frost and damp stores have driven bread prices sharply upward across ${stressedBurg.name}. Bailiffs warn that parish queues are growing restless outside the market cross.`,
      choices: [
        {
          id: 'open_royal_granaries',
          label: 'Open Royal Grain Reserves',
          summary: `Dispatch crown wagons and coin to subsidize parish loaves until the next harvest.`,
          consequencesLabel: '-30g Treasury · Famine Eased · -12 Burg Unrest · +5 Vassal Loyalty',
          aiWeightTags: ['Compassionate', 'Generous', 'Just'],
          diceCheck: { statName: 'Stewardship', dc: 11, advantageTraits: ['Compassionate', 'Generous', 'Just'] },
        },
        {
          id: 'requisition_neighbor_estates',
          label: 'Compel Baronial Estate Tithes',
          summary: `Order surrounding manors to surrender surplus winter grain under pain of seizure.`,
          consequencesLabel: 'Famine Eased · -8 Vassal Loyalty · +4 Tyranny',
          aiWeightTags: ['Arbitrary', 'Callous', 'Wrathful'],
          diceCheck: { statName: 'Martial', dc: 12, advantageTraits: ['Arbitrary', 'Callous', 'Wrathful'] },
        },
        {
          id: 'enforce_rationing_edicts',
          label: 'Enforce Strict Assize Rationing',
          summary: `Fix grain prices by heraldic decree and post watchmen at every bakehouse door.`,
          consequencesLabel: '-5g Treasury · +10 Burg Unrest · -10 Prestige',
          aiWeightTags: ['Greedy', 'Cynical', 'Stubborn'],
          diceCheck: { statName: 'Learning', dc: 11, advantageTraits: ['Temperate', 'Diligent', 'Stubborn'] },
        },
      ],
    });
  }

  // 3. Burgher Charter Petition
  const hubBurg =
    realmBurgs.find(
      (b) =>
        (b.population || 0) >= 3000 ||
        (b.connectedRouteCount || 0) >= 2 ||
        b.type.includes('Market') ||
        b.type.includes('Metropolis')
    ) || capBurg;
  if (hubBurg) {
    results.push({
      templateId: 'burgher_charter_petition',
      category: 'Governance',
      burg: hubBurg,
      title: `Syndic Petition of ${hubBurg.name}`,
      description: `Master aldermen and clothiers of ${hubBurg.name} have assembled before the Chancery bearing sealed scrolls, requesting exemption from ancient baronial river-tolls in exchange for a charter purse.`,
      choices: [
        {
          id: 'ratify_town_charter',
          label: 'Seal the Municipal Market Charter',
          summary: `Confirm guild self-regulation inside ${hubBurg.name}'s walls while accepting their charter gold.`,
          consequencesLabel: '+20g Treasury · +3 Development · -6 Vassal Loyalty',
          aiWeightTags: ['Greedy', 'Gregarious', 'Ambitious'],
          diceCheck: { statName: 'Stewardship', dc: 11, advantageTraits: ['Gregarious', 'Ambitious', 'Merchant'] },
        },
        {
          id: 'uphold_feudal_tolls',
          label: 'Uphold Ancient Baronial Tolls',
          summary: `Reject the syndics' innovation and reaffirm the landed nobility's traditional toll rights.`,
          consequencesLabel: '+8 Vassal Loyalty · +9 Burg Unrest · +10 Prestige',
          aiWeightTags: ['Honorable', 'Traditional', 'Just'],
          diceCheck: { statName: 'Diplomacy', dc: 12, advantageTraits: ['Honorable', 'Traditional', 'Just', 'Proud'] },
        },
        {
          id: 'compromise_assize',
          label: 'Issue Balanced Royal Toll Assize',
          summary: `Appoint crown weighmasters to standardize duties fairly between lord and merchant.`,
          consequencesLabel: '-12g Treasury · +2 Development · +12 Prestige',
          aiWeightTags: ['Diplomat', 'Calm', 'Temperate'],
          diceCheck: { statName: 'Diplomacy', dc: 11, advantageTraits: ['Diplomat', 'Calm', 'Temperate'] },
        },
      ],
    });
  }

  // 4. Coastal Port Quarantine
  const portBurg = realmBurgs.find(
    (b) => b.type.includes('Port') || b.settlementSite === 'Estuary Harbor'
  );
  if (portBurg) {
    results.push({
      templateId: 'coastal_quarantine_alert',
      category: 'Economy',
      burg: portBurg,
      title: `Fever Ships Sighted Off ${portBurg.name}`,
      description: `Harbor pilots at ${portBurg.name} report merchant cogs carrying damp-fever out of distant narrows. Guildmasters clamor for unhindered unloading while parish physicians urge closing the sea-boom.`,
      choices: [
        {
          id: 'quarantine_harbor',
          label: 'Enforce Forty-Day Harbor Quarantine',
          summary: `Hold foreign keels at anchor outside the breakwater until inspectors clear every crew.`,
          consequencesLabel: '-15g Port Revenue · -5 Burg Unrest · +12 Prestige',
          aiWeightTags: ['Calm', 'Temperate', 'Just'],
          diceCheck: { statName: 'Learning', dc: 12, advantageTraits: ['Calm', 'Temperate', 'Just', 'Scholar'] },
        },
        {
          id: 'keep_quays_open',
          label: 'Keep Quays Open for Customs Coin',
          summary: `Allow cargo landed by nightfall to preserve seasonal harbor tariffs.`,
          consequencesLabel: '+28g Treasury · +11 Burg Unrest · +2 Tyranny',
          aiWeightTags: ['Greedy', 'Arbitrary', 'Reckless'],
          diceCheck: { statName: 'Intrigue', dc: 12, advantageTraits: ['Greedy', 'Arbitrary', 'Reckless'] },
        },
        {
          id: 'commission_lazaretto',
          label: 'Endow Timber Quarantine Lazaretto',
          summary: `Fund wardens, lime-wash, and inspection barges outside ${portBurg.name}'s walls.`,
          consequencesLabel: '-22g Treasury · +2 Development · -8 Burg Unrest',
          aiWeightTags: ['Compassionate', 'Diligent', 'Scholar'],
          diceCheck: { statName: 'Stewardship', dc: 11, advantageTraits: ['Compassionate', 'Diligent', 'Scholar'] },
        },
      ],
    });
  }

  // 5. Frontier March Skirmish
  const neighborRealm = findNeighborRealm(world, realm);
  if (neighborRealm && !(realm.alliedRealmIds || []).includes(neighborRealm.id)) {
    results.push({
      templateId: 'march_border_skirmish',
      category: 'Diplomacy',
      burg: capBurg,
      neighborRealm,
      title: `Border Raid Along the ${neighborRealm.name} Frontier`,
      description: `Riders bearing unmarked shields have lifted cattle and burned two watch-beacons along the march abutting ${neighborRealm.name}. Wardens demand swift guidance before retaliation spirals.`,
      choices: [
        {
          id: 'fortify_march',
          label: 'Muster Border Peel-Garrisons',
          summary: `Raise additional men-at-arms along the frontier roads to deter any second incursion.`,
          consequencesLabel: '-20g Treasury · +12 Men-at-Arms · +10 Prestige',
          aiWeightTags: ['Brave', 'Wrathful', 'Strategist'],
          diceCheck: { statName: 'Martial', dc: 12, advantageTraits: ['Brave', 'Wrathful', 'Strategist'] },
        },
        {
          id: 'demand_wergild_reparations',
          label: 'Send Heralds Demanding Redress',
          summary: `Publicly rebuke ${neighborRealm.name}'s court and demand restitution before the high diet.`,
          consequencesLabel: '-12 Bilateral Relation · +18 Prestige · +15g Restitution',
          aiWeightTags: ['Proud', 'Ambitious', 'Vengeful'],
          diceCheck: { statName: 'Diplomacy', dc: 13, advantageTraits: ['Proud', 'Ambitious', 'Vengeful'] },
        },
        {
          id: 'dispatch_envoys',
          label: 'Dispatch Sworn Truce Arbiters',
          summary: `Send envoys under white banners to settle herdsmen claims jointly with ${neighborRealm.name}.`,
          consequencesLabel: '+12 Bilateral Relation · -8g Envoy Purse · +8 Piety',
          aiWeightTags: ['Calm', 'Forgiving', 'Diplomat'],
          diceCheck: { statName: 'Diplomacy', dc: 11, advantageTraits: ['Calm', 'Forgiving', 'Diplomat'] },
        },
      ],
    });
  }

  // 6. Shrine Pilgrimage Surge
  const shrineBurg =
    realmBurgs.find(
      (b) =>
        b.isHolySite ||
        (b.buildings || []).some((bld) => /temple|abbey|cathedral|shrine|monastery/i.test(bld))
    ) || capBurg;
  if (shrineBurg) {
    results.push({
      templateId: 'sanctuary_pilgrimage_surge',
      category: 'Religion',
      burg: shrineBurg,
      title: `Pilgrim Throngs Gather at ${shrineBurg.name}`,
      description: `Word of answered vows at the sanctuary of ${shrineBurg.name} has drawn hundreds of barefoot pilgrims down the stone roads. Local canons seek royal patronage for hospices and reliquary guards.`,
      choices: [
        {
          id: 'patronize_shrine',
          label: 'Endow Pilgrim Hospices & Alms',
          summary: `Grant silver from the Crown Fisc to shelter the faithful and gild the high altar.`,
          consequencesLabel: '-20g Treasury · +28 Piety · -8 Burg Unrest',
          aiWeightTags: ['Zealous', 'Generous', 'Compassionate'],
          diceCheck: { statName: 'Learning', dc: 10, advantageTraits: ['Zealous', 'Generous', 'Compassionate'] },
        },
        {
          id: 'levy_pilgrim_toll',
          label: 'Collect Gate-Toll on Pilgrim Staffs',
          summary: `Tax passing pilgrims at the bridgehead to replenish royal coffers.`,
          consequencesLabel: '+30g Treasury · -18 Piety · +7 Burg Unrest',
          aiWeightTags: ['Cynical', 'Greedy', 'Arbitrary'],
          diceCheck: { statName: 'Intrigue', dc: 12, advantageTraits: ['Cynical', 'Greedy', 'Arbitrary'] },
        },
        {
          id: 'audit_relic_provenance',
          label: 'Convene Synodal Reliquary Inquest',
          summary: `Summon learned scribes to authenticate the shrine's charters in orderly pomp.`,
          consequencesLabel: '+14 Prestige · +12 Piety',
          aiWeightTags: ['Just', 'Scholar', 'Temperate'],
          diceCheck: { statName: 'Learning', dc: 11, advantageTraits: ['Just', 'Scholar', 'Temperate'] },
        },
      ],
    });
  }

  // 7. Chancery Chronicle & Patronage
  if (treasury >= 55) {
    results.push({
      templateId: 'court_chronicle_patronage',
      category: 'Governance',
      burg: capBurg,
      title: `Chancery Annals of ${realm.name}`,
      description: `Senior scribes and master builders in ${capBurg.name} present gilded drafts for an official royal chronicle and paved law-court square to commemorate ${realm.name}'s continuity.`,
      choices: [
        {
          id: 'commission_annals',
          label: 'Fund the Great Chronicle & Court',
          summary: `Spare no parchment or dressed ashlar to exalt the realm's lineage.`,
          consequencesLabel: '-25g Treasury · +30 Prestige · +2 Development',
          aiWeightTags: ['Ambitious', 'Proud', 'Gregarious'],
          diceCheck: { statName: 'Diplomacy', dc: 11, advantageTraits: ['Ambitious', 'Proud', 'Gregarious'] },
        },
        {
          id: 'sponsor_guild_schools',
          label: 'Endow Clerk & Artisan Guilds Instead',
          summary: `Channel royal patronage into practical reckoning halls and mason apprenticeships.`,
          consequencesLabel: '-18g Treasury · +3 Development · +10 Piety',
          aiWeightTags: ['Diligent', 'Stewardship', 'Humility'],
          diceCheck: { statName: 'Stewardship', dc: 11, advantageTraits: ['Diligent', 'Humility', 'Scholar'] },
        },
        {
          id: 'austere_treasury',
          label: 'Maintain Strict Treasury Austerity',
          summary: `Decline ceremonial outlay and order treasury auditors to tighten customs tallies.`,
          consequencesLabel: '+20g Audit Surplus · -6 Prestige',
          aiWeightTags: ['Content', 'Temperate', 'Greedy'],
          diceCheck: { statName: 'Stewardship', dc: 12, advantageTraits: ['Content', 'Temperate', 'Greedy'] },
        },
      ],
    });
  }

  // 8. Garrison Pay & War Weariness
  const atWar = (world.activeWars || []).some(
    (wr) => wr.attackerRealmId === realm.id || wr.defenderRealmId === realm.id
  );
  if (atWar || (realm.warExhaustion || 0) >= 22 || treasury < 75) {
    results.push({
      templateId: 'garrison_pay_arrears',
      category: 'Military',
      burg: capBurg,
      title: `Muster Arrears at ${capBurg.name}`,
      description: `Captains of the watch report grumbling among billeted retainers over delayed silver tallies and worn harness. Without prompt settlement, desertion may thin the banner rolls.`,
      choices: [
        {
          id: 'issue_coin_bounty',
          label: 'Disburse Full Muster Coin',
          summary: `Draw silver from the Crown Fisc to pay every spear and sergeant in full.`,
          consequencesLabel: '-28g Treasury · -8 War Exhaustion · +7 Vassal Loyalty',
          aiWeightTags: ['Just', 'Honorable', 'Brave'],
          diceCheck: { statName: 'Stewardship', dc: 11, advantageTraits: ['Just', 'Honorable', 'Brave'] },
        },
        {
          id: 'billet_on_burghers',
          label: 'Quarter Troopers Upon Town Houses',
          summary: `Compel townsfolk of ${capBurg.name} to feed and lodge the garrison in lieu of coin.`,
          consequencesLabel: '-6 War Exhaustion · +14 Burg Unrest · +5 Tyranny',
          aiWeightTags: ['Callous', 'Greedy', 'Arbitrary'],
          diceCheck: { statName: 'Martial', dc: 12, advantageTraits: ['Callous', 'Greedy', 'Arbitrary'] },
        },
        {
          id: 'rotational_furlough',
          label: 'Release Half the Watch on Furlough',
          summary: `Stand down seasonal levies to trim upkeep while keeping core household guards.`,
          consequencesLabel: '-8 Men-at-Arms · -6 War Exhaustion · -8 Prestige',
          aiWeightTags: ['Content', 'Craven', 'Calm'],
          diceCheck: { statName: 'Martial', dc: 11, advantageTraits: ['Content', 'Craven', 'Calm'] },
        },
      ],
    });
  }

  const wScale = computeRealmEventWealthScale(realm);
  for (const ev of results) {
    for (const ch of ev.choices) {
      ch.consequencesLabel = ch.consequencesLabel.replace(
        /([+-]?)(\d+)g\b/g,
        (_m, sign: string, num: string) => `${sign}${Math.round(Number(num) * wScale)}g`
      );
    }
  }
  return results;
}

export function pickAIStrategicEventChoice(
  event: PendingWorldEvent,
  monarch: Character | undefined,
  realm: Realm | undefined,
  world: WorldState
): WorldEventChoice {
  const traits = collectTraits(monarch);
  const treasury = realm?.treasury ?? monarch?.treasury ?? 100;
  const exhaustion = realm?.warExhaustion || 0;
  const archetype = monarch?.aiArchetype || '';

  let bestChoice = event.choices[0];
  let bestScore = -Infinity;

  for (const choice of event.choices) {
    let score = 10 + worldRand(world, 'nat_ai_choice', event.id, choice.id) * 6;
    const tags = choice.aiWeightTags || [];
    for (const tag of tags) {
      if (traits.includes(tag)) score += 16;
    }

    if (archetype.includes('Honorable') && (tags.includes('Just') || tags.includes('Honorable'))) score += 12;
    if (archetype.includes('Merchant') && (tags.includes('Stewardship') || tags.includes('Diplomat'))) score += 12;
    if (archetype.includes('Warmonger') && (tags.includes('Brave') || tags.includes('Wrathful') || tags.includes('Strategist'))) score += 14;
    if (archetype.includes('Schemer') && (tags.includes('Greedy') || tags.includes('Cynical'))) score += 12;
    if (archetype.includes('Zealot') && tags.includes('Zealous')) score += 14;

    const check = computeWorldEventChoiceCheck(event, choice, monarch);
    score += Math.round((check.probabilities.successPct - 50) * 0.25);

    // Fiscal pragmatism: avoid deep gold outlay when treasury is strained (wealth-scaled)
    const wScale = realm ? computeRealmEventWealthScale(realm) : 1;
    const costsMatch = choice.consequencesLabel.match(/-\s*(\d+)g/);
    if (costsMatch) {
      const goldCost = Number(costsMatch[1]) || 0;
      if (treasury < goldCost + 15 * wScale) score -= 28;
      else if (treasury >= 240 * wScale) score += 6;
    }
    if (
      choice.consequencesLabel.includes('+') &&
      choice.consequencesLabel.includes('g Treasury') &&
      treasury < 90 * wScale
    ) {
      score += 18;
    }
    if (exhaustion >= 35 && choice.consequencesLabel.includes('War Exhaustion')) {
      score += 14;
    }

    if (choice.consequencesLabel.includes('Tyranny') && !traits.includes('Arbitrary') && !traits.includes('Callous') && !traits.includes('Greedy')) {
      score -= 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestChoice = choice;
    }
  }

  return bestChoice || event.choices[0];
}

function mapCategoryToHistory(cat: PendingWorldEvent['category']): HistoricalEvent['category'] {
  switch (cat) {
    case 'Religion':
      return 'Religious Schism';
    case 'Diplomacy':
      return 'Diplomacy';
    case 'Military':
      return 'War & Conquest';
    default:
      return 'Dynastic Drama';
  }
}

export function resolveWorldEventChoice(
  world: WorldState,
  eventId: string,
  choiceId: string,
  resolvedByAI: boolean = false,
  preRolled?: DiceRollResult
): { resolved: boolean; summary: string; roll?: DiceRollResult; outcomeDetail?: string } {
  const pending = world.pendingWorldEvents || [];
  const idx = pending.findIndex((e) => e.id === eventId);
  const event = idx >= 0 ? pending[idx] : undefined;
  if (!event) {
    return { resolved: false, summary: 'Council event no longer pending.' };
  }

  const realm = world.realms?.find((r) => r.id === event.realmId);
  const monarch = world.characters?.find((c) => c.id === (event.actorId || realm?.rulerId));
  const burg = event.burgId ? world.burgs?.find((b) => b.id === event.burgId) : undefined;
  const neighborRealm = event.neighborRealmId
    ? world.realms?.find((r) => r.id === event.neighborRealmId)
    : undefined;
  const choice = event.choices.find((c) => c.id === choiceId) || event.choices[0];

  const checkInfo = computeWorldEventChoiceCheck(event, choice, monarch);
  const roll: DiceRollResult =
    preRolled ||
    rollDiceCheck({
      sides: 10,
      count: 2,
      modifier: checkInfo.totalModifier,
      statName: checkInfo.traitBonus > 0 ? `${checkInfo.statName} + Trait` : checkInfo.statName,
      dc: checkInfo.dc,
      rollMode: checkInfo.rollMode,
    });

  const tier = roll.tier;
  const gainM = getGainMultiplier(tier);
  const reliefM = getReliefMultiplier(tier);
  const costM = getCostPenaltyMultiplier(tier);
  const isFailure = tier === 'failure' || tier === 'critical_failure';

  if (realm) {
    realm.lastNaturalEventYear = world.currentYear || 1042;
    realm.lastNaturalEventMonth = world.month || 1;
  }

  let outcomeDetail = '';

  switch (`${event.templateId}:${choice.id}`) {
    case 'mine_vein_discovery:grant_guild_charter': {
      const gold = Math.round(22 * gainM);
      const dev = tier === 'critical_success' ? 3 : tier === 'success' ? 2 : tier === 'partial' ? 1 : 0;
      const prestige = tier === 'critical_success' ? 18 : tier === 'success' ? 10 : tier === 'partial' ? 4 : -6;
      if (realm && gold > 0) adjustRealmTreasury(realm, monarch, gold, world, 'mintingIncome');
      if (burg && dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + prestige);
      outcomeDetail =
        tier === 'critical_failure'
          ? `Faulty assaying flooded the new gallery in ${burg?.name || 'the mine'}, halting royalties (-6 Prestige).`
          : `Assay charters yielded ${gold}g royalties and +${dev} development (${prestige >= 0 ? `+${prestige}` : prestige} Prestige).`;
      break;
    }
    case 'mine_vein_discovery:crown_monopoly': {
      const gold = Math.round(45 * Math.max(0.2, gainM));
      const unrest = Math.round(8 * costM);
      const tyr = tier === 'critical_failure' ? 5 : 3;
      if (realm) {
        adjustRealmTreasury(realm, monarch, gold, world, 'mintingIncome');
        realm.tyranny = clamp((realm.tyranny || 0) + tyr, 0, 100);
      }
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrest, 0, 100);
      outcomeDetail = `Crown wardens seized the shafts for ${gold}g bullion while stoking +${unrest} unrest (+${tyr} Tyranny).`;
      break;
    }
    case 'mine_vein_discovery:invest_timber_shoring': {
      const spent = Math.round(25 * (tier === 'critical_success' ? 0.7 : isFailure ? 1.25 : 1));
      const dev = tier === 'critical_success' ? 6 : tier === 'success' ? 4 : tier === 'partial' ? 2 : 0;
      const prestige = tier === 'critical_success' ? 26 : tier === 'success' ? 18 : tier === 'partial' ? 8 : -8;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world, 'mintingIncome', 'buildingSubsidies');
      if (burg && dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + prestige);
      outcomeDetail = isFailure
        ? `Timber collapse consumed ${spent}g coin without expanding the shafts (${prestige} Prestige).`
        : `Deep shoring (-${spent}g) opened rich galleries (+${dev} Development, +${prestige} Prestige).`;
      break;
    }

    case 'harvest_shortfall:open_royal_granaries': {
      const spent = Math.round(30 * (tier === 'critical_success' ? 0.75 : 1));
      const unrestDelta = -Math.round(12 * reliefM);
      const loy = tier === 'critical_success' ? 9 : tier === 'success' ? 5 : tier === 'partial' ? 2 : -3;
      const pres = tier === 'critical_success' ? 22 : tier === 'success' ? 15 : tier === 'partial' ? 6 : -5;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (burg) {
        if (!isFailure) {
          burg.isStarving = false;
          burg.foodSecurity = 'SECURE';
        }
        burg.unrest = clamp((burg.unrest || 15) + unrestDelta, 0, 100);
      }
      if (realm) adjustRealmVassalLoyalty(world, realm.id, monarch?.id, loy);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      outcomeDetail = isFailure
        ? `Wagon spoilage slowed grain relief (-${spent}g); unrest shifted by ${unrestDelta >= 0 ? `+${unrestDelta}` : unrestDelta}.`
        : `Royal granaries (-${spent}g) relieved famine and steadied ${burg?.name || 'the commons'} (${unrestDelta} Unrest, +${pres} Prestige).`;
      break;
    }
    case 'harvest_shortfall:requisition_neighbor_estates': {
      const loy = -Math.round(8 * costM);
      const tyr = tier === 'critical_failure' ? 7 : 4;
      if (burg && tier !== 'critical_failure') {
        burg.isStarving = false;
        burg.foodSecurity = 'SECURE';
      }
      if (realm) {
        adjustRealmVassalLoyalty(world, realm.id, monarch?.id, loy);
        realm.tyranny = clamp((realm.tyranny || 0) + tyr, 0, 100);
      }
      outcomeDetail = `Manorial grain levies drew ${loy} Vassal Loyalty and +${tyr} Tyranny${tier === 'critical_failure' ? ' as barns burned in protest' : ''}.`;
      break;
    }
    case 'harvest_shortfall:enforce_rationing_edicts': {
      const spent = 5;
      const unrest = Math.round(10 * costM);
      const pres = tier === 'critical_success' ? 4 : tier === 'success' ? -4 : -10;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrest, 0, 100);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      outcomeDetail = `Assize watchmen enforced bread quotas (-${spent}g, +${unrest} Unrest, ${pres >= 0 ? `+${pres}` : pres} Prestige).`;
      break;
    }

    case 'burgher_charter_petition:ratify_town_charter': {
      const gold = Math.round(20 * Math.max(0.25, gainM));
      const dev = tier === 'critical_success' ? 4 : tier === 'success' ? 3 : tier === 'partial' ? 1 : 0;
      const loy = -Math.round(6 * costM);
      if (realm) {
        adjustRealmTreasury(realm, monarch, gold, world);
        adjustRealmVassalLoyalty(world, realm.id, monarch?.id, loy);
      }
      if (burg && dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
      outcomeDetail = `Municipal charter sealed (+${gold}g Treasury, +${dev} Development, ${loy} Vassal Loyalty).`;
      break;
    }
    case 'burgher_charter_petition:uphold_feudal_tolls': {
      const loy = Math.round(8 * Math.max(0.25, gainM));
      const unrest = Math.round(9 * costM);
      const pres = Math.round(10 * gainM);
      if (realm) adjustRealmVassalLoyalty(world, realm.id, monarch?.id, loy);
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrest, 0, 100);
      if (monarch) monarch.prestige = (monarch.prestige || 100) + pres;
      outcomeDetail = `Ancient baronial tolls upheld (+${loy} Vassal Loyalty, +${unrest} Burg Unrest, +${pres} Prestige).`;
      break;
    }
    case 'burgher_charter_petition:compromise_assize': {
      const spent = 12;
      const dev = tier === 'critical_success' ? 3 : tier === 'success' ? 2 : tier === 'partial' ? 1 : 0;
      const pres = tier === 'critical_success' ? 20 : tier === 'success' ? 12 : tier === 'partial' ? 5 : -5;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (burg && dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      outcomeDetail = `Royal toll assize enacted (-${spent}g, +${dev} Development, ${pres >= 0 ? `+${pres}` : pres} Prestige).`;
      break;
    }

    case 'coastal_quarantine_alert:quarantine_harbor': {
      const spent = Math.round(15 * (tier === 'critical_success' ? 0.65 : 1));
      const unrestDelta = -Math.round(5 * reliefM);
      const pres = tier === 'critical_success' ? 20 : tier === 'success' ? 12 : tier === 'partial' ? 5 : -6;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrestDelta, 0, 100);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      outcomeDetail = `Harbor sea-boom closed (-${spent}g, ${unrestDelta >= 0 ? `+${unrestDelta}` : unrestDelta} Unrest, ${pres >= 0 ? `+${pres}` : pres} Prestige).`;
      break;
    }
    case 'coastal_quarantine_alert:keep_quays_open': {
      const gold = Math.round(28 * Math.max(0.25, gainM));
      const unrest = Math.round(11 * costM);
      const tyr = tier === 'critical_failure' ? 4 : 2;
      if (realm) {
        adjustRealmTreasury(realm, monarch, gold, world);
        realm.tyranny = clamp((realm.tyranny || 0) + tyr, 0, 100);
      }
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrest, 0, 100);
      outcomeDetail = `Quays remained open for customs tariffs (+${gold}g Treasury, +${unrest} Unrest, +${tyr} Tyranny).`;
      break;
    }
    case 'coastal_quarantine_alert:commission_lazaretto': {
      const spent = 22;
      const dev = tier === 'critical_success' ? 3 : tier === 'success' ? 2 : tier === 'partial' ? 1 : 0;
      const unrestDelta = -Math.round(8 * reliefM);
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (burg) {
        if (dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
        burg.unrest = clamp((burg.unrest || 10) + unrestDelta, 0, 100);
      }
      outcomeDetail = `Timber lazaretto endowed outside the seawall (-${spent}g, +${dev} Development, ${unrestDelta >= 0 ? `+${unrestDelta}` : unrestDelta} Unrest).`;
      break;
    }

    case 'march_border_skirmish:fortify_march': {
      const spent = 20;
      const maa = tier === 'critical_success' ? 18 : tier === 'success' ? 12 : tier === 'partial' ? 6 : 2;
      const pres = tier === 'critical_success' ? 16 : tier === 'success' ? 10 : tier === 'partial' ? 4 : -6;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (monarch) {
        monarch.menAtArms = (monarch.menAtArms || 30) + maa;
        monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      }
      outcomeDetail = `Peel-garrisons mustered along the march (-${spent}g, +${maa} Men-at-Arms, ${pres >= 0 ? `+${pres}` : pres} Prestige).`;
      break;
    }
    case 'march_border_skirmish:demand_wergild_reparations': {
      const gold = Math.round(15 * gainM);
      const pres = tier === 'critical_success' ? 26 : tier === 'success' ? 18 : tier === 'partial' ? 8 : -8;
      const relHit = -Math.round(12 * costM);
      if (realm && gold > 0) adjustRealmTreasury(realm, monarch, gold, world);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      if (realm && neighborRealm) {
        realm.diplomaticRelations = realm.diplomaticRelations || {};
        realm.diplomaticRelations[neighborRealm.id] = clamp((realm.diplomaticRelations[neighborRealm.id] ?? 0) + relHit, -100, 100);
        neighborRealm.diplomaticRelations = neighborRealm.diplomaticRelations || {};
        neighborRealm.diplomaticRelations[realm.id] = clamp((neighborRealm.diplomaticRelations[realm.id] ?? 0) + relHit, -100, 100);
      }
      outcomeDetail = isFailure
        ? `Heralds were rebuffed at ${neighborRealm?.name || 'the rival court'} (${relHit} Relations, ${pres} Prestige).`
        : `Heralds extracted ${gold}g wergild and +${pres} Prestige (${relHit} Relations with ${neighborRealm?.name || 'neighbor'}).`;
      break;
    }
    case 'march_border_skirmish:dispatch_envoys': {
      const spent = 8;
      const relGain = tier === 'critical_success' ? 18 : tier === 'success' ? 12 : tier === 'partial' ? 6 : -6;
      const piety = Math.round(8 * gainM);
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (monarch && piety > 0) monarch.piety = (monarch.piety || 50) + piety;
      if (realm && neighborRealm) {
        realm.diplomaticRelations = realm.diplomaticRelations || {};
        realm.diplomaticRelations[neighborRealm.id] = clamp((realm.diplomaticRelations[neighborRealm.id] ?? 0) + relGain, -100, 100);
        neighborRealm.diplomaticRelations = neighborRealm.diplomaticRelations || {};
        neighborRealm.diplomaticRelations[realm.id] = clamp((neighborRealm.diplomaticRelations[realm.id] ?? 0) + relGain, -100, 100);
      }
      outcomeDetail = `Truce arbiters parleyed (-${spent}g, ${relGain >= 0 ? `+${relGain}` : relGain} Relations, +${piety} Piety).`;
      break;
    }

    case 'sanctuary_pilgrimage_surge:patronize_shrine': {
      const spent = 20;
      const piety = tier === 'critical_success' ? 40 : tier === 'success' ? 28 : tier === 'partial' ? 16 : 6;
      const unrestDelta = -Math.round(8 * reliefM);
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (monarch) monarch.piety = (monarch.piety || 50) + piety;
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrestDelta, 0, 100);
      outcomeDetail = `Pilgrim hospices endowed (-${spent}g, +${piety} Piety, ${unrestDelta >= 0 ? `+${unrestDelta}` : unrestDelta} Unrest).`;
      break;
    }
    case 'sanctuary_pilgrimage_surge:levy_pilgrim_toll': {
      const gold = Math.round(30 * Math.max(0.25, gainM));
      const pietyHit = -Math.round(18 * costM);
      const unrest = Math.round(7 * costM);
      if (realm) adjustRealmTreasury(realm, monarch, gold, world);
      if (monarch) monarch.piety = Math.max(0, (monarch.piety || 50) + pietyHit);
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrest, 0, 100);
      outcomeDetail = `Bridgehead pilgrim tolls yielded +${gold}g (${pietyHit} Piety, +${unrest} Unrest).`;
      break;
    }
    case 'sanctuary_pilgrimage_surge:audit_relic_provenance': {
      const pres = tier === 'critical_success' ? 22 : tier === 'success' ? 14 : tier === 'partial' ? 7 : -6;
      const piety = tier === 'critical_success' ? 18 : tier === 'success' ? 12 : tier === 'partial' ? 5 : -4;
      if (monarch) {
        monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
        monarch.piety = Math.max(0, (monarch.piety || 50) + piety);
      }
      outcomeDetail = isFailure
        ? `Disputed charters divided the synodal inquest (${pres} Prestige, ${piety} Piety).`
        : `Synodal inquest verified the sanctuary charters (+${pres} Prestige, +${piety} Piety).`;
      break;
    }

    case 'court_chronicle_patronage:commission_annals': {
      const spent = 25;
      const pres = tier === 'critical_success' ? 42 : tier === 'success' ? 30 : tier === 'partial' ? 15 : -5;
      const dev = tier === 'critical_success' ? 3 : tier === 'success' ? 2 : tier === 'partial' ? 1 : 0;
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      if (burg && dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
      outcomeDetail = `Chancery scribes inscribed the Great Chronicle (-${spent}g, ${pres >= 0 ? `+${pres}` : pres} Prestige, +${dev} Development).`;
      break;
    }
    case 'court_chronicle_patronage:sponsor_guild_schools': {
      const spent = 18;
      const dev = tier === 'critical_success' ? 5 : tier === 'success' ? 3 : tier === 'partial' ? 2 : 0;
      const piety = Math.round(10 * Math.max(0.2, gainM));
      if (realm) adjustRealmTreasury(realm, monarch, -spent, world);
      if (burg && dev > 0) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 25) + dev);
      if (monarch) monarch.piety = (monarch.piety || 50) + piety;
      outcomeDetail = `Clerk & artisan schools endowed (-${spent}g, +${dev} Development, +${piety} Piety).`;
      break;
    }
    case 'court_chronicle_patronage:austere_treasury': {
      const gold = Math.round(20 * Math.max(0.3, gainM));
      const pres = tier === 'critical_success' ? 0 : tier === 'success' ? -6 : -12;
      if (realm) adjustRealmTreasury(realm, monarch, gold, world);
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) + pres);
      outcomeDetail = `Customs tallies tightened under treasury austerity (+${gold}g Audit Surplus, ${pres} Prestige).`;
      break;
    }

    case 'garrison_pay_arrears:issue_coin_bounty': {
      const spent = 28;
      const exhRelief = Math.round(8 * Math.max(0.25, reliefM));
      const loy = tier === 'critical_success' ? 11 : tier === 'success' ? 7 : tier === 'partial' ? 3 : -2;
      if (realm) {
        adjustRealmTreasury(realm, monarch, -spent, world);
        realm.warExhaustion = Math.max(0, (realm.warExhaustion || 0) - exhRelief);
        adjustRealmVassalLoyalty(world, realm.id, monarch?.id, loy);
      }
      outcomeDetail = `Muster arrears settled (-${spent}g, -${exhRelief} War Exhaustion, ${loy >= 0 ? `+${loy}` : loy} Vassal Loyalty).`;
      break;
    }
    case 'garrison_pay_arrears:billet_on_burghers': {
      const exhRelief = Math.round(6 * Math.max(0.2, reliefM));
      const unrest = Math.round(14 * costM);
      const tyr = tier === 'critical_failure' ? 8 : 5;
      if (realm) {
        realm.warExhaustion = Math.max(0, (realm.warExhaustion || 0) - exhRelief);
        realm.tyranny = clamp((realm.tyranny || 0) + tyr, 0, 100);
      }
      if (burg) burg.unrest = clamp((burg.unrest || 10) + unrest, 0, 100);
      outcomeDetail = `Garrison quartered on burgher homes (-${exhRelief} War Exhaustion, +${unrest} Unrest, +${tyr} Tyranny).`;
      break;
    }
    case 'garrison_pay_arrears:rotational_furlough': {
      const exhRelief = Math.round(6 * Math.max(0.2, reliefM));
      const maaDrop = tier === 'critical_success' ? 4 : isFailure ? 12 : 8;
      const presDrop = tier === 'critical_success' ? 3 : isFailure ? 14 : 8;
      if (realm) realm.warExhaustion = Math.max(0, (realm.warExhaustion || 0) - exhRelief);
      if (monarch) {
        monarch.menAtArms = Math.max(10, (monarch.menAtArms || 30) - maaDrop);
        monarch.prestige = Math.max(0, (monarch.prestige || 100) - presDrop);
      }
      outcomeDetail = `Levies stood down on rotational furlough (-${maaDrop} Men-at-Arms, -${exhRelief} War Exhaustion, -${presDrop} Prestige).`;
      break;
    }
    default:
      outcomeDetail = choice.summary;
      break;
  }

  if (realm) {
    const wScale = computeRealmEventWealthScale(realm);
    outcomeDetail = outcomeDetail.replace(
      /([+-]?)(\d+)g\b/g,
      (_m, sign: string, num: string) => `${sign}${Math.round(Number(num) * wScale)}g`
    );
  }

  pending.splice(idx, 1);
  world.pendingWorldEvents = pending;

  const actorName = monarch?.name || event.actorName || realm?.name || 'The Crown';
  const summary = `${actorName} chose "${choice.label}" (${roll.tierLabel}) — ${outcomeDetail}`;

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: nextDeterministicId(world, 'hist_nat'),
    year: world.currentYear || event.year,
    title: `${event.realmName}: ${event.title}`,
    category: mapCategoryToHistory(event.category),
    description: `${actorName}${resolvedByAI ? ' (Council Decree)' : ''} enacted "${choice.label}": ${outcomeDetail} (${roll.tierLabel}).`,
    primaryActorId: monarch?.id,
    realmId: event.realmId,
    meta: {
      templateId: event.templateId,
      burgId: event.burgId,
      houseName: monarch?.houseName,
      rollOutcomeLabel: roll.tierLabel,
      tier: roll.tier,
    },
  });

  return { resolved: true, summary, roll, outcomeDetail };
}

export function autoResolveForeignOrObserverEvents(world: WorldState): void {
  const pending = [...(world.pendingWorldEvents || [])];
  if (pending.length === 0) return;

  const isGameWithCountry = world.appMode === 'game' && Boolean(world.playerRealmId);
  for (const ev of pending) {
    if (isGameWithCountry && ev.realmId === world.playerRealmId) continue;
    const realm = world.realms?.find((r) => r.id === ev.realmId);
    const monarch = world.characters?.find((c) => c.id === (ev.actorId || realm?.rulerId));
    const chosen = pickAIStrategicEventChoice(ev, monarch, realm, world);
    resolveWorldEventChoice(world, ev.id, chosen.id, true);
  }
}

export function stepNaturalWorldEvents(world: WorldState, monthsDelta: number = 1): void {
  if (!world.realms || world.realms.length === 0) return;
  if (!world.pendingWorldEvents) world.pendingWorldEvents = [];

  // Ensure no foreign or observer-mode events linger in player queue
  autoResolveForeignOrObserverEvents(world);

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  const totalCurMonths = curYear * 12 + curMonth;
  const isRuledPlayerCountry = world.appMode === 'game' && Boolean(world.playerRealmId);

  // Rotate starting offset deterministically by month so every realm has fair event opportunities
  const realmCount = world.realms.length;
  const startOffset = (curYear * 7 + curMonth) % realmCount;
  let generatedThisTick = 0;

  for (let i = 0; i < realmCount; i++) {
    if (generatedThisTick >= 2) break;
    const realm = world.realms[(startOffset + i) % realmCount];
    if (!realm) continue;

    const isPlayerRealm = isRuledPlayerCountry && realm.id === world.playerRealmId;
    if (isPlayerRealm && world.pendingWorldEvents.some((e) => e.realmId === realm.id)) {
      continue;
    }

    const lastTotalMonths =
      realm.lastNaturalEventYear !== undefined
        ? realm.lastNaturalEventYear * 12 + (realm.lastNaturalEventMonth || 1)
        : -9999;
    const cooldownMonths = isPlayerRealm ? 14 : 20;
    if (totalCurMonths - lastTotalMonths < cooldownMonths) continue;

    const baseChance = isPlayerRealm ? 0.22 : 0.12;
    const stepProb = 1 - Math.pow(1 - baseChance, Math.max(1, Math.min(6, monthsDelta)));
    if (worldRand(world, 'nat_realm_trigger', realm.id, 'step') >= stepProb) continue;

    const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
    const candidates = buildEligibleEventCandidates(world, realm, monarch);
    if (candidates.length === 0) continue;

    const picked = candidates[Math.floor(worldRand(world, 'nat_realm_pick', realm.id, 'cand') * candidates.length)];
    const eventObj: PendingWorldEvent = {
      id: nextDeterministicId(world, `wev_${realm.id}`),
      templateId: picked.templateId,
      realmId: realm.id,
      realmName: realm.name,
      actorId: monarch?.id,
      actorName: monarch?.name,
      burgId: picked.burg?.id,
      burgName: picked.burg?.name,
      neighborRealmId: picked.neighborRealm?.id,
      neighborRealmName: picked.neighborRealm?.name,
      year: curYear,
      month: curMonth,
      season: world.currentSeason || 'Spring',
      category: picked.category,
      title: picked.title,
      description: picked.description,
      choices: picked.choices,
    };

    world.pendingWorldEvents.push(eventObj);
    generatedThisTick++;

    if (!isPlayerRealm) {
      const aiChoice = pickAIStrategicEventChoice(eventObj, monarch, realm, world);
      resolveWorldEventChoice(world, eventObj.id, aiChoice.id, true);
    }
  }
}

export function stepClimateEpochAndCataclysms(world: WorldState, monthsDelta: number = 1): void {
  const stepM = Math.max(1, monthsDelta);
  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  const curTotalMonths = curYear * 12 + curMonth;
  const season = world.currentSeason || 'Summer';

  // 1. Initialize & Advance Multi-Year Climate Epochs
  if (!world.climateEpoch) {
    world.climateEpoch = {
      type: 'Temperate Equilibrium',
      startYear: world.settings?.year ?? curYear,
      yearsRemaining: 8 + Math.floor(worldRand(world, 'climate_epoch', 'init', 'dur') * 6),
      harvestMult: 1.0,
      frozenSeaLanes: false,
      winterHeatMult: 1.0,
    };
  } else {
    world.climateEpoch.yearsRemaining -= stepM / 12;
    if (world.climateEpoch.type === 'Great Frost') {
      world.climateEpoch.frozenSeaLanes = season === 'Winter';
    }
    if (world.climateEpoch.yearsRemaining <= 0) {
      const roll = worldRand(world, 'climate_epoch', 'shift', 'roll');
      let nextType: ClimateEpochState['type'] = 'Temperate Equilibrium';
      let nextHarvest = 1.0;
      let nextHeat = 1.0;
      let frozen = false;
      if (roll < 0.45) {
        nextType = 'Temperate Equilibrium';
      } else if (roll < 0.65) {
        nextType = 'Golden Harvest';
        nextHarvest = 1.15;
        nextHeat = 0.9;
      } else if (roll < 0.85) {
        nextType = 'Great Frost';
        nextHarvest = 0.84;
        nextHeat = 1.35;
        frozen = season === 'Winter';
      } else {
        nextType = 'Prolonged Drought';
        nextHarvest = 0.80;
        nextHeat = 1.0;
      }
      world.climateEpoch = {
        type: nextType,
        startYear: curYear,
        yearsRemaining: 6 + Math.floor(worldRand(world, 'climate_epoch', 'shift', 'dur') * 6),
        harvestMult: nextHarvest,
        frozenSeaLanes: frozen,
        winterHeatMult: nextHeat,
      };
      if (nextType !== 'Temperate Equilibrium') {
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: nextDeterministicId(world, 'hist_climate'),
          year: curYear,
          title: `Climate Shift: ${nextType}`,
          category: 'Great Cataclysm',
          description:
            nextType === 'Golden Harvest'
              ? `Warm summers and gentle rains usher in a multi-year ${nextType}, filling granaries across the continent.`
              : nextType === 'Great Frost'
              ? `Bitter northern winds settle over the continent, ushering in a ${nextType} with thin harvests and winter ice.`
              : `Dry springs and parched riverbeds herald a ${nextType}, straining grain yields across lowland shires.`,
          rootCauseTag: 'climate_epoch',
        });
      }
    }
  }

  // 2. Tick Active Disasters
  if (!world.activeDisasters) world.activeDisasters = [];
  for (let i = world.activeDisasters.length - 1; i >= 0; i--) {
    const dis = world.activeDisasters[i];
    dis.monthsRemaining -= stepM;
    if (dis.monthsRemaining <= 0) {
      world.activeDisasters.splice(i, 1);
    }
  }

  // 3. Rare Continental Cataclysm (~18-22 Year Spacing, 20-Yr Per-Realm Cooldown, 60-Yr Volcanic Cooldown)
  const startYear = world.settings?.year ?? 1042;
  if (curYear - startYear < 4 || world.activeDisasters.length > 0 || !world.burgs || world.burgs.length === 0) {
    return;
  }
  const contGapOk =
    world.lastContinentalCataclysmYear === undefined ||
    curYear - world.lastContinentalCataclysmYear >= 18;
  if (!contGapOk) return;

  const triggerProb = 1 - Math.pow(1 - 0.025, Math.min(6, stepM));
  if (worldRand(world, 'cataclysm', 'world', 'trigger') >= triggerProb) return;

  const realmHasRecentCataclysm = (realmId: string) =>
    (world.history || []).some(
      (h) => h.category === 'Great Cataclysm' && h.realmId === realmId && curYear - h.year < 20
    );

  const cellByIdx = new Map<number, (typeof world.cells)[number]>();
  for (const c of world.cells || []) cellByIdx.set(c.index, c);

  const volcanicReady =
    world.lastVolcanicYear === undefined ? curYear - startYear >= 25 : curYear - world.lastVolcanicYear >= 60;

  type CataclysmCandidate = {
    type: ActiveDisaster['type'];
    burg: Burg;
    mitigated: boolean;
    infraName: string;
  };
  const candidates: CataclysmCandidate[] = [];

  for (const b of world.burgs) {
    if (!b.stateId || realmHasRecentCataclysm(b.stateId)) continue;
    const cell = b.cellIndex !== undefined ? cellByIdx.get(b.cellIndex) : undefined;
    const slots = b.buildingSlots || {};

    if ((b.population || 0) >= 7500 || b.type === 'Royal Metropolis' || b.type === 'Market Town' || b.isCapital) {
      const hasWater =
        (slots['mt_cisterns']?.level || 0) >= 1 ||
        (slots['rm_aqueducts']?.level || 0) >= 1 ||
        (slots['cc_guard']?.level || 0) >= 1 ||
        (slots['bf_cistern']?.level || 0) >= 1;
      candidates.push({
        type: 'Great Fire',
        burg: b,
        mitigated: hasWater,
        infraName: 'cisterns and stone aqueducts',
      });
    }
    if (cell?.isRiver || b.settlementSite === 'River Confluence') {
      const hasDikes =
        (slots['fv_tillage']?.level || 0) >= 2 ||
        (slots['tp_seawall']?.level || 0) >= 1 ||
        (slots['mt_walls']?.level || 0) >= 1;
      candidates.push({
        type: 'River Flood',
        burg: b,
        mitigated: hasDikes,
        infraName: 'river embankments and drained channels',
      });
    }
    if (cell?.isCoast || b.type === 'Trade Port' || b.type === 'Fishing Port') {
      const hasSeawall =
        (slots['tp_seawall']?.level || 0) >= 1 || (slots['fp_beacon']?.level || 0) >= 1;
      candidates.push({
        type: 'Storm Surge',
        burg: b,
        mitigated: hasSeawall,
        infraName: 'reinforced seawalls and harbor breakwaters',
      });
    }
    if ((cell?.elevation || 0) > 0.48 || b.settlementSite === 'Mountain Pass' || b.type === 'Mountain Hamlet') {
      const hasAshlar =
        (slots['cc_walls']?.level || 0) >= 2 ||
        (slots['mt_walls']?.level || 0) >= 2 ||
        (slots['bf_walls']?.level || 0) >= 2;
      candidates.push({
        type: 'Earthquake',
        burg: b,
        mitigated: hasAshlar,
        infraName: 'deep-founded ashlar masonry',
      });
      if (volcanicReady && (cell?.elevation || 0) > 0.58) {
        candidates.push({
          type: 'Volcanic Winter',
          burg: b,
          mitigated: (slots['fv_mill']?.level || 0) >= 2,
          infraName: 'vaulted municipal granaries',
        });
      }
    }
    if (b.type === 'Farming Village' || b.type === 'Market Town') {
      const hasGranary =
        (slots['fv_mill']?.level || 0) >= 2 || (slots['fv_tillage']?.level || 0) >= 2;
      candidates.push({
        type: 'Locust Blight',
        burg: b,
        mitigated: hasGranary,
        infraName: 'stone granaries and crop rotation',
      });
    }
  }

  if (candidates.length === 0) return;
  const picked = candidates[Math.floor(worldRand(world, 'cataclysm', 'world', 'pick') * candidates.length)];
  const epicenter = picked.burg;
  const severity: 1 | 2 | 3 = picked.type === 'Volcanic Winter' ? 3 : picked.mitigated ? 1 : worldRand(world, 'cataclysm', epicenter.id, 'sev') < 0.55 ? 2 : 3;

  const affectedBurgs = world.burgs
    .filter(
      (b) =>
        b.id === epicenter.id ||
        b.countyId === epicenter.countyId ||
        (picked.type === 'Volcanic Winter' && Math.hypot(b.x - epicenter.x, b.y - epicenter.y) <= 220)
    )
    .slice(0, picked.type === 'Volcanic Winter' ? 5 : 3);
  const affectedBurgIds = affectedBurgs.map((b) => b.id);
  const affectedCountyIds = Array.from(new Set(affectedBurgs.map((b) => b.countyId).filter(Boolean)));
  const affectedIdSet = new Set(affectedBurgIds);

  // Block overland trade routes touching affected settlements for 4 months
  const blockedRouteIds: string[] = [];
  for (const route of world.tradeNetwork?.routes || []) {
    if (!route.isMaritime && (affectedIdSet.has(route.fromBurgId) || affectedIdSet.has(route.toBurgId))) {
      route.blockedMonthsRemaining = Math.max(route.blockedMonthsRemaining || 0, 4);
      blockedRouteIds.push(route.id);
    }
  }

  const baseMitigationScale = picked.mitigated ? 0.55 : 1.0;
  let totalMortality = 0;
  let totalRefugees = 0;

  for (const ab of affectedBurgs) {
    const polderMitigation =
      picked.type === 'River Flood' && ab.adoptedTechIds?.includes('polder_drainage') ? 0.30 : 1.0;
    const mitigationScale = baseMitigationScale * polderMitigation;
    const devHit = Math.round((14 + severity * 7) * mitigationScale);
    ab.devastation = clamp((ab.devastation || 0) + devHit, 0, 90);
    ab.unrest = clamp((ab.unrest || 0) + Math.round((8 + severity * 4) * mitigationScale), 0, 100);
    ab.reconstructionBoostUntilYear = curYear + 5;

    const bMkt = world.economy?.burgMarkets?.[ab.id];
    if (bMkt?.markets) {
      const foodDrop = (0.18 + severity * 0.08) * mitigationScale;
      if (bMkt.markets['Grain']) {
        bMkt.markets['Grain'].stockpile = Math.max(0, Math.round(bMkt.markets['Grain'].stockpile * (1 - foodDrop) * 10) / 10);
      }
      if (picked.type === 'Great Fire' && bMkt.markets['Timber']) {
        bMkt.markets['Timber'].stockpile = Math.max(0, Math.round(bMkt.markets['Timber'].stockpile * 0.55 * 10) / 10);
      }
    }

    const oldPop = Math.max(200, ab.population || 1500);
    const lossPct = (0.02 + severity * 0.015) * mitigationScale;
    const lostSouls = Math.min(Math.max(0, oldPop - 180), Math.round(oldPop * lossPct));
    const refugeeShare = Math.min(Math.max(0, oldPop - lostSouls - 180), Math.round(oldPop * lossPct * 0.65));
    ab.population = Math.max(180, oldPop - lostSouls - refugeeShare);
    totalMortality += lostSouls;
    totalRefugees += refugeeShare;
  }

  // Conserved Refugee Migration: move displaced citizens into nearby unharmed host burgs without inflating total pop
  if (totalRefugees > 0) {
    const hostBurgs = world.burgs
      .filter((b) => !affectedIdSet.has(b.id) && (b.devastation || 0) < 25)
      .sort((a, b) => Math.hypot(a.x - epicenter.x, a.y - epicenter.y) - Math.hypot(b.x - epicenter.x, b.y - epicenter.y))
      .slice(0, 3);
    if (hostBurgs.length > 0) {
      let remainingRefugees = totalRefugees;
      hostBurgs.forEach((hb, idx) => {
        const share = idx === hostBurgs.length - 1 ? remainingRefugees : Math.round(totalRefugees / hostBurgs.length);
        remainingRefugees = Math.max(0, remainingRefugees - share);
        hb.population = Math.round((hb.population || 1000) + share);
        hb.unrest = clamp((hb.unrest || 0) + 4, 0, 100);
      });
    } else {
      // No safe host city nearby: return displaced survivors back to epicenter rather than losing them
      epicenter.population += totalRefugees;
      totalRefugees = 0;
    }
  }

  if (picked.type === 'Volcanic Winter') {
    world.lastVolcanicYear = curYear;
    if (world.climateEpoch) {
      world.climateEpoch = {
        type: 'Great Frost',
        startYear: curYear,
        yearsRemaining: 3,
        harvestMult: 0.78,
        frozenSeaLanes: true,
        winterHeatMult: 1.45,
      };
    }
  }

  world.lastContinentalCataclysmYear = curYear;
  const histId = nextDeterministicId(world, 'hist_cat');
  const disasterObj: ActiveDisaster = {
    id: `dis_${curYear}_${epicenter.id}`,
    type: picked.type,
    epicenterBurgId: epicenter.id,
    affectedBurgIds,
    affectedCountyIds,
    startYear: curYear,
    monthsRemaining: 4 + severity * 2,
    severity,
    blockedRouteIds,
    causeEventId: histId,
  };
  world.activeDisasters.push(disasterObj);

  const realm = world.realms.find((r) => r.id === epicenter.stateId);
  const mitigationClause = picked.mitigated
    ? ` Existing ${picked.infraName} blunted the worst destruction.`
    : ` Weak municipal defenses magnified the toll.`;
  const refugeeClause =
    totalRefugees > 0 ? ` ${totalRefugees.toLocaleString()} displaced citizens fled to neighboring towns.` : '';
  const routeClause =
    blockedRouteIds.length > 0 ? ` ${blockedRouteIds.length} overland trade road${blockedRouteIds.length === 1 ? '' : 's'} closed temporarily.` : '';

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: histId,
    year: curYear,
    title: `${picked.type} Strikes ${epicenter.name}`,
    category: 'Great Cataclysm',
    description: `A severe ${picked.type.toLowerCase()} struck ${epicenter.name} (${realm?.name || 'the Borderlands'}), claiming ${totalMortality.toLocaleString()} lives.${mitigationClause}${refugeeClause}${routeClause} Five-year timber and stone reconstruction grants were ordered.`,
    realmId: epicenter.stateId,
    primaryActorId: realm?.rulerId,
    rootCauseTag: 'natural_cataclysm',
    meta: {
      burgId: epicenter.id,
      civilianLosses: totalMortality,
      totalCasualties: totalMortality,
    },
  });
}
