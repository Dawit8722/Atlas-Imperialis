// src/components/IdentityPanels.tsx
// Phase 2 Signature Differentiator Panels:
//   1. CausalChainPanel — visual cause → effect chains from canonicalLedger & causalEdges.
//   2. DispositionProfilePanel — 4-factor temperament profile (Ambition / Loyalty / Paranoia / Contentment).
//   3. PsychophysiologyPanel — sensory load + 5 environmental factors + faith-affordance.

import React, { useMemo } from 'react';
import type { Character, WorldState } from '../types/world';
import {
  computePsychophysicalEnvironment,
  computeFaithRegulationAffordance,
} from '../engine/psychoEnvironmentEngine';
import { getV17Trait } from '../engine/v17TraitDB';
import { collectAllCharacterTraits } from '../engine/v17GrandStrategyEngine';
import { ArrowRight, Brain, Eye, GitBranch } from 'lucide-react';

interface IdentityPanelProps {
  character: Character;
  world: WorldState;
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export const DispositionProfilePanel: React.FC<IdentityPanelProps> = ({ character }) => {
  const profile = useMemo(() => {
    let amb = 1.0;
    let loy = 1.0;
    let par = 1.0;
    let con = 1.0;
    const allTraits = collectAllCharacterTraits(character);
    for (const tName of allTraits) {
      const def = getV17Trait(tName);
      if (!def) continue;
      amb *= def.disposition.amb_mult ?? 1;
      loy *= def.disposition.loy_mult ?? 1;
      par *= def.disposition.par_mult ?? 1;
      con *= def.disposition.con_mult ?? 1;
    }
    const toPct = (mult: number) => clampPct(Math.min(100, mult * 50));
    return [
      { key: 'Ambition', value: toPct(amb), mult: amb, color: 'bg-amber-400' },
      { key: 'Loyalty', value: toPct(loy), mult: loy, color: 'bg-emerald-400' },
      { key: 'Paranoia', value: toPct(par), mult: par, color: 'bg-rose-400' },
      { key: 'Contentment', value: toPct(con), mult: con, color: 'bg-sky-400' },
    ];
  }, [character]);

  return (
    <div className="rounded-lg border border-white/[0.08] bg-stone-900/55 p-3 space-y-2">
      <div className="flex items-center justify-between text-[10px] uppercase font-bold tracking-wider text-amber-400/90">
        <span className="flex items-center gap-1.5">
          <Brain className="w-3.5 h-3.5 text-amber-400" />
          <span>Temperament &amp; Disposition</span>
        </span>
        <span className="font-mono text-stone-400 font-normal">4-Factor Model</span>
      </div>
      <div className="space-y-1.5">
        {profile.map((row) => (
          <div key={row.key} className="grid grid-cols-[84px_1fr_42px] items-center gap-2 text-[11px]">
            <span className="text-stone-300">{row.key}</span>
            <div className="h-1.5 rounded-full bg-stone-950 border border-white/[0.06] overflow-hidden">
              <div className={`h-full ${row.color}`} style={{ width: `${row.value}%` }} />
            </div>
            <span className="font-mono tabular-nums text-[10px] text-stone-400 text-right">
              ×{row.mult.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const PsychophysiologyPanel: React.FC<IdentityPanelProps> = ({ character, world }) => {
  const data = useMemo(() => {
    const burg =
      (world.burgs || []).find((b) => b.stateId === character.realmId && b.isCapital) ||
      (world.burgs || []).find((b) => b.stateId === character.realmId);
    const env = computePsychophysicalEnvironment(burg, world);
    const faithAff = computeFaithRegulationAffordance(character, world);
    const sensoryLoad = Math.round(
      ((env.thermalStress + env.illuminanceDeficit + env.crowding + env.particulate + env.privacyDeficit) / 5) * 100
    );
    return { env, faithAff, sensoryLoad, burgName: burg?.name || 'Court Seat' };
  }, [character, world]);

  const factors = [
    { label: 'Thermal', val: data.env.thermalStress },
    { label: 'Gloom', val: data.env.illuminanceDeficit },
    { label: 'Crowding', val: data.env.crowding },
    { label: 'Particulate', val: data.env.particulate },
    { label: 'Privacy Loss', val: data.env.privacyDeficit },
  ];

  return (
    <div className="rounded-lg border border-white/[0.08] bg-stone-900/55 p-3 space-y-2">
      <div className="flex items-center justify-between text-[10px] uppercase font-bold tracking-wider text-sky-400/90">
        <span className="flex items-center gap-1.5">
          <Eye className="w-3.5 h-3.5 text-sky-400" />
          <span>Psychophysiology</span>
        </span>
        <span className="font-mono text-stone-400 font-normal">
          Load {data.sensoryLoad}% · {data.burgName}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1.5 text-center font-mono tabular-nums text-[10px]">
        {factors.map((f) => {
          const pct = clampPct(f.val * 100);
          return (
            <div key={f.label} className="rounded border border-white/[0.06] bg-stone-950/55 p-1.5">
              <div className="text-[9px] text-stone-400 truncate">{f.label}</div>
              <div className={`font-semibold mt-0.5 ${pct >= 60 ? 'text-rose-300' : pct >= 35 ? 'text-amber-300' : 'text-emerald-300'}`}>
                {pct}%
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-stone-400 pt-0.5">
        <span>Faith Regulation Affordance</span>
        <span className="font-mono tabular-nums text-emerald-300">
          {(data.faithAff * 100).toFixed(0)}% buffer
        </span>
      </div>
    </div>
  );
};

export const CausalChainPanel: React.FC<IdentityPanelProps> = ({ character, world }) => {
  const chains = useMemo(() => {
    const ledger = world.canonicalLedger || [];
    const byId = world.ledgerIdIndex || {};
    const edges = world.causalEdges || [];
    const realmId = character.realmId;

    const results: Array<{
      key: string;
      tag: string;
      causeTitle: string;
      causeYear: number;
      effectTitle: string;
      effectYear: number;
      weight: number;
    }> = [];

    for (let i = edges.length - 1; i >= 0 && results.length < 4; i--) {
      const e = edges[i];
      const cause = ledger[byId[e.causeEventId]];
      const effect = ledger[byId[e.effectEventId]];
      if (!cause || !effect) continue;
      const matchesActor =
        e.actorIds?.includes(character.id) ||
        cause.realmId === realmId ||
        effect.realmId === realmId;
      if (!matchesActor) continue;
      results.push({
        key: e.key,
        tag: e.tag,
        causeTitle: cause.title,
        causeYear: cause.year,
        effectTitle: effect.title,
        effectYear: effect.year,
        weight: e.weight,
      });
    }
    return results;
  }, [character.id, character.realmId, world]);

  if (chains.length === 0) return null;

  return (
    <div className="rounded-lg border border-white/[0.08] bg-stone-900/55 p-3 space-y-2">
      <div className="flex items-center justify-between text-[10px] uppercase font-bold tracking-wider text-emerald-400/90">
        <span className="flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
          <span>Causal Chains</span>
        </span>
        <span className="font-mono text-stone-400 font-normal">{chains.length} traced</span>
      </div>
      <div className="space-y-1.5">
        {chains.map((c) => (
          <div
            key={c.key}
            className="rounded border border-white/[0.06] bg-stone-950/60 px-2.5 py-1.5 text-[10px] flex flex-wrap items-center gap-1.5"
          >
            <span className="font-mono uppercase text-[9px] text-amber-300 border border-amber-500/30 bg-amber-950/40 rounded px-1">
              {c.tag}
            </span>
            <span className="text-stone-200 truncate max-w-[160px]" title={c.causeTitle}>
              {c.causeTitle} <span className="text-stone-500 font-mono">({c.causeYear})</span>
            </span>
            <ArrowRight className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="text-stone-100 truncate max-w-[160px]" title={c.effectTitle}>
              {c.effectTitle} <span className="text-stone-500 font-mono">({c.effectYear})</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
