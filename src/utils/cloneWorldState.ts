import { WorldState } from '../types/world';
import { cloneCoatOfArmsData } from './heraldryBridge';
import {
  cloneArchivedHistoryCountsByYear,
  isLandmarkHistoryEntry,
  recordEvictedHistoryCounts,
} from './historyArchive';

function cloneRecordShallowValues<T extends object>(src: Record<string, T> | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  if (!src) return out;
  for (const k in src) {
    if (Object.prototype.hasOwnProperty.call(src, k)) {
      out[k] = { ...src[k] };
    }
  }
  return out;
}

function hasAnyOwnKey(src: Record<string, unknown>): boolean {
  for (const k in src) {
    if (Object.prototype.hasOwnProperty.call(src, k)) return true;
  }
  return false;
}

export function cloneWorldState(world: WorldState): WorldState {
  const { mesh, sim, rivers, cells } = world;

  // Sort newest-first by year so pruning never drops recent events when arrays are mixed-order
  const rawHistory = world.history || [];
  const archivedHistoryCountsByYear = cloneArchivedHistoryCountsByYear(world.archivedHistoryCountsByYear);
  let history: typeof rawHistory;
  const MAX_ACTIVE_HISTORY = 1800;
  if (rawHistory.length <= MAX_ACTIVE_HISTORY) {
    history = [...rawHistory].sort((a, b) => (b.year || 0) - (a.year || 0));
  } else {
    const ordered = [...rawHistory].filter(Boolean).sort((a, b) => (b.year || 0) - (a.year || 0));
    const pinned: typeof rawHistory = [];
    const wars: typeof rawHistory = [];
    const landmarks: typeof rawHistory = [];
    const routine: typeof rawHistory = [];
    for (const ev of ordered) {
      const idLower = (ev.id || '').toLowerCase();
      if (idLower === 'hist_1' || idLower === 'hist_2') {
        pinned.push(ev);
        continue;
      }
      const isPermanentWarRecord =
        ev.category === 'War & Conquest' ||
        ev.category === 'Battle' ||
        Boolean(ev.warRecord) ||
        /^(hist_battle|hist_clash|hist_naval|hist_war|hist_siege|hist_peace|hist_custom_peace|hist_duel|hist_raid)/i.test(
          ev.id || ''
        );
      if (isPermanentWarRecord) {
        wars.push(ev);
      } else if (isLandmarkHistoryEntry(ev)) {
        landmarks.push(ev);
      } else {
        routine.push(ev);
      }
    }

    const pickWithOldestQuota = (
      list: typeof rawHistory,
      quota: number,
      oldestShare: number
    ): { keep: typeof rawHistory; drop: typeof rawHistory } => {
      if (list.length <= quota) return { keep: list, drop: [] };
      if (quota <= 0) return { keep: [], drop: list };
      const oldestQuota = Math.max(1, Math.floor(quota * oldestShare));
      const newestQuota = Math.max(0, quota - oldestQuota);
      const oldestStart = Math.max(newestQuota, list.length - oldestQuota);
      return {
        keep: [...list.slice(0, newestQuota), ...list.slice(oldestStart)],
        drop: list.slice(newestQuota, oldestStart),
      };
    };

    const warSplit = pickWithOldestQuota(wars, 850, 0.25);
    const lmSplit = pickWithOldestQuota(landmarks, 700, 0.3);
    const routineKept = routine.slice(0, 250);
    const routineDropped = routine.slice(250);

    const evicted = [...warSplit.drop, ...lmSplit.drop, ...routineDropped];
    if (evicted.length > 0) {
      recordEvictedHistoryCounts({ archivedHistoryCountsByYear, currentYear: world.currentYear } as WorldState, evicted);
    }
    history = [...pinned, ...warSplit.keep, ...lmSplit.keep, ...routineKept].sort(
      (a, b) => (b.year || 0) - (a.year || 0)
    );
  }
  const rawLore = world.loreEntities || [];
  const cloneLore = (e: WorldState['loreEntities'][number]) => ({ ...e });
  let loreEntities: WorldState['loreEntities'];
  if (rawLore.length <= 450) {
    loreEntities = rawLore.map(cloneLore);
  } else {
    loreEntities = [];
    let dynKept = 0;
    for (const e of rawLore) {
      if (e.id.startsWith('lore_dyn_')) {
        if (dynKept >= 60) continue;
        dynKept++;
      }
      loreEntities.push(cloneLore(e));
    }
  }

  // Archive evicted judicial sentences so headline trial/execution counters remain uncapped
  const archivedJudicialStatsByYear: NonNullable<WorldState['archivedJudicialStatsByYear']> = {};
  if (world.archivedJudicialStatsByYear) {
    for (const [k, v] of Object.entries(world.archivedJudicialStatsByYear)) {
      archivedJudicialStatsByYear[Number(k)] = { ...v };
    }
  }
  const rawSentences = world.judicialSentences || [];
  let judicialSentences: NonNullable<WorldState['judicialSentences']>;
  if (rawSentences.length <= 400) {
    judicialSentences = rawSentences.map((js) => ({ ...js }));
  } else {
    const sortedSentences = [...rawSentences].sort((a, b) => (a.year || 0) - (b.year || 0));
    const cutCount = sortedSentences.length - 400;
    for (let i = 0; i < cutCount; i++) {
      const s = sortedSentences[i];
      const y = s.year || world.currentYear || 1042;
      const bucket = archivedJudicialStatsByYear[y] || { total: 0, executions: 0 };
      bucket.total += 1;
      if (s.sentence === 'Execution') bucket.executions += 1;
      archivedJudicialStatsByYear[y] = bucket;
    }
    judicialSentences = sortedSentences.slice(cutCount).map((js) => ({ ...js }));
  }

  return {
    ...world,
    archivedHistoryCountsByYear,
    archivedJudicialStatsByYear,
    compendiumConfig: world.compendiumConfig ? { ...world.compendiumConfig } : undefined,
    settings: {
      ...world.settings,
      terrainSim: { ...world.settings.terrainSim },
      enabledOptionalPlugins: world.settings.enabledOptionalPlugins
        ? { ...world.settings.enabledOptionalPlugins }
        : undefined,
    },
    // Shallow-clone cell scalar fields while sharing static polygon arrays
    cells: cells.map((c) => ({ ...c })),
    realms: world.realms.map((r) => ({
      ...r,
      countyIds: [...(r.countyIds || [])],
      heraldry: cloneCoatOfArmsData(r.heraldry),
      coatOfArms: r.coatOfArms ? cloneCoatOfArmsData(r.coatOfArms) : undefined,
      alliedRealmIds: r.alliedRealmIds ? [...r.alliedRealmIds] : undefined,
      enemyRealmIds: r.enemyRealmIds ? [...r.enemyRealmIds] : undefined,
      tradePactRealmIds: r.tradePactRealmIds ? [...r.tradePactRealmIds] : undefined,
      embargoedRealmIds: r.embargoedRealmIds ? [...r.embargoedRealmIds] : undefined,
      councilTasks: r.councilTasks ? { ...r.councilTasks } : undefined,
      councilLog: r.councilLog
        ? (r.councilLog.length > 120 ? r.councilLog.slice(-120) : r.councilLog).map((entry) => ({ ...entry }))
        : undefined,
      diplomaticRelations: r.diplomaticRelations ? { ...r.diplomaticRelations } : undefined,
      truceUntilYearByRealm: r.truceUntilYearByRealm ? { ...r.truceUntilYearByRealm } : undefined,
      realmLaws: r.realmLaws ? { ...r.realmLaws } : undefined,
      budget: r.budget
        ? {
            ...r.budget,
            lastReport: { ...r.budget.lastReport },
            pendingCycleTotals: r.budget.pendingCycleTotals
              ? { ...r.budget.pendingCycleTotals }
              : undefined,
          }
        : undefined,
      clericalDossier: r.clericalDossier ? { ...r.clericalDossier } : undefined,
    })),
    counties: world.counties.map((c) => ({
      ...c,
      cellIndices: [...(c.cellIndices || [])],
      baronyBurgIds: c.baronyBurgIds ? [...c.baronyBurgIds] : undefined,
      coatOfArms: c.coatOfArms ? cloneCoatOfArmsData(c.coatOfArms) : undefined,
    })),
    burgs: world.burgs.map((b) => ({
      ...b,
      buildings: b.buildings ? [...b.buildings] : [],
      exports: b.exports ? [...b.exports] : [],
      imports: b.imports ? [...b.imports] : [],
      vassalIds: b.vassalIds ? [...b.vassalIds] : [],
      cellIndices: b.cellIndices ? [...b.cellIndices] : [],
      economicLedger: b.economicLedger ? { ...b.economicLedger } : undefined,
      demographics: b.demographics ? { ...b.demographics } : undefined,
      strata: b.strata ? cloneRecordShallowValues(b.strata) : undefined,
      buildingSlots: b.buildingSlots ? cloneRecordShallowValues(b.buildingSlots) : undefined,
      coatOfArms: b.coatOfArms ? cloneCoatOfArmsData(b.coatOfArms) : undefined,
      taverns: b.taverns?.length
        ? b.taverns.map((t) => ({
            ...t,
            rumorTags: t.rumorTags?.length ? [...t.rumorTags] : [],
          }))
        : b.taverns
        ? []
        : undefined,
      grievancePetitionPending: b.grievancePetitionPending
        ? { ...b.grievancePetitionPending }
        : undefined,
      culturalExposureByCulture: b.culturalExposureByCulture
        ? { ...b.culturalExposureByCulture }
        : undefined,
      adoptedTechIds: b.adoptedTechIds ? [...b.adoptedTechIds] : undefined,
      innovationProgress: b.innovationProgress
        ? cloneRecordShallowValues(b.innovationProgress)
        : undefined,
    })),
    characters: world.characters.map((ch) => {
      if (ch.isAlive === false) {
        // One-time compaction for deceased characters from older saves/alternate death paths
        const hasStaleRuntime =
          Boolean(ch.activeThoughts?.length) ||
          Boolean(ch.hooksHeld?.length) ||
          Boolean(ch.hooksOnMe?.length) ||
          Boolean(ch.knownSecrets?.length) ||
          Boolean(ch.activeScheme) ||
          (ch.opinions && hasAnyOwnKey(ch.opinions));
        if (!hasStaleRuntime) return ch;
        return {
          ...ch,
          opinions: {},
          activeThoughts: undefined,
          hooksHeld: [],
          hooksOnMe: [],
          knownSecrets: [],
          activeScheme: undefined,
        };
      }
      return {
            ...ch,
            personalityTraits: ch.personalityTraits?.length ? [...ch.personalityTraits] : [],
            congenitalTraits: ch.congenitalTraits?.length ? [...ch.congenitalTraits] : [],
            physicalHealthTraits: ch.physicalHealthTraits?.length ? [...ch.physicalHealthTraits] : [],
            commanderTraits: ch.commanderTraits?.length ? [...ch.commanderTraits] : [],
            lifestyleTraits: ch.lifestyleTraits?.length ? [...ch.lifestyleTraits] : [],
            v17Traits: ch.v17Traits?.length ? [...ch.v17Traits] : [],
            knownSecrets: ch.knownSecrets?.length ? [...ch.knownSecrets] : [],
            hooksHeld: ch.hooksHeld?.length ? ch.hooksHeld.map((h) => ({ ...h })) : [],
            hooksOnMe: ch.hooksOnMe?.length ? ch.hooksOnMe.map((h) => ({ ...h })) : [],
            opinions: ch.opinions ? { ...ch.opinions } : {},
            children: ch.children ? (ch.children.length ? [...ch.children] : []) : undefined,
            claims: ch.claims ? (ch.claims.length ? ch.claims.map((cl) => ({ ...cl })) : []) : undefined,
            crimes: ch.crimes ? (ch.crimes.length ? ch.crimes.map((cr) => ({ ...cr })) : []) : undefined,
            grudges: ch.grudges ? (ch.grudges.length ? ch.grudges.map((g) => ({ ...g })) : []) : undefined,
            judicialStigmas: ch.judicialStigmas ? (ch.judicialStigmas.length ? [...ch.judicialStigmas] : []) : undefined,
            vassalIds: ch.vassalIds ? (ch.vassalIds.length ? [...ch.vassalIds] : []) : undefined,
            heldHoldingIds: ch.heldHoldingIds ? (ch.heldHoldingIds.length ? [...ch.heldHoldingIds] : []) : undefined,
            activeScheme: ch.activeScheme ? { ...ch.activeScheme } : undefined,
            courtPosition: ch.courtPosition ? { ...ch.courtPosition } : undefined,
            organicGravitas: ch.organicGravitas ? { ...ch.organicGravitas } : undefined,
            coatOfArms: ch.coatOfArms ? cloneCoatOfArmsData(ch.coatOfArms) : undefined,
            lifestylePerks: ch.lifestylePerks ? (ch.lifestylePerks.length ? [...ch.lifestylePerks] : []) : undefined,
            lifestyleXp: ch.lifestyleXp,
            completedAmbitions: ch.completedAmbitions ? (ch.completedAmbitions.length ? [...ch.completedAmbitions] : []) : undefined,
            epithet: ch.epithet,
            activeThoughts: ch.activeThoughts ? (ch.activeThoughts.length ? ch.activeThoughts.map((mt) => ({ ...mt })) : []) : undefined,
            memories: ch.memories ? (ch.memories.length ? ch.memories.map((mem) => ({ ...mem })) : []) : undefined,
            skillPassions: ch.skillPassions ? { ...ch.skillPassions } : undefined,
            lastInspirationYear: ch.lastInspirationYear,
            inspirationDiscountPct: ch.inspirationDiscountPct,
            lifestyleState: ch.lifestyleState
              ? {
                  ...ch.lifestyleState,
                  masteries: [...ch.lifestyleState.masteries],
                  domainXp: { ...ch.lifestyleState.domainXp },
                  deedsLog: ch.lifestyleState.deedsLog.map((d) => ({ ...d })),
                }
              : undefined,
          };
    }),
    history,
    sagas: [...world.sagas],
    loreEntities,
    cultures: world.cultures.map((cu) => ({
      ...cu,
      customs: cu.customs ? [...cu.customs] : undefined,
      burgPrefixes: cu.burgPrefixes ? [...cu.burgPrefixes] : undefined,
      burgSuffixes: cu.burgSuffixes ? [...cu.burgSuffixes] : undefined,
      namingPool: cu.namingPool
        ? {
            male: [...cu.namingPool.male],
            female: [...cu.namingPool.female],
            houses: [...cu.namingPool.houses],
            burgs: [...cu.namingPool.burgs],
            mottos: [...cu.namingPool.mottos],
          }
        : undefined,
      proceduralSpec: cu.proceduralSpec
        ? {
            ...cu.proceduralSpec,
            folkwayIds: [...(cu.proceduralSpec.folkwayIds || [])],
            parentCultureIds: cu.proceduralSpec.parentCultureIds
              ? [...cu.proceduralSpec.parentCultureIds]
              : undefined,
          }
        : undefined,
    })),
    religions: world.religions.map((re) => ({
      ...re,
      tenets: re.tenets ? [...re.tenets] : undefined,
      proceduralSpec: re.proceduralSpec
        ? {
            ...re.proceduralSpec,
            tenetIds: [...(re.proceduralSpec.tenetIds || [])],
            ritualIds: [...(re.proceduralSpec.ritualIds || [])],
            tabooIds: [...(re.proceduralSpec.tabooIds || [])],
            holySiteBurgIds: re.proceduralSpec.holySiteBurgIds
              ? [...re.proceduralSpec.holySiteBurgIds]
              : undefined,
          }
        : undefined,
    })),
    tradeNetwork: world.tradeNetwork
      ? {
          routes: world.tradeNetwork.routes.map((r) => ({
            ...r,
            pathPoints: [...r.pathPoints],
          })),
          caravans: world.tradeNetwork.caravans.map((cv) => ({ ...cv })),
          tradeHubs: world.tradeNetwork.tradeHubs.map((th) => ({
            ...th,
            primaryExports: [...th.primaryExports],
          })),
          cellTrafficVolume: world.tradeNetwork.cellTrafficVolume,
          cellPopulationDensity: world.tradeNetwork.cellPopulationDensity,
        }
      : undefined,
    armies: world.armies
      ? world.armies.map((a) => ({
          ...a,
          regiments: a.regiments ? a.regiments.map((reg) => ({ ...reg })) : undefined,
          claim: a.claim ? { ...a.claim } : undefined,
          waypoints: a.waypoints ? a.waypoints.map((wp) => ({ ...wp })) : undefined,
          lastBattleReport: a.lastBattleReport
            ? {
                ...a.lastBattleReport,
                duelResult: a.lastBattleReport.duelResult ? { ...a.lastBattleReport.duelResult } : undefined,
                retreatHazardNotes: a.lastBattleReport.retreatHazardNotes ? [...a.lastBattleReport.retreatHazardNotes] : undefined,
                roundReport: a.lastBattleReport.roundReport
                  ? {
                      ...a.lastBattleReport.roundReport,
                      environment: { ...a.lastBattleReport.roundReport.environment },
                      retreatHazards: [...a.lastBattleReport.roundReport.retreatHazards],
                      commanderNotes: [...a.lastBattleReport.roundReport.commanderNotes],
                      duelReport: a.lastBattleReport.roundReport.duelReport
                        ? { ...a.lastBattleReport.roundReport.duelReport }
                        : undefined,
                    }
                  : undefined,
              }
            : undefined,
        }))
      : [],
    activeSieges: world.activeSieges ? world.activeSieges.map((s) => ({ ...s })) : [],
    activeWars: world.activeWars
      ? world.activeWars.map((w) => ({
          ...w,
          targetHoldingIds: [...(w.targetHoldingIds || [])],
          casusBellis: w.casusBellis ? w.casusBellis.map((cb) => ({ ...cb })) : undefined,
          alliedRealmIds: w.alliedRealmIds ? [...w.alliedRealmIds] : undefined,
          battleLog: w.battleLog
            ? w.battleLog.map((bl) => ({
                ...bl,
                traitNotes: bl.traitNotes ? [...bl.traitNotes] : undefined,
                roundReport: bl.roundReport
                  ? {
                      ...bl.roundReport,
                      environment: { ...bl.roundReport.environment },
                      retreatHazards: [...bl.roundReport.retreatHazards],
                      commanderNotes: [...bl.roundReport.commanderNotes],
                      duelReport: bl.roundReport.duelReport ? { ...bl.roundReport.duelReport } : undefined,
                    }
                  : undefined,
              }))
            : undefined,
          lastTacticByRealm: w.lastTacticByRealm ? { ...w.lastTacticByRealm } : undefined,
        }))
      : [],
    recentBattles: world.recentBattles
      ? (world.recentBattles.length > 60 ? world.recentBattles.slice(-60) : world.recentBattles).map((rb) => ({ ...rb }))
      : [],
    provinces: world.provinces
      ? world.provinces.map((p) => ({
          ...p,
          neighbors: [...p.neighbors],
          holdingIds: [...p.holdingIds],
          cellIndices: [...p.cellIndices],
        }))
      : undefined,
    holdings: world.holdings ? world.holdings.map((h) => ({ ...h })) : undefined,
    factions: world.factions
      ? world.factions.map((f) => ({
          ...f,
          members: [...f.members],
        }))
      : [],
    favors: world.favors ? world.favors.map((fv) => ({ ...fv })) : [],
    epidemics: world.epidemics
      ? world.epidemics.map((e) => ({
          ...e,
          infectedProvinceIds: [...e.infectedProvinceIds],
        }))
      : [],
    cadetHouses: world.cadetHouses
      ? (() => {
          const out: NonNullable<WorldState['cadetHouses']> = {};
          for (const k in world.cadetHouses) {
            if (Object.prototype.hasOwnProperty.call(world.cadetHouses, k)) {
              const ch = world.cadetHouses[k];
              out[k] = {
                ...ch,
                coatOfArms: ch.coatOfArms ? cloneCoatOfArmsData(ch.coatOfArms) : undefined,
              };
            }
          }
          return out;
        })()
      : {},
    judicialSentences,
    lockedDownProvinces: world.lockedDownProvinces?.length ? [...world.lockedDownProvinces] : [],
    foreignNations: world.foreignNations?.length ? world.foreignNations.map((fn) => ({ ...fn })) : [],
    realmLaws: world.realmLaws ? { ...world.realmLaws } : undefined,
    politicalSystem: world.politicalSystem ? { ...world.politicalSystem } : undefined,
    pendingBills: world.pendingBills?.length
      ? world.pendingBills.map((b) => ({
          ...b,
          persuadedIds: [...b.persuadedIds],
          votes: b.votes.map((v) => ({ ...v })),
        }))
      : [],
    legislativeHistory: world.legislativeHistory?.length
      ? world.legislativeHistory.slice(0, 120).map((b) => ({
          ...b,
          persuadedIds: [...b.persuadedIds],
          votes: b.votes.map((v) => ({ ...v })),
        }))
      : [],
    reformPilots: world.reformPilots?.length ? world.reformPilots.map((rp) => ({ ...rp })) : [],
    governanceHealth: world.governanceHealth ? { ...world.governanceHealth } : undefined,
    economy: world.economy
      ? {
          ...world.economy,
          burgMarkets: (() => {
            const out: NonNullable<WorldState['economy']>['burgMarkets'] = {};
            const src = world.economy!.burgMarkets;
            if (src) {
              for (const id in src) {
                if (Object.prototype.hasOwnProperty.call(src, id)) {
                  const bm = src[id];
                  out[id] = {
                    ...bm,
                    connectedBurgIds: [...(bm.connectedBurgIds || [])],
                    markets: cloneRecordShallowValues(bm.markets) as typeof bm.markets,
                  };
                }
              }
            }
            return out;
          })(),
          bankInstitutions: (world.economy.bankInstitutions || []).map((bi) => ({
            ...bi,
            activeLoans: bi.activeLoans?.length ? bi.activeLoans.map((l) => ({ ...l })) : [],
            syndicateShares: bi.syndicateShares?.length
              ? bi.syndicateShares.map((s) => ({ ...s }))
              : bi.syndicateShares
              ? []
              : undefined,
            pledgedCollaterals: bi.pledgedCollaterals?.length
              ? bi.pledgedCollaterals.map((c) => ({ ...c }))
              : bi.pledgedCollaterals
              ? []
              : undefined,
            preceptoryBurgIds: bi.preceptoryBurgIds ? [...bi.preceptoryBurgIds] : undefined,
            hostileRealmIds: bi.hostileRealmIds ? [...bi.hostileRealmIds] : undefined,
          })),
          fiscalProfiles: cloneRecordShallowValues(world.economy.fiscalProfiles),
          realmCoinPurity: { ...(world.economy.realmCoinPurity || {}) },
          realmCurrencies: world.economy.realmCurrencies
            ? cloneRecordShallowValues(world.economy.realmCurrencies)
            : undefined,
        }
      : undefined,
    tradeNodes: world.tradeNodes?.length
      ? world.tradeNodes.map((tn) => ({
          ...tn,
          countyIds: [...tn.countyIds],
          downstreamNodeIds: [...tn.downstreamNodeIds],
          shares: tn.shares.map((s) => ({ ...s })),
        }))
      : world.tradeNodes
      ? []
      : undefined,
    estatesByRealm: world.estatesByRealm
      ? (() => {
          const out: NonNullable<WorldState['estatesByRealm']> = {};
          for (const rid in world.estatesByRealm) {
            if (Object.prototype.hasOwnProperty.call(world.estatesByRealm, rid)) {
              const re = world.estatesByRealm[rid];
              out[rid] = {
                ...re,
                activeDiet: re.activeDiet ? { ...re.activeDiet } : undefined,
                estates: {
                  Nobility: { ...re.estates.Nobility, grantedPrivilegeIds: [...re.estates.Nobility.grantedPrivilegeIds] },
                  Clergy: { ...re.estates.Clergy, grantedPrivilegeIds: [...re.estates.Clergy.grantedPrivilegeIds] },
                  Burghers: { ...re.estates.Burghers, grantedPrivilegeIds: [...re.estates.Burghers.grantedPrivilegeIds] },
                },
              };
            }
          }
          return out;
        })()
      : undefined,
    activePerksByRealm: world.activePerksByRealm
      ? (() => {
          const out: NonNullable<WorldState['activePerksByRealm']> = {};
          for (const rid in world.activePerksByRealm) {
            if (Object.prototype.hasOwnProperty.call(world.activePerksByRealm, rid)) {
              out[rid] = [...(world.activePerksByRealm[rid] || [])];
            }
          }
          return out;
        })()
      : undefined,
    aggressiveExpansion: world.aggressiveExpansion
      ? cloneRecordShallowValues(world.aggressiveExpansion)
      : undefined,
    coalitions: world.coalitions
      ? world.coalitions.map((co) => ({ ...co, memberRealmIds: [...co.memberRealmIds] }))
      : undefined,
    activeWeatherMod: world.activeWeatherMod ? { ...world.activeWeatherMod } : undefined,
    customRivers: world.customRivers
      ? world.customRivers.map((cr) => ({
          ...cr,
          points: cr.points ? cr.points.map((pt) => ({ ...pt })) : [],
        }))
      : undefined,
    customBorders: world.customBorders
      ? world.customBorders.map((cb) => ({
          ...cb,
          points: cb.points ? cb.points.map((pt) => ({ ...pt })) : [],
        }))
      : undefined,
    borderKindOverrides: world.borderKindOverrides ? { ...world.borderKindOverrides } : undefined,
    mapPins: world.mapPins ? world.mapPins.map((pin) => ({ ...pin })) : undefined,
    pendingDiplomaticProposals: world.pendingDiplomaticProposals
      ? world.pendingDiplomaticProposals.map((p) => ({ ...p, reasons: [...(p.reasons || [])] }))
      : undefined,
    pendingWorldEvents: world.pendingWorldEvents
      ? world.pendingWorldEvents.map((ev) => ({
          ...ev,
          choices: (ev.choices || []).map((c) => ({ ...c })),
        }))
      : undefined,
    pluginData: world.pluginData
      ? Object.fromEntries(
          Object.entries(world.pluginData).map(([k, v]) => [k, structuredCloneSafe(v)])
        )
      : undefined,
    mercenaryCompanies: world.mercenaryCompanies?.length
      ? world.mercenaryCompanies.map((mc) => ({ ...mc }))
      : world.mercenaryCompanies
      ? []
      : undefined,
    houseFeuds: world.houseFeuds?.length
      ? world.houseFeuds.map((hf) => ({ ...hf }))
      : world.houseFeuds
      ? []
      : undefined,
    climateEpoch: world.climateEpoch ? { ...world.climateEpoch } : undefined,
    activeDisasters: world.activeDisasters?.length
      ? world.activeDisasters.map((ad) => ({
          ...ad,
          affectedBurgIds: [...(ad.affectedBurgIds || [])],
          affectedCountyIds: [...(ad.affectedCountyIds || [])],
          blockedRouteIds: ad.blockedRouteIds ? [...ad.blockedRouteIds] : undefined,
        }))
      : world.activeDisasters
      ? []
      : undefined,
    courtScholars: world.courtScholars?.length
      ? world.courtScholars.map((sc) => ({ ...sc }))
      : world.courtScholars
      ? []
      : undefined,
    techState: world.techState
      ? {
          firstMoverByTech: cloneRecordShallowValues(world.techState.firstMoverByTech),
          leakedSecretsByTech: world.techState.leakedSecretsByTech
            ? Object.fromEntries(
                Object.entries(world.techState.leakedSecretsByTech).map(([k, v]) => [k, [...v]])
              )
            : undefined,
          discoveryLog: (
            world.techState.discoveryLog && world.techState.discoveryLog.length > 100
              ? world.techState.discoveryLog.slice(-100)
              : world.techState.discoveryLog || []
          ).map((d) => ({ ...d })),
        }
      : undefined,
    mesh,
    sim,
    rivers,
  };
}

function structuredCloneSafe(obj: Record<string, unknown>): Record<string, unknown> {
  if (!obj) return {};
  for (const _k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, _k)) {
      if (typeof globalThis.structuredClone === 'function') {
        try {
          return globalThis.structuredClone(obj);
        } catch {
          // Fall through to JSON/shallow fallback
        }
      }
      try {
        return JSON.parse(JSON.stringify(obj));
      } catch {
        return { ...obj };
      }
    }
  }
  return {};
}