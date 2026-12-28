import {
  BorderKind,
  Burg,
  Character,
  CoatOfArmsData,
  County,
  CourtRole,
  LoreEntity,
  Point2D,
  Realm,
  Religion,
  RouteClassification,
  TitleTier,
  WorldState,
} from '../types/world';
import { cloneWorldState } from '../utils/cloneWorldState';
import { makeUniqueId } from '../utils/uniqueId';
import { canAddTrait, collectAllCharacterTraits, syncCharacterTraits } from './v17TraitDB';
import { CHARACTER_TRAITS, getLowerTitleTier, getRealmSovereignRank } from './fantasyTables';
import {
  buildUsedHeraldrySet,
  generateUniqueHouseHeraldry,
  syncWorldBanners,
} from '../utils/heraldryBridge';
import { buildCustomTradeRoute, regenerateTradeRoutes } from './tradeRouteEngine';
import { ReligionEngine, buildFallbackSpecFromLegacyReligion } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import { lowercaseLeadingWord, sanitizeHouseName } from './namingEngine';

export function resolvePlayerRealm(world: WorldState): Realm | undefined {
  if (!world.playerRealmId) return undefined;
  return world.realms.find((r) => r.id === world.playerRealmId);
}

export interface RealmEditPatch {
  name?: string;
  color?: string;
  culture?: string;
  religion?: string;
  government?: string;
  societyType?: string;
  foundingLegend?: string;
  lore?: string;
  heraldry?: CoatOfArmsData;
}

export function updateRealm(
  world: WorldState,
  realmId: string,
  patch: RealmEditPatch
): WorldState {
  const next = cloneWorldState(world);
  const realm = next.realms.find((r) => r.id === realmId);
  if (!realm) return next;

  const oldName = realm.name;
  if (patch.name !== undefined && patch.name.trim()) {
    realm.name = patch.name.trim();
  }
  if (patch.color !== undefined) realm.color = patch.color;
  if (patch.culture !== undefined && patch.culture.trim()) {
    realm.culture = patch.culture.trim();
    const matchedCult = (next.cultures || []).find(
      (c) => c.name.toLowerCase() === realm.culture.toLowerCase() || c.id === realm.culture
    );
    if (matchedCult) realm.cultureId = matchedCult.id;
  }
  if (patch.religion !== undefined && patch.religion.trim()) {
    realm.religion = patch.religion.trim();
    const matchedRel = (next.religions || []).find(
      (r) => r.name.toLowerCase() === realm.religion.toLowerCase() || r.id === realm.religion
    );
    if (matchedRel) realm.religionId = matchedRel.id;
  }
  if (patch.government !== undefined && patch.government.trim()) realm.government = patch.government.trim();
  if (patch.societyType !== undefined && patch.societyType.trim()) realm.societyType = patch.societyType.trim();
  if (patch.foundingLegend !== undefined) realm.foundingLegend = patch.foundingLegend;
  if (patch.lore !== undefined) realm.lore = patch.lore;
  if (patch.heraldry !== undefined) {
    realm.heraldry = patch.heraldry;
    realm.coatOfArms = patch.heraldry;
    realm.customHeraldry = true;
    const monarch = next.characters.find((c) => c.id === realm.rulerId);
    if (monarch && !monarch.customHeraldry) {
      monarch.coatOfArms = patch.heraldry;
    }
  }

  // Cascade culture/religion/title updates to Provinces & LoreEntity
  if (patch.name && patch.name.trim() !== oldName) {
    for (const ch of next.characters) {
      if (ch.realmId === realmId && ch.title && ch.title.includes(oldName)) {
        ch.title = ch.title.split(oldName).join(realm.name);
      }
    }
  }

  // Realm culture & religion are synced to LoreEntity below.

  const ruler = next.characters.find((c) => c.id === realm.rulerId);
  const capital = next.burgs.find((b) => b.id === realm.capitalBurgId);
  const rCounties = next.counties.filter((c) => c.realmId === realm.id);

  const loreId = `lore_${realm.id}`;
  const lore = next.loreEntities.find((e) => e.id === loreId);
  if (lore) {
    lore.name = realm.name;
    lore.summary = `${realm.government} (${realm.societyType || 'Stratified Feudalism'}) ruled by ${ruler?.name || 'the Crown'} from ${capital?.name || 'the Capital'}.`;
    lore.body_markdown = [
      '### Sovereignty & Royal Court',
      `- **Sovereign Monarch**: ${ruler ? ruler.name : 'Unknown'}`,
      `- **Government**: ${realm.government}`,
      `- **Society Type**: ${realm.societyType || 'Stratified Feudalism'}`,
      `- **Seat of Governance**: Citadel of ${capital ? capital.name : 'the Capital'}`,
      `- **Cultural Heritage**: ${realm.culture}`,
      `- **State Religion**: ${realm.religion}`,
      '',
      '### Feudal Fiefdoms',
      `Comprising ${rCounties.length} feudal counties:`,
      ...rCounties.map((c) => `- **${c.name}**: Development Index ${c.development}/100`),
      '',
      '### Founding Legend',
      realm.foundingLegend || realm.lore || 'Forged in the crucible of ancient wars.',
    ].join('\n');
    lore.tags = ['Kingdom', realm.culture, realm.government];
  }

  if (patch.heraldry) {
    syncWorldBanners(next);
  }
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export interface CountyEditPatch {
  name?: string;
  tier?: 'Duchy' | 'County';
  tradition?: string;
  development?: number;
  color?: string;
  culture?: string;
  religion?: string;
  coatOfArms?: CoatOfArmsData;
}

export function updateCounty(
  world: WorldState,
  countyId: string,
  patch: CountyEditPatch
): WorldState {
  const next = cloneWorldState(world);
  const county = next.counties.find((c) => c.id === countyId);
  if (!county) return next;

  const oldName = county.name;
  if (patch.name !== undefined && patch.name.trim()) county.name = patch.name.trim();
  if (patch.tier !== undefined) county.tier = patch.tier;
  if (patch.tradition !== undefined && patch.tradition.trim()) county.tradition = patch.tradition.trim();
  if (patch.development !== undefined && !Number.isNaN(patch.development)) {
    county.development = Math.max(1, Math.min(100, Math.round(patch.development)));
  }
  if (patch.color !== undefined) county.color = patch.color;
  if (patch.culture !== undefined && patch.culture.trim()) {
    const trimmedCulture = patch.culture.trim();
    county.culture = trimmedCulture;
    const matchedCult = (next.cultures || []).find(
      (c) => c.name.toLowerCase() === trimmedCulture.toLowerCase() || c.id === trimmedCulture
    );
    if (matchedCult) county.cultureId = matchedCult.id;
  }
  if (patch.religion !== undefined && patch.religion.trim()) {
    const trimmedReligion = patch.religion.trim();
    county.religion = trimmedReligion;
    const matchedRel = (next.religions || []).find(
      (r) => r.name.toLowerCase() === trimmedReligion.toLowerCase() || r.id === trimmedReligion
    );
    if (matchedRel) county.religionId = matchedRel.id;
  }
  if (patch.coatOfArms !== undefined) {
    county.coatOfArms = patch.coatOfArms;
    county.customHeraldry = true;
  }

  // Sync County <-> Province
  const prov = (next.provinces || []).find((p) => p.id === county.id);
  if (prov) {
    prov.name = county.name;
  }

  // Cascade title & duchyName changes if county/duchy name changed
  if (patch.name && county.name !== oldName) {
    if (county.tier === 'Duchy' || county.duchyId === county.id) {
      county.duchyName = county.name;
      if (county.duchyId) {
        for (const member of next.counties) {
          if (member.duchyId === county.duchyId) {
            member.duchyName = county.name;
          }
        }
      }
    }
    const ruler = next.characters.find((c) => c.id === county.rulerId);
    if (ruler && ruler.title && ruler.title.includes(oldName)) {
      ruler.title = ruler.title.split(oldName).join(county.name);
    }
  }

  // Sync LoreEntity
  const realm = next.realms.find((r) => r.id === county.realmId);
  const ruler = next.characters.find((c) => c.id === county.rulerId);
  const seat = next.burgs.find((b) => b.id === county.capitalBurgId);
  const tierLabel = county.tier === 'Duchy' || county.name.includes('Duchy') ? 'Duchy' : 'County';
  const lore = next.loreEntities.find((e) => e.id === `lore_${county.id}`);
  if (lore) {
    lore.name = county.name;
    lore.summary = `${tierLabel} of ${realm?.name || 'the Crown'}, seated at ${seat?.name || 'its fortress'} (Dev ${county.development || 15}).`;
    lore.body_markdown = [
      '### Feudal Charter & Governance',
      `- **Rank**: ${tierLabel}`,
      `- **Overlord**: ${realm?.name || 'Independent March'}`,
      `- **Ruler**: ${ruler ? `${ruler.title} ${ruler.name}` : 'Vacant Seat'}`,
      `- **Capital Seat**: ${seat?.name || 'Stronghold'}`,
      `- **Tradition**: ${county.tradition}`,
      `- **Development Index**: ${county.development || 15} (${county.cellIndices.length} provinces)`,
    ].join('\n');
    lore.tags = [tierLabel, realm?.name || 'Fief'];
  }

  if (patch.coatOfArms) {
    syncWorldBanners(next);
  }
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export interface HouseEditPatch {
  houseName?: string;
  motto?: string;
  coatOfArms?: CoatOfArmsData;
}

export function updateHouse(
  world: WorldState,
  oldHouseName: string,
  _realmId: string | undefined,
  patch: HouseEditPatch
): WorldState {
  const next = cloneWorldState(world);
  const cleanOld = oldHouseName.trim();
  const cleanNew = sanitizeHouseName(patch.houseName) || sanitizeHouseName(cleanOld) || cleanOld;
  if (!cleanOld) return next;

  const oldLower = cleanOld.toLowerCase();

  for (const ch of next.characters) {
    if ((ch.houseName || '').trim().toLowerCase() === oldLower) {
      ch.houseName = cleanNew;
      if (patch.motto !== undefined) {
        ch.houseMotto = patch.motto;
      }
      if (patch.coatOfArms !== undefined) {
        ch.coatOfArms = patch.coatOfArms;
        ch.customHeraldry = true;
        ch.hasPersonalBanner = true;
      }
      if (cleanNew !== cleanOld && ch.name.includes(`of House ${cleanOld}`)) {
        ch.name = ch.name.split(`of House ${cleanOld}`).join(`of House ${cleanNew}`);
      } else if (cleanNew !== cleanOld && ch.name.includes(cleanOld)) {
        ch.name = ch.name.split(cleanOld).join(cleanNew);
      }

      const charLore = next.loreEntities.find((e) => e.id === `lore_${ch.id}`);
      if (charLore) {
        charLore.name = `${ch.title}: ${ch.name}`;
        charLore.summary = `${ch.role} of House ${ch.houseName} (${ch.aiArchetype}). Driven by ${lowercaseLeadingWord(ch.ambition, 'ambition')}.`;
        if (charLore.tags) {
          charLore.tags = charLore.tags.map((t) => (t.toLowerCase() === oldLower ? cleanNew : t));
        }
      }
    }
  }

  if (next.cadetHouses) {
    for (const key of Object.keys(next.cadetHouses)) {
      const entry = next.cadetHouses[key];
      if (!entry) continue;
      if ((entry.name || '').toLowerCase() === oldLower) {
        entry.name = cleanNew;
        if (patch.coatOfArms !== undefined) {
          entry.coatOfArms = patch.coatOfArms;
        }
      }
      if ((entry.parentDynasty || '').toLowerCase() === oldLower) {
        entry.parentDynasty = cleanNew;
      }
      if ((entry.feudTargetDynasty || '').toLowerCase() === oldLower) {
        entry.feudTargetDynasty = cleanNew;
      }
    }
  }

  if (patch.coatOfArms) {
    for (const realm of next.realms) {
      const monarch = next.characters.find((c) => c.id === realm.rulerId);
      if (monarch && (monarch.houseName || '').trim().toLowerCase() === cleanNew.toLowerCase() && !realm.customHeraldry) {
        realm.heraldry = patch.coatOfArms;
        realm.coatOfArms = patch.coatOfArms;
      }
    }
    syncWorldBanners(next);
  }
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export interface BurgEditPatch {
  name?: string;
  type?: Burg['type'];
  population?: number;
  tradeGood?: string;
  developmentLevel?: number;
  lore?: string;
  culture?: string;
  coatOfArms?: CoatOfArmsData;
  cityPlanConfig?: import('../types/world').CityPlanConfig;
}

export function updateBurg(
  world: WorldState,
  burgId: string,
  patch: BurgEditPatch
): WorldState {
  const next = cloneWorldState(world);
  const burg = next.burgs.find((b) => b.id === burgId);
  if (!burg) return next;

  const oldName = burg.name;
  if (patch.name !== undefined && patch.name.trim()) burg.name = patch.name.trim();
  if (patch.type !== undefined) {
    burg.type = patch.type;
    burg.isCapital = patch.type === 'Capital Citadel';
  }
  if (patch.population !== undefined && !Number.isNaN(patch.population)) {
    burg.population = Math.max(50, Math.round(patch.population));
  }
  if (patch.tradeGood !== undefined && patch.tradeGood.trim()) burg.tradeGood = patch.tradeGood.trim();
  if (patch.developmentLevel !== undefined && !Number.isNaN(patch.developmentLevel)) {
    burg.developmentLevel = Math.max(1, Math.min(100, Math.round(patch.developmentLevel)));
  }
  if (patch.lore !== undefined) burg.lore = patch.lore;
  if (patch.culture !== undefined && patch.culture.trim()) {
    burg.culture = patch.culture.trim();
    const matchedCult = (next.cultures || []).find(
      (c) => c.name.toLowerCase() === burg.culture.toLowerCase() || c.id === burg.culture
    );
    if (matchedCult) burg.cultureId = matchedCult.id;
  }
  if (patch.coatOfArms !== undefined) {
    burg.coatOfArms = patch.coatOfArms;
    burg.customHeraldry = true;
  }
  if (patch.cityPlanConfig !== undefined) {
    burg.cityPlanConfig = {
      ...(burg.cityPlanConfig || {}),
      ...patch.cityPlanConfig,
    };
  }

  // Sync Holding
  const holding = (next.holdings || []).find(
    (h) => h.id === `holding_${burg.id}` || h.id === burg.id || h.name === oldName
  );
  if (holding) {
    holding.name = burg.name;
    if (patch.developmentLevel !== undefined) holding.dev = burg.developmentLevel ?? holding.dev;
    if (patch.type !== undefined) {
      holding.estateType =
        burg.type === 'Capital Citadel' || burg.type === 'Royal Metropolis' || burg.type === 'Border Fortress'
          ? 'Castle'
          : burg.type === 'Ancient Sanctuary'
          ? 'Temple'
          : 'City';
    }
  }

  // Update holder title if it referenced old burg name
  if (patch.name && burg.name !== oldName) {
    for (const ch of next.characters) {
      if (ch.id === burg.ownerId && ch.title && ch.title.includes(oldName)) {
        ch.title = ch.title.split(oldName).join(burg.name);
      }
    }
  }

  // Sync LoreEntity
  const lore = next.loreEntities.find((e) => e.id === `lore_${burg.id}`);
  if (lore) {
    lore.name = `${burg.name} (${burg.type})`;
    lore.summary = `${burg.type} of ${burg.population.toLocaleString()} souls, renowned for ${burg.tradeGood}.`;
    lore.body_markdown = [
      '### Citadel Demographics & Commerce',
      `- **Classification**: ${burg.type}`,
      `- **Population**: ${burg.population.toLocaleString()} souls`,
      `- **Primary Export**: ${burg.tradeGood}`,
      `- **Cultural Identity**: ${burg.culture}`,
      '',
      '### Lore & Architecture',
      burg.lore || 'Ancient ramparts watch over the surrounding marches.',
    ].join('\n');
    lore.tags = ['Citadel', burg.type];
  }

  next.burgRevision = (next.burgRevision || 0) + 1;
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export function deleteBurg(world: WorldState, burgId: string): WorldState {
  const target = world.burgs.find((b) => b.id === burgId);
  if (!target) return world;
  const next = cloneWorldState(world);
  next.burgs = next.burgs.filter((b) => b.id !== burgId);

  // Reassign realm/county capitalBurgId if deleted
  for (const r of next.realms) {
    if (r.capitalBurgId === burgId) {
      const replacement =
        next.burgs.find((b) => b.stateId === r.id && b.isCapital) ||
        next.burgs.find((b) => b.stateId === r.id);
      if (replacement) {
        replacement.isCapital = true;
        r.capitalBurgId = replacement.id;
      } else {
        r.capitalBurgId = '';
      }
    }
  }
  for (const c of next.counties) {
    if (c.capitalBurgId === burgId) {
      const replacement = next.burgs.find((b) => b.countyId === c.id);
      c.capitalBurgId = replacement ? replacement.id : '';
    }
  }

  if (next.holdings) {
    next.holdings = next.holdings.filter((h) => h.id !== burgId && h.id !== `holding_${burgId}`);
  }
  if (next.provinces) {
    for (const p of next.provinces) {
      if (p.holdingIds) {
        p.holdingIds = p.holdingIds.filter((hid) => hid !== burgId && hid !== `holding_${burgId}`);
      }
    }
  }
  if (next.loreEntities) {
    next.loreEntities = next.loreEntities.filter((e) => e.id !== `lore_${burgId}`);
  }
  if (next.tradeNetwork) {
    const removedRouteIds = new Set(
      next.tradeNetwork.routes
        .filter((rt) => rt.fromBurgId === burgId || rt.toBurgId === burgId)
        .map((rt) => rt.id)
    );
    next.tradeNetwork = {
      ...next.tradeNetwork,
      routes: next.tradeNetwork.routes.filter((rt) => !removedRouteIds.has(rt.id)),
      caravans: next.tradeNetwork.caravans.filter((cv) => !removedRouteIds.has(cv.routeId)),
    };
  }

  // Reassign or clear religious holy sites, relics, sacred orders, pilgrimage routes, and army targets
  for (const rel of next.religions || []) {
    if (rel.holySiteBurgId === burgId || rel.centerBurgId === burgId) {
      const alt =
        next.burgs.find((b) => b.religionId === rel.id && b.isCapital) ||
        next.burgs.find((b) => b.religionId === rel.id);
      if (rel.holySiteBurgId === burgId) rel.holySiteBurgId = alt ? alt.id : '';
      if (rel.centerBurgId === burgId) rel.centerBurgId = alt ? alt.id : undefined;
      syncReligionLoreEntry(next, rel);
    }
  }
  for (const relic of next.sacredRelics || []) {
    if (relic.holderBurgId === burgId) {
      const alt =
        next.burgs.find((b) => b.stateId === relic.holderRealmId && b.isCapital) ||
        next.burgs.find((b) => b.religionId === relic.originReligionId);
      if (alt) {
        relic.holderBurgId = alt.id;
        relic.holderRealmId = alt.stateId;
      }
    }
  }
  for (const order of next.sacredOrders || []) {
    if (order.headquartersBurgId === burgId) {
      const alt =
        next.burgs.find((b) => b.religionId === order.religionId && b.isCapital) ||
        next.burgs.find((b) => b.religionId === order.religionId);
      if (alt) order.headquartersBurgId = alt.id;
    }
  }
  if (next.pilgrimageRoutes) {
    next.pilgrimageRoutes = next.pilgrimageRoutes.filter(
      (pr) => pr.fromBurgId !== burgId && pr.toBurgId !== burgId
    );
  }
  if (next.armies) {
    const removedHoldingIds = new Set([burgId, `holding_${burgId}`]);
    for (const army of next.armies) {
      if (removedHoldingIds.has(army.targetHoldingId)) {
        army.targetHoldingId = '';
        army.orderType = 'auto';
      }
    }
  }
  syncReligionFollowerCounts(next);

  next.burgRevision = (next.burgRevision || 0) + 1;
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export interface CharacterEditPatch {
  name?: string;
  age?: number;
  gender?: 'male' | 'female';
  isAlive?: boolean;
  role?: CourtRole;
  title?: string;
  houseName?: string;
  baseDiplomacy?: number;
  baseMartial?: number;
  baseStewardship?: number;
  baseIntrigue?: number;
  baseLearning?: number;
  baseProwess?: number;
  addTrait?: string;
  removeTrait?: string;
  knownFatherId?: string | null;
  motherId?: string | null;
  spouseId?: string | null;
  liegeId?: string | null;
  coatOfArms?: CoatOfArmsData;
}

const clampStat = (val: number) => Math.max(0, Math.min(30, Math.round(val)));

export function updateCharacter(
  world: WorldState,
  charId: string,
  patch: CharacterEditPatch
): { world: WorldState; error?: string } {
  const next = cloneWorldState(world);
  const char = next.characters.find((c) => c.id === charId);
  if (!char) return { world: next, error: 'Character not found.' };

  if (patch.addTrait) {
    const existing = collectAllCharacterTraits(char);
    const check = canAddTrait(existing, patch.addTrait, char.gender);
    if (!check.valid) {
      return { world, error: check.conflict || `Cannot add trait "${patch.addTrait}".` };
    }
    const toRemoveSet = new Set(check.toRemove.map((t) => t.toLowerCase()));
    const shouldKeep = (t: string) => !toRemoveSet.has(t.toLowerCase());
    char.personalityTraits = (char.personalityTraits || []).filter(shouldKeep);
    char.congenitalTraits = (char.congenitalTraits || []).filter(shouldKeep);
    char.physicalHealthTraits = (char.physicalHealthTraits || []).filter(shouldKeep);
    char.commanderTraits = (char.commanderTraits || []).filter(shouldKeep);
    char.lifestyleTraits = (char.lifestyleTraits || []).filter(shouldKeep);
    char.v17Traits = (char.v17Traits || []).filter(shouldKeep);
    if (char.educationTrait && toRemoveSet.has(char.educationTrait.toLowerCase())) {
      char.educationTrait = undefined;
    }
    if (char.statusTrait && toRemoveSet.has(char.statusTrait.toLowerCase())) {
      char.statusTrait = undefined;
    }
    if (char.stressCopingMechanism && toRemoveSet.has(char.stressCopingMechanism.toLowerCase())) {
      char.stressCopingMechanism = undefined;
    }
    char.v17Traits.push(patch.addTrait);
    const matchedCatalog = CHARACTER_TRAITS.find(
      (t) => t.name.toLowerCase() === patch.addTrait!.toLowerCase() || t.id === patch.addTrait
    );
    if (matchedCatalog?.category === 'personality' && !char.personalityTraits.includes(patch.addTrait)) {
      char.personalityTraits.push(patch.addTrait);
    } else if (matchedCatalog?.category === 'congenital' && !char.congenitalTraits.includes(patch.addTrait)) {
      char.congenitalTraits.push(patch.addTrait);
    } else if ((matchedCatalog?.category === 'health' || matchedCatalog?.category === 'physical') && !char.physicalHealthTraits.includes(patch.addTrait)) {
      char.physicalHealthTraits.push(patch.addTrait);
    } else if (matchedCatalog?.category === 'commander' && !char.commanderTraits.includes(patch.addTrait)) {
      char.commanderTraits.push(patch.addTrait);
    } else if ((matchedCatalog?.category === 'lifestyle' || matchedCatalog?.category === 'fame') && !char.lifestyleTraits.includes(patch.addTrait)) {
      char.lifestyleTraits.push(patch.addTrait);
    } else if (matchedCatalog?.category === 'education') {
      char.educationTrait = patch.addTrait;
    } else if (matchedCatalog?.category === 'status') {
      char.statusTrait = patch.addTrait;
    }
    if (patch.addTrait === 'Pregnant') {
      if (!char.physicalHealthTraits.includes('Pregnant')) {
        char.physicalHealthTraits.push('Pregnant');
      }
      if (char.monthsPregnant === undefined || char.monthsPregnant < 0) {
        char.monthsPregnant = 0;
      }
      if (!char.pregnantBy) {
        char.pregnantBy = char.spouseId || char.loverId;
      }
    }
    syncCharacterTraits(char);
  }

  if (patch.removeTrait) {
    const rem = patch.removeTrait;
    char.personalityTraits = (char.personalityTraits || []).filter((t) => t !== rem);
    char.congenitalTraits = (char.congenitalTraits || []).filter((t) => t !== rem);
    char.physicalHealthTraits = (char.physicalHealthTraits || []).filter((t) => t !== rem);
    char.commanderTraits = (char.commanderTraits || []).filter((t) => t !== rem);
    char.lifestyleTraits = (char.lifestyleTraits || []).filter((t) => t !== rem);
    char.v17Traits = (char.v17Traits || []).filter((t) => t !== rem);
    if (char.educationTrait === rem) char.educationTrait = undefined;
    if (char.statusTrait === rem) char.statusTrait = undefined;
    if (rem === 'Pregnant') {
      char.monthsPregnant = undefined;
      char.pregnantBy = undefined;
      char.conceivedInWedlockWith = undefined;
    }
    syncCharacterTraits(char);
  }

  if (patch.name !== undefined && patch.name.trim()) char.name = patch.name.trim();
  if (patch.age !== undefined && !Number.isNaN(patch.age)) {
    char.age = Math.max(0, Math.min(120, Math.round(patch.age)));
    char.birthYear = next.currentYear - char.age;
  }
  if (patch.gender !== undefined) char.gender = patch.gender;
  if (patch.isAlive !== undefined) {
    char.isAlive = patch.isAlive;
    if (!patch.isAlive && !char.deathYear) {
      char.deathYear = next.currentYear;
      char.causeOfDeath = char.causeOfDeath || 'Entered into the Ancestral Rolls';
    } else if (patch.isAlive) {
      char.deathYear = undefined;
    }
  }
  if (patch.role !== undefined) char.role = patch.role;
  if (patch.title !== undefined && patch.title.trim()) char.title = patch.title.trim();
  if (patch.houseName !== undefined && sanitizeHouseName(patch.houseName)) {
    char.houseName = sanitizeHouseName(patch.houseName);
  }
  if (patch.baseDiplomacy !== undefined) char.baseDiplomacy = clampStat(patch.baseDiplomacy);
  if (patch.baseMartial !== undefined) char.baseMartial = clampStat(patch.baseMartial);
  if (patch.baseStewardship !== undefined) char.baseStewardship = clampStat(patch.baseStewardship);
  if (patch.baseIntrigue !== undefined) char.baseIntrigue = clampStat(patch.baseIntrigue);
  if (patch.baseLearning !== undefined) char.baseLearning = clampStat(patch.baseLearning);
  if (patch.baseProwess !== undefined) char.baseProwess = clampStat(patch.baseProwess);
  if (patch.coatOfArms !== undefined) {
    char.coatOfArms = patch.coatOfArms;
    char.hasPersonalBanner = true;
    char.customHeraldry = true;
  }
  if (patch.name !== undefined && patch.name.trim()) {
    for (const army of next.armies || []) {
      if (army.commanderId === char.id) {
        army.commanderName = char.name;
      }
    }
  }

  if (patch.knownFatherId !== undefined) {
    char.knownFatherId = patch.knownFatherId || undefined;
    if (char.knownFatherId) {
      const father = next.characters.find((c) => c.id === char.knownFatherId);
      if (father) {
        father.children = Array.from(new Set([...(father.children || []), char.id]));
      }
    }
  }
  if (patch.motherId !== undefined) {
    char.motherId = patch.motherId || undefined;
    if (char.motherId) {
      const mother = next.characters.find((c) => c.id === char.motherId);
      if (mother) {
        mother.children = Array.from(new Set([...(mother.children || []), char.id]));
      }
    }
  }
  if (patch.spouseId !== undefined) {
    if (char.spouseId && char.spouseId !== patch.spouseId) {
      const oldSpouse = next.characters.find((c) => c.id === char.spouseId);
      if (oldSpouse && oldSpouse.spouseId === char.id) oldSpouse.spouseId = undefined;
    }
    char.spouseId = patch.spouseId || undefined;
    if (char.spouseId) {
      const newSpouse = next.characters.find((c) => c.id === char.spouseId);
      if (newSpouse) {
        if (newSpouse.spouseId && newSpouse.spouseId !== char.id) {
          const displaced = next.characters.find((c) => c.id === newSpouse.spouseId);
          if (displaced && displaced.spouseId === newSpouse.id) {
            displaced.spouseId = undefined;
          }
        }
        newSpouse.spouseId = char.id;
      }
    }
  }
  if (patch.liegeId !== undefined) {
    char.liegeId = patch.liegeId || undefined;
  }

  const realm = next.realms.find((r) => r.id === char.realmId);
  const lore = next.loreEntities.find((e) => e.id === `lore_${char.id}`);
  if (lore) {
    lore.name = `${char.title}: ${char.name}`;
    lore.summary = `${char.role} of House ${char.houseName} (${char.aiArchetype}). Driven by ${lowercaseLeadingWord(char.ambition, 'ambition')}.`;
    lore.tags = ['Character', char.houseName, char.role, char.aiArchetype];
    lore.stateId = realm?.id || char.realmId;
  }

  if (patch.coatOfArms !== undefined) {
    syncWorldBanners(next);
  }
  next.paintRevision = (next.paintRevision || 0) + 1;
  return { world: next };
}

export interface CreateCustomCharacterInput {
  name: string;
  houseName: string;
  houseMotto?: string;
  realmId: string;
  role: CourtRole;
  title?: string;
  gender: 'male' | 'female';
  age: number;
  isAlive?: boolean;
  knownFatherId?: string;
  motherId?: string;
  spouseId?: string;
  causeOfDeath?: string;
}

export function createCustomCharacter(
  world: WorldState,
  input: CreateCustomCharacterInput
): WorldState {
  const next = cloneWorldState(world);
  const id = makeUniqueId('char_custom');
  const alive = input.isAlive !== false;
  const age = Math.max(0, Math.min(120, Math.round(input.age)));
  const realm = next.realms.find((r) => r.id === input.realmId) || next.realms[0];
  const existingHouseMember = next.characters.find(
    (c) => c.houseName?.toLowerCase() === input.houseName.trim().toLowerCase()
  );

  const sovTier: TitleTier = realm
    ? getRealmSovereignRank(realm, input.gender).titleTier
    : 'King';
  const rawTier: TitleTier =
    input.role === 'Monarch'
      ? sovTier
      : input.role === 'Vassal Duke'
      ? 'Duke'
      : input.role === 'Vassal Count'
      ? 'Count'
      : input.role === 'Lord Mayor'
      ? 'Mayor'
      : 'Baron';
  const resolvedTier: TitleTier =
    input.role === 'Monarch' ? sovTier : getLowerTitleTier(sovTier, rawTier);

  const cleanCustomHouse = sanitizeHouseName(input.houseName) || 'Aldercrest';
  const newChar: Character = {
    id,
    name: input.name.trim(),
    houseName: cleanCustomHouse,
    houseMotto: input.houseMotto?.trim() || existingHouseMember?.houseMotto || 'Honor & Steel',
    title: input.title?.trim() || `${input.role} of House ${cleanCustomHouse}`,
    role: input.role,
    titleTier: resolvedTier,
    gender: input.gender,
    age,
    birthYear: next.currentYear - age,
    deathYear: alive ? undefined : next.currentYear - Math.max(1, Math.min(40, Math.floor(age * 0.2))),
    causeOfDeath: alive ? undefined : input.causeOfDeath || 'Passed into the ancestral chronicles',
    isAlive: alive,
    realmId: realm?.id || input.realmId,
    liegeId: realm?.rulerId,
    knownFatherId: input.knownFatherId || undefined,
    motherId: input.motherId || undefined,
    spouseId: input.spouseId || undefined,
    baseDiplomacy: 9,
    baseMartial: 9,
    baseStewardship: 9,
    baseIntrigue: 8,
    baseLearning: 8,
    baseProwess: 10,
    personalityTraits: ['Brave', 'Stubborn'],
    educationTrait: 'Skilled Tactician',
    congenitalTraits: [],
    physicalHealthTraits: [],
    commanderTraits: [],
    lifestyleTraits: [],
    v17Traits: ['Brave', 'Stubborn', 'Skilled Tactician'],
    aiArchetype: 'Honorable Paragon',
    stress: 10,
    stressLevel: 0,
    dread: 15,
    prestige: 220,
    piety: 110,
    treasury: 120,
    ambition: 'Preserve the Lineage',
    tragicFlaw: 'Excessive Pride',
    darkSecret: 'Guards a forgotten ancestral compact.',
    sacredOath: 'To defend the ancestral banner without falter.',
    knownSecrets: [],
    hooksHeld: [],
    hooksOnMe: [],
    opinions: {},
    coatOfArms: existingHouseMember?.coatOfArms || realm?.heraldry,
  };

  syncCharacterTraits(newChar);
  next.characters.push(newChar);

  if (newChar.knownFatherId) {
    const father = next.characters.find((c) => c.id === newChar.knownFatherId);
    if (father) father.children = Array.from(new Set([...(father.children || []), newChar.id]));
  }
  if (newChar.motherId) {
    const mother = next.characters.find((c) => c.id === newChar.motherId);
    if (mother) mother.children = Array.from(new Set([...(mother.children || []), newChar.id]));
  }
  if (newChar.spouseId) {
    const spouse = next.characters.find((c) => c.id === newChar.spouseId);
    if (spouse) spouse.spouseId = newChar.id;
  }

  next.loreEntities.unshift({
    id: `lore_${newChar.id}`,
    category: 'Dynasties & Dramatis Personae',
    name: `${newChar.title}: ${newChar.name}`,
    summary: `${newChar.role} of House ${newChar.houseName}.`,
    body_markdown: `### Dramatis Persona\n- **House**: **${newChar.houseName}**\n- **Station**: ${newChar.role}\n- **Motto**: *"${newChar.houseMotto}"*`,
    characterId: newChar.id,
    stateId: newChar.realmId,
    tags: ['Character', newChar.houseName, newChar.role],
  });

  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export function upsertLoreEntity(world: WorldState, entity: LoreEntity): WorldState {
  const next = cloneWorldState(world);
  const idx = next.loreEntities.findIndex((e) => e.id === entity.id);
  if (idx >= 0) {
    next.loreEntities[idx] = { ...entity };
  } else {
    next.loreEntities.unshift({ ...entity });
  }
  return next;
}

export function deleteLoreEntity(world: WorldState, entityId: string): WorldState {
  const next = cloneWorldState(world);
  next.loreEntities = next.loreEntities.filter((e) => e.id !== entityId);
  return next;
}

export function addCustomBorderEdge(
  world: WorldState,
  kind: BorderKind,
  points: Point2D[],
  label?: string
): WorldState {
  if (!points || points.length < 2) return world;
  const next = cloneWorldState(world);
  const existing = next.customBorders ? [...next.customBorders] : [];
  existing.push({
    id: makeUniqueId('border'),
    kind,
    points: points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
    label: label?.trim() || undefined,
  });
  next.customBorders = existing;
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export function deleteCustomBorderEdge(world: WorldState, borderId: string): WorldState {
  const next = cloneWorldState(world);
  next.customBorders = (next.customBorders || []).filter((b) => b.id !== borderId);
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export function clearAllCustomBorders(world: WorldState): WorldState {
  const next = cloneWorldState(world);
  next.customBorders = [];
  next.borderKindOverrides = {};
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export function addCustomTradeRoute(
  world: WorldState,
  points: Point2D[],
  routeType: RouteClassification = 'Merchant Road',
  options?: { snapToBurgs?: boolean; usePathfinding?: boolean }
): WorldState {
  const built = buildCustomTradeRoute(world, points, routeType, options);
  if (!built) return world;
  const next = cloneWorldState(world);
  const network = next.tradeNetwork
    ? {
        ...next.tradeNetwork,
        routes: [...next.tradeNetwork.routes, built.route],
        caravans: [...next.tradeNetwork.caravans, built.caravan],
      }
    : {
        routes: [built.route],
        caravans: [built.caravan],
        tradeHubs: [],
      };
  next.tradeNetwork = network;
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export function deleteTradeRoute(world: WorldState, routeId: string): WorldState {
  if (!world.tradeNetwork) return world;
  const next = cloneWorldState(world);
  if (!next.tradeNetwork) return next;
  next.tradeNetwork = {
    ...next.tradeNetwork,
    routes: next.tradeNetwork.routes.filter((r) => r.id !== routeId),
    caravans: next.tradeNetwork.caravans.filter((c) => c.routeId !== routeId),
  };
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export function regenerateWorldTradeRoutes(
  world: WorldState,
  scope: 'all' | 'overland' | 'maritime' = 'all',
  preserveCustom = true
): WorldState {
  const next = cloneWorldState(world);
  next.tradeNetwork = regenerateTradeRoutes(world, scope, preserveCustom);
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export interface CultureEditPatch {
  name?: string;
  ethos?: string;
  heritage?: string;
  languageGroup?: string;
  color?: string;
}

export function updateCulture(
  world: WorldState,
  cultureNameOrId: string,
  patch: CultureEditPatch
): WorldState {
  const next = cloneWorldState(world);
  const cleanOld = cultureNameOrId.trim();
  if (!cleanOld) return next;
  const oldLower = cleanOld.toLowerCase();
  const culture = (next.cultures || []).find(
    (c) => c.id === cleanOld || c.name.trim().toLowerCase() === oldLower
  );
  const prevName = culture?.name || cleanOld;
  const nextName = patch.name !== undefined && patch.name.trim() ? patch.name.trim() : prevName;

  if (culture) {
    culture.name = nextName;
    if (patch.ethos !== undefined && patch.ethos.trim()) culture.ethos = patch.ethos.trim();
    if (patch.heritage !== undefined && patch.heritage.trim()) culture.heritage = patch.heritage.trim();
    if (patch.languageGroup !== undefined && patch.languageGroup.trim()) culture.languageGroup = patch.languageGroup.trim();
    if (patch.color !== undefined) culture.color = patch.color;
    if (culture.proceduralSpec) {
      culture.proceduralSpec.name = nextName;
    }
    CultureEngine.clearCache();
  }

  if (nextName !== prevName) {
    const prevLower = prevName.toLowerCase();
    for (const r of next.realms || []) {
      if ((r.culture || '').trim().toLowerCase() === prevLower) {
        r.culture = nextName;
        if (culture) r.cultureId = culture.id;
      }
    }
    for (const c of next.counties || []) {
      if ((c.culture || '').trim().toLowerCase() === prevLower) {
        c.culture = nextName;
        if (culture) c.cultureId = culture.id;
      }
    }
    for (const b of next.burgs || []) {
      if ((b.culture || '').trim().toLowerCase() === prevLower) {
        b.culture = nextName;
        if (culture) b.cultureId = culture.id;
      }
    }
    for (const lore of next.loreEntities || []) {
      if (lore.tags) {
        lore.tags = lore.tags.map((t) => (t.toLowerCase() === prevLower ? nextName : t));
      }
      if (culture && lore.id === `lore_${culture.id}`) {
        lore.name = nextName;
      }
    }
  }

  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export interface ReligionEditPatch {
  name?: string;
  deity?: string;
  theologyFamily?: string;
  clergyTitle?: string;
  sacredText?: string;
  pilgrimageRite?: string;
  doctrine?: string;
  sacredMyth?: string;
  holySiteBurgId?: string;
  symbol?: string;
  color?: string;
  tenets?: string[];
  zealousness?: number;
}

function syncReligionFollowerCounts(next: WorldState): void {
  const counts = new Map<string, number>();
  for (const b of next.burgs || []) {
    if (b.religionId) counts.set(b.religionId, (counts.get(b.religionId) || 0) + 1);
    if (b.minorityReligionId && b.minorityReligionId !== b.religionId) {
      counts.set(b.minorityReligionId, (counts.get(b.minorityReligionId) || 0) + 1);
    }
  }
  for (const rel of next.religions || []) {
    rel.followerBurgsCount = counts.get(rel.id) || 0;
  }
}

function syncReligionLoreEntry(next: WorldState, religion: Religion, prevName?: string): void {
  if (!next.loreEntities) next.loreEntities = [];
  const holyBurg = (next.burgs || []).find((b) => b.id === religion.holySiteBurgId);
  const holySiteName = holyBurg?.name || 'Uncharted Sanctuary';
  const loreId = `lore_${religion.id}`;
  const prevLower = (prevName || religion.name).trim().toLowerCase();

  const summary = `${religion.theologyFamily || 'Sacred Tradition'} devoted to ${religion.deity}. ${religion.doctrine}.`;
  const details = [
    `- **Theological Tradition**: ${religion.theologyFamily || 'Orthodox Liturgical Faith'}`,
    `- **Supreme Deity / Principle**: ${religion.deity}`,
    `- **High Clergy Title**: ${religion.clergyTitle || 'High Prelate'}`,
    `- **Sacred Scripture**: ${religion.sacredText || 'Sacred Canon'}`,
    `- **Core Tenets**: ${(religion.tenets || []).join(' · ') || religion.doctrine}`,
    `- **Sacred Seat / Holy Site**: ${holySiteName}`,
    `- **Pilgrimage Rite**: ${religion.pilgrimageRite || 'Seasonal Devotional Pilgrimage'}`,
    `- **Doctrine & Zealousness**: ${religion.doctrine} (Zeal ${Math.round(religion.zealousness ?? 55)}/100)`,
  ];
  const body_markdown = `${details.join('\n')}${religion.sacredMyth ? `\n\n### Sacred Founding Myth\n${religion.sacredMyth}` : ''}`;

  const existing = next.loreEntities.find(
    (l) => l.id === loreId || (l.category === 'Religions & Pantheons' && l.name.trim().toLowerCase() === prevLower)
  );
  if (existing) {
    existing.name = religion.name;
    existing.summary = summary;
    existing.body_markdown = body_markdown;
    existing.tags = ['Religion', religion.theologyFamily || 'Theology'];
  } else {
    next.loreEntities.push({
      id: loreId,
      name: religion.name,
      category: 'Religions & Pantheons',
      summary,
      body_markdown,
      tags: ['Religion', religion.theologyFamily || 'Theology'],
    });
  }
}

export function updateReligion(
  world: WorldState,
  religionNameOrId: string,
  patch: ReligionEditPatch
): WorldState {
  const next = cloneWorldState(world);
  const cleanOld = religionNameOrId.trim();
  if (!cleanOld) return next;
  const oldLower = cleanOld.toLowerCase();
  const religion = (next.religions || []).find(
    (r) => r.id === cleanOld || r.name.trim().toLowerCase() === oldLower
  );
  const prevName = religion?.name || cleanOld;
  const nextName = patch.name !== undefined && patch.name.trim() ? patch.name.trim() : prevName;

  if (religion) {
    religion.name = nextName;
    if (patch.deity !== undefined && patch.deity.trim()) religion.deity = patch.deity.trim();
    if (patch.theologyFamily !== undefined && patch.theologyFamily.trim()) {
      religion.theologyFamily = patch.theologyFamily.trim();
    }
    if (patch.clergyTitle !== undefined && patch.clergyTitle.trim()) religion.clergyTitle = patch.clergyTitle.trim();
    if (patch.sacredText !== undefined) religion.sacredText = patch.sacredText.trim() || undefined;
    if (patch.pilgrimageRite !== undefined) religion.pilgrimageRite = patch.pilgrimageRite.trim() || undefined;
    if (patch.sacredMyth !== undefined && patch.sacredMyth.trim()) religion.sacredMyth = patch.sacredMyth.trim();
    if (patch.holySiteBurgId !== undefined) {
      religion.holySiteBurgId = patch.holySiteBurgId;
      religion.centerBurgId = patch.holySiteBurgId || undefined;
    }
    if (patch.symbol !== undefined && patch.symbol.trim()) religion.symbol = patch.symbol.trim();
    if (patch.color !== undefined) religion.color = patch.color;
    if (patch.tenets !== undefined) {
      religion.tenets = patch.tenets.map((t) => t.trim()).filter(Boolean);
    }
    if (patch.doctrine !== undefined && patch.doctrine.trim()) {
      religion.doctrine = patch.doctrine.trim();
    } else if (patch.tenets !== undefined || patch.theologyFamily !== undefined) {
      const famRoot = (religion.theologyFamily || 'Sacred').split(/[,\s]+/)[0] || 'Sacred';
      const tenetList = religion.tenets || [];
      religion.doctrine = tenetList.length > 0 ? `${famRoot}, ${tenetList.join(', ')}` : famRoot;
    }
    if (patch.zealousness !== undefined && Number.isFinite(patch.zealousness)) {
      religion.zealousness = Math.max(0, Math.min(100, Math.round(patch.zealousness)));
    }
    if (religion.proceduralSpec) {
      religion.proceduralSpec.customName = religion.name;
      religion.proceduralSpec.centerBurgId = religion.centerBurgId || religion.holySiteBurgId || undefined;
    }
    syncReligionLoreEntry(next, religion, prevName);
    ReligionEngine.clearCache();
  }

  if (nextName !== prevName) {
    const prevLower = prevName.toLowerCase();
    for (const r of next.realms || []) {
      if ((r.religion || '').trim().toLowerCase() === prevLower) {
        r.religion = nextName;
        if (religion) r.religionId = religion.id;
      }
    }
    for (const c of next.counties || []) {
      if ((c.religion || '').trim().toLowerCase() === prevLower) {
        c.religion = nextName;
        if (religion) c.religionId = religion.id;
      }
    }
    for (const lore of next.loreEntities || []) {
      if (lore.tags) {
        lore.tags = lore.tags.map((t) => (t.toLowerCase() === prevLower ? nextName : t));
      }
      if (religion && lore.id === `lore_${religion.id}`) {
        lore.name = nextName;
      }
    }
  }

  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export function createReligion(
  world: WorldState,
  input: Omit<Religion, 'id'> & {
    assignRealmIds?: string[];
    assignCountyIds?: string[];
    cascadeRealmCounties?: boolean;
  }
): { world: WorldState; religion: Religion } {
  const next = cloneWorldState(world);
  if (!next.religions) next.religions = [];

  const baseName = (input.name || 'New Sacred Faith').trim();
  const existingNames = new Set(next.religions.map((r) => r.name.trim().toLowerCase()));
  let uniqueName = baseName;
  let suffix = 2;
  while (existingNames.has(uniqueName.toLowerCase())) {
    uniqueName = `${baseName} (${suffix++})`;
  }

  let maxIdx = next.religions.length;
  for (const r of next.religions) {
    const m = /^religion_(\d+)$/.exec(r.id);
    if (m) maxIdx = Math.max(maxIdx, parseInt(m[1], 10));
  }
  const newId = makeUniqueId(`religion_${maxIdx + 1}`);
  const tenets = (input.tenets || []).map((t) => t.trim()).filter(Boolean);
  const famRoot = (input.theologyFamily || 'Sacred').split(/[,\s]+/)[0] || 'Sacred';
  const doctrine =
    (input.doctrine || '').trim() ||
    (tenets.length > 0 ? `${famRoot}, ${tenets.join(', ')}` : `${famRoot} Tradition`);

  const created: Religion = {
    id: newId,
    name: uniqueName,
    deity: (input.deity || 'The Eternal Sovereign').trim(),
    doctrine,
    sacredMyth:
      (input.sacredMyth || '').trim() ||
      `First revealed when sacred law was inscribed upon stone for the faithful of ${uniqueName}.`,
    holySiteBurgId: input.holySiteBurgId || '',
    centerBurgId: input.holySiteBurgId || undefined,
    symbol: (input.symbol || '☀️').trim(),
    color: input.color || '#EAB308',
    theologyFamily: (input.theologyFamily || 'Custom Tradition').trim(),
    clergyTitle: (input.clergyTitle || 'High Prelate').trim(),
    sacredText: (input.sacredText || `Codex of ${uniqueName}`).trim(),
    pilgrimageRite: (input.pilgrimageRite || 'Annual Pilgrimage to the Mother Sanctuary').trim(),
    tenets,
    zealousness: Math.max(0, Math.min(100, Math.round(input.zealousness ?? 55))),
  };
  created.proceduralSpec = input.proceduralSpec || buildFallbackSpecFromLegacyReligion(created);

  next.religions.push(created);
  syncReligionLoreEntry(next, created);
  ReligionEngine.clearCache();

  if (input.assignRealmIds?.length || input.assignCountyIds?.length) {
    const realmSet = new Set(input.assignRealmIds || []);
    const countySet = new Set(input.assignCountyIds || []);
    const affectedCountyIds = new Set<string>();
    for (const r of next.realms || []) {
      if (realmSet.has(r.id)) {
        r.religion = created.name;
        r.religionId = created.id;
      }
    }
    for (const c of next.counties || []) {
      if (countySet.has(c.id) || (input.cascadeRealmCounties !== false && realmSet.has(c.realmId))) {
        c.religion = created.name;
        c.religionId = created.id;
        affectedCountyIds.add(c.id);
      }
    }
    for (const b of next.burgs || []) {
      if (affectedCountyIds.has(b.countyId) || realmSet.has(b.stateId)) {
        b.religionId = created.id;
      }
    }
    for (const ch of next.characters || []) {
      if (realmSet.has(ch.realmId)) {
        ch.realmReligionId = created.id;
      }
    }
  }

  syncReligionFollowerCounts(next);
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return { world: next, religion: created };
}

export function deleteReligion(
  world: WorldState,
  religionIdOrName: string,
  replacementReligionName?: string
): WorldState {
  const next = cloneWorldState(world);
  const list = next.religions || [];
  if (list.length <= 1) return next;

  const key = religionIdOrName.trim();
  const idx = list.findIndex((r) => r.id === key || r.name.toLowerCase() === key.toLowerCase());
  if (idx === -1) return next;

  const [removed] = list.splice(idx, 1);
  const fallbackRel =
    (replacementReligionName && list.find((r) => r.name === replacementReligionName)) ||
    list[0];
  const fallback = fallbackRel.name;
  const fallbackId = fallbackRel.id;
  const removedLower = removed.name.trim().toLowerCase();

  for (const r of next.realms || []) {
    if (r.religionId === removed.id || (r.religion || '').trim().toLowerCase() === removedLower) {
      r.religion = fallback;
      r.religionId = fallbackId;
    }
  }
  for (const c of next.counties || []) {
    if (c.religionId === removed.id || (c.religion || '').trim().toLowerCase() === removedLower) {
      c.religion = fallback;
      c.religionId = fallbackId;
    }
  }
  for (const b of next.burgs || []) {
    if (b.religionId === removed.id) {
      b.religionId = fallbackId;
    }
  }
  for (const ch of next.characters || []) {
    if (ch.realmReligionId === removed.id) {
      ch.realmReligionId = fallbackId;
    }
  }
  if (next.loreEntities) {
    next.loreEntities = next.loreEntities.filter(
      (l) => l.id !== `lore_${removed.id}` && l.name.trim().toLowerCase() !== removedLower
    );
  }
  ReligionEngine.clearCache();
  syncReligionFollowerCounts(next);

  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export function assignReligionToTerritories(
  world: WorldState,
  religionNameOrId: string,
  options: {
    realmIds?: string[];
    countyIds?: string[];
    cascadeRealmCounties?: boolean;
  }
): WorldState {
  const next = cloneWorldState(world);
  const targetRel = (next.religions || []).find(
    (r) => r.id === religionNameOrId || r.name.toLowerCase() === religionNameOrId.trim().toLowerCase()
  );
  const resolvedName = targetRel?.name || religionNameOrId.trim();
  const resolvedId = targetRel?.id;
  if (!resolvedName) return next;

  const realmSet = new Set(options.realmIds || []);
  const countySet = new Set(options.countyIds || []);
  const affectedCountyIds = new Set<string>();
  const cascade = options.cascadeRealmCounties !== false;

  for (const r of next.realms || []) {
    if (realmSet.has(r.id)) {
      r.religion = resolvedName;
      if (resolvedId) r.religionId = resolvedId;
    }
  }
  for (const c of next.counties || []) {
    if (countySet.has(c.id) || (cascade && realmSet.has(c.realmId))) {
      c.religion = resolvedName;
      if (resolvedId) c.religionId = resolvedId;
      affectedCountyIds.add(c.id);
    }
  }
  if (resolvedId) {
    for (const b of next.burgs || []) {
      if (affectedCountyIds.has(b.countyId) || (cascade && realmSet.has(b.stateId))) {
        b.religionId = resolvedId;
      }
    }
    for (const ch of next.characters || []) {
      if (realmSet.has(ch.realmId)) {
        ch.realmReligionId = resolvedId;
      }
    }
  }

  syncReligionFollowerCounts(next);
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  return next;
}

export function updateArmy(
  world: WorldState,
  armyId: string,
  patch: { name?: string; commanderName?: string }
): WorldState {
  const next = cloneWorldState(world);
  const army = (next.armies || []).find((a) => a.id === armyId);
  if (!army) return next;
  if (patch.name !== undefined) {
    army.name = patch.name.trim() || undefined;
  }
  if (patch.commanderName !== undefined && patch.commanderName.trim()) {
    army.commanderName = patch.commanderName.trim();
  }
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

export function renameMapPin(
  world: WorldState,
  pinId: string,
  label: string
): WorldState {
  const next = cloneWorldState(world);
  const pin = (next.mapPins || []).find((p) => p.id === pinId);
  if (!pin) return next;
  pin.label = label;
  next.paintRevision = (next.paintRevision || 0) + 1;
  return next;
}

let heraldryRandCounter = 1;

export function randomizeEntityHeraldry(
  world: WorldState,
  kind: 'realm' | 'county' | 'burg' | 'character' | 'house',
  id: string
): WorldState {
  heraldryRandCounter = (heraldryRandCounter + 1) % 1_000_000;
  const seed = `rand_${kind}_${id}_${Date.now()}_${heraldryRandCounter}_${Math.floor(Math.random() * 99999)}`;
  const usedSigs = buildUsedHeraldrySet(world);
  if (kind === 'realm') {
    const arms = generateUniqueHouseHeraldry(seed, usedSigs, { isSovereign: true });
    return updateRealm(world, id, { heraldry: arms });
  }
  if (kind === 'county') {
    const arms = generateUniqueHouseHeraldry(seed, usedSigs, { isLanded: true });
    return updateCounty(world, id, { coatOfArms: arms });
  }
  if (kind === 'burg') {
    const arms = generateUniqueHouseHeraldry(seed, usedSigs, { isLanded: true, shape: 'heater' });
    return updateBurg(world, id, { coatOfArms: arms });
  }
  if (kind === 'house') {
    const arms = generateUniqueHouseHeraldry(seed, usedSigs, { isLanded: true });
    return updateHouse(world, id, undefined, { coatOfArms: arms });
  }
  const ch = world.characters.find((c) => c.id === id);
  const arms = generateUniqueHouseHeraldry(seed, usedSigs, {
    gender: ch?.gender,
    isLanded: true,
  });
  return updateCharacter(world, id, { coatOfArms: arms }).world;
}

export function randomizeAllWorldHeraldry(world: WorldState): WorldState {
  const next = cloneWorldState(world);
  heraldryRandCounter = (heraldryRandCounter + 1) % 1_000_000;
  const salt = `${Date.now()}_${heraldryRandCounter}_${Math.floor(Math.random() * 99999)}`;
  const usedSignatures = new Set<string>();

  const houseArmsByKey = new Map<string, CoatOfArmsData>();

  for (const realm of next.realms || []) {
    const arms = generateUniqueHouseHeraldry(`realm_${realm.id}_${salt}`, usedSignatures, {
      isSovereign: true,
    });
    realm.heraldry = arms;
    realm.coatOfArms = arms;
    realm.customHeraldry = true;
    const monarch = (next.characters || []).find((c) => c.id === realm.rulerId);
    if (monarch) {
      monarch.coatOfArms = arms;
      monarch.customHeraldry = false;
      if (monarch.houseName) {
        houseArmsByKey.set(`${realm.id}::${monarch.houseName.toLowerCase()}`, arms);
      }
    }
  }

  for (const ch of next.characters || []) {
    if (!ch.houseName) continue;
    const key = `${ch.realmId}::${ch.houseName.toLowerCase()}`;
    let arms = houseArmsByKey.get(key);
    if (!arms) {
      arms = generateUniqueHouseHeraldry(`house_${key}_${salt}`, usedSignatures, {
        gender: ch.gender,
        isLanded: true,
      });
      houseArmsByKey.set(key, arms);
    }
    ch.customHeraldry = false;
    ch.coatOfArms = arms;
  }

  if (next.cadetHouses) {
    for (const [key, cadet] of Object.entries(next.cadetHouses)) {
      if (!cadet) continue;
      cadet.coatOfArms = generateUniqueHouseHeraldry(`cadet_${key}_${salt}`, usedSignatures, {
        isLanded: true,
      });
    }
  }

  for (const county of next.counties || []) {
    county.customHeraldry = false;
    county.coatOfArms = undefined;
  }

  for (const burg of next.burgs || []) {
    burg.coatOfArms = generateUniqueHouseHeraldry(`burg_${burg.id}_${salt}`, usedSignatures, {
      isLanded: true,
      shape: 'heater',
    });
    burg.customHeraldry = true;
  }

  syncWorldBanners(next);
  next.paintRevision = (next.paintRevision || 0) + 1;
  next.territoryRevision = (next.territoryRevision || 0) + 1;
  next.burgRevision = (next.burgRevision || 0) + 1;
  return next;
}

