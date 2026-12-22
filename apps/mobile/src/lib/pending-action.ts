export const UNDO_MS = 5_000;

export interface PendingAction {
  label: string;
  commit: () => void;
  undo: () => void;
}

/**
 * plan.md section 6: a right or left swipe waits 5 seconds before it takes effect. Only one can
 * wait at a time. A second swipe, leaving the screen or closing the app sends the first at once.
 */
export function createPendingActions(onChange: (action: PendingAction | null) => void) {
  let current: PendingAction | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function take(): PendingAction | null {
    clearTimeout(timer);
    const action = current;
    current = null;
    if (action) onChange(null);
    return action;
  }
  return {
    start(action: PendingAction) {
      take()?.commit();
      current = action;
      onChange(action);
      timer = setTimeout(() => take()?.commit(), UNDO_MS);
    },
    undo: () => take()?.undo(),
    flush: () => take()?.commit(),
  };
}
export type PendingActions = ReturnType<typeof createPendingActions>;
