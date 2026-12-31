// src/engine/v17/dynasticFeudEngine.ts
import { pushHistoricalEvent } from "../canonicalLedgerEngine";
// PERF2 extraction from v17GrandStrategyEngine.ts: Cadet houses & dynastic feud formation.

import type { CadetHouse, Character, Holding, WorldState } from '../../types/world';
import {
  canFoundCadetBranch,
  cloneCoatOfArmsData,
  differenceCadetHouseArms,
  isNobleOrigin,
  syncWorldBanners,
} from '../../utils/heraldryBridge';
import { registerHouseFeud } from '../deathAndJusticeEngine';
import { generateCultureAwareHouseName, sanitizeHouseName } from '../namingEngine';
import { generateUniqueId } from './statsAndGravitas';

export class DynasticFeudEngine {
  static createCadetBranch(
    founder: Character,
    estate: Holding,
    w: WorldState,
    connectedHouseHint?: string,
    formationCause?: string
  ): CadetHouse | null {
    if (!canFoundCadetBranch(founder, w)) {
      return null;
    }
    if (!w.cadetHouses) w.cadetHouses = {};
    const existingByFounder = Object.values(w.cadetHouses).find(
      (ch) => ch && ch.founderId === founder.id && (ch.foundedYear === w.currentYear || ch.seatName === estate.name)
    );
    if (existingByFounder) {
      return existingByFounder;
    }

    const cleanHouseNoNumbers = (raw?: string): string => {
      const cleaned = sanitizeHouseName(raw || '')
        .replace(/-\d+/g, '')
        .replace(/\d+/g, '')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      return cleaned.replace(/\s+(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/i, '').trim();
    };

    const parentHouse = cleanHouseNoNumbers(founder.houseName) || 'Ironcrown';
    const parentRealm = w.realms?.find((r) => r.id === founder.realmId);

    const resolveConnectedHouse = (): string | undefined => {
      const candidates: Array<string | undefined> = [connectedHouseHint];
      if (founder.spouseId) {
        candidates.push(w.characters?.find((c) => c.id === founder.spouseId)?.houseName);
      }
      if (founder.motherId) {
        candidates.push(w.characters?.find((c) => c.id === founder.motherId)?.houseName);
      }
      if (founder.knownFatherId) {
        candidates.push(w.characters?.find((c) => c.id === founder.knownFatherId)?.houseName);
      }
      if (founder.liegeId) {
        candidates.push(w.characters?.find((c) => c.id === founder.liegeId)?.houseName);
      }
      if (parentRealm?.rulerId) {
        candidates.push(w.characters?.find((c) => c.id === parentRealm.rulerId)?.houseName);
      }
      for (const cand of candidates) {
        const cleaned = cleanHouseNoNumbers(cand);
        if (
          cleaned &&
          cleaned.toLowerCase() !== parentHouse.toLowerCase() &&
          !/^(commoner|commoners|unknown|lowborn)$/i.test(cleaned)
        ) {
          return cleaned;
        }
      }
      const otherRealmHouse = (w.characters || []).find(
        (c) =>
          c.isAlive !== false &&
          c.realmId === founder.realmId &&
          isNobleOrigin(c) &&
          cleanHouseNoNumbers(c.houseName) &&
          cleanHouseNoNumbers(c.houseName).toLowerCase() !== parentHouse.toLowerCase()
      )?.houseName;
      return otherRealmHouse ? cleanHouseNoNumbers(otherRealmHouse) : undefined;
    };

    const connectedHouse = resolveConnectedHouse();
    const existingHouses = new Set<string>([parentHouse.toLowerCase()]);
    if (connectedHouse) existingHouses.add(connectedHouse.toLowerCase());
    for (const key of Object.keys(w.cadetHouses || {})) {
      existingHouses.add(key.toLowerCase());
    }
    for (const c of w.characters || []) {
      const ch = cleanHouseNoNumbers(c.houseName);
      if (ch) existingHouses.add(ch.toLowerCase());
    }

    const cultureObj = (w.cultures || []).find(
      (cu) => cu.id === founder.cultureId || cu.name === parentRealm?.culture
    );
    const cultureLabel = cultureObj?.name || parentRealm?.culture;
    const baseSeed = `${founder.id}_${estate.id}_${w.currentYear}_${Object.keys(w.cadetHouses).length}`;
    const parentCore = parentHouse.toLowerCase().replace(/[^a-z]/g, '');

    let cadetName = '';
    for (let attempt = 0; attempt < 18; attempt++) {
      const candidate = cleanHouseNoNumbers(
        generateCultureAwareHouseName(
          cultureLabel,
          existingHouses,
          estate.name,
          `${baseSeed}_cadet_${attempt}`
        )
      );
      const candCore = candidate.toLowerCase().replace(/[^a-z]/g, '');
      const sharesParentRoot =
        parentCore.length >= 4 &&
        (candCore.startsWith(parentCore.slice(0, 4)) || candCore.includes(parentCore));
      if (candidate && !existingHouses.has(candidate.toLowerCase()) && !/\d/.test(candidate) && !sharesParentRoot) {
        cadetName = candidate;
        break;
      }
    }
    if (!cadetName) {
      const fallbackPool = [
        'Valemont', 'Cresthold', 'Moorwyn', 'Alderford', 'Brightkeep', 'Thornwick',
        'Oakhaven', 'Highwater', 'Briarwood', 'Stonebridge', 'Ravenhall', 'Goldcrest',
        'Ashbourne', 'Westgard', 'Silvermere', 'Hawksmoor', 'Hartwell', 'Stormgard',
      ];
      for (const root of fallbackPool) {
        if (!existingHouses.has(root.toLowerCase())) {
          cadetName = root;
          break;
        }
      }
      if (!cadetName) {
        const seatWord = cleanHouseNoNumbers((estate.name || 'March').split(/[\s-]+/)[0]) || 'March';
        cadetName = cleanHouseNoNumbers(`${seatWord}crest`) || 'Aldercrest';
      }
    }

    const resolvedCause =
      formationCause ||
      (connectedHouseHint ? 'Marriage Alliance Endowment' : 'Royal Enfeoffment & Seat Grant');
    const foundedYear = w.currentYear || 1042;

    const parentArms =
      founder.coatOfArms?.config
        ? founder.coatOfArms
        : parentRealm?.heraldry?.config
        ? parentRealm.heraldry
        : undefined;
    const cadetArms = differenceCadetHouseArms(
      parentArms,
      `${founder.realmId}_${parentHouse}`,
      cadetName
    );
    const connectionPhrase = connectedHouse
      ? `uniting the lines of House ${parentHouse} and House ${connectedHouse}`
      : `branching from senior House ${parentHouse}`;
    const cleanFounderDisplay = /\bof\s+House\s+/i.test(founder.name)
      ? founder.name.replace(/\s+of\s+House\s+.+$/i, ` of House ${parentHouse}`)
      : `${founder.name} of House ${parentHouse}`;
    const formationSummary = `Chartered in ${foundedYear} AC by ${cleanFounderDisplay} upon taking seat at ${estate.name} through ${resolvedCause.toLowerCase()}, ${connectionPhrase} under differenced arms (${cadetArms.blazon || 'differenced arms'}).`;

    const cadet: CadetHouse = {
      name: cadetName,
      parentDynasty: parentHouse,
      connectedHouse,
      seatName: estate.name,
      founderId: founder.id,
      founderName: founder.name,
      foundedYear,
      formationCause: resolvedCause,
      formationSummary,
      prestige: (founder.prestige || 100) * 0.8,
      coatOfArms: cadetArms,
    };

    w.cadetHouses[cadetName] = cadet;
    founder.cadetParentHouse = parentHouse;
    founder.houseName = cadetName;
    founder.isCadetFounder = true;
    founder.isNobleHouse = true;
    founder.hasPersonalBanner = true;
    founder.coatOfArms = cloneCoatOfArmsData(cadetArms);
    syncWorldBanners(w);

    pushHistoricalEvent(w, {
      id: generateUniqueId('hist_cadet'),
      year: foundedYear,
      title: `Cadet Branch Founded: House ${cadetName}`,
      category: 'Dynastic Drama',
      description: formationSummary,
      primaryActorId: founder.id,
      realmId: founder.realmId,
    });

    return cadet;
  }

  static declareFeud(houseAName: string, houseBName: string, reason: string, w: WorldState): void {
    if (!w.cadetHouses) w.cadetHouses = {};
    const houseA = w.cadetHouses[houseAName];
    if (houseA) {
      houseA.feudTargetDynasty = houseBName;
      houseA.feudReason = reason;
    }
    registerHouseFeud(houseAName, houseBName, reason, undefined, w, 65);
  }
}
