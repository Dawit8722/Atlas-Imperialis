import { getAllV17Traits } from '../engine/v17TraitDB';
import { MASTERY_BY_ID, MASTERY_CATALOG } from '../engine/lifestyleEngine';
import { TECH_BY_ID, TECH_CATALOG } from '../engine/techEngine';
import { CRIME_CATALOG } from '../engine/crimeCatalog';
import { COMMODITIES } from '../engine/economyEngine';
import { SHIP_CLASS_SPECS } from '../engine/navalEngine';
import { statLabel, traitLabel } from '../utils/labels';

function formatSigned(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

export function buildTraitModifierRows(): string[][] {
  return getAllV17Traits()
    .slice()
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
    .map((t) => {
      const statParts = Object.entries(t.stats || {})
        .filter(([, v]) => typeof v === 'number' && v !== 0)
        .map(([k, v]) => `${statLabel(k)} ${formatSigned(v as number)}`);

      const hookParts = Object.entries(t.hooks || {})
        .filter(([, v]) => typeof v === 'number' && v !== 1)
        .map(([k, v]) => `${k} ×${(v as number).toFixed(2).replace(/\.00$/, '')}`);

      const dispParts: string[] = [];
      if (t.disposition.amb_mult !== 1) dispParts.push(`Amb ×${t.disposition.amb_mult}`);
      if (t.disposition.loy_mult !== 1) dispParts.push(`Loy ×${t.disposition.loy_mult}`);
      if (t.disposition.par_mult !== 1) dispParts.push(`Par ×${t.disposition.par_mult}`);
      if (t.disposition.con_mult !== 1) dispParts.push(`Con ×${t.disposition.con_mult}`);

      const aiParts = Object.entries(t.aiWeights || {})
        .filter(([, v]) => typeof v === 'number' && v !== 1)
        .map(([k, v]) => `${k.replace(/_/g, ' ')} ×${v}`);

      const oppStr = t.opposites && t.opposites.length > 0 ? t.opposites.map((o) => traitLabel(o)).join(', ') : '—';

      return [
        `${t.displayName || traitLabel(t.name)}${t.inheritable ? ' (Inheritable)' : ''}`,
        `${t.category.replace(/_/g, ' ')} · ${t.rarity}`,
        statParts.length ? statParts.join(', ') : '—',
        hookParts.length ? hookParts.join('; ') : '—',
        dispParts.length ? dispParts.join(', ') : '—',
        aiParts.length ? aiParts.join('; ') : '—',
        oppStr,
      ];
    });
}

export function buildMasteryModifierRows(): string[][] {
  return MASTERY_CATALOG.map((m) => {
    const statParts = Object.entries(m.statDelta || {})
      .filter(([, v]) => typeof v === 'number' && v !== 0)
      .map(([k, v]) => `${k} ${formatSigned(v as number)}`);
    const prereqs = m.requiresAnyOf?.length
      ? `Any of: ${m.requiresAnyOf.map((id) => MASTERY_BY_ID[id]?.name || id).join(', ')}`
      : m.requiresId
      ? MASTERY_BY_ID[m.requiresId]?.name || m.requiresId
      : 'None';
    return [
      m.name,
      `${m.domain} · T${m.tier}`,
      `${m.xpCost} XP · ${m.cooldownYears}y CD`,
      statParts.length ? statParts.join(', ') : '—',
      prereqs,
      m.description,
    ];
  });
}

export function buildTechModifierRows(): string[][] {
  return TECH_CATALOG.map((t) => {
    const prereqs = t.prerequisiteTechIds.length
      ? t.prerequisiteTechIds.map((p) => TECH_BY_ID[p]?.name || p).join(', ')
      : t.id === 'trace_italienne_bastions'
      ? 'Necessity (bombard breach) or Hooped Bronze Bombards'
      : 'None';
    const goods = t.requiredGoods
      .map((g) => `${g.commodity} ≥${g.minSupply}`)
      .join(', ');
    const upkeep = t.quarterlyConsume?.length
      ? t.quarterlyConsume.map((q) => `${q.units} ${q.commodity}/qtr`).join(', ')
      : '—';
    return [
      t.name,
      `${t.category} · T${t.tier}`,
      prereqs,
      upkeep === '—' ? goods : `${goods} (Upkeep: ${upkeep})`,
      t.summary,
    ];
  });
}

export function buildCrimeModifierRows(): string[][] {
  return CRIME_CATALOG.map((c) => {
    const capFlags: string[] = [];
    if (c.isCapital) capFlags.push('Always Capital');
    if (c.capitalIfEcclesiasticalOrZealous) capFlags.push('Capital (Zealous/Clergy)');
    if (c.capitalIfRepeat3Plus) capFlags.push('Capital (3+ Repeats)');
    if (c.capitalUnderMilitaryLaw) capFlags.push('Capital (Military Law)');
    if (c.capitalIfFatal) capFlags.push('Capital (If Fatal)');
    if (c.isKinslaying) capFlags.push('Kinslaying');

    return [
      c.label,
      c.section,
      c.courtType,
      `${c.gravity}/10`,
      c.eligibleTiers.join(', ').replace(/_/g, ' '),
      capFlags.length ? capFlags.join('; ') : 'Non-Capital',
    ];
  });
}

export function buildCommodityModifierRows(): string[][] {
  return Object.values(COMMODITIES).map((c) => [
    c.commodity,
    c.category.replace(/_/g, ' '),
    `${c.basePrice}g`,
    `${c.priceFloor}–${c.priceCeiling}g`,
    `${c.defaultElasticity.toFixed(1)}`,
    `${Math.round(c.spoilageRate * 100)}%/cycle`,
    `${c.transportWeight.toFixed(1)}`,
  ]);
}

export function buildShipModifierRows(): string[][] {
  return Object.values(SHIP_CLASS_SPECS).map((s) => {
    const mats = Object.entries(s.materials)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ');
    const roleNote = s.id === 'fireship' ? `${mats} (Expendable · ≤20% fleet cap)` : mats;
    return [
      s.label,
      `${s.power}`,
      `${s.goldCost}g`,
      `${s.monthlyUpkeep.toFixed(1)}g/mo`,
      `${s.baseBuildMonths} mo`,
      `${s.crewSize}`,
      roleNote,
    ];
  });
}

export function getLiveCatalogCounts() {
  return {
    traits: getAllV17Traits().length,
    masteries: MASTERY_CATALOG.length,
    techs: TECH_CATALOG.length,
    crimes: CRIME_CATALOG.length,
    commodities: Object.keys(COMMODITIES).length,
    ships: Object.keys(SHIP_CLASS_SPECS).length,
  };
}
