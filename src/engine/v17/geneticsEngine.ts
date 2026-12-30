// src/engine/v17/geneticsEngine.ts
// PERF2 extraction from v17GrandStrategyEngine.ts: Genetics & hereditary trait engine.

import type { Character, WorldState } from '../../types/world';
import { worldRand } from '../proceduralDepthCore';
import { isTraitCompatibleWith, V17_TRAIT_DB } from '../v17TraitDB';

export class GeneticsEngine {
  static areSiblings(a: Character, b: Character): boolean {
    if (a.id === b.id) return false;
    return (
      (Boolean(a.motherId) && a.motherId === b.motherId) ||
      (Boolean(a.realFatherId) && a.realFatherId === b.realFatherId)
    );
  }

  static areCousins(a: Character, b: Character, w: WorldState): boolean {
    const aParents = [a.motherId, a.realFatherId].filter(Boolean).map(id => w.characters.find(c => c.id === id)).filter(Boolean) as Character[];
    const bParents = [b.motherId, b.realFatherId].filter(Boolean).map(id => w.characters.find(c => c.id === id)).filter(Boolean) as Character[];

    for (const ap of aParents) {
      for (const bp of bParents) {
        if (ap.id !== bp.id && GeneticsEngine.areSiblings(ap, bp)) {
          return true;
        }
      }
    }
    return false;
  }

  static generate(mother: Character | undefined, father: Character | undefined, w: WorldState): string[] {
    const chosen: string[] = [];
    const parents = [mother, father].filter(Boolean) as Character[];
    const RARE_HEREDITARY_TRAITS = new Set([
      'Genius', 'Genius_Blood', 'Herculean', 'Herculean_Blood', 'Blessed_Blood',
      'Pure-Blooded', 'Beautiful_Blood', 'Beautiful', 'Giant', 'Dwarf', 'Albino',
      'Scaly', 'Hunchbacked', 'Bleeder', 'Imbecile', 'Hideous', 'Feeble',
      'Lunatic', 'Lunatic_Blood', 'Cursed_Blood', 'Possessed', 'Leprous',
    ]);

    const tryPush = (tName: string) => {
      if (isTraitCompatibleWith(chosen, tName)) {
        chosen.push(tName);
      }
    };

    // 1. Inherit Physical & Mental traits from parents
    for (const p of parents) {
      const pTraits = p.v17Traits || p.personalityTraits || [];
      for (const tName of pTraits) {
        const def = V17_TRAIT_DB[tName];
        if (def && def.inheritable && (def.category === 'PHYSICAL' || def.category === 'MENTAL')) {
          const inheritProb = RARE_HEREDITARY_TRAITS.has(tName) ? 0.10 : 0.18;
          if (worldRand(w, 'genetics', `${mother?.id || 'nm'}:${father?.id || 'nf'}`, `inh:${p.id}:${tName}`) < inheritProb) tryPush(tName);
        }
      }
    }

    // 2. Behavioral personality traits (pick 1-3 randomly, excluding all incompatible traits)
    const behavioralDefs = Object.values(V17_TRAIT_DB).filter(
      (t) => t.category === 'BEHAVIORAL' && t.minAge === 0 && !t.reqEvent
    );
    const count = 1 + Math.floor(worldRand(w, 'genetics', `${mother?.id || 'nm'}:${father?.id || 'nf'}`, `bcount:${w.characters?.length || 0}`) * 3);
    let attempts = 0;
    let behavioralAdded = 0;
    while (behavioralAdded < count && attempts < 20 && behavioralDefs.length > 0) {
      attempts++;
      const pick =
        behavioralDefs[
          Math.floor(
            worldRand(w, 'genetics', `${mother?.id || 'nm'}:${father?.id || 'nf'}`, `bpick:${w.characters?.length || 0}:${attempts}`) *
              behavioralDefs.length
          )
        ];
      if (isTraitCompatibleWith(chosen, pick.name)) {
        chosen.push(pick.name);
        behavioralAdded++;
      }
    }

    // 3. Inbreeding checks
    if (mother && father) {
      if (GeneticsEngine.areSiblings(mother, father)) {
        if (worldRand(w, 'genetics', `${mother.id}:${father.id}`, `inbred_sib:${w.characters?.length || 0}`) < 0.25) {
          for (let i = chosen.length - 1; i >= 0; i--) {
            if (chosen[i] === 'Pure-Blooded' || chosen[i] === 'Blessed_Blood') chosen.splice(i, 1);
          }
          tryPush('Inbred');
        }
      } else if (GeneticsEngine.areCousins(mother, father, w)) {
        if (worldRand(w, 'genetics', `${mother.id}:${father.id}`, `inbred_cuz:${w.characters?.length || 0}`) < 0.03 && !chosen.includes('Pure-Blooded') && !chosen.includes('Blessed_Blood')) {
          tryPush('Inbred');
        }
      }
      for (const t of Object.values(V17_TRAIT_DB)) {
        if (t.category === 'CONGENITAL' && parents.some(p => (p.v17Traits || []).includes(t.name))) {
          const congProb = RARE_HEREDITARY_TRAITS.has(t.name) ? 0.08 : 0.18;
          if (worldRand(w, 'genetics', `${mother.id}:${father.id}`, `cong:${t.name}:${w.characters?.length || 0}`) < congProb) tryPush(t.name);
        }
      }
    }

    return chosen;
  }
}
