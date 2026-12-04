import type { WorldState } from '../../types/world';
import type { OptionalWorldPlugin } from './pluginContract';

// Discovers whatever files exist in ./plugins/ at build time.
// If the optional directory or a specific plugin file is deleted, Vite simply yields {} with zero compile errors.
let discoveredModules: Record<string, { default?: OptionalWorldPlugin }> = {};
try {
  discoveredModules = import.meta.glob<{ default?: OptionalWorldPlugin }>(
    './plugins/*.ts',
    { eager: true }
  );
} catch {
  discoveredModules = {};
}

const REGISTERED_PLUGINS: OptionalWorldPlugin[] = Object.values(discoveredModules)
  .map((mod) => mod?.default)
  .filter((plugin): plugin is OptionalWorldPlugin => Boolean(plugin && plugin.id));

export function getInstalledOptionalPlugins(): OptionalWorldPlugin[] {
  return REGISTERED_PLUGINS;
}

export function isOptionalPluginEnabled(world: WorldState | null | undefined, pluginId: string): boolean {
  const plugin = REGISTERED_PLUGINS.find((p) => p.id === pluginId);
  if (!plugin) return false;
  const flag = world?.settings?.enabledOptionalPlugins?.[pluginId];
  return typeof flag === 'boolean' ? flag : plugin.defaultEnabled;
}

export function setOptionalPluginEnabled(world: WorldState, pluginId: string, enabled: boolean): void {
  world.settings.enabledOptionalPlugins = {
    ...(world.settings.enabledOptionalPlugins || {}),
    [pluginId]: enabled,
  };
}

export function getActiveOptionalPlugins(world: WorldState | null | undefined): OptionalWorldPlugin[] {
  if (!world) return [];
  return REGISTERED_PLUGINS.filter((p) => isOptionalPluginEnabled(world, p.id));
}

export function getPluginState<T extends Record<string, unknown>>(
  world: WorldState,
  pluginId: string,
  defaults: T
): T {
  if (!world.pluginData) world.pluginData = {};
  if (!world.pluginData[pluginId]) {
    world.pluginData[pluginId] = { ...defaults };
  }
  return world.pluginData[pluginId] as T;
}
