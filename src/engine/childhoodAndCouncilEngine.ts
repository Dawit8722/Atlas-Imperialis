import { Character, Realm, WorldState, HistoricalEvent } from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import {
  doesRoleMatchPassion,
  ensureCharacterPassions,
  getSkillPassionMultiplier,
} from './personalityEngine';
import {
  collectAllCharacterTraits,
  grantCharacterTrait,
  isTraitCompatibleWith,
  syncCharacterTraits,
} from './v17TraitDB';

// ============================================================================
// 1. DEFINED MEANING & GAMEPLAY IMPACT OF ALL SIX ATTRIBUTES
// ============================================================================

export type CoreAttributeKey =
  | 'diplomacy'
  | 'martial'
  | 'stewardship'
  | 'intrigue'
  | 'learning'
  | 'prowess';

export interface AttributeDefinition {
  key: CoreAttributeKey;
  label: string;
  short: string;
  meaning: string;
  gameplayImpact: string;
}

export const SIX_ATTRIBUTES_GUIDE: Record<CoreAttributeKey, AttributeDefinition> = {
  diplomacy: {
    key: 'diplomacy',
    label: 'Diplomacy',
    short: 'DIP',
    meaning: 'Persuasion, courtly grace, statecraft, and treaty negotiation.',
    gameplayImpact:
      'Boosts vassal & foreign opinion, alliance/pact acceptance, envoy gains, and monthly prestige.',
  },
  martial: {
    key: 'martial',
    label: 'Martial',
    short: 'MAR',
    meaning: 'Strategic command, troop discipline, logistics, and battlefield leadership.',
    gameplayImpact:
      'Increases levy capacity, army battle power, reinforcement speed, and Marshal efficiency.',
  },
  stewardship: {
    key: 'stewardship',
    label: 'Stewardship',
    short: 'STE',
    meaning: 'Estate management, taxation, civic engineering, and trade oversight.',
    gameplayImpact:
      'Multiplies crown tax revenue, accelerates county development, and raises Steward yield.',
  },
  intrigue: {
    key: 'intrigue',
    label: 'Intrigue',
    short: 'INT',
    meaning: 'Espionage, counter-intelligence, court leverage, and covert schemes.',
    gameplayImpact:
      'Improves scheme success, uncovers hostile plots, strengthens Spymaster counter-espionage.',
  },
  learning: {
    key: 'learning',
    label: 'Learning',
    short: 'LRN',
    meaning: 'Scholarship, theology, medicine, mentorship, and institutional wisdom.',
    gameplayImpact:
      'Governs child education & trait evolution, piety gain, cultural development, and Chaplain work.',
  },
  prowess: {
    key: 'prowess',
    label: 'Prowess',
    short: 'PRW',
    meaning: 'Personal martial skill, swordsmanship, endurance, and battlefield valor.',
    gameplayImpact:
      'Determines single-combat duels, survival in field battles, and Marshal/Champion shock impact.',
  },
};

// ============================================================================
// 2. ROYAL COUNCIL ROLES, SELECTABLE TASKS & ATTRIBUTE EFFECTIVENESS
// ============================================================================

export type CouncilOffice =
  | 'Chancellor'
  | 'Marshal'
  | 'Steward'
  | 'Spymaster'
  | 'Court Chaplain';

export interface CouncilTaskDef {
  id: string;
  label: string;
  shortDesc: string;
}

export interface CouncilOfficeDef {
  office: CouncilOffice;
  primaryAttr: CoreAttributeKey;
  secondaryAttr: CoreAttributeKey;
  defaultTask: string;
  tasks: CouncilTaskDef[];
}

export const COUNCIL_OFFICE_DEFS: Record<CouncilOffice, CouncilOfficeDef> = {
  Chancellor: {
    office: 'Chancellor',
    primaryAttr: 'diplomacy',
    secondaryAttr: 'learning',
    defaultTask: 'domestic_harmony',
    tasks: [
      {
        id: 'domestic_harmony',
        label: 'Harmonize Vassals',
        shortDesc: 'Raises vassal opinion of the Crown and cools faction unrest.',
      },
      {
        id: 'foreign_affairs',
        label: 'Foreign Embassies',
        shortDesc: 'Steadily improves relations with neighboring realms.',
      },
      {
        id: 'crown_prestige',
        label: 'Heraldic Propaganda',
        shortDesc: 'Generates annual dynastic prestige and diplomatic clout.',
      },
    ],
  },
  Marshal: {
    office: 'Marshal',
    primaryAttr: 'martial',
    secondaryAttr: 'prowess',
    defaultTask: 'train_levies',
    tasks: [
      {
        id: 'train_levies',
        label: 'Drill Royal Hosts',
        shortDesc: 'Reinforces active armies, raises morale, and trains squires.',
      },
      {
        id: 'suppress_unrest',
        label: 'Secure Crown Roads',
        shortDesc: 'Reduces stress/banditry and strengthens county garrison readiness.',
      },
      {
        id: 'patrol_roads',
        label: 'Patrol Trade Roads',
        shortDesc: 'Protects merchant caravans and boosts settlement trade connectivity.',
      },
    ],
  },
  Steward: {
    office: 'Steward',
    primaryAttr: 'stewardship',
    secondaryAttr: 'learning',
    defaultTask: 'collect_taxes',
    tasks: [
      {
        id: 'collect_taxes',
        label: 'Collect Crown Taxes',
        shortDesc: 'Generates bonus royal gold scaled directly by Stewardship.',
      },
      {
        id: 'promote_development',
        label: 'Develop Crownlands',
        shortDesc: 'Accelerates county & capital development growth.',
      },
    ],
  },
  Spymaster: {
    office: 'Spymaster',
    primaryAttr: 'intrigue',
    secondaryAttr: 'diplomacy',
    defaultTask: 'disrupt_schemes',
    tasks: [
      {
        id: 'disrupt_schemes',
        label: 'Counter-Espionage',
        shortDesc: 'Slows & exposes hostile murder/coup plots targeting the court.',
      },
      {
        id: 'gather_secrets',
        label: 'Web of Whispers',
        shortDesc: 'Builds court leverage and dread against unruly vassals.',
      },
    ],
  },
  'Court Chaplain': {
    office: 'Court Chaplain',
    primaryAttr: 'learning',
    secondaryAttr: 'diplomacy',
    defaultTask: 'spiritual_guidance',
    tasks: [
      {
        id: 'spiritual_guidance',
        label: 'Spiritual Guidance',
        shortDesc: 'Generates piety and calms sovereign & court stress.',
      },
      {
        id: 'tutor_youths',
        label: 'Palace Academy',
        shortDesc: 'Boosts attribute growth and learning of all children under 21 in the realm.',
      },
    ],
  },
};

function getAttrValue(c: Character, key: CoreAttributeKey): number {
  switch (key) {
    case 'diplomacy':
      return c.baseDiplomacy ?? 8;
    case 'martial':
      return c.baseMartial ?? 8;
    case 'stewardship':
      return c.baseStewardship ?? 8;
    case 'intrigue':
      return c.baseIntrigue ?? 8;
    case 'learning':
      return c.baseLearning ?? 8;
    case 'prowess':
      return c.baseProwess ?? 6;
  }
}

export function evaluateCouncillorEffectiveness(
  c: Character | undefined,
  office: CouncilOffice
): {
  score: number;
  tier: 'Masterful' | 'Competent' | 'Adequate' | 'Weak' | 'Vacant';
  bonusPct: number;
  primaryLabel: string;
  passionMatched?: boolean;
} {
  const def = COUNCIL_OFFICE_DEFS[office];
  if (!c || c.isAlive === false || c.isImprisoned) {
    return {
      score: 0,
      tier: 'Vacant',
      bonusPct: 0,
      primaryLabel: SIX_ATTRIBUTES_GUIDE[def.primaryAttr].short,
      passionMatched: false,
    };
  }
  const pVal = getAttrValue(c, def.primaryAttr);
  const sVal = getAttrValue(c, def.secondaryAttr);
  const baseScore = Math.round(pVal * 0.75 + sVal * 0.25);
  const passion = doesRoleMatchPassion(c);
  const passionMult = passion.matched ? (passion.tier === 2 ? 1.35 : 1.2) : 1.0;
  const score = Math.round(baseScore * passionMult);
  const bonusPct = Math.round(score * 3.5);
  const tier =
    score >= 16
      ? 'Masterful'
      : score >= 12
      ? 'Competent'
      : score >= 8
      ? 'Adequate'
      : 'Weak';
  return {
    score,
    tier,
    bonusPct,
    primaryLabel: SIX_ATTRIBUTES_GUIDE[def.primaryAttr].short,
    passionMatched: passion.matched,
  };
}

/**
 * Runs annual Royal Council actions & Sovereign 6-attribute simulation effects for every realm.
 */
export function runAnnualCouncilAndAttributeEffects(
  world: WorldState,
  year: number,
  prng: PRNG,
  newEvents: HistoricalEvent[]
): void {
  const living = world.characters.filter((c) => c.isAlive !== false);
  const livingById = new Map<string, Character>();
  const courtByRealm = new Map<string, Character[]>();
  for (const c of living) {
    livingById.set(c.id, c);
    if (c.realmId) {
      let arr = courtByRealm.get(c.realmId);
      if (!arr) {
        arr = [];
        courtByRealm.set(c.realmId, arr);
      }
      arr.push(c);
    }
  }

  const burgsByRealm = new Map<string, typeof world.burgs>();
  for (const b of world.burgs || []) {
    if (!b.stateId) continue;
    let arr = burgsByRealm.get(b.stateId);
    if (!arr) {
      arr = [];
      burgsByRealm.set(b.stateId, arr);
    }
    arr.push(b);
  }

  // Build active-war lookup set for O(1) hostile check
  const activeWarPairs = new Set<string>();
  for (const w of world.activeWars || []) {
    activeWarPairs.add(`${w.attackerRealmId}|${w.defenderRealmId}`);
    activeWarPairs.add(`${w.defenderRealmId}|${w.attackerRealmId}`);
  }

  const COUNCIL_ROLES = new Set<string>([
    'Chancellor',
    'Marshal',
    'Steward',
    'Spymaster',
    'Court Chaplain',
  ]);

  for (const realm of world.realms) {
    const monarch = realm.rulerId ? livingById.get(realm.rulerId) : undefined;
    if (!monarch) continue;

    const realmBurgs = burgsByRealm.get(realm.id) || [];

    // A. Sovereign 6-Attribute Direct Simulation Effects (halved if imprisoned)
    const imprisonedScale = monarch.isImprisoned ? 0.35 : 1.0;
    const dip = monarch.baseDiplomacy ?? 10;
    const mar = monarch.baseMartial ?? 10;
    const ste = monarch.baseStewardship ?? 10;
    const intr = monarch.baseIntrigue ?? 10;
    const lrn = monarch.baseLearning ?? 10;
    const prw = monarch.baseProwess ?? 8;

    const crownTaxYield = Math.max(2, Math.round(ste * 1.4 * imprisonedScale));
    const prestigeGain =
      Math.max(2, Math.round((dip * 1.4 + prw * 0.4) * imprisonedScale));
    monarch.prestige = (monarch.prestige || 0) + prestigeGain;
    monarch.piety =
      (monarch.piety || 0) + Math.max(1, Math.round(lrn * 1.1 * imprisonedScale));

    if (realm.treasury !== undefined) {
      const civilShare = Math.round(crownTaxYield * 0.1 * 10) / 10;
      realm.treasury =
        Math.round((realm.treasury + crownTaxYield - civilShare) * 10) / 10;
      monarch.treasury =
        Math.round(((monarch.treasury || 0) + civilShare) * 10) / 10;
    } else {
      monarch.treasury =
        Math.round(((monarch.treasury || 0) + crownTaxYield) * 10) / 10;
    }

    if (!monarch.isImprisoned) {
      // Martial: slight unrest dampening across royal burgs when commanding presence is high
      if (mar >= 13) {
        const pacify = mar >= 18 ? 2 : 1;
        for (const b of realmBurgs) {
          if ((b.unrest || 0) > 5) {
            b.unrest = Math.max(0, Math.round((b.unrest || 0) - pacify));
          }
        }
      }
      // Intrigue: subtle natural dread & vigilance
      if (intr >= 14) {
        monarch.dread = Math.min(100, (monarch.dread || 0) + (intr >= 18 ? 2 : 1));
      }
    }

    // B. Royal Council Active Role Effects
    const realmCourt = courtByRealm.get(realm.id) || [];
    const tasks = realm.councilTasks || {};

    // Passion-matched active councillors enjoy annual Stress relief from working in their calling
    for (const c of realmCourt) {
      if (!c.isImprisoned && COUNCIL_ROLES.has(c.role)) {
        const passion = doesRoleMatchPassion(c);
        if (passion.matched) {
          const relief = passion.tier === 2 ? 20 : 15;
          c.stress = Math.max(0, (c.stress || 0) - relief);
        }
      }
    }

    // 1. CHANCELLOR (Diplomacy + Learning)
    const chancellor = realmCourt.find(
      (c) => c.role === 'Chancellor' && !c.isImprisoned
    );
    if (chancellor) {
      const eff = evaluateCouncillorEffectiveness(chancellor, 'Chancellor');
      const task = tasks.Chancellor || COUNCIL_OFFICE_DEFS.Chancellor.defaultTask;
      if (task === 'domestic_harmony') {
        const opGain = Math.max(1, Math.round(eff.score * 0.35));
        for (const v of realmCourt) {
          if (v.liegeId === monarch.id && v.id !== monarch.id) {
            if (!v.opinions) v.opinions = {};
            v.opinions[monarch.id] = Math.min(
              100,
              (v.opinions[monarch.id] ?? 0) + opGain
            );
          }
        }
      } else if (task === 'foreign_affairs') {
        const gain = Math.max(1, Math.round(eff.score * 0.25));
        if (!realm.diplomaticRelations) realm.diplomaticRelations = {};
        for (const other of world.realms) {
          if (other.id === realm.id) continue;
          if ((realm.enemyRealmIds || []).includes(other.id)) continue;
          if (activeWarPairs.has(`${realm.id}|${other.id}`)) continue;
          realm.diplomaticRelations[other.id] = Math.min(
            100,
            (realm.diplomaticRelations[other.id] ?? 0) + gain
          );
          if (!other.diplomaticRelations) other.diplomaticRelations = {};
          other.diplomaticRelations[realm.id] = Math.min(
            100,
            (other.diplomaticRelations[realm.id] ?? 0) + Math.max(1, Math.floor(gain * 0.5))
          );
        }
      } else {
        monarch.prestige = (monarch.prestige || 0) + eff.score * 4;
      }
    }

    // 2. MARSHAL (Martial + Prowess)
    const marshal = realmCourt.find(
      (c) => c.role === 'Marshal' && !c.isImprisoned
    );
    if (marshal) {
      const eff = evaluateCouncillorEffectiveness(marshal, 'Marshal');
      const task = tasks.Marshal || COUNCIL_OFFICE_DEFS.Marshal.defaultTask;
      if (task === 'train_levies') {
        for (const army of world.armies || []) {
          const cmd = livingById.get(army.commanderId || army.attackerId || '');
          const armyRealmId = (army as { realmId?: string }).realmId || cmd?.realmId;
          if (armyRealmId !== realm.id) continue;
          for (const reg of army.regiments || []) {
            reg.morale = Math.min(
              100,
              reg.morale + Math.max(2, Math.round(eff.score * 0.4))
            );
            reg.count = Math.min(
              reg.maxCount,
              reg.count + Math.round(eff.score * 3)
            );
          }
        }
      } else if (task === 'patrol_roads') {
        for (const b of realmBurgs) {
          b.tradeConnectivity =
            Math.min(
              2.5,
              Math.round(((b.tradeConnectivity || 1.0) + 0.04) * 100) / 100
            );
          if ((b.unrest || 0) > 5) {
            b.unrest = Math.max(
              0,
              Math.round((b.unrest || 0) - Math.max(2, eff.score * 0.25))
            );
          }
        }
      } else {
        for (const b of realmBurgs) {
          if ((b.unrest || 0) > 10) {
            b.unrest = Math.max(
              0,
              Math.round((b.unrest || 0) - Math.max(4, eff.score * 0.5))
            );
          }
        }
        monarch.stress = Math.max(
          0,
          (monarch.stress || 0) - Math.round(eff.score * 0.6)
        );
      }
    }

    // 3. STEWARD (Stewardship + Learning)
    const steward = realmCourt.find(
      (c) => c.role === 'Steward' && !c.isImprisoned
    );
    if (steward) {
      const eff = evaluateCouncillorEffectiveness(steward, 'Steward');
      const task = tasks.Steward || COUNCIL_OFFICE_DEFS.Steward.defaultTask;
      if (task === 'collect_taxes') {
        const taxBonus = Math.max(8, Math.round(eff.score * 3.8));
        if (realm.treasury !== undefined) {
          realm.treasury = Math.round((realm.treasury + taxBonus) * 10) / 10;
          if (realm.budget?.lastReport) {
            realm.budget.lastReport.domainTax =
              Math.round(((realm.budget.lastReport.domainTax || 0) + taxBonus) * 10) /
              10;
          }
        } else {
          monarch.treasury =
            Math.round(((monarch.treasury || 0) + taxBonus) * 10) / 10;
        }
      } else {
        const devGain = Math.max(0.3, Math.round(eff.score * 0.08 * 100) / 100);
        const capBurg = realmBurgs.find((b) => b.id === realm.capitalBurgId);
        if (capBurg && (capBurg.developmentLevel || 25) < 100) {
          capBurg.developmentLevel = Math.min(
            100,
            Math.round(((capBurg.developmentLevel || 25) + devGain) * 100) / 100
          );
        }
        // Spillover growth to provincial burgs
        const provincial = realmBurgs.find(
          (b) => b.id !== realm.capitalBurgId && (b.developmentLevel || 25) < 100
        );
        if (provincial) {
          provincial.developmentLevel = Math.min(
            100,
            Math.round(
              ((provincial.developmentLevel || 25) + devGain * 0.5) * 100
            ) / 100
          );
        }
      }
    }

    // 4. SPYMASTER (Intrigue + Diplomacy)
    const spymaster = realmCourt.find(
      (c) => c.role === 'Spymaster' && !c.isImprisoned
    );
    if (spymaster) {
      const eff = evaluateCouncillorEffectiveness(spymaster, 'Spymaster');
      const task = tasks.Spymaster || COUNCIL_OFFICE_DEFS.Spymaster.defaultTask;
      if (task === 'disrupt_schemes') {
        for (const schemer of living) {
          if (!schemer.activeScheme) continue;
          const target = livingById.get(schemer.activeScheme.targetId);
          if (target?.realmId === realm.id && schemer.id !== spymaster.id) {
            schemer.activeScheme.progress = Math.max(
              0,
              schemer.activeScheme.progress - Math.round(eff.score * 0.8)
            );
            if (prng.next() < eff.score * 0.015) {
              schemer.activeScheme = undefined;
              newEvents.push({
                id: `hist_spy_foil_${spymaster.id}_${schemer.id}_${year}`,
                year,
                title: `Plot Foiled by ${spymaster.name}`,
                category: 'Dynastic Drama',
                description: `Spymaster ${spymaster.name} (Intrigue ${spymaster.baseIntrigue}) uncovered and dismantled ${schemer.name}'s scheme against ${target.name}.`,
                primaryActorId: spymaster.id,
                secondaryActorId: schemer.id,
                realmId: realm.id,
              });
            }
          }
        }
      } else {
        monarch.dread = Math.min(
          100,
          (monarch.dread || 0) + Math.max(1, Math.round(eff.score * 0.3))
        );
        // Web of Whispers: chance to uncover leverage over an unruly vassal or courtier
        if (prng.next() < eff.score * 0.022) {
          const unruly = realmCourt.find(
            (v) =>
              v.id !== monarch.id &&
              v.id !== spymaster.id &&
              (v.opinions?.[monarch.id] ?? 0) < 10
          );
          if (unruly) {
            const hooks = unruly.hooksOnMe || [];
            const reason = `Spymaster Dossier (${spymaster.name})`;
            if (!hooks.some((h) => h.holderId === monarch.id && h.reason === reason)) {
              unruly.hooksOnMe = [
                ...hooks,
                {
                  targetId: unruly.id,
                  targetName: unruly.name,
                  holderId: monarch.id,
                  holderName: monarch.name,
                  type: 'Weak' as const,
                  reason,
                },
              ].slice(-10);
            }
          }
        }
      }
    }

    // 5. COURT CHAPLAIN (Learning + Diplomacy)
    const chaplain = realmCourt.find(
      (c) => c.role === 'Court Chaplain' && !c.isImprisoned
    );
    if (chaplain) {
      const eff = evaluateCouncillorEffectiveness(chaplain, 'Court Chaplain');
      const task =
        tasks['Court Chaplain'] ||
        COUNCIL_OFFICE_DEFS['Court Chaplain'].defaultTask;
      if (task === 'spiritual_guidance') {
        monarch.piety =
          (monarch.piety || 0) + Math.max(5, Math.round(eff.score * 2.5));
        monarch.stress = Math.max(
          0,
          (monarch.stress || 0) - Math.round(eff.score * 0.8)
        );
        for (const c of realmCourt) {
          if (c.id !== monarch.id && (c.stress || 0) > 40) {
            c.stress = Math.max(0, (c.stress || 0) - 4);
          }
        }
      } else {
        monarch.piety =
          (monarch.piety || 0) + Math.max(2, Math.round(eff.score * 0.75));
      }
    }
  }
}

// ============================================================================
// 3. CHILDHOOD GROWTH, EVOLUTION, LEARNING, AGE-21 TRAIT LOCK,
//    FOSTERAGE & APPRENTICESHIP ENGINE
// ============================================================================

const CHILDHOOD_EVOLVING_TRAITS: Record<
  'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning',
  string[]
> = {
  diplomacy: ['Gregarious', 'Compassionate', 'Honest', 'Forgiving', 'Calm'],
  martial: ['Brave', 'Wrathful', 'Stubborn', 'Diligent', 'Ambitious'],
  stewardship: ['Diligent', 'Temperate', 'Just', 'Patient', 'Greedy'],
  intrigue: ['Deceitful', 'Paranoid', 'Ambitious', 'Cynical', 'Callous'],
  learning: ['Patient', 'Calm', 'Humble', 'Zealous', 'Cynical'],
};

const EDUCATION_TIERS: Record<
  'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning',
  [string, string, string, string]
> = {
  diplomacy: [
    'Naive Appeaser',
    'Underhanded Rogue',
    'Charismatic Negotiator',
    'Grey Eminence',
  ],
  martial: [
    'Misguided Warrior',
    'Tough Soldier',
    'Skilled Tactician',
    'Brilliant Strategist',
  ],
  stewardship: [
    'Indulgent Wastrel',
    'Thrifty Clerk',
    'Fortune Builder',
    'Midas Touched',
  ],
  intrigue: [
    'Amateurish Plotter',
    'Flamboyant Trickster',
    'Intricate Webweaver',
    'Elusive Shadow',
  ],
  learning: [
    'Conscientious Scribe',
    'Insightful Thinker',
    'Astute Intellectual',
    'Mastermind Philosopher',
  ],
};

const APPRENTICESHIP_DOMAIN_MAP: Record<
  NonNullable<Character['apprenticeshipType']>,
  {
    focus: 'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning';
    earnedTrait: string;
  }
> = {
  'Squire & Knighthood': { focus: 'martial', earnedTrait: 'Flexible Leader' },
  'Stewardship Guild': { focus: 'stewardship', earnedTrait: 'Architect' },
  'Chancery Clerk': { focus: 'diplomacy', earnedTrait: 'Diplomat' },
  'Scholastic Abbey': { focus: 'learning', earnedTrait: 'Scholar' },
  Shadowcraft: { focus: 'intrigue', earnedTrait: 'Schemer' },
};

export function assignFosterage(
  child: Character,
  guardian: Character,
  world: WorldState
): { success: boolean; summary: string } {
  if (child.age >= 21) {
    return {
      success: false,
      summary: `${child.name} has already come of age (21+) and cannot be fostered.`,
    };
  }
  if (guardian.age < 21 || guardian.isAlive === false || guardian.isImprisoned) {
    return {
      success: false,
      summary: 'Foster guardian must be a free, living adult (age 21+).',
    };
  }
  child.guardianId = guardian.id;
  child.fosterRealmId = guardian.realmId;

  if (!guardian.opinions) guardian.opinions = {};
  if (!child.opinions) child.opinions = {};
  guardian.opinions[child.id] = Math.min(
    100,
    (guardian.opinions[child.id] ?? 0) + 20
  );
  child.opinions[guardian.id] = Math.min(
    100,
    (child.opinions[guardian.id] ?? 0) + 25
  );

  const parent = world.characters.find(
    (c) =>
      (c.id === child.knownFatherId || c.id === child.motherId) &&
      c.isAlive !== false
  );
  if (parent && parent.id !== guardian.id) {
    if (!parent.opinions) parent.opinions = {};
    parent.opinions[guardian.id] = Math.min(
      100,
      (parent.opinions[guardian.id] ?? 0) + 15
    );
    guardian.opinions[parent.id] = Math.min(
      100,
      (guardian.opinions[parent.id] ?? 0) + 15
    );
  }

  if (!world.history) world.history = [];
  world.history.unshift({
    id: `hist_foster_${child.id}_${world.currentYear}_${world.history.length}`,
    year: world.currentYear,
    title: `Fosterage Arranged: ${child.name}`,
    category: 'Dynastic Drama',
    description: `${child.name} (age ${child.age}) was placed in fosterage under the tutelage of ${guardian.name} (Learning ${guardian.baseLearning}).`,
    primaryActorId: child.id,
    secondaryActorId: guardian.id,
    realmId: child.realmId,
  });

  return {
    success: true,
    summary: `${child.name} is now fostered under ${guardian.name} (Learning ${guardian.baseLearning}).`,
  };
}

export function assignApprenticeship(
  youth: Character,
  apprenticeshipType: NonNullable<Character['apprenticeshipType']>,
  master: Character | undefined,
  world: WorldState
): { success: boolean; summary: string } {
  if (youth.age < 10 || youth.age >= 21) {
    return {
      success: false,
      summary: 'Apprenticeships are open to youths aged 10 to 20.',
    };
  }
  youth.apprenticeshipType = apprenticeshipType;
  youth.childhoodFocus = APPRENTICESHIP_DOMAIN_MAP[apprenticeshipType].focus;
  if (master && master.isAlive !== false && !master.isImprisoned) {
    youth.apprenticeshipMasterId = master.id;
    youth.guardianId = youth.guardianId || master.id;
  }

  if (!world.history) world.history = [];
  world.history.unshift({
    id: `hist_appr_${youth.id}_${world.currentYear}_${world.history.length}`,
    year: world.currentYear,
    title: `Apprenticeship Begun: ${youth.name}`,
    category: 'Dynastic Drama',
    description: `${youth.name} (age ${youth.age}) entered a ${apprenticeshipType} apprenticeship${master ? ` under ${master.name}` : ''}.`,
    primaryActorId: youth.id,
    secondaryActorId: master?.id,
    realmId: youth.realmId,
  });

  return {
    success: true,
    summary: `${youth.name} began ${apprenticeshipType} apprenticeship${master ? ` with ${master.name}` : ''}.`,
  };
}

/**
 * Runs annual natural child growth, attribute learning, evolving traits (ages 6-20),
 * and permanent trait locking + education graduation at age 21.
 */
export function runAnnualChildhoodGrowth(
  world: WorldState,
  year: number,
  prng: PRNG,
  newEvents: HistoricalEvent[]
): void {
  const living = world.characters.filter((c) => c.isAlive !== false);
  const livingById = new Map<string, Character>();
  const chaplainByRealm = new Map<string, Character>();
  const realmById = new Map<string, Realm>();

  for (const r of world.realms || []) {
    realmById.set(r.id, r);
  }
  for (const c of living) {
    livingById.set(c.id, c);
    if (c.role === 'Court Chaplain' && !c.isImprisoned && c.realmId) {
      chaplainByRealm.set(c.realmId, c);
    }
  }

  for (const ch of living) {
    // Adults 21+ who have already graduated skip childhood growth
    if (ch.age >= 21 && ch.traitsLockedAt21) {
      continue;
    }

    // Ensure youths under 16 do not prematurely hold unlocked combat commander traits
    if (
      ch.age < 16 &&
      ch.commanderTraits &&
      ch.commanderTraits.length > 0 &&
      !(ch.battlesFought && ch.battlesFought > 0)
    ) {
      ch.commanderTraits = [];
    }

    // Assign a default childhood focus by age 6 if none chosen
    if (ch.age >= 6 && !ch.childhoodFocus) {
      ch.childhoodFocus = prng.pick([
        'diplomacy',
        'martial',
        'stewardship',
        'intrigue',
        'learning',
      ]);
    }

    if (ch.age < 6) continue;

    // Resolve Guardian / Foster Mentor / Master
    const mentor =
      (ch.apprenticeshipMasterId ? livingById.get(ch.apprenticeshipMasterId) : undefined) ||
      (ch.guardianId ? livingById.get(ch.guardianId) : undefined) ||
      (ch.knownFatherId ? livingById.get(ch.knownFatherId) : undefined) ||
      (ch.motherId ? livingById.get(ch.motherId) : undefined);

    const realmId = ch.fosterRealmId || ch.realmId;
    const realm = realmId ? realmById.get(realmId) : undefined;
    const chaplain = realm ? chaplainByRealm.get(realm.id) : undefined;
    const academyBonus =
      realm?.councilTasks?.['Court Chaplain'] === 'tutor_youths' && chaplain
        ? Math.max(1, Math.floor((chaplain.baseLearning ?? 10) / 8))
        : 0;

    const mentorLearning = mentor ? mentor.baseLearning ?? 10 : 8;
    const focus = ch.childhoodFocus || 'stewardship';

    if (ch.age < 21) {
      ensureCharacterPassions(ch);
      const passionMult = getSkillPassionMultiplier(ch, focus);
      const growthChance = Math.min(
        0.95,
        (0.32 + mentorLearning * 0.022 + academyBonus * 0.08) * passionMult
      );

      // Natural annual attribute growth (ages 6..20), boosted by Skill Passion (1.75x / 2.5x)
      if (prng.next() < growthChance) {
        const gain = passionMult >= 2.4 && prng.next() < 0.35 ? 2 : 1;
        if (focus === 'diplomacy')
          ch.baseDiplomacy = Math.min(24, (ch.baseDiplomacy ?? 6) + gain);
        else if (focus === 'martial') {
          ch.baseMartial = Math.min(24, (ch.baseMartial ?? 6) + gain);
          if (ch.age >= 12 && prng.next() < 0.65)
            ch.baseProwess = Math.min(22, (ch.baseProwess ?? 5) + 1);
        } else if (focus === 'stewardship')
          ch.baseStewardship = Math.min(24, (ch.baseStewardship ?? 6) + gain);
        else if (focus === 'intrigue')
          ch.baseIntrigue = Math.min(24, (ch.baseIntrigue ?? 6) + gain);
        else if (focus === 'learning')
          ch.baseLearning = Math.min(24, (ch.baseLearning ?? 6) + gain);
      }

      if (ch.apprenticeshipType === 'Squire & Knighthood' && prng.next() < 0.35) {
        ch.baseProwess = Math.min(22, (ch.baseProwess ?? 6) + 1);
      }

      // Secondary general maturation
      if (prng.next() < 0.35 + academyBonus * 0.05) {
        const secondary = prng.pick([
          'diplomacy',
          'martial',
          'stewardship',
          'intrigue',
          'learning',
        ] as const);
        if (secondary === 'diplomacy')
          ch.baseDiplomacy = Math.min(20, (ch.baseDiplomacy ?? 6) + 1);
        else if (secondary === 'martial')
          ch.baseMartial = Math.min(20, (ch.baseMartial ?? 6) + 1);
        else if (secondary === 'stewardship')
          ch.baseStewardship = Math.min(20, (ch.baseStewardship ?? 6) + 1);
        else if (secondary === 'intrigue')
          ch.baseIntrigue = Math.min(20, (ch.baseIntrigue ?? 6) + 1);
        else ch.baseLearning = Math.min(20, (ch.baseLearning ?? 6) + 1);
      }

      // Evolving Personality Traits between ages 9 and 20 (max 3 core traits, strictly non-conflicting!)
      if (ch.age >= 9 && !ch.traitsLockedAt21 && prng.next() < 0.22) {
        if (!ch.personalityTraits) ch.personalityTraits = [];
        if (!ch.v17Traits) ch.v17Traits = [];
        const pool = CHILDHOOD_EVOLVING_TRAITS[focus];
        const baseTraitsForAdd = collectAllCharacterTraits(ch);
        const baseTraitsForReplace =
          ch.personalityTraits.length >= 3
            ? collectAllCharacterTraits({
                ...ch,
                personalityTraits: ch.personalityTraits.slice(
                  0,
                  ch.personalityTraits.length - 1
                ),
                v17Traits: (ch.v17Traits || []).filter(
                  (t) =>
                    t !== ch.personalityTraits[ch.personalityTraits.length - 1]
                ),
              })
            : baseTraitsForAdd;

        const mentorTraits = mentor?.personalityTraits || [];
        const candidatePool = [
          ...(mentorTraits.length > 0 && prng.next() < 0.45
            ? [prng.pick(mentorTraits)]
            : []),
          ...pool,
        ];
        const chosenTrait = candidatePool.find((t) =>
          isTraitCompatibleWith(
            ch.personalityTraits.length < 3
              ? baseTraitsForAdd
              : baseTraitsForReplace,
            t,
            ch.gender
          )
        );

        if (chosenTrait) {
          if (ch.personalityTraits.length < 3) {
            grantCharacterTrait(ch, chosenTrait, 'personalityTraits');
          } else {
            const replaced =
              ch.personalityTraits[ch.personalityTraits.length - 1];
            ch.personalityTraits[ch.personalityTraits.length - 1] = chosenTrait;
            ch.v17Traits = ch.v17Traits.filter((t) => t !== replaced);
            syncCharacterTraits(ch);
          }
        }
      }
    }

    // COMING OF AGE AT 20->21 (or catching ungraduated 21+ characters):
    // Education graduation, apprenticeship completion & permanent trait lock!
    if (ch.age === 20 || (ch.age >= 21 && !ch.traitsLockedAt21)) {
      ch.traitsLockedAt21 = true;
      const focusStat = getAttrValue(ch, focus);
      const eduScore =
        focusStat + Math.floor(mentorLearning * 0.4) + academyBonus * 2;
      const tierIdx =
        eduScore >= 24 ? 3 : eduScore >= 18 ? 2 : eduScore >= 13 ? 1 : 0;
      const allWithoutEdu = collectAllCharacterTraits({
        ...ch,
        educationTrait: undefined,
      });
      let pickedEduIdx = tierIdx;
      while (
        pickedEduIdx > 0 &&
        !isTraitCompatibleWith(
          allWithoutEdu,
          EDUCATION_TIERS[focus][pickedEduIdx],
          ch.gender
        )
      ) {
        pickedEduIdx--;
      }
      const graduatedEdu = EDUCATION_TIERS[focus][pickedEduIdx];
      const oldEdu = ch.educationTrait;
      ch.educationTrait = graduatedEdu;
      if (!ch.v17Traits) ch.v17Traits = [];
      if (oldEdu && oldEdu !== graduatedEdu) {
        ch.v17Traits = ch.v17Traits.filter((t) => t !== oldEdu);
      }
      if (!ch.v17Traits.includes(graduatedEdu)) ch.v17Traits.push(graduatedEdu);
      syncCharacterTraits(ch);

      let apprenticeNote = '';
      if (ch.apprenticeshipType) {
        const spec = APPRENTICESHIP_DOMAIN_MAP[ch.apprenticeshipType];
        if (ch.apprenticeshipType === 'Squire & Knighthood') {
          const res = grantCharacterTrait(
            ch,
            spec.earnedTrait,
            'commanderTraits'
          );
          ch.baseProwess = Math.min(24, (ch.baseProwess ?? 8) + 2);
          if (res.added) {
            apprenticeNote = ` Completed ${ch.apprenticeshipType} and earned [${spec.earnedTrait}].`;
          }
        } else {
          const res = grantCharacterTrait(
            ch,
            spec.earnedTrait,
            'lifestyleTraits'
          );
          if (res.added) {
            apprenticeNote = ` Completed ${ch.apprenticeshipType} and earned [${spec.earnedTrait}].`;
          }
        }
      }

      newEvents.push({
        id: `hist_coming_of_age_${ch.id}_${year}`,
        year,
        title: `Coming of Age: ${ch.name}`,
        category: 'Dynastic Drama',
        description: `${ch.name} reached maturity (21), locking lifelong traits and graduating as a ${graduatedEdu}${mentor ? ` under ${mentor.name}'s mentorship` : ''}.${apprenticeNote}`,
        primaryActorId: ch.id,
        secondaryActorId: mentor?.id,
        realmId: ch.realmId,
      });
    }
  }
}