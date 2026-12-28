import React, { useState } from 'react';
import { X, ShieldAlert, Sliders } from 'lucide-react';
import type { WorldState } from '../types/world';
import type { OptionalWorldPlugin } from '../engine/optionalModules/pluginContract';
import {
  getInstalledOptionalPlugins,
  isOptionalPluginEnabled,
  setOptionalPluginEnabled,
} from '../engine/optionalModules/pluginHost';
import { cloneWorldState } from '../utils/cloneWorldState';

interface OptionalModuleSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  onUpdateWorld: (w: WorldState) => void;
  onNotify: (msg: string) => void;
}

export const OptionalModuleSettingsModal: React.FC<OptionalModuleSettingsModalProps> = ({
  isOpen,
  onClose,
  world,
  onUpdateWorld,
  onNotify,
}) => {
  const [pendingConfirmPlugin, setPendingConfirmPlugin] = useState<OptionalWorldPlugin | null>(null);
  const installedPlugins = getInstalledOptionalPlugins();

  if (!isOpen || installedPlugins.length === 0) return null;

  const commitPluginToggle = (plugin: OptionalWorldPlugin, nextEnabled: boolean) => {
    const updated = cloneWorldState(world);
    setOptionalPluginEnabled(updated, plugin.id, nextEnabled);
    onUpdateWorld(updated);
    onNotify(
      nextEnabled
        ? `Enabled optional module: ${plugin.displayName}`
        : `Disabled optional module: ${plugin.displayName}`
    );
    setPendingConfirmPlugin(null);
  };

  const handleToggleRequest = (plugin: OptionalWorldPlugin) => {
    const currentlyEnabled = isOptionalPluginEnabled(world, plugin.id);
    if (currentlyEnabled) {
      commitPluginToggle(plugin, false);
      return;
    }
    if (plugin.requiresAdultConfirmation) {
      setPendingConfirmPlugin(plugin);
      return;
    }
    commitPluginToggle(plugin, true);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-lg border border-white/[0.1] bg-stone-950 text-stone-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-stone-900/60">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="font-cinzel text-sm font-bold text-amber-100">
              Optional World Modules
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setPendingConfirmPlugin(null);
              onClose();
            }}
            className="p-1 text-stone-400 hover:text-white cursor-pointer"
            aria-label="Close optional modules"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
          <p className="text-xs text-stone-400 leading-relaxed">
            Toggle optional simulation layers for this world. All optional modules begin disabled by default unless explicitly activated.
          </p>

          <div className="divide-y divide-white/[0.08] rounded-md border border-white/[0.08] bg-stone-900/40">
            {installedPlugins.map((plugin) => {
              const enabled = isOptionalPluginEnabled(world, plugin.id);
              return (
                <div key={plugin.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-100">
                        {plugin.displayName}
                      </div>
                      <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">
                        {plugin.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleRequest(plugin)}
                      className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        enabled
                          ? 'bg-emerald-900/60 border-emerald-500/60 text-emerald-200 hover:bg-emerald-900/80'
                          : 'bg-stone-800 border-white/[0.1] text-stone-200 hover:bg-stone-700'
                      }`}
                    >
                      {enabled ? 'Enabled' : 'Enable'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {pendingConfirmPlugin && (
            <div className="p-3.5 rounded-md border border-rose-700/60 bg-rose-950/35 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-rose-200">
                    Age Confirmation Required · {pendingConfirmPlugin.displayName}
                  </div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    {pendingConfirmPlugin.adultConfirmationText ||
                      'Confirm that you meet the age requirement to enable this optional simulation module.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingConfirmPlugin(null)}
                  className="px-3 py-1.5 rounded-md border border-white/[0.1] bg-stone-900 hover:bg-stone-800 text-xs text-stone-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => commitPluginToggle(pendingConfirmPlugin, true)}
                  className="px-3 py-1.5 rounded-md bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white cursor-pointer"
                >
                  Confirm &amp; Enable
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
