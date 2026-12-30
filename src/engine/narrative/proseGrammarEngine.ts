// src/engine/narrative/proseGrammarEngine.ts
// WN1: Deterministic ledger-to-prose grammar engine with era/culture register selection
// and per-realm template novelty cooldowns (never calls LLMs inside the simulation tick).

import type { WorldState } from '../../types/world';

export type ProseRegister = 'chronicle' | 'nordic_saga' | 'court_annal' | 'mercator';

export interface ProseFact {
  verb: string;
  realmName: string;
  actorName?: string;
  targetName?: string;
  amountGold?: number;
  year: number;
  month?: number;
  register?: ProseRegister;
}

const TEMPLATES: Record<string, Record<ProseRegister, readonly string[]>> = {
  demographic_migration: {
    chronicle: [
      'In {year} AC, {count} souls departed {actor} seeking bread and shelter within the walls of {target}.',
      'Driven by hardship in {actor}, {count} townsfolk and peasants made the road to {target} in {year} AC.',
    ],
    nordic_saga: [
      'When winter bit hard at {actor} in {year} AC, {count} hearth-holders bore their packs down the firth to {target}.',
      '{count} folk quit lean {actor} in {year} AC and swore market-peace inside {target}.',
    ],
    court_annal: [
      'Recorded {year} AC: {count} subjects resettled from {actor} into {target}, relieving crowding and strain.',
      'Chancery roll ({year} AC): {count} refugees shifted from {actor} to the liberties of {target}.',
    ],
    mercator: [
      'Caravan masters noted {count} newcomers arriving at {target} out of {actor} in {year} AC.',
      'Labour flowed from {actor} toward {target} in {year} AC ({count} souls tallied at the gate).',
    ],
  },
  ai_plan_adopted: {
    chronicle: [
      'In {year} AC, {actor} of {realm} resolved upon a long design: {target}.',
      'The council of {realm} turned its gaze in {year} AC toward {target}, guided by {actor}.',
    ],
    nordic_saga: [
      '{actor} swore upon the ring of {realm} in {year} AC to pursue {target}.',
      'High counsel sat in {realm} ({year} AC), and {actor} steered the realm toward {target}.',
    ],
    court_annal: [
      'Privy minute, {year} AC: {realm} commits state policy to {target}.',
      'Decree of intent ({year} AC): {actor} aligns the exchequer and arms of {realm} on {target}.',
    ],
    mercator: [
      'Factors in {realm} report {actor} gearing coffers toward {target} in {year} AC.',
      'Trade letters from {year} AC predict {realm} will back {target}.',
    ],
  },
};

const lastUsedIndexByKey = new Map<string, number>();

export function pickRegisterForRealm(world: WorldState, realmId?: string): ProseRegister {
  const realm = realmId ? world.realms?.find((r) => r.id === realmId) : undefined;
  const theme = world.settings?.loreTheme;
  if (theme === 'gritty-medieval' && /nord|skald|nidal|fjord|boreal/i.test(`${realm?.culture || ''} ${realm?.name || ''}`)) {
    return 'nordic_saga';
  }
  if (realm?.government && /republic|merchant|league|oligarch/i.test(realm.government)) {
    return 'mercator';
  }
  if (theme === 'renaissance') return 'court_annal';
  return 'chronicle';
}

export function renderGrammarLine(
  templateKey: keyof typeof TEMPLATES,
  vars: Record<string, string | number>,
  register: ProseRegister,
  noveltyScope: string
): string {
  const variants = TEMPLATES[templateKey]?.[register] || TEMPLATES[templateKey]?.chronicle || [];
  if (variants.length === 0) return '';
  const memKey = `${noveltyScope}|${templateKey}|${register}`;
  const prev = lastUsedIndexByKey.get(memKey);
  const nextIdx = prev === undefined ? 0 : (prev + 1) % variants.length;
  lastUsedIndexByKey.set(memKey, nextIdx);

  return variants[nextIdx].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

export function resetGrammarNoveltyCache(): void {
  lastUsedIndexByKey.clear();
}
