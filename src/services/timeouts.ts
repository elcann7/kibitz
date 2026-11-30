/**
 * Time limits for steps that can otherwise wait forever on a phone: a database that cannot open
 * (e.g. blocked by a frozen tab) or a request the network never answers. A step that runs out
 * of time fails with a named error the UI can explain, instead of a spinner that never stops.
 */
export type SlowStep = 'db' | 'network' | 'sync';

export class StepTimeoutError extends Error {
  constructor(public readonly step: SlowStep) {
    super(`timeout-${step}`);
    this.name = 'StepTimeoutError';
  }
}

export const DB_STEP_MS = 10_000;
export const NETWORK_STEP_MS = 20_000;

export function withTimeout<T>(promise: Promise<T>, ms: number, step: SlowStep): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeoutError(step)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/** fetch() that gives up after `ms` (and still honours the caller's own abort signal). */
export async function fetchWithTimeout(url: string, init: RequestInit, ms = NETWORK_STEP_MS): Promise<Response> {
  const controller = new AbortController();
  const outer = init.signal;
  const forward = () => controller.abort();
  if (outer?.aborted) controller.abort();
  outer?.addEventListener('abort', forward, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw new StepTimeoutError('network');
    throw err;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', forward);
  }
}
