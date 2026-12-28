import { lazy, ComponentType } from 'react';

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i.test(
    msg
  );
}

/**
 * Wraps React.lazy with one gentle backoff retry on transient chunk fetch errors.
 * Never triggers an automatic full-page reload (which can burst requests and hit
 * preview rate limits inside embedded iframes).
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  chunkName: string
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) throw firstErr;
      await new Promise((r) => setTimeout(r, 1200));
      try {
        return await importer();
      } catch {
        throw new Error(`Could not load ${chunkName}. Please refresh the page and try again.`);
      }
    }
  });
}
