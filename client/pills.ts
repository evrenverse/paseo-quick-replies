import type { BoardEvent } from "../shared/contracts.ts";

export const MORE_TITLE = "More";

/** What the pill row measured: whether it runs past its visible edge, and the row's width. */
export type Fit = { overflow: boolean; width: number };

/** An agent's pill row as it shows now. */
export type Pills = {
  /** Replies shown as pills. */
  shown: readonly string[];
  /** Replies that do not fit; a More pill at the row's end, which exists only then, lists them. */
  hidden: readonly string[];
  /** Sends a reply and empties the row at once. */
  send(text: string): void;
  /** The rendered row reports here whether it fits. */
  measure(fit: Fit): void;
};

export type PillBoard = {
  apply(event: BoardEvent): void;
  /** The agent's row; the same object until it changes. */
  pills(agentId: string): Pills | undefined;
  subscribe(listener: () => void): () => void;
  dispose(): void;
};

type Row = {
  event: BoardEvent;
  /** How many of the agent's replies show as pills; the rest sit behind More. */
  shown: number;
  /** The row width at the last move behind More; only a wider row brings replies back. */
  fitWidth?: number;
  pills?: Pills;
};

export function createPillBoard(send: (agentId: string, text: string) => Promise<unknown>): PillBoard {
  const rows = new Map<string, Row>();
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());

  // Replies that do not fit move behind More, the last one first.
  function render(row: Row): void {
    const { agentId, replies } = row.event;
    const pills: Pills = {
      shown: replies.slice(0, row.shown),
      hidden: replies.slice(row.shown),
      send(text) {
        // An open popover can outlive its row; a send to a gone agent would unarchive it.
        if (!rows.has(agentId)) return;
        void send(agentId, text).catch((error) => console.error("quick reply send failed", error));
        apply({ ...row.event, replies: [] });
      },
      measure: (fit) => measured(row, pills, fit),
    };
    row.pills = pills;
    changed();
  }

  function measured(row: Row, pills: Pills, { overflow, width }: Fit): void {
    // Only the row as it shows now counts; an older measurement would move one reply too many.
    if (rows.get(row.event.agentId) !== row || row.pills !== pills) return;
    const total = row.event.replies.length;
    if (overflow && row.shown > 0) {
      row.shown -= 1;
      row.fitWidth = width;
      render(row);
    } else if (!overflow && row.shown < total && width > (row.fitWidth ?? Infinity)) {
      row.shown = total;
      row.fitWidth = undefined;
      render(row);
    }
  }

  function apply(event: BoardEvent): void {
    rows.delete(event.agentId);
    if (event.gone) return changed();
    const row: Row = { event, shown: event.replies.length };
    rows.set(event.agentId, row);
    render(row);
  }

  return {
    apply,
    pills: (agentId) => rows.get(agentId)?.pills,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      rows.clear();
      changed();
    },
  };
}
