export type PlaystyleMode = 'ruler' | 'observer';

export interface AutoPauseRules {
  warDeclared: boolean;
  siegeEnded: boolean;
  succession: boolean;
  bankruptcy: boolean;
  courtDecision: boolean;
  logisticsStrain: boolean;
}

export type ReaderMeasure = 'narrow' | 'comfortable' | 'wide';
export type ReaderFontSize = 'sm' | 'base' | 'lg';

export interface FirstStepsProgress {
  reviewedBudget: boolean;
  inspectedCapital: boolean;
  resolvedDecision: boolean;
}

export interface UxPreferences {
  preferredPlaystyle: PlaystyleMode;
  onboardingCompleted: boolean;
  checklistDismissed: boolean;
  firstSteps: FirstStepsProgress;
  outlinerPinned: boolean;
  autoPauseRuler: AutoPauseRules;
  autoPauseObserver: AutoPauseRules;
  readerMeasure: ReaderMeasure;
  readerFontSize: ReaderFontSize;
  savedChronicleIds: string[];
  inspectorOpenSections: Record<string, boolean>;
  /** Potato Mode: 'legacy' strips blur/shadows/filters/decorative animation for old GPUs. */
  perfProfile?: 'full' | 'legacy';
}

const STORAGE_KEY = 'atlas_imperialis_ux_prefs_v1';

export const DEFAULT_AUTO_PAUSE_RULER: AutoPauseRules = {
  warDeclared: true,
  siegeEnded: true,
  succession: true,
  bankruptcy: true,
  courtDecision: true,
  logisticsStrain: true,
};

export const DEFAULT_AUTO_PAUSE_OBSERVER: AutoPauseRules = {
  warDeclared: false,
  siegeEnded: false,
  succession: false,
  bankruptcy: false,
  courtDecision: false,
  logisticsStrain: false,
};

export const DEFAULT_UX_PREFERENCES: UxPreferences = {
  preferredPlaystyle: 'ruler',
  onboardingCompleted: false,
  checklistDismissed: false,
  firstSteps: {
    reviewedBudget: false,
    inspectedCapital: false,
    resolvedDecision: false,
  },
  outlinerPinned: false,
  autoPauseRuler: { ...DEFAULT_AUTO_PAUSE_RULER },
  autoPauseObserver: { ...DEFAULT_AUTO_PAUSE_OBSERVER },
  readerMeasure: 'comfortable',
  readerFontSize: 'base',
  savedChronicleIds: [],
  inspectorOpenSections: {},
  perfProfile: 'full',
};

export function loadUxPreferences(): UxPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_UX_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_UX_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UxPreferences>;
    return {
      ...DEFAULT_UX_PREFERENCES,
      ...parsed,
      firstSteps: {
        ...DEFAULT_UX_PREFERENCES.firstSteps,
        ...(parsed.firstSteps || {}),
      },
      autoPauseRuler: {
        ...DEFAULT_AUTO_PAUSE_RULER,
        ...(parsed.autoPauseRuler || {}),
      },
      autoPauseObserver: {
        ...DEFAULT_AUTO_PAUSE_OBSERVER,
        ...(parsed.autoPauseObserver || {}),
      },
      savedChronicleIds: Array.isArray(parsed.savedChronicleIds)
        ? parsed.savedChronicleIds.slice(0, 200)
        : [],
      inspectorOpenSections:
        parsed.inspectorOpenSections && typeof parsed.inspectorOpenSections === 'object'
          ? parsed.inspectorOpenSections
          : {},
    };
  } catch {
    return { ...DEFAULT_UX_PREFERENCES };
  }
}

export function saveUxPreferences(prefs: UxPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const AUTO_PAUSE_LABELS: Array<{
  key: keyof AutoPauseRules;
  label: string;
  hint: string;
}> = [
  { key: 'courtDecision', label: 'Court Decisions', hint: 'Pause when a decision awaits your ruler' },
  { key: 'warDeclared', label: 'War Declared', hint: 'Pause when a new conflict erupts' },
  { key: 'siegeEnded', label: 'Siege Outcomes', hint: 'Pause when a fortress falls or lifts' },
  { key: 'succession', label: 'Succession', hint: 'Pause when a crown passes to an heir' },
  { key: 'bankruptcy', label: 'Crown Bankruptcy', hint: 'Pause if treasury obligations default' },
  { key: 'logisticsStrain', label: 'Supply Strain', hint: 'Pause when a campaign passes 7 months' },
];
