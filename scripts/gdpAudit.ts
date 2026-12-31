import { generateWorld } from '../src/engine/worldGenerator';
import { advanceTimelineMonths } from '../src/engine/timelineSimulation';

let w = generateWorld({ name:'GDP Audit', seed:'gdp-audit', year:1042, template:'Continents',
  climateTemplate:'Temperate Hearth', realmCount:6, duchiesPerRealm:2, countiesPerRealm:4, cultureCount:3,
  terrainSim:{ windAngleDeg:45, raininess:0.65, seaLevel:0.28, minRiverFlow:7.5, brushMode:'inspect', brushSize:40, brushStrength:0.5, brushFalloff:'medium' } } as any);

const start = new Map(w.burgs.map(b => [b.id, { pop: b.population, vol: w.economy?.burgMarkets?.[b.id]?.totalMarketVolume || 0 }]));
w = advanceTimelineMonths(w, 168, { mutateInPlace: true }); // 14y, the 1042–1056 window

const rows = w.burgs
  .filter((b) => start.has(b.id))
  .map((b) => {
    const s = start.get(b.id)!;
    const m = w.economy?.burgMarkets?.[b.id];
    const popΔ = (b.population - s.pop) / Math.max(1, s.pop);
    const volΔ = ((m?.totalMarketVolume || 0) - s.vol) / Math.max(1, s.vol);
  const grain = m?.markets?.Grain;
  const priceRatio = grain ? grain.currentPrice / Math.max(0.5, grain.basePrice) : 1;
  return { burg: b.name, popΔ: +(popΔ*100).toFixed(1), volΔ: +(volΔ*100).toFixed(1), grainPriceRatio: +priceRatio.toFixed(2), paradox: popΔ < -0.15 && volΔ > 0.10 };
});
console.table(rows.filter(r => r.paradox).sort((a,b)=>b.volΔ-a.volΔ).slice(0,20));
console.log('Paradox burgs:', rows.filter(r=>r.paradox).length, '/', rows.length);