export interface ShutdownOptions {
  /** Run in this order. A step that fails does not stop the ones after it. */
  steps: Record<string, () => unknown>;
  /** After this the process stops anyway. Keep it under what the host allows, often 30 seconds. */
  limitMs?: number;
  exit?: (code: number) => void;
  log: (message: string, details: Record<string, unknown>) => void;
}

/** Closes everything once, however many signals arrive, and never hangs a deploy. */
export function createShutdown(options: ShutdownOptions): () => Promise<void> {
  const { steps, limitMs = 20_000, exit = (code) => process.exit(code), log } = options;
  let started = false;
  return async () => {
    if (started) return;
    started = true;
    let step = '';
    let code = 0;
    const timer = setTimeout(() => {
      log('closing took too long', { step });
      exit(1);
    }, limitMs);
    for (const [name, run] of Object.entries(steps)) {
      step = name;
      try {
        await run();
      } catch (error) {
        code = 1;
        log('could not close cleanly', { step, error: (error as Error)?.name });
      }
    }
    clearTimeout(timer);
    exit(code);
  };
}

/** A second Ctrl+C stops at once, because each signal is only caught the first time. */
export function closeOnSignal(options: ShutdownOptions): void {
  const close = createShutdown(options);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void close());
}
