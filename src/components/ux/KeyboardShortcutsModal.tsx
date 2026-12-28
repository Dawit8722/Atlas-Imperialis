import React from 'react';
import { X, Keyboard } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; label: string; group: string }> = [
  { group: 'Navigation', keys: ['1'], label: 'Open Atlas map' },
  { group: 'Navigation', keys: ['2'], label: 'Open Realm workspace' },
  { group: 'Navigation', keys: ['3'], label: 'Open World workspace' },
  { group: 'Navigation', keys: ['4'], label: 'Open Chronicles reader' },
  { group: 'Tools', keys: ['⌘/Ctrl', 'K'], label: 'Search realms, people, and towns' },
  { group: 'Tools', keys: ['⌘/Ctrl', 'L'], label: 'Open World Ledger' },
  { group: 'Tools', keys: ['I'], label: 'Toggle Event Inbox' },
  { group: 'Tools', keys: ['O'], label: 'Pin / unpin World Outliner' },
  { group: 'Pacing', keys: ['Space'], label: 'Play or pause timeline' },
  { group: 'General', keys: ['F1'], label: 'Open Atlas Wiki encyclopedia' },
  { group: 'General', keys: ['?'], label: 'Show keyboard shortcuts' },
  { group: 'General', keys: ['Esc'], label: 'Close active overlay or drawer' },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  const groups = ['Navigation', 'Tools', 'Pacing', 'General'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-white/[0.1] bg-stone-950 p-5 text-stone-100 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-amber-400" />
            <h2 className="font-cinzel text-base font-semibold text-amber-100">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.05] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {groups.map((grp) => (
            <div key={grp}>
              <h3 className="text-[11px] font-semibold text-stone-500 mb-1.5">{grp}</h3>
              <div className="divide-y divide-white/[0.05]">
                {SHORTCUTS.filter((s) => s.group === grp).map((s) => (
                  <div key={s.label} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="text-stone-300">{s.label}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {s.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-1.5 py-0.5 rounded border border-white/[0.12] bg-stone-900 font-mono text-[10px] text-amber-200"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
