import React, { useMemo, useState, useEffect } from 'react';
import { getUnifiedHistory } from '../engine/historyReadModel';
import {
  X,
  Search,
  Download,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Crown,
  Map as MapIcon,
  Building2,
  Users,
  Shield,
  Handshake,
  Swords,
  Coins,
  Scale,
  Sparkles,
  Gavel,
  RotateCcw,
  ExternalLink,
  Landmark,
  Flame,
} from 'lucide-react';
import type {
  WorldState,
  Realm,
  County,
  Burg,
  Character,
  Culture,
  Religion,
  Army,
  MapPin,
  JudicialSentenceRecord,
  CouncilBill,
  RealmEstatesState,
  CoalitionState,
} from '../types/world';
import type {
  CommodityType,
  BankInstitution,
  BankLoan,
  RealmCurrency,
  BurgMarket,
} from '../types/economy';
import { computeCountyPopulation, computeRealmMilitaryBreakdown } from '../engine/feudalEngine';
import { getAllHouseProfiles, HouseProfile } from '../engine/houseEngine';
import { getCharacterRankTitle } from '../engine/fantasyTables';
import { COMMODITIES, getRealmGDP } from '../engine/economyEngine';
import { RealmDiplomacyEngine } from '../engine/v17GrandStrategyEngine';
import { getArmyPositionAtProgress } from '../engine/armyPathfinding';
import {
  buildAllRealmsFinancialOverview,
  buildConsolidatedRealmsStatements,
  buildConsolidatedTwoDecadeArchive,
  computeRealmFinancialStatements,
  downloadAllRealmsConsolidatedFinancialsCsv,
  type RealmFinancialStatements,
} from '../engine/realmAccountingEngine';
import {
  RealmFinancialStatementsView,
  exportFinancialStatementCsv,
  type FinancialStatementTab,
} from './RealmFinancialStatementsView';
import { formatHouseDisplayName, sanitizeHouseName } from '../engine/namingEngine';
import { computeCharacterInfluence, getPrestigeRank } from '../engine/characterStandingEngine';

export type LedgerBookId =
  | 'realms'
  | 'financials'
  | 'counties'
  | 'burgs'
  | 'characters'
  | 'houses'
  | 'diplomacy'
  | 'warfare'
  | 'economy'
  | 'governance'
  | 'cultures'
  | 'justice';

export interface WorldLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  initialBook?: LedgerBookId;
  onSelectRealm: (realm: Realm) => void;
  onSelectCounty: (county: County) => void;
  onSelectBurg: (burg: Burg) => void;
  onSelectCharacter: (char: Character) => void;
  onSelectHouse: (houseName: string) => void;
  onSelectArmy: (army: Army) => void;
  onSelectCommodity: (commodity: CommodityType, producerBurg?: Burg) => void;
  onCenterPoint: (x: number, y: number, zoom?: number) => void;
  onOpenGovernance?: () => void;
  onOpenReligionBuilder?: (religionKey?: string) => void;
}

interface BookMeta {
  id: LedgerBookId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const LEDGER_BOOKS: BookMeta[] = [
  { id: 'realms', label: 'Realms & States', subtitle: 'Sovereigns, GDP, armies & infamy', icon: Crown },
  { id: 'financials', label: 'Financial Statements', subtitle: 'Balance sheets, P&L, cash flows & GL', icon: Landmark },
  { id: 'counties', label: 'Counties & Duchies', subtitle: 'Fief tiers, development & pop', icon: MapIcon },
  { id: 'burgs', label: 'Settlements & Cities', subtitle: 'Food reserves, unrest & coffers', icon: Building2 },
  { id: 'characters', label: 'Characters & Nobles', subtitle: 'Courtiers, stats, claims & status', icon: Users },
  { id: 'houses', label: 'Dynasties & Houses', subtitle: 'Prestige, influence, seats & feuds', icon: Shield },
  { id: 'diplomacy', label: 'Diplomacy & Claims', subtitle: 'Pacts, truces, claims & coalitions', icon: Handshake },
  { id: 'warfare', label: 'Wars, Armies & Sieges', subtitle: 'Field forces, sieges & battles', icon: Swords },
  { id: 'economy', label: 'Markets & Banking', subtitle: 'Commodities, nodes, loans & mints', icon: Coins },
  { id: 'governance', label: 'Laws, Estates & Bills', subtitle: 'Succession, crown land & council', icon: Scale },
  { id: 'cultures', label: 'Cultures & Religions', subtitle: 'Heritages, faiths & holy sites', icon: Sparkles },
  { id: 'justice', label: 'Justice, Plagues & Pins', subtitle: 'Sentences, crimes, outbreaks & pins', icon: Gavel },
];

type SortDir = 'asc' | 'desc';

interface ColumnDef<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  widthClass?: string;
  sortValue?: (row: T) => string | number;
  csvValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

function fmtNum(n: number | undefined | null): string {
  const val = Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0;
  return val.toLocaleString();
}

function fmtFloat(n: number | undefined | null, digits = 1): string {
  const val = Number.isFinite(Number(n)) ? Number(n) : 0;
  return val.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtSigned(n: number | undefined | null): string {
  const val = Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0;
  return `${val > 0 ? '+' : ''}${val.toLocaleString()}`;
}

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function exportLedgerCsv<T>(filename: string, columns: ColumnDef<T>[], rows: T[]): void {
  const header = columns.map((c) => csvEscape(c.label)).join(',');
  const lines = rows.map((row) =>
    columns
      .map((c) => {
        if (c.csvValue) return csvEscape(c.csvValue(row));
        if (c.sortValue) return csvEscape(c.sortValue(row));
        return '';
      })
      .join(',')
  );
  const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface KpiMetric {
  label: string;
  value: string;
  tone?: 'default' | 'amber' | 'emerald' | 'rose';
}

export const WorldLedgerModal: React.FC<WorldLedgerModalProps> = ({
  isOpen,
  onClose,
  world,
  initialBook = 'realms',
  onSelectRealm,
  onSelectCounty,
  onSelectBurg,
  onSelectCharacter,
  onSelectHouse,
  onSelectArmy,
  onSelectCommodity,
  onCenterPoint,
  onOpenGovernance,
  onOpenReligionBuilder,
}) => {
  const [activeBook, setActiveBook] = useState<LedgerBookId>(initialBook);
  const [searchQuery, setSearchQuery] = useState('');
  const [realmFilterId, setRealmFilterId] = useState<string>('all');
  const [charStatusFilter, setCharStatusFilter] = useState<'living' | 'deceased' | 'all'>('living');
  const [subViewByBook, setSubViewByBook] = useState<Record<string, string>>({
    financials: 'overview',
    diplomacy: 'treaties',
    warfare: 'armies',
    economy: 'commodities',
    governance: 'laws',
    cultures: 'cultures',
    justice: 'sentences',
  });
  const [sortKey, setSortKey] = useState<string>('default');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [archiveGranularity, setArchiveGranularity] = useState<'annual' | 'monthly'>('annual');
  const [selectedBattleRowId, setSelectedBattleRowId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && initialBook) {
      setActiveBook(initialBook);
    }
  }, [isOpen, initialBook]);

  const currentSubView = subViewByBook[activeBook] || 'default';

  const setBookSubView = (book: LedgerBookId, sub: string) => {
    setSubViewByBook((prev) => ({ ...prev, [book]: sub }));
    setSortKey('default');
    setSortDir('desc');
  };

  const handleSelectBook = (book: LedgerBookId) => {
    setActiveBook(book);
    setSortKey('default');
    setSortDir('desc');
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  // Core lookup maps
  const realmById = useMemo(() => {
    const m = new Map<string, Realm>();
    for (const r of world.realms || []) m.set(r.id, r);
    return m;
  }, [world.realms]);

  const countyById = useMemo(() => {
    const m = new Map<string, County>();
    for (const c of world.counties || []) m.set(c.id, c);
    return m;
  }, [world.counties]);

  const burgById = useMemo(() => {
    const m = new Map<string, Burg>();
    for (const b of world.burgs || []) m.set(b.id, b);
    return m;
  }, [world.burgs]);

  const charById = useMemo(() => {
    const m = new Map<string, Character>();
    for (const ch of world.characters || []) m.set(ch.id, ch);
    return m;
  }, [world.characters]);

  const burgMarkets: Record<string, BurgMarket> = useMemo(
    () => world.economy?.burgMarkets || world.burgMarkets || {},
    [world.economy?.burgMarkets, world.burgMarkets]
  );

  // 1. REALMS DATASET
  const realmRows = useMemo(() => {
    const nowYear = world.currentYear || 0;
    return (world.realms || []).map((realm) => {
      const sovereign = charById.get(realm.rulerId);
      const sovereignRank = sovereign ? getCharacterRankTitle(sovereign, world) : 'Regency';
      const realmCounties = (world.counties || []).filter((c) => c.realmId === realm.id);
      const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
      const mil = computeRealmMilitaryBreakdown(realm.id, world);
      const gdp = getRealmGDP(realm.id, world);
      const treasury = Math.round(realm.treasury ?? 0);
      const netBalance = Math.round(realm.budget?.lastReport?.netBalance ?? 0);
      const raisedArmies = (world.armies || []).filter(
        (a) => (a.realmId === realm.id || a.attackerId === realm.id) && !a.isGarrison
      );
      const fieldTroops = raisedArmies.reduce((sum, a) => sum + (a.strength || 0), 0);

      let truceCount = 0;
      for (const other of world.realms || []) {
        if (other.id !== realm.id && RealmDiplomacyEngine.isUnderTruce(realm.id, other.id, world)) {
          truceCount++;
        }
      }

      const flags: string[] = [];
      if ((realm.oathbreakerUntilYear || 0) > nowYear) flags.push('Oathbreaker');
      if ((realm.trucebreakerUntilYear || 0) > nowYear) flags.push('Trucebreaker');
      if ((realm.budget?.bankruptcyUntilYear || 0) > nowYear) flags.push('Bankrupt');
      if ((realm.interdictUntilYear || 0) > nowYear) flags.push('Interdicted');
      if (realm.foundedBySecession) flags.push('Seceded');
      if ((realm.tyranny || 0) >= 65) flags.push(`Tyranny ${Math.round(realm.tyranny || 0)}`);

      return {
        realm,
        ruler: sovereign,
        name: realm.name,
        sovereignName: sovereign ? `${sovereign.name}` : 'Vacant Throne',
        sovereignRank,
        government: realm.government || 'Monarchy',
        culture: realm.culture,
        religion: realm.religion,
        countyCount: realmCounties.length,
        burgCount: realmBurgs.length,
        totalPop: mil.totalPop,
        gdp,
        treasury,
        netBalance,
        mobilizedMax: mil.levyCount + mil.menAtArmsTotal,
        menAtArms: mil.menAtArmsTotal,
        levies: mil.levyCount,
        fieldTroops,
        alliesCount: realm.alliedRealmIds?.length || 0,
        enemiesCount: realm.enemyRealmIds?.length || 0,
        truceCount,
        flagsText: flags.length > 0 ? flags.join(' · ') : 'Standing Good',
        tyranny: Math.round(realm.tyranny || 0),
      };
    });
  }, [world, charById]);

  // 2. COUNTIES DATASET
  const countyRows = useMemo(() => {
    return (world.counties || []).map((county) => {
      const realm = realmById.get(county.realmId);
      const ruler = charById.get(county.rulerId);
      const cap = county.capitalBurgId ? burgById.get(county.capitalBurgId) : undefined;
      const pop = computeCountyPopulation(county, world);
      const tier = county.tier || (county.name.includes('Duchy') ? 'Duchy' : 'County');
      return {
        county,
        name: county.name,
        tier,
        realmId: county.realmId,
        realmName: realm?.name || 'Unclaimed',
        realmColor: realm?.color || '#78716c',
        rulerName: ruler ? ruler.name : 'Vacant',
        houseName: ruler ? formatHouseDisplayName(ruler.houseName, ruler.isNobleHouse) : '—',
        capitalName: cap?.name || '—',
        development: Math.round(county.development || 0),
        urbanPop: pop.urbanPop,
        ruralPop: pop.ruralPop,
        totalPop: pop.totalPop,
        culture: county.culture || realm?.culture || '—',
        religion: county.religion || realm?.religion || '—',
        tradition: county.tradition || '—',
        baronyCount: county.baronyBurgIds?.length || (world.burgs || []).filter((b) => b.countyId === county.id).length,
      };
    });
  }, [world, realmById, charById, burgById]);

  // 3. BURGS DATASET
  const burgRows = useMemo(() => {
    return (world.burgs || []).map((burg) => {
      const realm = realmById.get(burg.stateId);
      const county = burg.countyId ? countyById.get(burg.countyId) : undefined;
      const market = burgMarkets[burg.id];
      const pop = burg.population < 50 ? Math.round(burg.population * 1000) : Math.round(burg.population || 0);
      const foodSec = burg.foodSecurity || market?.foodSecurity || (burg.isStarving ? 'FAMINE' : 'SECURE');
      const reserves = burg.monthsOfFoodReserves ?? market?.monthsOfFoodReserves ?? 0;
      const netGold = Math.round(burg.economicLedger?.netMonthlyGold ?? 0);
      const treasury = Math.round(burg.treasury ?? market?.treasury ?? 0);
      return {
        burg,
        name: burg.name,
        type: burg.type,
        isCapital: burg.isCapital,
        isHolySite: Boolean(burg.isHolySite),
        realmId: burg.stateId,
        realmName: realm?.name || 'Freehold',
        realmColor: realm?.color || '#78716c',
        countyName: county?.name || '—',
        population: pop,
        development: Math.round(burg.developmentLevel ?? county?.development ?? 0),
        foodSec,
        reserves,
        sol: Math.round((burg.standardOfLiving ?? 1) * 100),
        unrest: Math.round(burg.unrest ?? 0),
        devastation: Math.round(burg.devastation ?? 0),
        garrison: Math.round(burg.garrisonCount ?? 0),
        garrisonMax: Math.round(burg.garrisonMax ?? 0),
        levyPool: Math.round(burg.levyPool ?? 0),
        tradeGood: burg.tradeGood || 'Grain',
        treasury,
        netGold,
      };
    });
  }, [world.burgs, realmById, countyById, burgMarkets]);

  // 4. CHARACTERS DATASET
  const characterRows = useMemo(() => {
    const nowYear = world.currentYear || 0;
    return (world.characters || [])
      .filter((c) => !c.isTransientTrialActor)
      .map((char) => {
        const realm = realmById.get(char.realmId);
        const rankTitle = getCharacterRankTitle(char, world);
        const notes: string[] = [];
        if (char.isAlive === false) notes.push(`Died ${char.deathYear ?? '?'} (${char.causeOfDeath || 'Natural'})`);
        if (char.isImprisoned) notes.push('Imprisoned');
        if (char.isBanished) notes.push('Exiled');
        if (char.isMonk) notes.push('Monastic');
        if (char.isExcommunicated) notes.push('Excommunicated');
        if ((char.monthsPregnant || 0) > 0) notes.push(`Pregnant ${char.monthsPregnant}m`);
        if ((char.oathbreakerUntilYear || 0) > nowYear) notes.push('Oathbreaker');
        if ((char.trucebreakerUntilYear || 0) > nowYear) notes.push('Trucebreaker');
        if (char.formerTitle && rankTitle === 'Claimant') notes.push(`Formerly ${char.formerTitle}`);

        const pRank = getPrestigeRank(char.prestige);
        const inf = computeCharacterInfluence(char, world);

        return {
          char,
          name: char.epithet ? `${char.name} "${char.epithet}"` : char.name,
          rawName: char.name,
          rankTitle,
          role: char.role,
          houseName: formatHouseDisplayName(char.houseName, char.isNobleHouse),
          realmId: char.realmId,
          realmName: realm?.name || 'Wandering',
          realmColor: realm?.color || '#78716c',
          age: Math.round(char.age || 0),
          isAlive: char.isAlive !== false,
          dip: Math.round(char.baseDiplomacy || 0),
          mar: Math.round(char.baseMartial || 0),
          ste: Math.round(char.baseStewardship || 0),
          int: Math.round(char.baseIntrigue || 0),
          lrn: Math.round(char.baseLearning || 0),
          prw: Math.round(char.baseProwess || 0),
          prestige: Math.round(char.prestige || 0),
          prestigeRank: pRank.rank,
          prestigeSummary: pRank.summary,
          prestigeAccentClass: pRank.tierAccentClass,
          influence: inf.score,
          influenceRank: inf.rank,
          councilVoteWeight: inf.councilVoteWeight,
          gold: Math.round(char.treasury || 0),
          maa: Math.round(char.menAtArms || 0),
          claimsCount: (char.claims || []).filter((cl) => !cl.revokedByDecree).length,
          notesText: notes.join(' · ') || char.aiArchetype || '—',
        };
      });
  }, [world, realmById]);

  // 5. HOUSES DATASET
  const houseRows = useMemo(() => {
    const profiles = getAllHouseProfiles(world);
    return profiles.map((p: HouseProfile) => {
      const cadet = world.cadetHouses?.[p.houseName];
      const feud = cadet?.feudTargetDynasty || '';
      const status =
        p.livingMembers.length === 0
          ? 'Extinct'
          : p.livingMembers.length <= 2
            ? 'Endangered'
            : 'Flourishing';
      return {
        profile: p,
        houseName: p.houseName,
        motto: p.motto,
        headName: p.head?.name || 'None',
        realmId: p.primaryRealmId || '',
        realmName: p.primaryRealmName || 'Stateless',
        powerTier: p.powerTier,
        livingCount: p.livingMembers.length,
        totalCount: p.allMembers.length,
        seatsCount: p.heldRealmIds.length + p.heldCountyIds.length + p.heldBurgIds.length,
        heldCounties: p.heldCountyIds.length,
        heldBurgs: p.heldBurgIds.length,
        totalPrestige: p.totalPrestige,
        influenceScore: p.influenceScore,
        ancestralClaims: p.ancestralClaims.length,
        maritalAlliances: p.maritalAllianceHouses.length,
        feudTarget: feud || '—',
        status,
      };
    });
  }, [world]);

  // 6. DIPLOMACY DATASETS
  const treatyRows = useMemo(() => {
    const rows: Array<{
      id: string;
      kind: 'Alliance' | 'Trade Pact' | 'Embargo' | 'Truce' | 'Rivalry' | 'Coalition';
      realmAId: string;
      realmAName: string;
      realmBId: string;
      realmBName: string;
      detail: string;
      expiresOrYear: string;
      relation: number;
    }> = [];
    const seen = new Set<string>();
    const nowYear = world.currentYear || 0;
    const realms = world.realms || [];

    for (let i = 0; i < realms.length; i++) {
      for (let j = i + 1; j < realms.length; j++) {
        const ra = realms[i];
        const rb = realms[j];
        const rel = ra.diplomaticRelations?.[rb.id] ?? rb.diplomaticRelations?.[ra.id] ?? 0;
        const pairKey = `${ra.id}::${rb.id}`;

        if (RealmDiplomacyEngine.areRealmsAllied(ra.id, rb.id, world)) {
          const pType = ra.allianceTypesByRealm?.[rb.id] || rb.allianceTypesByRealm?.[ra.id] || 'Defensive Pact';
          rows.push({
            id: `ally-${pairKey}`,
            kind: 'Alliance',
            realmAId: ra.id,
            realmAName: ra.name,
            realmBId: rb.id,
            realmBName: rb.name,
            detail: pType,
            expiresOrYear: 'Indefinite',
            relation: rel,
          });
        }
        if (ra.tradePactRealmIds?.includes(rb.id) || rb.tradePactRealmIds?.includes(ra.id)) {
          rows.push({
            id: `trade-${pairKey}`,
            kind: 'Trade Pact',
            realmAId: ra.id,
            realmAName: ra.name,
            realmBId: rb.id,
            realmBName: rb.name,
            detail: 'Reciprocal Tariff Exemption',
            expiresOrYear: 'Active',
            relation: rel,
          });
        }
        if (ra.embargoedRealmIds?.includes(rb.id) || rb.embargoedRealmIds?.includes(ra.id)) {
          rows.push({
            id: `emb-${pairKey}`,
            kind: 'Embargo',
            realmAId: ra.id,
            realmAName: ra.name,
            realmBId: rb.id,
            realmBName: rb.name,
            detail: 'Ports & Caravans Barred',
            expiresOrYear: 'Active',
            relation: rel,
          });
        }
        const truceUntil = Math.max(ra.truceUntilYearByRealm?.[rb.id] || 0, rb.truceUntilYearByRealm?.[ra.id] || 0);
        if (truceUntil > nowYear) {
          rows.push({
            id: `truce-${pairKey}`,
            kind: 'Truce',
            realmAId: ra.id,
            realmAName: ra.name,
            realmBId: rb.id,
            realmBName: rb.name,
            detail: 'Sworn Cessation of Arms',
            expiresOrYear: `Until Yr ${truceUntil} (${truceUntil - nowYear}y)`,
            relation: rel,
          });
        }
        if ((ra.enemyRealmIds?.includes(rb.id) || rb.enemyRealmIds?.includes(ra.id)) && !seen.has(`riv-${pairKey}`)) {
          seen.add(`riv-${pairKey}`);
          rows.push({
            id: `riv-${pairKey}`,
            kind: 'Rivalry',
            realmAId: ra.id,
            realmAName: ra.name,
            realmBId: rb.id,
            realmBName: rb.name,
            detail: 'Declared Hostility',
            expiresOrYear: 'Ongoing',
            relation: rel,
          });
        }
      }
    }

    for (const c of (world.coalitions || []) as CoalitionState[]) {
      const target = realmById.get(c.targetRealmId);
      const members = (c.memberRealmIds || []).map((id) => realmById.get(id)?.name || id).join(', ');
      rows.push({
        id: `coal-${c.id}`,
        kind: 'Coalition',
        realmAId: c.targetRealmId,
        realmAName: target?.name || c.targetRealmId,
        realmBId: c.memberRealmIds[0] || '',
        realmBName: `${c.memberRealmIds.length} Coalition States`,
        detail: members || 'Defensive League',
        expiresOrYear: `Formed Yr ${c.formedYear}`,
        relation: -80,
      });
    }

    return rows;
  }, [world, realmById]);

  const claimRows = useMemo(() => {
    const holdingById = new Map((world.holdings || []).map((h) => [h.id, h]));
    const rows: Array<{
      id: string;
      claimant: Character;
      claimantName: string;
      claimantRealmId: string;
      claimantRealmName: string;
      holdingId: string;
      holdingName: string;
      targetRealmName: string;
      strength: string;
      originHouse: string;
      status: string;
    }> = [];
    for (const ch of world.characters || []) {
      if (ch.isAlive === false || !ch.claims || ch.claims.length === 0) continue;
      const cRealm = realmById.get(ch.realmId);
      for (let idx = 0; idx < ch.claims.length; idx++) {
        const cl = ch.claims[idx];
        const holding = holdingById.get(cl.holdingId);
        const targetBurg = burgById.get(cl.holdingId) || burgById.get(cl.holdingId.replace(/^holding_/, ''));
        const owner = holding?.ownerId ? charById.get(holding.ownerId) : undefined;
        const targetRealm = targetBurg
          ? realmById.get(targetBurg.stateId)
          : owner
            ? realmById.get(owner.realmId)
            : undefined;
        rows.push({
          id: `${ch.id}-${cl.holdingId}-${idx}`,
          claimant: ch,
          claimantName: ch.name,
          claimantRealmId: ch.realmId,
          claimantRealmName: cRealm?.name || 'Exiled',
          holdingId: cl.holdingId,
          holdingName: holding?.name || targetBurg?.name || cl.holdingId,
          targetRealmName: targetRealm?.name || 'Independent',
          strength: cl.isStrong ? 'Strong' : cl.isPressed ? 'Pressed' : cl.isAncestral ? 'Ancestral' : 'Unpressed',
          originHouse: sanitizeHouseName(cl.originHouse || ch.houseName)
            ? formatHouseDisplayName(cl.originHouse || ch.houseName, ch.isNobleHouse)
            : 'Commoner',
          status: cl.revokedByDecree ? `Revoked (Yr ${cl.revokedYear ?? '?'})` : 'Active',
        });
      }
    }
    return rows;
  }, [world.characters, world.holdings, realmById, burgById, charById]);

  const infamyRows = useMemo(() => {
    const nowYear = world.currentYear || 0;
    const aePairs: Array<{
      id: string;
      realmA: Realm;
      realmBName: string;
      aeScore: number;
      tyranny: number;
      stigma: string;
    }> = [];
    for (const r of world.realms || []) {
      const stigmas: string[] = [];
      if ((r.oathbreakerUntilYear || 0) > nowYear) stigmas.push(`Oathbreaker -> ${r.oathbreakerUntilYear}`);
      if ((r.trucebreakerUntilYear || 0) > nowYear) stigmas.push(`Trucebreaker -> ${r.trucebreakerUntilYear}`);
      if ((r.interdictUntilYear || 0) > nowYear) stigmas.push(`Interdict -> ${r.interdictUntilYear}`);
      const aeMap = world.aggressiveExpansion?.[r.id] || {};
      const entries = Object.entries(aeMap).filter(([, v]) => (v || 0) > 0);
      if (entries.length === 0 && stigmas.length > 0) {
        aePairs.push({
          id: `stigma-${r.id}`,
          realmA: r,
          realmBName: 'All Christendom',
          aeScore: 0,
          tyranny: Math.round(r.tyranny || 0),
          stigma: stigmas.join(' · '),
        });
      } else {
        for (const [targetId, score] of entries) {
          aePairs.push({
            id: `ae-${r.id}-${targetId}`,
            realmA: r,
            realmBName: realmById.get(targetId)?.name || targetId,
            aeScore: Math.round(score),
            tyranny: Math.round(r.tyranny || 0),
            stigma: stigmas.join(' · ') || 'Normal Standing',
          });
        }
      }
    }
    return aePairs;
  }, [world, realmById]);

  // 7. WARFARE DATASETS
  const armyRows = useMemo(() => {
    return (world.armies || []).map((army) => {
      const realm = realmById.get(army.realmId || army.attackerId);
      const targetBurg =
        burgById.get(army.targetHoldingId) ||
        burgById.get((army.targetHoldingId || '').replace(/^holding_/, ''));
      const pos = getArmyPositionAtProgress(army);
      return {
        army,
        pos,
        name: army.name || `${realm?.name || 'Field'} Host`,
        commanderName: army.commanderName || charById.get(army.commanderId || '')?.name || 'Field Captain',
        realmId: army.realmId || army.attackerId,
        realmName: realm?.name || 'Mercenary',
        strength: Math.round(army.strength || 0),
        order: army.isReturning ? 'Returning' : army.orderType || 'auto',
        mode: army.isEmbarked ? 'Embarked at Sea' : army.awaitingShipFunds ? 'Awaiting Charter' : 'Overland March',
        targetName: targetBurg?.name || army.targetHoldingId || '—',
        progressPct: Math.round((army.progress || 0) * 100),
        tactic: army.tactic || 'Standard Line',
        discipline: Math.round(army.discipline ?? 75),
        shipsChartered: army.shipsChartered || 0,
        regimentCount: army.regiments?.length || 0,
      };
    });
  }, [world.armies, realmById, burgById, charById]);

  const warRows = useMemo(() => {
    return (world.activeWars || []).map((w) => {
      const atk = realmById.get(w.attackerRealmId);
      const def = realmById.get(w.defenderRealmId);
      return {
        war: w,
        id: w.id,
        attackerRealmId: w.attackerRealmId,
        defenderRealmId: w.defenderRealmId,
        attackerName: atk?.name || w.attackerRealmId,
        defenderName: def?.name || w.defenderRealmId,
        casusBelli: w.casusBelli,
        warScore: Math.round(w.warScore || 0),
        monthsActive: Math.round(w.monthsActive || 0),
        battlesFought: w.battlesFought || w.battleLog?.length || 0,
        atkExhaustion: Math.round(w.attackerExhaustion || 0),
        defExhaustion: Math.round(w.defenderExhaustion || 0),
        targetBurg: burgById.get((w.targetHoldingIds?.[0] || '').replace(/^holding_/, '')),
      };
    });
  }, [world.activeWars, realmById, burgById]);

  const siegeRows = useMemo(() => {
    return (world.activeSieges || []).map((s) => {
      const atk = charById.get(s.attackerCommanderId);
      const def = charById.get(s.defenderLeaderId);
      const holdingBurg = burgById.get(s.holdingId) || burgById.get(s.holdingId.replace(/^holding_/, ''));
      const realm = holdingBurg ? realmById.get(holdingBurg.stateId) : undefined;
      return {
        siege: s,
        holdingBurg,
        holdingName: s.holdingName,
        realmId: realm?.id || '',
        realmName: realm?.name || '—',
        attackerName: atk?.name || s.placeholderName || 'Besieger',
        defenderName: def?.name || 'Garrison Commander',
        garrison: s.garrisonCount,
        maxGarrison: s.maxGarrison,
        provisions: Math.max(0, Math.round(s.provisionsMonths)),
        wallsPct: Math.round(s.wallIntegrity),
        monthsActive: s.monthsActive,
        phase: s.phase || 'ACTIVE',
        disease: s.diseaseOutbreak,
      };
    });
  }, [world.activeSieges, charById, burgById, realmById]);

  const battleRows = useMemo(() => {
    const out: Array<{
      id: string;
      year: number;
      location: string;
      mode: string;
      attackerCommander: string;
      defenderCommander: string;
      victor: string;
      casualties: number;
      tacticSummary: string;
      fullNarrative?: string;
      turningPoint?: string;
      roundReport?: import('../types/warfare').BattleRoundReport;
      x?: number;
      y?: number;
    }> = [];
    const seen = new Set<string>();

    for (const w of world.activeWars || []) {
      for (const b of w.battleLog || []) {
        if (seen.has(b.id)) continue;
        seen.add(b.id);
        out.push({
          id: b.id,
          year: b.year,
          location: b.holdingName,
          mode: b.isNavalBattle ? 'Naval' : b.isLastStand ? 'Last Stand' : b.garrisonSallied ? 'Garrison Sally' : 'Field',
          attackerCommander: b.attackerCommanderName,
          defenderCommander: b.defenderCommanderName,
          victor: b.attackerWon ? `${b.attackerCommanderName} (Atk)` : `${b.defenderCommanderName} (Def)`,
          casualties: (b.attackerCasualties || 0) + (b.defenderCasualties || 0),
          tacticSummary: b.turningPoint || b.tacticalSummary || `${b.attackerTactic} vs ${b.defenderTactic}`,
          fullNarrative: b.roundReport?.tacticalNarrative || b.tacticalNarrative,
          turningPoint: b.roundReport?.turningPointSummary || b.turningPoint,
          roundReport: b.roundReport,
          x: b.x,
          y: b.y,
        });
      }
    }

    for (const rb of world.recentBattles || []) {
      if (seen.has(rb.id)) continue;
      seen.add(rb.id);
      out.push({
        id: rb.id,
        year: rb.year,
        location: rb.holdingName,
        mode: rb.isNavalBattle ? 'Naval' : rb.isLastStand ? 'Last Stand' : rb.garrisonSallied ? 'Garrison Sally' : rb.isSiegeAssault ? 'Siege Assault' : 'Field',
        attackerCommander: rb.attackerCommanderName,
        defenderCommander: rb.defenderCommanderName,
        victor: rb.attackerWon ? `${rb.attackerCommanderName} (Atk)` : `${rb.defenderCommanderName} (Def)`,
        casualties: (rb.attackerCasualties || 0) + (rb.defenderCasualties || 0),
        tacticSummary: rb.shockTierLabel || rb.duelSummary || 'Pitched Engagement',
        fullNarrative: rb.duelSummary ? `${rb.shockTierLabel || 'Pitched Engagement'}. ${rb.duelSummary}` : undefined,
        x: rb.x,
        y: rb.y,
      });
    }

    for (const ev of getUnifiedHistory(world, { ledgerLimit: 10000 })) {
      if (ev.warRecord && !seen.has(`hist-${ev.id}`)) {
        seen.add(`hist-${ev.id}`);
        out.push({
          id: `hist-${ev.id}`,
          year: ev.warRecord.endYear || ev.year,
          location: ev.warRecord.warTitle,
          mode: 'War Summary',
          attackerCommander: ev.warRecord.attackerLeaderName,
          defenderCommander: ev.warRecord.defenderLeaderName,
          victor: ev.warRecord.status,
          casualties: ev.warRecord.totalCasualties || 0,
          tacticSummary: ev.warRecord.treatySummary || ev.warRecord.casusBelli,
          fullNarrative: (ev.warRecord.chapters || [])
            .map((ch) => `[${ch.year} AC] ${ch.title}: ${ch.summary}`)
            .join('\n\n'),
        });
      } else if (
        (ev.category === 'Battle' || (ev.id || '').startsWith('hist_battle') || (ev.id || '').startsWith('hist_clash') || (ev.id || '').startsWith('hist_siege_fall')) &&
        !seen.has(`ev-${ev.id}`)
      ) {
        seen.add(`ev-${ev.id}`);
        const atk = ev.primaryActorId ? charById.get(ev.primaryActorId)?.name : undefined;
        const def = ev.secondaryActorId ? charById.get(ev.secondaryActorId)?.name : undefined;
        const cas =
          typeof ev.meta?.totalCasualties === 'number'
            ? ev.meta.totalCasualties
            : Number(ev.meta?.attackerLosses || 0) + Number(ev.meta?.defenderLosses || 0);
        out.push({
          id: `ev-${ev.id}`,
          year: ev.year,
          location: ev.title,
          mode: (ev.id || '').startsWith('hist_siege') ? 'Siege' : 'Battle Chronicle',
          attackerCommander: atk || 'Vanguard',
          defenderCommander: def || 'Opposition',
          victor: /repulse|defend/i.test(ev.title) ? (def || 'Defenders') : (atk || 'Attackers'),
          casualties: cas,
          tacticSummary: ev.description.split('\n')[0] || ev.title,
          fullNarrative: ev.description,
        });
      }
    }

    return out;
  }, [world.activeWars, world.recentBattles, world.history, world.canonicalLedger, charById]);

  // 8. ECONOMY DATASETS
  const commodityRows = useMemo(() => {
    const marketValues = Object.values(burgMarkets);
    const list = Object.keys(COMMODITIES) as CommodityType[];
    return list.map((good) => {
      const meta = COMMODITIES[good];
      let stockpile = 0;
      let prod = 0;
      let cons = 0;
      let priceSum = 0;
      let priceCount = 0;
      let highPrice = -Infinity;
      let lowPrice = Infinity;
      let highBurg: Burg | undefined;
      let lowBurg: Burg | undefined;

      for (const bm of marketValues) {
        const cm = bm.markets?.[good];
        if (!cm) continue;
        stockpile += cm.stockpile || 0;
        prod += cm.monthlyProduction || 0;
        cons += cm.monthlyConsumption || 0;
        priceSum += cm.currentPrice || meta.basePrice;
        priceCount++;
        const bObj = burgById.get(bm.burgId);
        if (cm.currentPrice > highPrice) {
          highPrice = cm.currentPrice;
          highBurg = bObj;
        }
        if (cm.currentPrice < lowPrice) {
          lowPrice = cm.currentPrice;
          lowBurg = bObj;
        }
      }

      const avgPrice = priceCount > 0 ? priceSum / priceCount : meta.basePrice;
      const deltaPct = meta.basePrice > 0 ? ((avgPrice - meta.basePrice) / meta.basePrice) * 100 : 0;

      return {
        good,
        category: meta.category.replace(/_/g, ' '),
        basePrice: meta.basePrice,
        avgPrice,
        deltaPct,
        stockpile: Math.round(stockpile),
        prod: Math.round(prod),
        cons: Math.round(cons),
        net: Math.round(prod - cons),
        highBurg,
        lowBurg,
        highPrice: Number.isFinite(highPrice) ? highPrice : meta.basePrice,
        lowPrice: Number.isFinite(lowPrice) ? lowPrice : meta.basePrice,
      };
    });
  }, [burgMarkets, burgById]);

  const tradeRouteRows = useMemo(() => {
    return (world.tradeNetwork?.routes || []).map((r) => {
      const fromBurg = burgById.get(r.fromBurgId);
      const toBurg = burgById.get(r.toBurgId);
      return {
        route: r,
        fromBurg,
        toBurg,
        pair: `${r.fromBurgName} -> ${r.toBurgName}`,
        classification: r.type,
        medium: r.isMaritime ? 'Maritime' : 'Overland',
        distanceKm: Math.round(r.distanceKm || 0),
        trafficVolume: Math.round(r.trafficVolume || 0),
        primaryGood: r.primaryGood || 'Mixed Goods',
        realmId: fromBurg?.stateId || '',
      };
    });
  }, [world.tradeNetwork?.routes, burgById]);

  const caravanRows = useMemo(() => {
    return (world.tradeNetwork?.caravans || []).map((c) => {
      const fromBurg = c.fromBurgId ? burgById.get(c.fromBurgId) : undefined;
      return {
        caravan: c,
        fromBurg,
        commodity: c.commodity,
        routeLabel: `${c.fromBurgName} -> ${c.toBurgName}`,
        cargoUnits: Math.round(c.cargoUnits || 0),
        cargoValue: Math.round(c.cargoValue || 0),
        medium: c.isMaritime ? 'Merchant Ship' : 'Caravan',
        progressPct: Math.round((c.progress || 0) * 100),
        status: c.isLooted ? 'Looted' : 'In Transit',
        realmId: fromBurg?.stateId || '',
      };
    });
  }, [world.tradeNetwork?.caravans, burgById]);

  const bankingRows = useMemo(() => {
    const banks: BankInstitution[] = world.economy?.bankInstitutions || [];
    const loans: BankLoan[] = world.bankLoans || [];
    const currencies: RealmCurrency[] = Object.values(world.economy?.realmCurrencies || {});
    return { banks, loans, currencies };
  }, [world.economy?.bankInstitutions, world.bankLoans, world.economy?.realmCurrencies]);

  // 9. GOVERNANCE DATASETS
  const estatesRows = useMemo(() => {
    const entries = Object.values(world.estatesByRealm || {}) as RealmEstatesState[];
    return entries.map((est) => {
      const realm = realmById.get(est.realmId);
      return {
        est,
        realm,
        realmId: est.realmId,
        realmName: realm?.name || est.realmId,
        crownLand: Math.round(est.crownLand),
        nobilityLoyalty: Math.round(est.estates.Nobility?.loyalty ?? 50),
        nobilityInf: Math.round(est.estates.Nobility?.influence ?? 0),
        clergyLoyalty: Math.round(est.estates.Clergy?.loyalty ?? 50),
        clergyInf: Math.round(est.estates.Clergy?.influence ?? 0),
        burgherLoyalty: Math.round(est.estates.Burghers?.loyalty ?? 50),
        burgherInf: Math.round(est.estates.Burghers?.influence ?? 0),
        agenda: est.activeDiet ? `${est.activeDiet.estate}: ${est.activeDiet.title}` : 'No Active Diet',
      };
    });
  }, [world.estatesByRealm, realmById]);

  const billRows = useMemo(() => {
    const all: CouncilBill[] = [
      ...(world.pendingBills || []),
      ...(world.legislativeHistory || []),
    ];
    return all;
  }, [world.pendingBills, world.legislativeHistory]);

  // 10. CULTURES & RELIGIONS DATASETS
  const cultureRows = useMemo(() => {
    return (world.cultures || []).map((c: Culture) => {
      const realms = (world.realms || []).filter((r) => r.culture === c.name);
      const burgs = (world.burgs || []).filter((b) => b.culture === c.name);
      const pop = burgs.reduce((s, b) => s + (b.population < 50 ? Math.round(b.population * 1000) : Math.round(b.population || 0)), 0);
      return {
        culture: c,
        name: c.name,
        heritage: c.heritage,
        ethos: c.ethos,
        languageGroup: c.languageGroup,
        martialTradition: c.martialTradition || 'Balanced Levies',
        realmCount: realms.length,
        burgCount: burgs.length,
        urbanPop: pop,
      };
    });
  }, [world.cultures, world.realms, world.burgs]);

  const religionRows = useMemo(() => {
    return (world.religions || []).map((rel: Religion) => {
      const realms = (world.realms || []).filter((r) => r.religion === rel.name);
      const counties = (world.counties || []).filter((ct) => ct.religion === rel.name);
      const holyBurg = rel.holySiteBurgId ? burgById.get(rel.holySiteBurgId) : undefined;
      return {
        religion: rel,
        holyBurg,
        name: rel.name,
        deity: rel.deity,
        family: rel.theologyFamily || 'Orthodox',
        sacredText: rel.sacredText || 'Sacred Canon',
        holySiteName: holyBurg?.name || 'Uncharted Shrine',
        zealousness: Math.round(rel.zealousness ?? 50),
        realmCount: realms.length,
        countyCount: counties.length,
      };
    });
  }, [world.religions, world.realms, world.counties, burgById]);

  // 11. JUSTICE, PLAGUES & PINS DATASETS
  const sentenceRows = useMemo(() => {
    const historySentences: JudicialSentenceRecord[] = world.judicialSentences || [];
    const openCrimes: Array<{
      id: string;
      year: number;
      subjectId: string;
      subjectName: string;
      realmId: string;
      realmName: string;
      crime: string;
      judge: string;
      sentence: string;
      verdict: string;
      status: string;
    }> = [];

    for (const s of historySentences) {
      openCrimes.push({
        id: s.id,
        year: s.year,
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        realmId: s.realmId,
        realmName: realmById.get(s.realmId)?.name || s.realmId,
        crime: s.crime,
        judge: `${s.judgeName} (${s.judgeTier})`,
        sentence: s.sentence,
        verdict: s.legalityVerdict || 'Lawful',
        status: s.status,
      });
    }

    for (const ch of world.characters || []) {
      for (const cr of ch.crimes || []) {
        if (cr.resolved) continue;
        openCrimes.push({
          id: `open-${ch.id}-${cr.id}`,
          year: cr.year,
          subjectId: ch.id,
          subjectName: ch.name,
          realmId: ch.realmId,
          realmName: realmById.get(ch.realmId)?.name || '—',
          crime: cr.label,
          judge: cr.courtType ? `${cr.courtType} Docket` : 'Awaiting Trial',
          sentence: 'Pending Judgment',
          verdict: cr.evidenceStrength,
          status: 'Unresolved',
        });
      }
    }

    return openCrimes;
  }, [world.judicialSentences, world.characters, realmById]);

  const pinRows = useMemo(() => {
    return (world.mapPins || []).map((pin: MapPin) => ({
      pin,
      label: pin.label,
      category: pin.category,
      coords: `${Math.round(pin.x)}, ${Math.round(pin.y)}`,
      notes: pin.notes || '—',
    }));
  }, [world.mapPins]);

  // Helper to filter by search & realm
  const q = searchQuery.trim().toLowerCase();
  const hasActiveFilters = q.length > 0 || realmFilterId !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setRealmFilterId('all');
    if (activeBook === 'characters') setCharStatusFilter('living');
  };

  // Generic filter + sort pipeline
  function applySort<T>(rows: T[], cols: ColumnDef<T>[], defaultCompare?: (a: T, b: T) => number): T[] {
    const col = cols.find((c) => c.key === sortKey);
    const out = rows.slice();
    if (col && col.sortValue) {
      const getV = col.sortValue;
      out.sort((a, b) => {
        const va = getV(a);
        const vb = getV(b);
        const cmp =
          typeof va === 'number' && typeof vb === 'number'
            ? va - vb
            : String(va).localeCompare(String(vb));
        return sortDir === 'asc' ? cmp : -cmp;
      });
      return out;
    }
    if (defaultCompare) {
      out.sort(defaultCompare);
    }
    return out;
  }

  const financialOverviewRows = useMemo(
    () => buildAllRealmsFinancialOverview(world),
    [world]
  );

  // Book Counts for Left Rail
  const bookCounts: Record<LedgerBookId, number> = {
    realms: realmRows.length,
    financials: financialOverviewRows.length,
    counties: countyRows.length,
    burgs: burgRows.length,
    characters: characterRows.filter((c) => c.isAlive).length,
    houses: houseRows.length,
    diplomacy: treatyRows.length + claimRows.length,
    warfare: armyRows.length + warRows.length + siegeRows.length,
    economy: commodityRows.length,
    governance: estatesRows.length + billRows.length,
    cultures: cultureRows.length + religionRows.length,
    justice: sentenceRows.length + (world.epidemics?.length || 0) + pinRows.length,
  };

  if (!isOpen) return null;

  // Build active view: KPI strip, Sub-tabs, Columns, Rows, Row click handler
  let kpis: KpiMetric[] = [];
  let subTabs: Array<{ id: string; label: string; count?: number }> = [];
  let columns: ColumnDef<any>[] = [];
  let rows: any[] = [];
  let onRowClick: ((row: any) => void) | undefined;
  let extraHeaderNode: React.ReactNode = null;
  let activeFinancialStatementView: {
    statements: RealmFinancialStatements;
    tab: FinancialStatementTab;
  } | null = null;
  const csvFilename = `atlas-ledger-${activeBook}-year-${world.currentYear}.csv`;

  if (activeBook === 'realms') {
    const filtered = realmRows.filter((r) => {
      if (realmFilterId !== 'all' && r.realm.id !== realmFilterId) return false;
      if (!q) return true;
      return `${r.name} ${r.sovereignName} ${r.culture} ${r.religion} ${r.government} ${r.flagsText}`.toLowerCase().includes(q);
    });
    columns = [
      {
        key: 'name',
        label: 'Realm',
        sortValue: (r) => r.name,
        render: (r) => (
          <div className="flex items-center gap-2 min-w-[140px]">
            <span className="h-2.5 w-2.5 rounded-xs shrink-0 border border-white/20" style={{ backgroundColor: r.realm.color }} />
            <div className="min-w-0">
              <div className="font-medium text-stone-100 truncate">{r.name}</div>
              <div className="text-[11px] text-stone-400 truncate">{r.government} · {r.culture}</div>
            </div>
          </div>
        ),
      },
      {
        key: 'sovereign',
        label: 'Sovereign',
        sortValue: (r) => r.sovereignName,
        render: (r) => (
          <div className="min-w-[130px]">
            <div className="text-stone-200 truncate">{r.sovereignName}</div>
            <div className="text-[11px] text-amber-300/80 truncate">{r.sovereignRank} · {r.religion}</div>
          </div>
        ),
      },
      {
        key: 'counties',
        label: 'Counties',
        align: 'right',
        sortValue: (r) => r.countyCount,
        render: (r) => <span className="font-mono tabular-nums text-stone-200">{fmtNum(r.countyCount)}</span>,
      },
      {
        key: 'burgs',
        label: 'Burgs',
        align: 'right',
        sortValue: (r) => r.burgCount,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{fmtNum(r.burgCount)}</span>,
      },
      {
        key: 'pop',
        label: 'Population',
        align: 'right',
        sortValue: (r) => r.totalPop,
        render: (r) => <span className="font-mono tabular-nums text-stone-200">{fmtNum(r.totalPop)}</span>,
      },
      {
        key: 'gdp',
        label: 'GDP',
        align: 'right',
        sortValue: (r) => r.gdp,
        render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtNum(r.gdp)}</span>,
      },
      {
        key: 'treasury',
        label: 'Treasury',
        align: 'right',
        sortValue: (r) => r.treasury,
        render: (r) => <span className="font-mono tabular-nums text-stone-100">{fmtNum(r.treasury)}g</span>,
      },
      {
        key: 'netBalance',
        label: 'Net / Mo',
        align: 'right',
        sortValue: (r) => r.netBalance,
        render: (r) => (
          <span className={`font-mono tabular-nums ${r.netBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {fmtSigned(r.netBalance)}g
          </span>
        ),
      },
      {
        key: 'troops',
        label: 'Military Cap',
        align: 'right',
        sortValue: (r) => r.mobilizedMax,
        render: (r) => (
          <div className="text-right font-mono tabular-nums">
            <div className="text-stone-200">{fmtNum(r.mobilizedMax)}</div>
            <div className="text-[10px] text-stone-500">{fmtNum(r.menAtArms)} MAA · {fmtNum(r.fieldTroops)} Field</div>
          </div>
        ),
      },
      {
        key: 'diplomacy',
        label: 'Pacts / Enemies',
        align: 'right',
        sortValue: (r) => r.alliesCount - r.enemiesCount,
        render: (r) => (
          <span className="font-mono tabular-nums text-stone-300">
            {r.alliesCount}A / {r.enemiesCount}E / {r.truceCount}T
          </span>
        ),
      },
      {
        key: 'standing',
        label: 'Standing & Flags',
        sortValue: (r) => r.flagsText,
        render: (r) => (
          <span className={`text-xs ${r.flagsText === 'Standing Good' ? 'text-stone-400' : 'text-amber-300'}`}>
            {r.flagsText}
          </span>
        ),
      },
    ];
    rows = applySort(filtered, columns, (a, b) => b.gdp - a.gdp);
    const totalPop = filtered.reduce((s, r) => s + r.totalPop, 0);
    const totalGdp = filtered.reduce((s, r) => s + r.gdp, 0);
    const totalArmies = filtered.reduce((s, r) => s + r.mobilizedMax, 0);
    kpis = [
      { label: 'Sovereign Realms', value: fmtNum(filtered.length) },
      { label: 'World Population', value: fmtNum(totalPop) },
      { label: 'Combined Realm GDP', value: `${fmtNum(totalGdp)}g`, tone: 'amber' },
      { label: 'Total Military Potential', value: fmtNum(totalArmies) },
    ];
    onRowClick = (r) => {
      onSelectRealm(r.realm);
      onClose();
    };
  } else if (activeBook === 'financials') {
    const twoDecadeArchive = buildConsolidatedTwoDecadeArchive(world, realmFilterId);
    subTabs = [
      { id: 'overview', label: 'All Realms Summary', count: financialOverviewRows.length },
      { id: 'balance_sheet', label: 'Balance Sheet' },
      { id: 'income_statement', label: 'Income Statement' },
      { id: 'cash_flow', label: 'Cash Flow Statement' },
      { id: 'general_ledger', label: 'General Ledger' },
      { id: 'archive_20y', label: '20-Year Archive', count: twoDecadeArchive.yearsTracked },
    ];
    const sub = ['balance_sheet', 'income_statement', 'cash_flow', 'general_ledger', 'archive_20y'].includes(currentSubView)
      ? currentSubView
      : 'overview';

    if (sub === 'overview') {
      const filtered = financialOverviewRows.filter((r) => {
        if (realmFilterId !== 'all' && r.realm.id !== realmFilterId) return false;
        if (!q) return true;
        return `${r.realm.name} ${r.sovereignName}`.toLowerCase().includes(q);
      });
      columns = [
        {
          key: 'realm',
          label: 'Realm & Sovereign',
          sortValue: (r) => r.realm.name,
          render: (r) => (
            <div className="flex items-center gap-2 min-w-[140px]">
              <span className="h-2.5 w-2.5 rounded-xs shrink-0 border border-white/20" style={{ backgroundColor: r.realm.color }} />
              <div className="min-w-0">
                <div className="font-medium text-stone-100 truncate">
                  {r.realm.name}
                  {r.isBankrupt ? <span className="ml-1.5 text-[11px] text-rose-400">(Bankrupt)</span> : null}
                </div>
                <div className="text-[11px] text-stone-400 truncate">{r.sovereignName}</div>
              </div>
            </div>
          ),
        },
        {
          key: 'crownCash',
          label: 'Crown Cash',
          align: 'right',
          sortValue: (r) => r.crownCash,
          render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtFloat(r.crownCash, 1)}g</span>,
        },
        {
          key: 'totalAssets',
          label: 'Crown Assets',
          align: 'right',
          sortValue: (r) => r.totalAssets,
          render: (r) => <span className="font-mono tabular-nums text-stone-100">{fmtFloat(r.totalAssets, 1)}g</span>,
        },
        {
          key: 'totalDebt',
          label: 'Crown Debt',
          align: 'right',
          sortValue: (r) => r.totalDebt,
          render: (r) => (
            <span className={`font-mono tabular-nums ${r.totalDebt > 0 ? 'text-rose-400' : 'text-stone-400'}`}>
              {fmtFloat(r.totalDebt, 1)}g
            </span>
          ),
        },
        {
          key: 'netEquity',
          label: 'Crown Equity',
          align: 'right',
          sortValue: (r) => r.netEquity,
          render: (r) => <span className="font-mono tabular-nums text-emerald-400">{fmtFloat(r.netEquity, 1)}g</span>,
        },
        {
          key: 'nationalMarketWealth',
          label: 'Market Wealth',
          align: 'right',
          sortValue: (r) => r.nationalMarketWealth,
          render: (r) => <span className="font-mono tabular-nums text-stone-300">{fmtFloat(r.nationalMarketWealth, 1)}g</span>,
        },
        {
          key: 'monthlyRevenue',
          label: 'Rev / Mo',
          align: 'right',
          sortValue: (r) => r.monthlyRevenue,
          render: (r) => <span className="font-mono tabular-nums text-emerald-300">+{fmtFloat(r.monthlyRevenue, 1)}g</span>,
        },
        {
          key: 'monthlyExpense',
          label: 'Exp / Mo',
          align: 'right',
          sortValue: (r) => r.monthlyExpense,
          render: (r) => <span className="font-mono tabular-nums text-rose-300">-{fmtFloat(r.monthlyExpense, 1)}g</span>,
        },
        {
          key: 'netIncome',
          label: 'Net Income',
          align: 'right',
          sortValue: (r) => r.netIncome,
          render: (r) => (
            <span className={`font-mono tabular-nums ${r.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {r.netIncome >= 0 ? '+' : ''}
              {fmtFloat(r.netIncome, 1)}g
            </span>
          ),
        },
        {
          key: 'operatingCashFlow',
          label: 'Operating CF',
          align: 'right',
          sortValue: (r) => r.operatingCashFlow,
          render: (r) => (
            <span className={`font-mono tabular-nums ${r.operatingCashFlow >= 0 ? 'text-stone-200' : 'text-rose-400'}`}>
              {r.operatingCashFlow >= 0 ? '+' : ''}
              {fmtFloat(r.operatingCashFlow, 1)}g
            </span>
          ),
        },
        {
          key: 'debtToGdpPct',
          label: 'Debt / GDP',
          align: 'right',
          sortValue: (r) => r.debtToGdpPct,
          render: (r) => (
            <span className={`font-mono tabular-nums ${r.debtToGdpPct > 50 ? 'text-rose-400' : 'text-stone-300'}`}>
              {fmtFloat(r.debtToGdpPct, 1)}%
            </span>
          ),
        },
      ];
      rows = applySort(filtered, columns, (a, b) => b.totalAssets - a.totalAssets);
      const sumAssets = filtered.reduce((s, r) => s + r.totalAssets, 0);
      const sumDebt = filtered.reduce((s, r) => s + r.totalDebt, 0);
      const sumEquity = filtered.reduce((s, r) => s + r.netEquity, 0);
      const sumNetIncome = filtered.reduce((s, r) => s + r.netIncome, 0);
      kpis = [
        { label: 'Combined Crown Assets', value: `${fmtNum(sumAssets)}g`, tone: 'amber' },
        { label: 'Aggregate Crown Debt', value: `${fmtNum(sumDebt)}g`, tone: sumDebt > 0 ? 'rose' : 'default' },
        { label: 'Net Crown Equity', value: `${fmtNum(sumEquity)}g`, tone: 'emerald' },
        { label: 'Combined Monthly Net Income', value: `${fmtSigned(sumNetIncome)}g`, tone: sumNetIncome >= 0 ? 'emerald' : 'rose' },
      ];
      onRowClick = (r) => {
        setRealmFilterId(r.realm.id);
        setBookSubView('financials', 'balance_sheet');
      };
    } else if (sub === 'archive_20y') {
      extraHeaderNode = (
        <div className="inline-flex rounded-lg border border-white/[0.08] bg-stone-900 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setArchiveGranularity('annual')}
            className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
              archiveGranularity === 'annual' ? 'bg-amber-600/25 text-amber-200' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            Annual Summary (20y)
          </button>
          <button
            type="button"
            onClick={() => setArchiveGranularity('monthly')}
            className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
              archiveGranularity === 'monthly' ? 'bg-amber-600/25 text-amber-200' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            Monthly Closes (240m)
          </button>
        </div>
      );
      const sourceArchiveRows =
        archiveGranularity === 'annual' ? twoDecadeArchive.annualRows : twoDecadeArchive.monthlyRows;
      const filteredArchive = sourceArchiveRows.filter((r) => {
        if (!q) return true;
        return `${r.periodLabel} ${r.year}`.toLowerCase().includes(q);
      });
      columns = [
        {
          key: 'period',
          label: archiveGranularity === 'annual' ? 'Fiscal Year' : 'Month Period',
          sortValue: (r) => r.year * 100 + r.month,
          render: (r) => (
            <div>
              <div className="font-mono font-medium text-amber-200">{r.periodLabel}</div>
              <div className="text-[11px] text-stone-400">{r.realmsReporting} realm{r.realmsReporting === 1 ? '' : 's'} reporting</div>
            </div>
          ),
        },
        {
          key: 'openingCash',
          label: 'Opening Cash',
          align: 'right',
          sortValue: (r) => r.openingCrownCash,
          render: (r) => <span className="font-mono tabular-nums text-stone-400">{fmtFloat(r.openingCrownCash, 1)}g</span>,
        },
        {
          key: 'revenue',
          label: 'Revenue',
          align: 'right',
          sortValue: (r) => r.totalRevenue,
          render: (r) => <span className="font-mono tabular-nums text-emerald-300">+{fmtFloat(r.totalRevenue, 1)}g</span>,
        },
        {
          key: 'expense',
          label: 'Expense',
          align: 'right',
          sortValue: (r) => r.totalExpense,
          render: (r) => <span className="font-mono tabular-nums text-rose-300">-{fmtFloat(r.totalExpense, 1)}g</span>,
        },
        {
          key: 'netIncome',
          label: 'Net Income',
          align: 'right',
          sortValue: (r) => r.netIncome,
          render: (r) => (
            <span className={`font-mono tabular-nums ${r.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {r.netIncome >= 0 ? '+' : ''}
              {fmtFloat(r.netIncome, 1)}g
            </span>
          ),
        },
        {
          key: 'operatingCF',
          label: 'Operating CF',
          align: 'right',
          sortValue: (r) => r.operatingCashFlow,
          render: (r) => (
            <span className={`font-mono tabular-nums ${r.operatingCashFlow >= 0 ? 'text-stone-200' : 'text-rose-400'}`}>
              {r.operatingCashFlow >= 0 ? '+' : ''}
              {fmtFloat(r.operatingCashFlow, 1)}g
            </span>
          ),
        },
        {
          key: 'investingCF',
          label: 'Investing CF',
          align: 'right',
          sortValue: (r) => r.investingCashFlow,
          render: (r) => <span className="font-mono tabular-nums text-stone-300">{fmtSigned(r.investingCashFlow)}g</span>,
        },
        {
          key: 'financingCF',
          label: 'Financing CF',
          align: 'right',
          sortValue: (r) => r.financingCashFlow,
          render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtSigned(r.financingCashFlow)}g</span>,
        },
        {
          key: 'closingCash',
          label: 'Closing Cash',
          align: 'right',
          sortValue: (r) => r.closingCrownCash,
          render: (r) => <span className="font-mono tabular-nums font-semibold text-stone-100">{fmtFloat(r.closingCrownCash, 1)}g</span>,
        },
        {
          key: 'netEquity',
          label: 'Net Equity',
          align: 'right',
          sortValue: (r) => r.netEquity,
          render: (r) => <span className="font-mono tabular-nums text-emerald-400">{fmtFloat(r.netEquity, 1)}g</span>,
        },
      ];
      rows = applySort(filteredArchive, columns, (a, b) => b.year - a.year || b.month - a.month);
      const cumRev = twoDecadeArchive.annualRows.reduce((s, r) => s + r.totalRevenue, 0);
      const cumNet = twoDecadeArchive.annualRows.reduce((s, r) => s + r.netIncome, 0);
      const latestEquity = twoDecadeArchive.monthlyRows[0]?.netEquity ?? 0;
      kpis = [
        {
          label: 'Archive Window',
          value: twoDecadeArchive.monthsTracked > 0
            ? `${twoDecadeArchive.fromYear}–${twoDecadeArchive.toYear} AC (${twoDecadeArchive.monthsTracked}m)`
            : 'No Closed Periods Yet',
          tone: 'amber',
        },
        { label: 'Cumulative Revenue', value: `${fmtNum(cumRev)}g`, tone: 'emerald' },
        { label: 'Cumulative Net Income', value: `${fmtSigned(cumNet)}g`, tone: cumNet >= 0 ? 'emerald' : 'rose' },
        { label: 'Latest Crown Equity', value: `${fmtNum(latestEquity)}g`, tone: 'amber' },
      ];
    } else {
      const computed =
        realmFilterId === 'all'
          ? buildConsolidatedRealmsStatements(world)
          : computeRealmFinancialStatements(realmFilterId, world);
      if (computed) {
        activeFinancialStatementView = {
          statements: computed,
          tab: sub as FinancialStatementTab,
        };
      }
    }
  } else if (activeBook === 'counties') {
    const filtered = countyRows.filter((c) => {
      if (realmFilterId !== 'all' && c.realmId !== realmFilterId) return false;
      if (!q) return true;
      return `${c.name} ${c.tier} ${c.realmName} ${c.rulerName} ${c.houseName} ${c.capitalName} ${c.culture} ${c.religion}`
        .toLowerCase()
        .includes(q);
    });
    columns = [
      {
        key: 'name',
        label: 'Province / County',
        sortValue: (r) => r.name,
        render: (r) => (
          <div>
            <div className="font-medium text-stone-100">{r.name}</div>
            <div className="text-[11px] text-stone-400">{r.tier} · Capital: {r.capitalName}</div>
          </div>
        ),
      },
      {
        key: 'realm',
        label: 'Realm',
        sortValue: (r) => r.realmName,
        render: (r) => (
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs shrink-0" style={{ backgroundColor: r.realmColor }} />
            <span className="text-stone-200">{r.realmName}</span>
          </div>
        ),
      },
      {
        key: 'ruler',
        label: 'Holder',
        sortValue: (r) => r.rulerName,
        render: (r) => (
          <div>
            <div className="text-stone-200">{r.rulerName}</div>
            <div className="text-[11px] text-stone-400">{r.houseName}</div>
          </div>
        ),
      },
      {
        key: 'dev',
        label: 'Dev',
        align: 'right',
        sortValue: (r) => r.development,
        render: (r) => <span className="font-mono tabular-nums text-amber-200">{r.development}</span>,
      },
      {
        key: 'urban',
        label: 'Urban Pop',
        align: 'right',
        sortValue: (r) => r.urbanPop,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{fmtNum(r.urbanPop)}</span>,
      },
      {
        key: 'rural',
        label: 'Rural Pop',
        align: 'right',
        sortValue: (r) => r.ruralPop,
        render: (r) => <span className="font-mono tabular-nums text-stone-400">{fmtNum(r.ruralPop)}</span>,
      },
      {
        key: 'totalPop',
        label: 'Total Pop',
        align: 'right',
        sortValue: (r) => r.totalPop,
        render: (r) => <span className="font-mono tabular-nums text-stone-100">{fmtNum(r.totalPop)}</span>,
      },
      {
        key: 'baronies',
        label: 'Seats',
        align: 'right',
        sortValue: (r) => r.baronyCount,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.baronyCount}</span>,
      },
      {
        key: 'culture',
        label: 'Culture / Faith',
        sortValue: (r) => `${r.culture} ${r.religion}`,
        render: (r) => (
          <div className="text-xs text-stone-300">
            {r.culture} · <span className="text-stone-400">{r.religion}</span>
          </div>
        ),
      },
    ];
    rows = applySort(filtered, columns, (a, b) => b.totalPop - a.totalPop);
    const avgDev = filtered.length > 0 ? filtered.reduce((s, c) => s + c.development, 0) / filtered.length : 0;
    const duchiesCount = filtered.filter((c) => c.tier === 'Duchy').length;
    kpis = [
      { label: 'Counties & Duchies', value: fmtNum(filtered.length) },
      { label: 'Ducal Seats', value: fmtNum(duchiesCount), tone: 'amber' },
      { label: 'Average Development', value: fmtFloat(avgDev, 1) },
      { label: 'Combined Population', value: fmtNum(filtered.reduce((s, c) => s + c.totalPop, 0)) },
    ];
    onRowClick = (r) => {
      onSelectCounty(r.county);
      onClose();
    };
  } else if (activeBook === 'burgs') {
    const filtered = burgRows.filter((b) => {
      if (realmFilterId !== 'all' && b.realmId !== realmFilterId) return false;
      if (!q) return true;
      return `${b.name} ${b.type} ${b.realmName} ${b.countyName} ${b.tradeGood} ${b.foodSec}`
        .toLowerCase()
        .includes(q);
    });
    columns = [
      {
        key: 'name',
        label: 'Settlement',
        sortValue: (r) => r.name,
        render: (r) => (
          <div>
            <div className="font-medium text-stone-100">
              {r.name}
              {r.isCapital && <span className="ml-1.5 text-[10px] font-mono uppercase text-amber-400">[Cap]</span>}
              {r.isHolySite && <span className="ml-1 text-[10px] font-mono uppercase text-sky-400">[Holy]</span>}
            </div>
            <div className="text-[11px] text-stone-400">{r.type} · {r.countyName}</div>
          </div>
        ),
      },
      {
        key: 'realm',
        label: 'Realm',
        sortValue: (r) => r.realmName,
        render: (r) => (
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs shrink-0" style={{ backgroundColor: r.realmColor }} />
            <span className="text-stone-200">{r.realmName}</span>
          </div>
        ),
      },
      {
        key: 'pop',
        label: 'Pop',
        align: 'right',
        sortValue: (r) => r.population,
        render: (r) => <span className="font-mono tabular-nums text-stone-100">{fmtNum(r.population)}</span>,
      },
      {
        key: 'dev',
        label: 'Dev',
        align: 'right',
        sortValue: (r) => r.development,
        render: (r) => <span className="font-mono tabular-nums text-amber-200">{r.development}</span>,
      },
      {
        key: 'food',
        label: 'Food Security',
        sortValue: (r) => `${r.foodSec} ${r.reserves}`,
        render: (r) => (
          <span
            className={`text-xs font-mono ${
              r.foodSec === 'FAMINE'
                ? 'text-rose-400'
                : r.foodSec === 'RATIONED' || r.foodSec === 'STRAINED'
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {r.foodSec} ({fmtFloat(r.reserves, 1)}m)
          </span>
        ),
      },
      {
        key: 'unrest',
        label: 'Unrest / Devast.',
        align: 'right',
        sortValue: (r) => r.unrest + r.devastation,
        render: (r) => (
          <span className={`font-mono tabular-nums ${r.unrest >= 45 || r.devastation >= 30 ? 'text-rose-400' : 'text-stone-300'}`}>
            {r.unrest}% / {r.devastation}%
          </span>
        ),
      },
      {
        key: 'garrison',
        label: 'Garrison / Levy',
        align: 'right',
        sortValue: (r) => r.garrison + r.levyPool,
        render: (r) => (
          <span className="font-mono tabular-nums text-stone-300">
            {fmtNum(r.garrison)}/{fmtNum(r.garrisonMax)} · {fmtNum(r.levyPool)}
          </span>
        ),
      },
      {
        key: 'good',
        label: 'Primary Good',
        sortValue: (r) => r.tradeGood,
        render: (r) => <span className="text-stone-200">{r.tradeGood}</span>,
      },
      {
        key: 'treasury',
        label: 'Coffer / Net',
        align: 'right',
        sortValue: (r) => r.treasury,
        render: (r) => (
          <div className="text-right font-mono tabular-nums">
            <span className="text-stone-200">{fmtNum(r.treasury)}g</span>{' '}
            <span className={r.netGold >= 0 ? 'text-emerald-400' : 'text-rose-400'}>({fmtSigned(r.netGold)})</span>
          </div>
        ),
      },
    ];
    rows = applySort(filtered, columns, (a, b) => b.population - a.population);
    const famines = filtered.filter((b) => b.foodSec === 'FAMINE' || b.foodSec === 'RATIONED').length;
    kpis = [
      { label: 'Settlements Listed', value: fmtNum(filtered.length) },
      { label: 'Urban Population', value: fmtNum(filtered.reduce((s, b) => s + b.population, 0)) },
      { label: 'Municipal Coffers', value: `${fmtNum(filtered.reduce((s, b) => s + b.treasury, 0))}g`, tone: 'amber' },
      { label: 'Food Strained / Famine', value: fmtNum(famines), tone: famines > 0 ? 'rose' : 'emerald' },
    ];
    onRowClick = (r) => {
      onSelectBurg(r.burg);
      onClose();
    };
  } else if (activeBook === 'characters') {
    extraHeaderNode = (
      <div className="inline-flex rounded-lg border border-white/[0.08] bg-stone-900 p-0.5 text-xs">
        {(['living', 'deceased', 'all'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setCharStatusFilter(mode)}
            className={`px-2.5 py-1 rounded-md capitalize cursor-pointer transition-colors ${
              charStatusFilter === mode
                ? 'bg-amber-600/25 text-amber-200'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            {mode}
          </button>
        ))}
      </div>
    );
    const filtered = characterRows.filter((c) => {
      if (charStatusFilter === 'living' && !c.isAlive) return false;
      if (charStatusFilter === 'deceased' && c.isAlive) return false;
      if (realmFilterId !== 'all' && c.realmId !== realmFilterId) return false;
      if (!q) return true;
      return `${c.name} ${c.rankTitle} ${c.role} ${c.houseName} ${c.realmName} ${c.notesText}`
        .toLowerCase()
        .includes(q);
    });
    columns = [
      {
        key: 'name',
        label: 'Character',
        sortValue: (r) => r.rawName,
        render: (r) => (
          <div className="min-w-[150px]">
            <div className="font-medium text-stone-100">{r.name}</div>
            <div className="text-[11px] text-amber-300/85">
              {r.rankTitle} · {r.role}
            </div>
          </div>
        ),
      },
      {
        key: 'house',
        label: 'House & Realm',
        sortValue: (r) => `${r.houseName} ${r.realmName}`,
        render: (r) => (
          <div>
            <div className="text-stone-200">{r.houseName}</div>
            <div className="text-[11px] text-stone-400">{r.realmName}</div>
          </div>
        ),
      },
      {
        key: 'age',
        label: 'Age',
        align: 'right',
        sortValue: (r) => r.age,
        render: (r) => (
          <span className="font-mono tabular-nums text-stone-300">
            {r.age}{!r.isAlive && ' †'}
          </span>
        ),
      },
      {
        key: 'stats',
        label: 'D / M / S / I / L / P',
        align: 'right',
        sortValue: (r) => r.dip + r.mar + r.ste + r.int + r.lrn + r.prw,
        render: (r) => (
          <span className="font-mono tabular-nums text-xs text-stone-200">
            {r.dip}/{r.mar}/{r.ste}/{r.int}/{r.lrn}/{r.prw}
          </span>
        ),
      },
      {
        key: 'prestige',
        label: 'Prestige',
        align: 'right',
        sortValue: (r) => r.prestige,
        render: (r) => (
          <div className="text-right cursor-help" title={`${r.prestigeRank}: ${r.prestigeSummary}`}>
            <div className="font-mono tabular-nums text-amber-200">{fmtNum(r.prestige)}</div>
            <div className={`text-[10px] ${r.prestigeAccentClass}`}>{r.prestigeRank}</div>
          </div>
        ),
      },
      {
        key: 'influence',
        label: 'Influence',
        align: 'right',
        sortValue: (r) => r.influence,
        render: (r) => (
          <div className="text-right">
            <div className="font-mono tabular-nums text-sky-300">{r.influence}</div>
            <div className="text-[10px] text-stone-400">{r.influenceRank} · {r.councilVoteWeight}× Vote</div>
          </div>
        ),
      },
      {
        key: 'gold',
        label: 'Gold',
        align: 'right',
        sortValue: (r) => r.gold,
        render: (r) => <span className="font-mono tabular-nums text-stone-200">{fmtNum(r.gold)}g</span>,
      },
      {
        key: 'maa',
        label: 'MAA',
        align: 'right',
        sortValue: (r) => r.maa,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{fmtNum(r.maa)}</span>,
      },
      {
        key: 'claims',
        label: 'Claims',
        align: 'right',
        sortValue: (r) => r.claimsCount,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.claimsCount}</span>,
      },
      {
        key: 'notes',
        label: 'Status / Archetype',
        sortValue: (r) => r.notesText,
        render: (r) => <span className="text-xs text-stone-400">{r.notesText}</span>,
      },
    ];
    rows = applySort(filtered, columns, (a, b) => b.prestige - a.prestige);
    const livingCount = filtered.filter((c) => c.isAlive).length;
    const claimantsCount = filtered.filter((c) => c.claimsCount > 0 && c.isAlive).length;
    kpis = [
      { label: 'Characters Shown', value: fmtNum(filtered.length) },
      { label: 'Living Nobles & Courtiers', value: fmtNum(livingCount) },
      { label: 'Active Claimants', value: fmtNum(claimantsCount), tone: 'amber' },
      { label: 'Combined Personal Gold', value: `${fmtNum(filtered.reduce((s, c) => s + c.gold, 0))}g` },
    ];
    onRowClick = (r) => {
      onSelectCharacter(r.char);
      onClose();
    };
  } else if (activeBook === 'houses') {
    const filtered = houseRows.filter((h) => {
      if (realmFilterId !== 'all' && h.realmId !== realmFilterId) return false;
      if (!q) return true;
      return `${h.houseName} ${h.motto} ${h.headName} ${h.realmName} ${h.powerTier} ${h.feudTarget}`
        .toLowerCase()
        .includes(q);
    });
    columns = [
      {
        key: 'houseName',
        label: 'Dynasty / House',
        sortValue: (r) => r.houseName,
        render: (r) => (
          <div>
            <div className="font-medium text-stone-100">{formatHouseDisplayName(r.houseName)}</div>
            <div className="text-[11px] italic text-stone-400 truncate max-w-[220px]">"{r.motto}"</div>
          </div>
        ),
      },
      {
        key: 'tier',
        label: 'Standing & Seat',
        sortValue: (r) => r.influenceScore,
        render: (r) => (
          <div>
            <div className="text-amber-200 text-xs">{r.powerTier}</div>
            <div className="text-[11px] text-stone-400">{r.realmName} · Head: {r.headName}</div>
          </div>
        ),
      },
      {
        key: 'members',
        label: 'Living / Total',
        align: 'right',
        sortValue: (r) => r.livingCount,
        render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.livingCount} / {r.totalCount}</span>,
      },
      {
        key: 'seats',
        label: 'Holdings',
        align: 'right',
        sortValue: (r) => r.seatsCount,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.seatsCount} ({r.heldCounties}C · {r.heldBurgs}B)</span>,
      },
      {
        key: 'prestige',
        label: 'Prestige',
        align: 'right',
        sortValue: (r) => r.totalPrestige,
        render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtNum(r.totalPrestige)}</span>,
      },
      {
        key: 'influence',
        label: 'Influence',
        align: 'right',
        sortValue: (r) => r.influenceScore,
        render: (r) => <span className="font-mono tabular-nums text-stone-100">{r.influenceScore}</span>,
      },
      {
        key: 'claims',
        label: 'Claims / Ties',
        align: 'right',
        sortValue: (r) => r.ancestralClaims + r.maritalAlliances,
        render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.ancestralClaims} Clm · {r.maritalAlliances} Mar</span>,
      },
      {
        key: 'status',
        label: 'Lineage & Feud',
        sortValue: (r) => r.status,
        render: (r) => (
          <div className="text-xs">
            <span className={r.status === 'Extinct' ? 'text-stone-500' : r.status === 'Endangered' ? 'text-rose-400' : 'text-emerald-400'}>
              {r.status}
            </span>
            {r.feudTarget !== '—' && <span className="text-rose-300"> · Feud: {r.feudTarget}</span>}
          </div>
        ),
      },
    ];
    rows = applySort(filtered, columns, (a, b) => b.influenceScore - a.influenceScore);
    kpis = [
      { label: 'Noble Houses', value: fmtNum(filtered.length) },
      { label: 'Paramount & Great', value: fmtNum(filtered.filter((h) => h.influenceScore >= 64).length), tone: 'amber' },
      { label: 'Endangered Lines', value: fmtNum(filtered.filter((h) => h.status === 'Endangered').length), tone: 'rose' },
      { label: 'Extinct Lines', value: fmtNum(filtered.filter((h) => h.status === 'Extinct').length) },
    ];
    onRowClick = (r) => {
      onSelectHouse(r.houseName);
      onClose();
    };
  } else if (activeBook === 'diplomacy') {
    subTabs = [
      { id: 'treaties', label: 'Treaties & Pacts', count: treatyRows.length },
      { id: 'claims', label: 'Claims Registry', count: claimRows.length },
      { id: 'infamy', label: 'Infamy & AE', count: infamyRows.length },
    ];
    const sub = currentSubView === 'claims' || currentSubView === 'infamy' ? currentSubView : 'treaties';
    if (sub === 'treaties') {
      const filtered = treatyRows.filter((t) => {
        if (realmFilterId !== 'all' && t.realmAId !== realmFilterId && t.realmBId !== realmFilterId) return false;
        if (!q) return true;
        return `${t.kind} ${t.realmAName} ${t.realmBName} ${t.detail} ${t.expiresOrYear}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'kind', label: 'Instrument', sortValue: (r) => r.kind, render: (r) => <span className="font-medium text-amber-200">{r.kind}</span> },
        { key: 'partyA', label: 'Signatory / Target', sortValue: (r) => r.realmAName, render: (r) => <span className="text-stone-100">{r.realmAName}</span> },
        { key: 'partyB', label: 'Counterparty', sortValue: (r) => r.realmBName, render: (r) => <span className="text-stone-200">{r.realmBName}</span> },
        { key: 'detail', label: 'Terms & Scope', sortValue: (r) => r.detail, render: (r) => <span className="text-xs text-stone-300">{r.detail}</span> },
        { key: 'rel', label: 'Relations', align: 'right', sortValue: (r) => r.relation, render: (r) => <span className={`font-mono tabular-nums ${r.relation >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtSigned(r.relation)}</span> },
        { key: 'expires', label: 'Duration / Year', align: 'right', sortValue: (r) => r.expiresOrYear, render: (r) => <span className="font-mono tabular-nums text-xs text-stone-400">{r.expiresOrYear}</span> },
      ];
      rows = applySort(filtered, columns);
      kpis = [
        { label: 'Active Treaties & Ties', value: fmtNum(filtered.length) },
        { label: 'Alliances', value: fmtNum(filtered.filter((t) => t.kind === 'Alliance').length), tone: 'emerald' },
        { label: 'Active Truces', value: fmtNum(filtered.filter((t) => t.kind === 'Truce').length), tone: 'amber' },
        { label: 'Coalitions & Embargoes', value: fmtNum(filtered.filter((t) => t.kind === 'Coalition' || t.kind === 'Embargo').length), tone: 'rose' },
      ];
      onRowClick = (r) => {
        const rm = realmById.get(r.realmAId);
        if (rm) { onSelectRealm(rm); onClose(); }
      };
    } else if (sub === 'claims') {
      const filtered = claimRows.filter((c) => {
        if (realmFilterId !== 'all' && c.claimantRealmId !== realmFilterId) return false;
        if (!q) return true;
        return `${c.claimantName} ${c.claimantRealmName} ${c.holdingName} ${c.targetRealmName} ${c.strength} ${c.originHouse}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'claimant', label: 'Claimant', sortValue: (r) => r.claimantName, render: (r) => <div><div className="text-stone-100 font-medium">{r.claimantName}</div><div className="text-[11px] text-stone-400">{r.originHouse} · {r.claimantRealmName}</div></div> },
        { key: 'holding', label: 'Target Title / Holding', sortValue: (r) => r.holdingName, render: (r) => <span className="text-amber-200">{r.holdingName}</span> },
        { key: 'targetRealm', label: 'Current Liege Realm', sortValue: (r) => r.targetRealmName, render: (r) => <span className="text-stone-300">{r.targetRealmName}</span> },
        { key: 'strength', label: 'Claim Strength', sortValue: (r) => r.strength, render: (r) => <span className="text-xs font-mono text-stone-200">{r.strength}</span> },
        { key: 'status', label: 'Legal Status', sortValue: (r) => r.status, render: (r) => <span className={`text-xs ${r.status === 'Active' ? 'text-emerald-400' : 'text-stone-500'}`}>{r.status}</span> },
      ];
      rows = applySort(filtered, columns);
      kpis = [
        { label: 'Recorded Claims', value: fmtNum(filtered.length) },
        { label: 'Strong Claims', value: fmtNum(filtered.filter((c) => c.strength === 'Strong').length), tone: 'amber' },
        { label: 'Ancestral Claims', value: fmtNum(filtered.filter((c) => c.strength === 'Ancestral').length) },
        { label: 'Revoked Decrees', value: fmtNum(filtered.filter((c) => c.status !== 'Active').length) },
      ];
      onRowClick = (r) => {
        onSelectCharacter(r.claimant);
        onClose();
      };
    } else {
      const filtered = infamyRows.filter((x) => {
        if (realmFilterId !== 'all' && x.realmA.id !== realmFilterId) return false;
        if (!q) return true;
        return `${x.realmA.name} ${x.realmBName} ${x.stigma}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'realm', label: 'Aggressor Realm', sortValue: (r) => r.realmA.name, render: (r) => <span className="text-stone-100 font-medium">{r.realmA.name}</span> },
        { key: 'target', label: 'Alarmed Neighbor', sortValue: (r) => r.realmBName, render: (r) => <span className="text-stone-300">{r.realmBName}</span> },
        { key: 'ae', label: 'AE Score', align: 'right', sortValue: (r) => r.aeScore, render: (r) => <span className={`font-mono tabular-nums ${r.aeScore >= 50 ? 'text-rose-400' : 'text-amber-200'}`}>{r.aeScore}</span> },
        { key: 'tyranny', label: 'Tyranny', align: 'right', sortValue: (r) => r.tyranny, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.tyranny}</span> },
        { key: 'stigma', label: 'Diplomatic Stigmas', sortValue: (r) => r.stigma, render: (r) => <span className="text-xs text-stone-300">{r.stigma}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.aeScore - a.aeScore);
      kpis = [
        { label: 'Infamy Entries', value: fmtNum(filtered.length) },
        { label: 'Peak AE Score', value: fmtNum(filtered.reduce((m, r) => Math.max(m, r.aeScore), 0)), tone: 'rose' },
        { label: 'Coalitions Active', value: fmtNum((world.coalitions || []).length), tone: 'amber' },
        { label: 'Oath/Trucebreakers', value: fmtNum(realmRows.filter((r) => r.flagsText.includes('breaker')).length) },
      ];
      onRowClick = (r) => {
        onSelectRealm(r.realmA);
        onClose();
      };
    }
  } else if (activeBook === 'warfare') {
    subTabs = [
      { id: 'armies', label: 'Armies & Fleets', count: armyRows.length },
      { id: 'wars', label: 'Active Wars', count: warRows.length },
      { id: 'sieges', label: 'Active Sieges', count: siegeRows.length },
      { id: 'battles', label: 'Battle History', count: battleRows.length },
    ];
    const sub = ['wars', 'sieges', 'battles'].includes(currentSubView) ? currentSubView : 'armies';
    if (sub === 'armies') {
      const filtered = armyRows.filter((a) => {
        if (realmFilterId !== 'all' && a.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${a.name} ${a.commanderName} ${a.realmName} ${a.order} ${a.mode} ${a.targetName} ${a.tactic}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'name', label: 'Army / Fleet', sortValue: (r) => r.name, render: (r) => <div><div className="text-stone-100 font-medium">{r.name}</div><div className="text-[11px] text-stone-400">Cmdr: {r.commanderName} · {r.regimentCount} Regiments</div></div> },
        { key: 'realm', label: 'Realm', sortValue: (r) => r.realmName, render: (r) => <span className="text-stone-200">{r.realmName}</span> },
        { key: 'strength', label: 'Strength', align: 'right', sortValue: (r) => r.strength, render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtNum(r.strength)}</span> },
        { key: 'order', label: 'Order & Mode', sortValue: (r) => `${r.order} ${r.mode}`, render: (r) => <div className="text-xs"><div className="text-stone-200">{r.order}</div><div className="text-stone-400">{r.mode}{r.shipsChartered > 0 ? ` (${r.shipsChartered} ships)` : ''}</div></div> },
        { key: 'target', label: 'Objective', sortValue: (r) => r.targetName, render: (r) => <span className="text-stone-300">{r.targetName}</span> },
        { key: 'progress', label: 'March', align: 'right', sortValue: (r) => r.progressPct, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.progressPct}%</span> },
        { key: 'tactic', label: 'Doctrine / Disc.', sortValue: (r) => r.tactic, render: (r) => <span className="text-xs text-stone-300">{r.tactic} ({r.discipline}%)</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.strength - a.strength);
      kpis = [
        { label: 'Field Armies', value: fmtNum(filtered.length) },
        { label: 'Troops in the Field', value: fmtNum(filtered.reduce((s, a) => s + a.strength, 0)), tone: 'amber' },
        { label: 'Embarked at Sea', value: fmtNum(filtered.filter((a) => a.army.isEmbarked).length) },
        { label: 'Chartered Ships', value: fmtNum(filtered.reduce((s, a) => s + a.shipsChartered, 0)) },
      ];
      onRowClick = (r) => {
        onSelectArmy(r.army);
        onCenterPoint(r.pos.x, r.pos.y, 1.5);
        onClose();
      };
    } else if (sub === 'wars') {
      const filtered = warRows.filter((w) => {
        if (realmFilterId !== 'all' && w.attackerRealmId !== realmFilterId && w.defenderRealmId !== realmFilterId) return false;
        if (!q) return true;
        return `${w.attackerName} ${w.defenderName} ${w.casusBelli}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'cb', label: 'War & Casus Belli', sortValue: (r) => r.casusBelli, render: (r) => <div><div className="text-stone-100 font-medium">{r.attackerName} vs {r.defenderName}</div><div className="text-[11px] text-amber-300/80">{r.casusBelli}</div></div> },
        { key: 'score', label: 'War Score', align: 'right', sortValue: (r) => r.warScore, render: (r) => <span className={`font-mono tabular-nums ${r.warScore >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{fmtSigned(r.warScore)}%</span> },
        { key: 'battles', label: 'Battles', align: 'right', sortValue: (r) => r.battlesFought, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.battlesFought}</span> },
        { key: 'months', label: 'Duration', align: 'right', sortValue: (r) => r.monthsActive, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.monthsActive} mo</span> },
        { key: 'exh', label: 'Exhaustion (A / D)', align: 'right', sortValue: (r) => r.atkExhaustion + r.defExhaustion, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.atkExhaustion}% / {r.defExhaustion}%</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => Math.abs(b.warScore) - Math.abs(a.warScore));
      kpis = [
        { label: 'Active Wars', value: fmtNum(filtered.length), tone: filtered.length > 0 ? 'rose' : 'emerald' },
        { label: 'Battles Fought', value: fmtNum(filtered.reduce((s, w) => s + w.battlesFought, 0)) },
        { label: 'Longest Conflict', value: `${fmtNum(filtered.reduce((m, w) => Math.max(m, w.monthsActive), 0))} mo`, tone: 'amber' },
        { label: 'Active Sieges', value: fmtNum(siegeRows.length) },
      ];
      onRowClick = (r) => {
        if (r.targetBurg) onSelectBurg(r.targetBurg);
        else {
          const rm = realmById.get(r.attackerRealmId);
          if (rm) onSelectRealm(rm);
        }
        onClose();
      };
    } else if (sub === 'sieges') {
      const filtered = siegeRows.filter((s) => {
        if (realmFilterId !== 'all' && s.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${s.holdingName} ${s.realmName} ${s.attackerName} ${s.defenderName} ${s.phase}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'holding', label: 'Besieged Holding', sortValue: (r) => r.holdingName, render: (r) => <div><div className="text-stone-100 font-medium">{r.holdingName}</div><div className="text-[11px] text-stone-400">{r.realmName}</div></div> },
        { key: 'cmdr', label: 'Besieger vs Defender', sortValue: (r) => r.attackerName, render: (r) => <span className="text-xs text-stone-200">{r.attackerName} vs {r.defenderName}</span> },
        { key: 'garrison', label: 'Garrison', align: 'right', sortValue: (r) => r.garrison, render: (r) => <span className="font-mono tabular-nums text-stone-200">{fmtNum(r.garrison)}/{fmtNum(r.maxGarrison)}</span> },
        { key: 'provisions', label: 'Provisions', align: 'right', sortValue: (r) => r.provisions, render: (r) => <span className={`font-mono tabular-nums ${r.provisions <= 2 ? 'text-rose-400' : 'text-stone-300'}`}>{r.provisions} mo</span> },
        { key: 'walls', label: 'Walls', align: 'right', sortValue: (r) => r.wallsPct, render: (r) => <span className="font-mono tabular-nums text-amber-200">{r.wallsPct}%</span> },
        { key: 'phase', label: 'Phase & Status', sortValue: (r) => r.phase, render: (r) => <span className="text-xs text-stone-300">{r.phase} · {r.monthsActive}m{r.disease ? ' · Disease' : ''}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => a.wallsPct - b.wallsPct);
      kpis = [
        { label: 'Active Sieges', value: fmtNum(filtered.length) },
        { label: 'Breached Walls', value: fmtNum(filtered.filter((s) => s.wallsPct <= 25).length), tone: 'amber' },
        { label: 'Starving Garrisons', value: fmtNum(filtered.filter((s) => s.provisions <= 1).length), tone: 'rose' },
        { label: 'Camp Epidemics', value: fmtNum(filtered.filter((s) => s.disease).length) },
      ];
      onRowClick = (r) => {
        if (r.holdingBurg) { onSelectBurg(r.holdingBurg); onClose(); }
      };
    } else {
      const filtered = battleRows.filter((b) => {
        if (!q) return true;
        return `${b.location} ${b.mode} ${b.attackerCommander} ${b.defenderCommander} ${b.victor} ${b.tacticSummary} ${b.fullNarrative || ''}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'year', label: 'Year', align: 'right', sortValue: (r) => r.year, render: (r) => <span className="font-mono tabular-nums text-amber-200">{r.year}</span> },
        { key: 'location', label: 'Engagement', sortValue: (r) => r.location, render: (r) => <div><div className="text-stone-100 font-medium">{r.location}</div><div className="text-[11px] text-stone-400">{r.mode}</div></div> },
        { key: 'cmdrs', label: 'Commanders', sortValue: (r) => r.attackerCommander, render: (r) => <span className="text-xs text-stone-200">{r.attackerCommander} vs {r.defenderCommander}</span> },
        { key: 'victor', label: 'Outcome', sortValue: (r) => r.victor, render: (r) => <span className="text-xs text-emerald-300">{r.victor}</span> },
        { key: 'casualties', label: 'Casualties', align: 'right', sortValue: (r) => r.casualties, render: (r) => <span className="font-mono tabular-nums text-rose-300">{fmtNum(r.casualties)}</span> },
        { key: 'tactic', label: 'Tactical Dispatch', sortValue: (r) => r.tacticSummary, render: (r) => <span className="text-xs text-stone-300 line-clamp-2 max-w-[340px]">{r.tacticSummary}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.year - a.year || b.casualties - a.casualties);
      kpis = [
        { label: 'Recorded Engagements', value: fmtNum(filtered.length) },
        { label: 'Total Casualties', value: fmtNum(filtered.reduce((s, b) => s + b.casualties, 0)), tone: 'rose' },
        { label: 'Naval Actions', value: fmtNum(filtered.filter((b) => b.mode === 'Naval').length) },
        { label: 'Last Stands / Sallies', value: fmtNum(filtered.filter((b) => b.mode === 'Last Stand' || b.mode === 'Garrison Sally').length), tone: 'amber' },
      ];
      onRowClick = (r) => {
        setSelectedBattleRowId((prev) => (prev === r.id ? null : r.id));
      };
    }
  } else if (activeBook === 'economy') {
    subTabs = [
      { id: 'commodities', label: 'Commodities', count: commodityRows.length },
      { id: 'routes', label: 'Nodes & Routes', count: tradeRouteRows.length + (world.tradeNodes?.length || 0) },
      { id: 'caravans', label: 'Caravans', count: caravanRows.length },
      { id: 'banking', label: 'Banks, Loans & Mints', count: bankingRows.banks.length + bankingRows.loans.length + bankingRows.currencies.length },
    ];
    const sub = ['routes', 'caravans', 'banking'].includes(currentSubView) ? currentSubView : 'commodities';
    if (sub === 'commodities') {
      const filtered = commodityRows.filter((c) => !q || `${c.good} ${c.category} ${c.highBurg?.name || ''} ${c.lowBurg?.name || ''}`.toLowerCase().includes(q));
      columns = [
        { key: 'good', label: 'Commodity', sortValue: (r) => r.good, render: (r) => <div><div className="text-stone-100 font-medium">{r.good}</div><div className="text-[11px] text-stone-400">{r.category}</div></div> },
        { key: 'base', label: 'Base Price', align: 'right', sortValue: (r) => r.basePrice, render: (r) => <span className="font-mono tabular-nums text-stone-400">{fmtFloat(r.basePrice, 1)}g</span> },
        { key: 'avg', label: 'Avg Market', align: 'right', sortValue: (r) => r.avgPrice, render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtFloat(r.avgPrice, 1)}g</span> },
        { key: 'delta', label: 'Spread %', align: 'right', sortValue: (r) => r.deltaPct, render: (r) => <span className={`font-mono tabular-nums ${r.deltaPct >= 10 ? 'text-rose-300' : r.deltaPct <= -10 ? 'text-emerald-400' : 'text-stone-300'}`}>{r.deltaPct >= 0 ? '+' : ''}{fmtFloat(r.deltaPct, 0)}%</span> },
        { key: 'stockpile', label: 'Stockpile', align: 'right', sortValue: (r) => r.stockpile, render: (r) => <span className="font-mono tabular-nums text-stone-200">{fmtNum(r.stockpile)}</span> },
        { key: 'flow', label: 'Prod / Cons / Net', align: 'right', sortValue: (r) => r.net, render: (r) => <span className="font-mono tabular-nums text-xs"><span className="text-stone-300">{fmtNum(r.prod)}/{fmtNum(r.cons)}</span> <span className={r.net >= 0 ? 'text-emerald-400' : 'text-rose-400'}>({fmtSigned(r.net)})</span></span> },
        { key: 'hubs', label: 'High / Low Hub', sortValue: (r) => r.highBurg?.name || '', render: (r) => <div className="text-xs text-stone-300">Peak: {r.highBurg?.name || '—'} ({fmtFloat(r.highPrice, 1)}g) · Low: {r.lowBurg?.name || '—'} ({fmtFloat(r.lowPrice, 1)}g)</div> },
      ];
      rows = applySort(filtered, columns, (a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));
      kpis = [
        { label: 'Tracked Commodities', value: fmtNum(filtered.length) },
        { label: 'Global Stockpiles', value: fmtNum(filtered.reduce((s, c) => s + c.stockpile, 0)) },
        { label: 'In Deficit', value: fmtNum(filtered.filter((c) => c.net < 0).length), tone: 'rose' },
        { label: 'In Surplus', value: fmtNum(filtered.filter((c) => c.net >= 0).length), tone: 'emerald' },
      ];
      onRowClick = (r) => {
        onSelectCommodity(r.good, r.highBurg || r.lowBurg);
        onClose();
      };
    } else if (sub === 'routes') {
      const nodeRows = (world.tradeNodes || []).map((n: any) => ({
        rowType: 'Node',
        id: n.id,
        name: n.name,
        classification: `Trade Node (${n.shares?.length || 0} realms)`,
        medium: 'Hub',
        distanceKm: 0,
        trafficVolume: Math.round(n.totalValue || 0),
        primaryGood: `Local ${fmtNum(n.localValue)}g · In ${fmtNum(n.incomingValue)}g`,
        burg: burgById.get(n.hubBurgId),
        realmId: n.shares?.[0]?.realmId || '',
      }));
      const combined = [
        ...nodeRows,
        ...tradeRouteRows.map((tr) => ({
          rowType: 'Route',
          id: tr.route.id,
          name: tr.pair,
          classification: tr.classification,
          medium: tr.medium,
          distanceKm: tr.distanceKm,
          trafficVolume: tr.trafficVolume,
          primaryGood: tr.primaryGood,
          burg: tr.fromBurg || tr.toBurg,
          realmId: tr.realmId,
        })),
      ].filter((x) => {
        if (realmFilterId !== 'all' && x.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${x.rowType} ${x.name} ${x.classification} ${x.medium} ${x.primaryGood}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'kind', label: 'Type', sortValue: (r) => r.rowType, render: (r) => <span className="font-mono text-xs text-amber-200">{r.rowType}</span> },
        { key: 'name', label: 'Node / Route', sortValue: (r) => r.name, render: (r) => <span className="text-stone-100 font-medium">{r.name}</span> },
        { key: 'class', label: 'Classification', sortValue: (r) => r.classification, render: (r) => <span className="text-xs text-stone-300">{r.classification} · {r.medium}</span> },
        { key: 'dist', label: 'Dist (km)', align: 'right', sortValue: (r) => r.distanceKm, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.distanceKm ? fmtNum(r.distanceKm) : '—'}</span> },
        { key: 'vol', label: 'Volume / Value', align: 'right', sortValue: (r) => r.trafficVolume, render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtNum(r.trafficVolume)}</span> },
        { key: 'good', label: 'Primary Good / Shares', sortValue: (r) => r.primaryGood, render: (r) => <span className="text-xs text-stone-300">{r.primaryGood}</span> },
      ];
      rows = applySort(combined, columns, (a, b) => b.trafficVolume - a.trafficVolume);
      kpis = [
        { label: 'Trade Nodes', value: fmtNum(nodeRows.length), tone: 'amber' },
        { label: 'Trade Corridors', value: fmtNum(tradeRouteRows.length) },
        { label: 'Maritime Lanes', value: fmtNum(tradeRouteRows.filter((r) => r.route.isMaritime).length) },
        { label: 'Total Traffic Volume', value: fmtNum(tradeRouteRows.reduce((s, r) => s + r.trafficVolume, 0)) },
      ];
      onRowClick = (r) => {
        if (r.burg) { onSelectBurg(r.burg); onClose(); }
      };
    } else if (sub === 'caravans') {
      const filtered = caravanRows.filter((c) => {
        if (realmFilterId !== 'all' && c.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${c.commodity} ${c.routeLabel} ${c.medium} ${c.status}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'commodity', label: 'Cargo', sortValue: (r) => r.commodity, render: (r) => <span className="text-stone-100 font-medium">{r.commodity}</span> },
        { key: 'route', label: 'Route', sortValue: (r) => r.routeLabel, render: (r) => <span className="text-stone-200">{r.routeLabel}</span> },
        { key: 'medium', label: 'Transport', sortValue: (r) => r.medium, render: (r) => <span className="text-xs text-stone-300">{r.medium}</span> },
        { key: 'units', label: 'Units', align: 'right', sortValue: (r) => r.cargoUnits, render: (r) => <span className="font-mono tabular-nums text-stone-300">{fmtNum(r.cargoUnits)}</span> },
        { key: 'val', label: 'Value', align: 'right', sortValue: (r) => r.cargoValue, render: (r) => <span className="font-mono tabular-nums text-amber-200">{fmtNum(r.cargoValue)}g</span> },
        { key: 'prog', label: 'Progress', align: 'right', sortValue: (r) => r.progressPct, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.progressPct}%</span> },
        { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <span className={`text-xs ${r.status === 'Looted' ? 'text-rose-400' : 'text-emerald-400'}`}>{r.status}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.cargoValue - a.cargoValue);
      kpis = [
        { label: 'Active Convoys', value: fmtNum(filtered.length) },
        { label: 'Cargo in Transit', value: `${fmtNum(filtered.reduce((s, c) => s + c.cargoValue, 0))}g`, tone: 'amber' },
        { label: 'Merchant Fleets', value: fmtNum(filtered.filter((c) => c.caravan.isMaritime).length) },
        { label: 'Looted Convoys', value: fmtNum(filtered.filter((c) => c.caravan.isLooted).length), tone: 'rose' },
      ];
      onRowClick = (r) => {
        if (typeof r.caravan.currentX === 'number' && typeof r.caravan.currentY === 'number') {
          onCenterPoint(r.caravan.currentX, r.caravan.currentY, 1.5);
          onClose();
        } else if (r.fromBurg) {
          onSelectBurg(r.fromBurg);
          onClose();
        }
      };
    } else {
      const combined = [
        ...bankingRows.banks.map((bk) => {
          const specLabel =
            bk.specialty === 'military_order' || bk.isMilitaryOrder
              ? 'Sacred Order'
              : bk.specialty === 'mining_consortium'
              ? 'Mining Syndicate'
              : bk.specialty === 'maritime_exchange'
              ? 'Maritime Exchange'
              : bk.specialty === 'merchant_bourse'
              ? 'Merchant Bourse'
              : bk.specialty === 'lombard_broker'
              ? 'Lombard Broker'
              : bk.specialty === 'regional_clearinghouse'
              ? 'Regional House'
              : 'Bank House';
          const isFrozen = Boolean(bk.creditFreezeUntilYear && bk.creditFreezeUntilYear >= (world.currentYear || 1042));
          const liqNote = bk.liquidityRatio !== undefined ? ` · ${Math.round(bk.liquidityRatio * 100)}% Liq` : '';
          return {
            rowType: specLabel,
            name: bk.name,
            subtitle: `${bk.patricianName || 'Patrician'} (${bk.houseName || 'Guild'}) · HQ: ${burgById.get(bk.headquartersBurgId)?.name || '—'}${bk.syndicateShares?.length ? ` · ${bk.syndicateShares.length} Partners` : ''}`,
            metricA: fmtNum(bk.treasury) + 'g',
            metricNum: bk.treasury,
            metricB: `${fmtFloat(bk.baseInterestRate * 100, 1)}% APR${liqNote}`,
            status: bk.isSolvent === false ? 'Insolvent' : isFrozen ? 'Frozen' : 'Solvent',
            realmId: burgById.get(bk.headquartersBurgId)?.stateId || '',
            burg: burgById.get(bk.headquartersBurgId),
          };
        }),
        ...bankingRows.loans.map((ln) => ({
          rowType: 'Sovereign Loan',
          name: `${charById.get(ln.borrowerId)?.name || ln.borrowerId} -> ${ln.bankName}`,
          subtitle: `Realm: ${realmById.get(ln.realmId || '')?.name || 'Personal'} · ${ln.monthsRemaining}m left`,
          metricA: `${fmtNum(ln.remainingBalance)}g`,
          metricNum: ln.remainingBalance,
          metricB: `${fmtFloat(ln.annualInterestRate * 100, 1)}% APR`,
          status: ln.isDefaulted ? 'Defaulted' : 'Servicing',
          realmId: ln.realmId || '',
          burg: undefined,
        })),
        ...bankingRows.currencies.map((cur) => ({
          rowType: 'Mint / Currency',
          name: `${cur.currencyName} (${realmById.get(cur.realmId)?.name || cur.realmId})`,
          subtitle: `${cur.standard} Standard · Circulating ${fmtNum(cur.circulatingSupply)} / ${fmtNum(cur.totalMintedSupply)}`,
          metricA: `${fmtNum(cur.vaultReserves)}g Vault`,
          metricNum: cur.circulatingSupply,
          metricB: `Purity ${fmtFloat(cur.coinPurity * 100, 0)}% · Infl ${fmtFloat(cur.inflationRate, 1)}%`,
          status: cur.coinPurity < 0.75 ? 'Debased' : 'Sound Coin',
          realmId: cur.realmId,
          burg: undefined,
        })),
      ].filter((x) => {
        if (realmFilterId !== 'all' && x.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${x.rowType} ${x.name} ${x.subtitle} ${x.metricB} ${x.status}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'type', label: 'Ledger Class', sortValue: (r) => r.rowType, render: (r) => <span className="font-mono text-xs text-amber-200">{r.rowType}</span> },
        { key: 'name', label: 'Institution / Instrument', sortValue: (r) => r.name, render: (r) => <div><div className="text-stone-100 font-medium">{r.name}</div><div className="text-[11px] text-stone-400">{r.subtitle}</div></div> },
        { key: 'amt', label: 'Capital / Balance', align: 'right', sortValue: (r) => r.metricNum, render: (r) => <span className="font-mono tabular-nums text-stone-100">{r.metricA}</span> },
        { key: 'terms', label: 'Rate / Fineness', align: 'right', sortValue: (r) => r.metricB, render: (r) => <span className="font-mono tabular-nums text-xs text-stone-300">{r.metricB}</span> },
        { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <span className={`text-xs ${r.status === 'Defaulted' || r.status === 'Insolvent' || r.status === 'Debased' ? 'text-rose-400' : 'text-emerald-400'}`}>{r.status}</span> },
      ];
      rows = applySort(combined, columns);
      kpis = [
        { label: 'Banking Houses', value: fmtNum(bankingRows.banks.length) },
        { label: 'Active Loans', value: fmtNum(bankingRows.loans.length), tone: bankingRows.loans.some((l) => l.isDefaulted) ? 'rose' : 'amber' },
        { label: 'Realm Currencies', value: fmtNum(bankingRows.currencies.length) },
        { label: 'Total Bank Capital', value: `${fmtNum(bankingRows.banks.reduce((s, b) => s + b.treasury, 0))}g` },
      ];
      onRowClick = (r) => {
        if (r.burg) { onSelectBurg(r.burg); onClose(); }
        else if (r.realmId && realmById.get(r.realmId)) { onSelectRealm(realmById.get(r.realmId)!); onClose(); }
      };
    }
  } else if (activeBook === 'governance') {
    subTabs = [
      { id: 'laws', label: 'Crown Laws & Governance', count: realmRows.length },
      { id: 'estates', label: 'Estates & Crown Land', count: estatesRows.length },
      { id: 'bills', label: 'Legislative Bills', count: billRows.length },
    ];
    const sub = currentSubView === 'estates' || currentSubView === 'bills' ? currentSubView : 'laws';
    if (sub === 'laws') {
      const laws = world.realmLaws;
      const sys = world.politicalSystem;
      const health = world.governanceHealth;
      const filtered = realmRows.filter((r) => {
        if (realmFilterId !== 'all' && r.realm.id !== realmFilterId) return false;
        if (!q) return true;
        const sovName = r.ruler?.name || '';
        return `${r.name} ${sovName} ${r.government} ${r.realm.sovereigntyCharter?.title || ''}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'realm', label: 'Realm', sortValue: (r) => r.name, render: (r) => <span className="text-stone-100 font-medium">{r.name}</span> },
        {
          key: 'ruler',
          label: 'Sovereign & Chancellor',
          sortValue: (r) => r.ruler?.name || '',
          render: (r) => {
            const chancellor = (world.characters || []).find(
              (c) => c.isAlive !== false && c.realmId === r.realm.id && c.role === 'Chancellor'
            );
            return (
              <div className="text-xs space-y-0.5">
                {r.ruler ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCharacter(r.ruler!);
                      onClose();
                    }}
                    className="text-amber-200 hover:text-amber-100 hover:underline font-medium block text-left cursor-pointer"
                  >
                    {r.ruler.name}
                  </button>
                ) : (
                  <span className="text-stone-400">Interregnum</span>
                )}
                {chancellor && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCharacter(chancellor);
                      onClose();
                    }}
                    className="text-[11px] text-stone-400 hover:text-amber-200 hover:underline block text-left cursor-pointer"
                  >
                    Chancellor: {chancellor.name}
                  </button>
                )}
              </div>
            );
          },
        },
        { key: 'gov', label: 'Polity & Charter', sortValue: (r) => r.government, render: (r) => <div className="text-xs"><div className="text-stone-200">{r.government}</div><div className="text-stone-400">{r.realm.sovereigntyCharter ? r.realm.sovereigntyCharter.title : 'Standard Crown Charter'}</div></div> },
        { key: 'laws', label: 'Succession / Auth / Justice', sortValue: () => laws?.succession || '', render: () => <span className="text-xs text-stone-300">{laws ? `${laws.succession} (${laws.gender}) · ${laws.authority} · ${laws.justice}` : 'Feudal Custom'}</span> },
        { key: 'regime', label: 'Institutional Regime', sortValue: () => health?.regimeType || '', render: () => <span className="text-xs text-amber-200">{health?.regimeType || sys?.votingSystem || 'Feudal Court'}</span> },
        { key: 'tyranny', label: 'Tyranny', align: 'right', sortValue: (r) => r.tyranny, render: (r) => <span className={`font-mono tabular-nums ${r.tyranny >= 65 ? 'text-rose-400' : 'text-stone-300'}`}>{r.tyranny}</span> },
      ];
      rows = applySort(filtered, columns);
      kpis = [
        { label: 'Regime Classification', value: health?.regimeType || 'Feudal Polity', tone: 'amber' },
        { label: 'Democratic Index', value: fmtFloat(health?.democraticIndex ?? 25, 0) },
        { label: 'Civic Trust', value: `${fmtFloat(health?.civicTrust ?? 50, 0)}%`, tone: 'emerald' },
        { label: 'Corruption Risk', value: `${fmtFloat(health?.corruptionRisk ?? 30, 0)}%`, tone: 'rose' },
      ];
      onRowClick = (r) => {
        onSelectRealm(r.realm);
        if (onOpenGovernance) onOpenGovernance();
        onClose();
      };
    } else if (sub === 'estates') {
      const filtered = estatesRows.filter((e) => {
        if (realmFilterId !== 'all' && e.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${e.realmName} ${e.agenda}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'realm', label: 'Realm', sortValue: (r) => r.realmName, render: (r) => <span className="text-stone-100 font-medium">{r.realmName}</span> },
        {
          key: 'steward',
          label: 'Steward / Sovereign',
          sortValue: (r) => {
            const st = (world.characters || []).find((c) => c.isAlive !== false && c.realmId === r.realmId && c.role === 'Steward');
            const sov = r.realm?.rulerId ? charById.get(r.realm.rulerId) : undefined;
            return st?.name || sov?.name || '';
          },
          render: (r) => {
            const st = (world.characters || []).find(
              (c) => c.isAlive !== false && c.realmId === r.realmId && c.role === 'Steward'
            );
            const sov = r.realm?.rulerId ? charById.get(r.realm.rulerId) : undefined;
            const target = st || sov;
            return target ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCharacter(target);
                  onClose();
                }}
                className="text-xs text-amber-200 hover:text-amber-100 hover:underline text-left cursor-pointer"
              >
                {target.name} <span className="text-stone-500">({target.role})</span>
              </button>
            ) : (
              <span className="text-xs text-stone-500">Council Steward</span>
            );
          },
        },
        { key: 'crown', label: 'Crown Land %', align: 'right', sortValue: (r) => r.crownLand, render: (r) => <span className="font-mono tabular-nums text-amber-200">{r.crownLand}%</span> },
        { key: 'nob', label: 'Nobility (Loy / Inf)', align: 'right', sortValue: (r) => r.nobilityLoyalty, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.nobilityLoyalty}% / {r.nobilityInf}%</span> },
        { key: 'clg', label: 'Clergy (Loy / Inf)', align: 'right', sortValue: (r) => r.clergyLoyalty, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.clergyLoyalty}% / {r.clergyInf}%</span> },
        { key: 'brg', label: 'Burghers (Loy / Inf)', align: 'right', sortValue: (r) => r.burgherLoyalty, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.burgherLoyalty}% / {r.burgherInf}%</span> },
        { key: 'agenda', label: 'Active Diet Agenda', sortValue: (r) => r.agenda, render: (r) => <span className="text-xs text-stone-300">{r.agenda}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.crownLand - a.crownLand);
      const avgCrown = filtered.length > 0 ? filtered.reduce((s, e) => s + e.crownLand, 0) / filtered.length : 0;
      kpis = [
        { label: 'Realm Diets Tracked', value: fmtNum(filtered.length) },
        { label: 'Avg Crown Land', value: `${fmtFloat(avgCrown, 1)}%`, tone: 'amber' },
        { label: 'Active Diet Agendas', value: fmtNum(filtered.filter((e) => e.agenda !== 'No Active Diet').length) },
        { label: 'Disloyal Estates (<30%)', value: fmtNum(filtered.filter((e) => e.nobilityLoyalty < 30 || e.clergyLoyalty < 30 || e.burgherLoyalty < 30).length), tone: 'rose' },
      ];
      onRowClick = (r) => {
        if (r.realm) { onSelectRealm(r.realm); if (onOpenGovernance) onOpenGovernance(); onClose(); }
      };
    } else {
      const enrichedBills = billRows.map((b) => {
        const sponsor = b.proposerId ? charById.get(b.proposerId) : undefined;
        const sponsorRealm = sponsor?.realmId ? realmById.get(sponsor.realmId) : undefined;
        return { ...b, sponsor, sponsorRealm };
      });
      const filtered = enrichedBills.filter((b) => !q || `${b.title} ${b.category} ${b.proposedValue} ${b.status} ${b.sponsor?.name || ''}`.toLowerCase().includes(q));
      columns = [
        { key: 'year', label: 'Year', align: 'right', sortValue: (r) => r.proposedYear, render: (r) => <span className="font-mono tabular-nums text-stone-400">{r.proposedYear}</span> },
        { key: 'title', label: 'Bill / Reform', sortValue: (r) => r.title, render: (r) => <div><div className="text-stone-100 font-medium">{r.title}</div><div className="text-[11px] text-stone-400">{r.previousValue} → {r.proposedValue}</div></div> },
        {
          key: 'proposer',
          label: 'Proposer',
          sortValue: (r) => r.sponsor?.name || '',
          render: (r) =>
            r.sponsor ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCharacter(r.sponsor!);
                  onClose();
                }}
                className="text-xs text-amber-200 hover:text-amber-100 hover:underline text-left cursor-pointer"
              >
                {r.sponsor.name} <span className="text-stone-500">({r.sponsor.role})</span>
              </button>
            ) : (
              <span className="text-xs text-stone-500">Privy Council</span>
            ),
        },
        { key: 'aye', label: 'Aye %', align: 'right', sortValue: (r) => r.ayePct, render: (r) => <span className="font-mono tabular-nums text-amber-200">{Math.round((r.ayePct || 0) * 100)}%</span> },
        { key: 'status', label: 'Outcome', sortValue: (r) => r.status, render: (r) => <span className={`text-xs ${r.status === 'Enacted' ? 'text-emerald-400' : r.status === 'Rejected' ? 'text-rose-400' : 'text-amber-300'}`}>{r.status}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.proposedYear - a.proposedYear);
      kpis = [
        { label: 'Legislative Bills', value: fmtNum(filtered.length) },
        { label: 'Pending Council', value: fmtNum((world.pendingBills || []).length), tone: 'amber' },
        { label: 'Enacted Laws', value: fmtNum(filtered.filter((b) => b.status === 'Enacted').length), tone: 'emerald' },
        { label: 'Rejected Bills', value: fmtNum(filtered.filter((b) => b.status === 'Rejected').length), tone: 'rose' },
      ];
      onRowClick = (r) => {
        if (r.sponsorRealm) {
          onSelectRealm(r.sponsorRealm);
          if (onOpenGovernance) onOpenGovernance();
          onClose();
        } else if (r.sponsor) {
          onSelectCharacter(r.sponsor);
          onClose();
        } else if (onOpenGovernance) {
          onOpenGovernance();
          onClose();
        }
      };
    }
  } else if (activeBook === 'cultures') {
    subTabs = [
      { id: 'cultures', label: 'Cultures', count: cultureRows.length },
      { id: 'religions', label: 'Religions & Holy Sites', count: religionRows.length },
    ];
    const sub = currentSubView === 'religions' ? 'religions' : 'cultures';
    if (sub === 'cultures') {
      const filtered = cultureRows.filter((c) => !q || `${c.name} ${c.heritage} ${c.ethos} ${c.languageGroup} ${c.martialTradition}`.toLowerCase().includes(q));
      columns = [
        { key: 'name', label: 'Culture', sortValue: (r) => r.name, render: (r) => <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: r.culture.color }} /><span className="text-stone-100 font-medium">{r.name}</span></div> },
        { key: 'heritage', label: 'Heritage & Ethos', sortValue: (r) => r.heritage, render: (r) => <span className="text-xs text-stone-300">{r.heritage} · {r.ethos}</span> },
        { key: 'lang', label: 'Language Group', sortValue: (r) => r.languageGroup, render: (r) => <span className="text-xs text-stone-300">{r.languageGroup}</span> },
        { key: 'martial', label: 'Martial Tradition', sortValue: (r) => r.martialTradition, render: (r) => <span className="text-xs text-amber-200">{r.martialTradition}</span> },
        { key: 'realms', label: 'Realms', align: 'right', sortValue: (r) => r.realmCount, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.realmCount}</span> },
        { key: 'burgs', label: 'Settlements', align: 'right', sortValue: (r) => r.burgCount, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.burgCount}</span> },
        { key: 'pop', label: 'Urban Pop', align: 'right', sortValue: (r) => r.urbanPop, render: (r) => <span className="font-mono tabular-nums text-stone-100">{fmtNum(r.urbanPop)}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.urbanPop - a.urbanPop);
      kpis = [
        { label: 'Distinct Cultures', value: fmtNum(filtered.length) },
        { label: 'Cultures with Realms', value: fmtNum(filtered.filter((c) => c.realmCount > 0).length), tone: 'amber' },
        { label: 'Cultures Urban Pop', value: fmtNum(filtered.reduce((s, c) => s + c.urbanPop, 0)) },
        { label: 'Total Settlements', value: fmtNum(filtered.reduce((s, c) => s + c.burgCount, 0)) },
      ];
    } else {
      if (onOpenReligionBuilder) {
        extraHeaderNode = (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenReligionBuilder();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-600/20 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-600/30 transition-colors cursor-pointer"
          >
            <Flame className="h-3.5 w-3.5 text-amber-300 shrink-0" />
            <span>Open Religion Builder</span>
          </button>
        );
      }
      const filtered = religionRows.filter((rel) => !q || `${rel.name} ${rel.deity} ${rel.family} ${rel.holySiteName} ${rel.sacredText}`.toLowerCase().includes(q));
      columns = [
        { key: 'name', label: 'Faith', sortValue: (r) => r.name, render: (r) => <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: r.religion.color }} /><div><div className="text-stone-100 font-medium">{r.name}</div><div className="text-[11px] text-stone-400">{r.family}</div></div></div> },
        { key: 'deity', label: 'Deity & Canon', sortValue: (r) => r.deity, render: (r) => <div className="text-xs"><div className="text-stone-200">{r.deity}</div><div className="text-stone-400">{r.sacredText}</div></div> },
        { key: 'holy', label: 'Holy Site', sortValue: (r) => r.holySiteName, render: (r) => <span className="text-amber-200">{r.holySiteName}</span> },
        { key: 'zeal', label: 'Zeal', align: 'right', sortValue: (r) => r.zealousness, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.zealousness}</span> },
        { key: 'realms', label: 'Realms', align: 'right', sortValue: (r) => r.realmCount, render: (r) => <span className="font-mono tabular-nums text-stone-200">{r.realmCount}</span> },
        { key: 'counties', label: 'Counties', align: 'right', sortValue: (r) => r.countyCount, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.countyCount}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.realmCount - a.realmCount);
      kpis = [
        { label: 'Organized Faiths', value: fmtNum(filtered.length) },
        { label: 'Holy Sites Mapped', value: fmtNum(filtered.filter((r) => Boolean(r.holyBurg)).length), tone: 'amber' },
        { label: 'State Religions', value: fmtNum(filtered.filter((r) => r.realmCount > 0).length) },
        { label: 'Average Zealousness', value: fmtFloat(filtered.length > 0 ? filtered.reduce((s, r) => s + r.zealousness, 0) / filtered.length : 0, 0) },
      ];
      onRowClick = (r) => {
        if (onOpenReligionBuilder) {
          onClose();
          onOpenReligionBuilder(r.religion.id);
        } else if (r.holyBurg) {
          onSelectBurg(r.holyBurg);
          onClose();
        }
      };
    }
  } else if (activeBook === 'justice') {
    const epidemics = (world.epidemics || []) as any[];
    subTabs = [
      { id: 'sentences', label: 'Sentences & Crimes', count: sentenceRows.length },
      { id: 'epidemics', label: 'Epidemics & Quarantine', count: epidemics.length },
      { id: 'pins', label: 'Map Landmarks', count: pinRows.length },
    ];
    const sub = currentSubView === 'epidemics' || currentSubView === 'pins' ? currentSubView : 'sentences';
    if (sub === 'sentences') {
      const filtered = sentenceRows.filter((s) => {
        if (realmFilterId !== 'all' && s.realmId !== realmFilterId) return false;
        if (!q) return true;
        return `${s.subjectName} ${s.realmName} ${s.crime} ${s.judge} ${s.sentence} ${s.status}`.toLowerCase().includes(q);
      });
      columns = [
        { key: 'year', label: 'Year', align: 'right', sortValue: (r) => r.year, render: (r) => <span className="font-mono tabular-nums text-amber-200">{r.year}</span> },
        { key: 'subject', label: 'Accused', sortValue: (r) => r.subjectName, render: (r) => <div><div className="text-stone-100 font-medium">{r.subjectName}</div><div className="text-[11px] text-stone-400">{r.realmName}</div></div> },
        { key: 'crime', label: 'Offense', sortValue: (r) => r.crime, render: (r) => <span className="text-stone-200">{r.crime}</span> },
        { key: 'judge', label: 'Court / Judge', sortValue: (r) => r.judge, render: (r) => <span className="text-xs text-stone-300">{r.judge}</span> },
        { key: 'sentence', label: 'Sentence', sortValue: (r) => r.sentence, render: (r) => <span className="text-xs text-amber-200">{r.sentence}</span> },
        { key: 'status', label: 'Verdict & Status', sortValue: (r) => r.status, render: (r) => <span className={`text-xs ${r.verdict === 'Tyrannical' ? 'text-rose-400' : 'text-stone-300'}`}>{r.verdict} · {r.status}</span> },
      ];
      rows = applySort(filtered, columns, (a, b) => b.year - a.year);
      kpis = [
        { label: 'Judicial Dockets', value: fmtNum(filtered.length) },
        { label: 'Unresolved Crimes', value: fmtNum(filtered.filter((s) => s.status === 'Unresolved').length), tone: 'amber' },
        { label: 'Pending Crown Appeals', value: fmtNum(filtered.filter((s) => s.status === 'Pending Appeal').length) },
        { label: 'Tyrannical Sentences', value: fmtNum(filtered.filter((s) => s.verdict === 'Tyrannical').length), tone: 'rose' },
      ];
      onRowClick = (r) => {
        const ch = charById.get(r.subjectId);
        if (ch) { onSelectCharacter(ch); onClose(); }
      };
    } else if (sub === 'epidemics') {
      const provById = new Map((world.provinces || []).map((p) => [p.id, p]));
      const epiRows = epidemics
        .map((ep) => ({
          ep,
          name: ep.name,
          infectedCount: ep.infectedProvinceIds?.length || 0,
          provincesLabel: (ep.infectedProvinceIds || []).map((id: string) => provById.get(id)?.name || id).slice(0, 4).join(', '),
          lethality: Math.round((ep.lethality || 0) * 100),
          monthsRemaining: ep.monthsRemaining || 0,
          firstProv: ep.infectedProvinceIds?.[0] ? provById.get(ep.infectedProvinceIds[0]) : undefined,
        }))
        .filter((e) => !q || `${e.name} ${e.provincesLabel}`.toLowerCase().includes(q));
      columns = [
        { key: 'name', label: 'Outbreak Strain', sortValue: (r) => r.name, render: (r) => <span className="text-rose-300 font-medium">{r.name}</span> },
        { key: 'count', label: 'Provinces', align: 'right', sortValue: (r) => r.infectedCount, render: (r) => <span className="font-mono tabular-nums text-stone-100">{r.infectedCount}</span> },
        { key: 'provs', label: 'Affected Regions', sortValue: (r) => r.provincesLabel, render: (r) => <span className="text-xs text-stone-300">{r.provincesLabel || 'Contained'}</span> },
        { key: 'leth', label: 'Lethality', align: 'right', sortValue: (r) => r.lethality, render: (r) => <span className="font-mono tabular-nums text-rose-400">{r.lethality}%</span> },
        { key: 'months', label: 'Duration Left', align: 'right', sortValue: (r) => r.monthsRemaining, render: (r) => <span className="font-mono tabular-nums text-stone-300">{r.monthsRemaining} mo</span> },
      ];
      rows = applySort(epiRows, columns, (a, b) => b.infectedCount - a.infectedCount);
      kpis = [
        { label: 'Active Epidemics', value: fmtNum(epiRows.length), tone: epiRows.length > 0 ? 'rose' : 'emerald' },
        { label: 'Infected Provinces', value: fmtNum(epiRows.reduce((s, e) => s + e.infectedCount, 0)), tone: 'amber' },
        { label: 'Quarantined Regions', value: fmtNum((world.lockedDownProvinces || []).length) },
        { label: 'Last Plague Year', value: world.lastPlagueYear ? String(world.lastPlagueYear) : 'None' },
      ];
      onRowClick = (r) => {
        if (r.firstProv) { onCenterPoint(r.firstProv.capitalX, r.firstProv.capitalY, 1.4); onClose(); }
      };
    } else {
      const filtered = pinRows.filter((p) => !q || `${p.label} ${p.category} ${p.notes}`.toLowerCase().includes(q));
      columns = [
        { key: 'label', label: 'Landmark Pin', sortValue: (r) => r.label, render: (r) => <span className="text-stone-100 font-medium">{r.label}</span> },
        { key: 'cat', label: 'Category', sortValue: (r) => r.category, render: (r) => <span className="text-xs text-amber-200">{r.category}</span> },
        { key: 'coords', label: 'Coordinates', align: 'right', sortValue: (r) => r.coords, render: (r) => <span className="font-mono tabular-nums text-xs text-stone-400">{r.coords}</span> },
        { key: 'notes', label: 'Chronicler Notes', sortValue: (r) => r.notes, render: (r) => <span className="text-xs text-stone-300">{r.notes}</span> },
      ];
      rows = applySort(filtered, columns);
      kpis = [
        { label: 'Mapped Landmarks', value: fmtNum(filtered.length) },
        { label: 'Dungeons & Ruins', value: fmtNum(filtered.filter((p) => p.category === 'Dungeon' || p.category === 'Ruin').length), tone: 'amber' },
        { label: 'Lairs & Lore Sites', value: fmtNum(filtered.filter((p) => p.category === 'Lair' || p.category === 'Lore').length) },
        { label: 'Waymarkers', value: fmtNum(filtered.filter((p) => p.category === 'Marker').length) },
      ];
      onRowClick = (r) => {
        onCenterPoint(r.pin.x, r.pin.y, 1.5);
        onClose();
      };
    }
  }

  const activeBookMeta = LEDGER_BOOKS.find((b) => b.id === activeBook) || LEDGER_BOOKS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5 backdrop-blur-sm"
      role="dialog"
      aria-label="Grand World Ledger"
      onClick={onClose}
    >
      <div
        className="flex h-[92vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0c0a09] text-stone-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-stone-950 px-4 py-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="font-cinzel text-base sm:text-lg font-bold tracking-wide text-amber-200 truncate">
                Grand Imperial Ledger
              </h2>
              <span className="text-xs font-mono tabular-nums text-stone-400">
                Year {world.currentYear} AC · {world.currentSeason || 'Spring'}
              </span>
            </div>
            <p className="text-xs text-stone-400 truncate">
              {activeBookMeta.label} — {activeBookMeta.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeBook === 'financials' && (
              <button
                type="button"
                onClick={() => downloadAllRealmsConsolidatedFinancialsCsv(world)}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-950/50 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/60 hover:text-white transition-colors cursor-pointer"
                title="Download consolidated financial statements and two-decade (20-year / 240-month) history for all realms at once"
              >
                <Download className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Download All-Realms Consolidated (CSV)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (activeFinancialStatementView) {
                  exportFinancialStatementCsv(
                    activeFinancialStatementView.statements,
                    activeFinancialStatementView.tab
                  );
                } else {
                  exportLedgerCsv(csvFilename, columns, rows);
                }
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-200 hover:bg-stone-800 hover:text-white transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Download CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-stone-900 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 hover:text-white transition-colors cursor-pointer"
              aria-label="Close Ledger"
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Mobile Book Selector */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] bg-stone-950/70 px-3 py-2 shrink-0">
          {LEDGER_BOOKS.map((book) => {
            const Icon = book.icon;
            const active = book.id === activeBook;
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => handleSelectBook(book.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-amber-600/20 text-amber-200 border border-amber-500/40'
                    : 'text-stone-400 hover:text-stone-200 border border-transparent'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{book.label}</span>
                <span className="font-mono text-[10px] text-stone-500">{bookCounts[book.id]}</span>
              </button>
            );
          })}
        </div>

        {/* Main Split Body */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Ledger Books Sidebar */}
          <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-white/[0.08] bg-stone-950/60 overflow-y-auto p-2.5 space-y-1">
            <div className="px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-widest text-stone-500">
              Ledger Volumes
            </div>
            {LEDGER_BOOKS.map((book) => {
              const Icon = book.icon;
              const active = book.id === activeBook;
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => handleSelectBook(book.id)}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-600/18 text-amber-200 border border-amber-500/35'
                      : 'text-stone-300 hover:bg-white/[0.04] hover:text-white border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-amber-400' : 'text-stone-400'}`} />
                    <span className="truncate font-medium">{book.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-stone-400 shrink-0">
                    {fmtNum(bookCounts[book.id])}
                  </span>
                </button>
              );
            })}
          </aside>

          {/* Right Workspace: KPIs + Filter Bar + Sticky Table */}
          <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
            {/* 4-Metric KPI Strip (clean flat row, no card borders) */}
            {!activeFinancialStatementView && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-white/[0.08] bg-stone-950/40 px-4 py-3 shrink-0">
                {kpis.map((k) => (
                  <div key={k.label} className="min-w-0">
                    <div className="text-[11px] text-stone-400 truncate">{k.label}</div>
                    <div
                      className={`mt-0.5 font-mono text-base sm:text-lg font-semibold tabular-nums truncate ${
                        k.tone === 'amber'
                          ? 'text-amber-200'
                          : k.tone === 'emerald'
                            ? 'text-emerald-400'
                            : k.tone === 'rose'
                              ? 'text-rose-400'
                              : 'text-stone-100'
                      }`}
                    >
                      {k.value}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Sub-Tabs & Filter Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#0c0a09] px-4 py-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {subTabs.length > 0 && (
                  <div className="inline-flex flex-wrap rounded-lg border border-white/[0.08] bg-stone-900 p-0.5 text-xs">
                    {subTabs.map((st) => {
                      const active =
                        currentSubView === st.id ||
                        (currentSubView === 'default' && st.id === subTabs[0]?.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setBookSubView(activeBook, st.id)}
                          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-600/25 text-amber-200'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          <span>{st.label}</span>
                          {typeof st.count === 'number' && (
                            <span className="font-mono text-[10px] text-stone-400">{st.count}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
                {extraHeaderNode}
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                {!activeFinancialStatementView && (
                  <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-initial">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Filter ${activeBookMeta.label.toLowerCase()}...`}
                      className="w-full rounded-lg border border-white/[0.08] bg-stone-900 py-1.5 pl-8 pr-3 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
                    />
                  </div>
                )}

                {activeBook !== 'cultures' && (
                  <select
                    value={realmFilterId}
                    onChange={(e) => setRealmFilterId(e.target.value)}
                    className="rounded-lg border border-white/[0.08] bg-stone-900 px-2.5 py-1.5 text-xs text-stone-200 focus:border-amber-500/60 focus:outline-none cursor-pointer max-w-[230px]"
                    aria-label={activeFinancialStatementView ? 'Select Realm or Consolidated Statement' : 'Filter by Realm'}
                  >
                    <option value="all">
                      {activeBook === 'financials'
                        ? `Consolidated — All Realms (${world.realms?.length || 0})`
                        : `All Realms (${world.realms?.length || 0})`}
                    </option>
                    {(world.realms || []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                )}

                {!activeFinancialStatementView && hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-stone-900 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Filters</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Sticky-Header Table or Detailed Realm Financial Statement */}
            <div className="flex-1 overflow-auto min-h-0">
              {activeFinancialStatementView ? (
                <RealmFinancialStatementsView
                  statements={activeFinancialStatementView.statements}
                  activeStatement={activeFinancialStatementView.tab}
                  onExportConsolidatedCsv={() => downloadAllRealmsConsolidatedFinancialsCsv(world)}
                />
              ) : rows.length === 0 ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center p-8 text-center">
                  <p className="text-sm font-medium text-stone-300">
                    No matching records in {activeBookMeta.label}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {hasActiveFilters
                      ? 'Adjust or clear your active search and realm filters to view entries.'
                      : 'Advance the simulation or generate events to populate this ledger volume.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-3 rounded-lg border border-amber-500/40 bg-amber-600/20 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-600/30 cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-stone-950/95 backdrop-blur-md border-b border-white/[0.08]">
                    <tr>
                      {columns.map((col) => {
                        const isSorted = sortKey === col.key;
                        return (
                          <th
                            key={col.key}
                            onClick={() => col.sortValue && handleSort(col.key)}
                            className={`px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 select-none whitespace-nowrap ${
                              col.align === 'right' ? 'text-right' : 'text-left'
                            } ${col.sortValue ? 'cursor-pointer hover:text-amber-200' : ''}`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {col.label}
                              {col.sortValue && (
                                isSorted ? (
                                  sortDir === 'asc' ? (
                                    <ArrowUp className="h-3 w-3 text-amber-400" />
                                  ) : (
                                    <ArrowDown className="h-3 w-3 text-amber-400" />
                                  )
                                ) : (
                                  <ArrowUpDown className="h-3 w-3 text-stone-600" />
                                )
                              )}
                            </span>
                          </th>
                        );
                      })}
                      {onRowClick && (
                        <th className="px-3 py-2.5 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-500 whitespace-nowrap">
                          Focus
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {rows.map((row, idx) => (
                      <tr
                        key={row.id || row.houseName || row.good || row.name || idx}
                        onClick={() => onRowClick && onRowClick(row)}
                        className={`transition-colors ${
                          onRowClick ? 'cursor-pointer hover:bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        {columns.map((col) => (
                          <td
                            key={col.key}
                            className={`px-3 py-2 align-middle ${
                              col.align === 'right' ? 'text-right' : 'text-left'
                            }`}
                          >
                            {col.render(row)}
                          </td>
                        ))}
                        {onRowClick && (
                          <td className="px-3 py-2 text-right align-middle">
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-300/80 hover:text-amber-200 whitespace-nowrap">
                              <ExternalLink className="h-3 w-3" />
                              <span className="hidden xl:inline">Inspect</span>
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeBook === 'warfare' && currentSubView === 'battles' && selectedBattleRowId && (() => {
                const detail = battleRows.find((b) => b.id === selectedBattleRowId);
                if (!detail) return null;
                return (
                  <div className="m-3 p-4 rounded-xl bg-stone-950/90 border border-amber-500/35 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                      <div>
                        <div className="text-sm font-serif font-bold text-amber-200">
                          {detail.location} ({detail.year} AC · {detail.mode})
                        </div>
                        <div className="text-xs text-stone-400">
                          {detail.attackerCommander} vs. {detail.defenderCommander} · Victor: {detail.victor} ({fmtNum(detail.casualties)} casualties)
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {typeof detail.x === 'number' && typeof detail.y === 'number' && (
                          <button
                            type="button"
                            onClick={() => {
                              onCenterPoint(detail.x!, detail.y!, 1.5);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded border border-amber-500/40 bg-amber-600/20 text-[11px] font-medium text-amber-200 hover:bg-amber-600/30 cursor-pointer"
                          >
                            Locate Field
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedBattleRowId(null)}
                          className="px-2 py-1 rounded border border-white/10 bg-stone-900 text-[11px] text-stone-400 hover:text-white cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    {detail.turningPoint && (
                      <div className="text-xs text-amber-100 bg-amber-950/25 border border-amber-500/25 rounded p-2">
                        <span className="font-semibold text-amber-300">Turning Point: </span>
                        {detail.turningPoint}
                      </div>
                    )}
                    <div className="text-xs text-stone-200 leading-relaxed whitespace-pre-line">
                      {detail.fullNarrative || detail.tacticSummary}
                    </div>
                    {detail.roundReport?.heroicDeeds && detail.roundReport.heroicDeeds.length > 0 && (
                      <div className="text-[11px] text-emerald-300 pt-1 border-t border-white/[0.06]">
                        <span className="font-semibold">Heroic Deeds: </span>
                        {detail.roundReport.heroicDeeds.join(' · ')}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Footer Status Line */}
            <div className="flex items-center justify-between border-t border-white/[0.08] bg-stone-950/80 px-4 py-2 text-[11px] text-stone-400 shrink-0">
              <span className="font-mono tabular-nums">
                {activeFinancialStatementView
                  ? `${activeFinancialStatementView.statements.realm.name} · ${activeFinancialStatementView.statements.journalEntries.length} ledger postings`
                  : `Showing ${fmtNum(rows.length)} record${rows.length === 1 ? '' : 's'}`}
              </span>
              <span>
                {activeFinancialStatementView
                  ? 'Double-entry sovereign accounts balanced identically to current world state'
                  : activeBook === 'financials'
                    ? 'Click any realm row to open its full Balance Sheet, Income Statement, Cash Flow & GL'
                    : 'Click any linked row to focus the Atlas and open its dossier'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
