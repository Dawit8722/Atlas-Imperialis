import type {
  Burg,
  Character,
  Culture,
  HistoricalEvent,
  Realm,
  Religion,
} from '../types/world';
import type { ScriptoriumFictionOptions } from '../types/compendium';

export type ChapterMood =
  | 'tense'
  | 'desperate'
  | 'triumphant'
  | 'grim'
  | 'conspiratorial';

export type ChapterSceneType =
  | 'court_crisis'
  | 'war_march'
  | 'battle_aftermath'
  | 'shadow_intrigue'
  | 'exile_camp'
  | 'epilogue_ensemble';

export type POVRole = 'incumbent' | 'challenger' | 'shadow';

export type StoryBeatNumber = 1 | 2 | 3 | 4 | 5;

export interface CharacterPronouns {
  subj: string;       // he / she / they
  obj: string;        // him / her / them
  poss: string;       // his / her / their
  possIndep: string;  // his / hers / theirs
  refl: string;       // himself / herself / themselves
  honorific: string;  // Lord / Lady
  isAre?: string;     // is / are
  wasWere?: string;   // was / were
  hasHave?: string;   // has / have
}

export interface StoryCastMember {
  role: POVRole;
  char: Character;
  effectiveNarrator: Character;
  isChildRegency: boolean;
  childMonarch?: Character;
  realm?: Realm;
  pronouns: CharacterPronouns;
  narratorPronouns: CharacterPronouns;
  firstName: string;
  displayName: string;
  traits: string[];
  epigraphQuote: string;
}

export interface ScoredHistoricalEvent {
  event: HistoricalEvent;
  score: number;
  weightKey: string;
  involvedCharIds: string[];
  involvedRealmIds: string[];
  involvedBurgIds: string[];
}

export interface FocalHubResult {
  hubBurg?: Burg;
  hubRealm?: Realm;
  hubScore: number;
  startYear: number;
  endYear: number;
  scoredEvents: ScoredHistoricalEvent[];
  hubEvents: ScoredHistoricalEvent[];
  realmScores: Map<string, number>;
  burgScores: Map<string, number>;
  charScores: Map<string, number>;
}

export interface ChapterSpec {
  chapterNum: number;
  roman: string;
  title: string;
  act: 1 | 2 | 3;
  povRole: POVRole;
  povCharId: string;
  effectiveNarratorId: string;
  foilCharId: string;
  locationBurgId: string;
  year: number;
  seasonLabel: string;
  timeframeLabel: string;
  mood: ChapterMood;
  primaryEventId: string;
  backgroundEventIds: string[];
  sceneType: ChapterSceneType;
}

export interface StoryBlueprint {
  title: string;
  subtitle: string;
  focalHub: FocalHubResult;
  cast: Record<POVRole, StoryCastMember>;
  chapters: ChapterSpec[];
  options: ScriptoriumFictionOptions;
}

export interface GrammarExpanderApi {
  expand: (template: string, localVars?: Record<string, string | number>) => string;
  pick: <T>(pool: readonly T[], categoryKey?: string) => T;
  chance?: (probability: number) => boolean;
  maybe?: (
    probability: number,
    template: string,
    localVars?: Record<string, string | number>
  ) => string;
  pickMany?: <T>(
    pool: readonly T[],
    count: number,
    categoryKey?: string
  ) => T[];
  pickWeighted?: <T>(
    entries: ReadonlyArray<{ item: T; weight: number }>,
    categoryKey?: string
  ) => T;
}

export interface StoryletContext {
  chapter: ChapterSpec;
  blueprint: StoryBlueprint;
  pov: Character;
  narrator: Character;
  foil: Character;
  povPronouns: CharacterPronouns;
  narratorPronouns: CharacterPronouns;
  foilPronouns: CharacterPronouns;
  povFirstName: string;
  narratorFirstName: string;
  foilFirstName: string;
  povRealm?: Realm;
  foilRealm?: Realm;
  locationBurg?: Burg;
  primaryEvent?: HistoricalEvent;
  backgroundEvents: HistoricalEvent[];
  respectPlayerSafeMode: boolean;
  incomingClaimNames: string[];
  activeHookSummary: string | null;
  warName: string | null;
  allCharacters: Character[];
  allBurgs: Burg[];
  allRealms: Realm[];
  allReligions: Religion[];
  allCultures: Culture[];
  year: number;
  chapterIndex: number;
  totalChapters: number;
}

export interface Storylet {
  id: string;
  beat: StoryBeatNumber;
  priority?: number;
  weight?: number;
  tags?: string[];
  condition: (ctx: StoryletContext) => boolean;
  render: (ctx: StoryletContext, g: GrammarExpanderApi) => string;
}

export interface ChapterCanonBrief {
  chapterNum: number;
  act: 1 | 2 | 3;
  title: string;
  timeframeLabel: string;
  mood: ChapterMood;
  sceneType: ChapterSceneType;
  locationName: string;
  cultureName?: string;
  religionName?: string;
  warName?: string | null;
  activeHookSummary?: string | null;
  povCharacter: {
    id: string;
    name: string;
    title: string;
    traits: string[];
    ambition?: string;
    tragicFlaw?: string;
    darkSecret?: string;
  };
  foilCharacter: {
    id: string;
    name: string;
    title: string;
    role: string;
  };
  primaryEvent?: {
    id: string;
    year: number;
    title: string;
    description: string;
  };
  backgroundNotes: string[];
  proceduralDraftMarkdown: string;
}

export type OptionalLLMProseHook = (
  brief: ChapterCanonBrief
) => Promise<string | null | undefined> | string | null | undefined;