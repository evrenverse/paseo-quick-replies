import type {
  PluginButtonBehavior,
  PluginButtonIcon,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import type { BoardEvent } from "../shared/contracts.ts";

export const MORE_TITLE = "More";
const REPLY_ICON = "Sparkles";
const MENU_ICON = "MessageCircle";

/** What the last pill's icon measured: whether the pill row runs past its visible edge, and the row's width. */
export type Fit = { overflow: boolean; width: number };
/** Makes the last pill's icon (`icon`, drawn beside `label`); it calls `report` whenever it has measured the row. */
export type Probe = (report: (fit: Fit) => void, icon: string, label: string) => PluginButtonIcon;

type Row = {
  event: BoardEvent;
  /** How many of the agent's replies show as pills; the rest sit in the menu. */
  shown: number;
  /** The row width at the last move into the menu; only a wider row brings replies back. */
  fitWidth?: number;
  /** Counts renders, so a probe of a replaced row is ignored. */
  render: number;
  pills: PluginButtonRegistration[];
};

type Pill = { title: string; icon: string; behavior: PluginButtonBehavior };

export function createPillBoard(
  client: Pick<PluginClientContext, "addComposerPill">,
  send: (agentId: string, text: string) => Promise<unknown>,
  probe: Probe = (_report, icon) => icon,
): { apply(event: BoardEvent): void; dispose(): void } {
  const rows = new Map<string, Row>();

  function clear(row: Row): void {
    for (const pill of row.pills) pill.remove();
    row.pills = [];
  }

  // The app shows pills in registration order, in a horizontal scroll row without a scrollbar, and accepts only
  // [a-z0-9-] in ids. Only the agent's replies show; those that do not fit, the last one first, move into a menu
  // at the row's end, which exists only then.
  function render(row: Row): void {
    clear(row);
    const generation = ++row.render;
    const { agentId, workspaceId, replies } = row.event;
    const action = (text: string): PluginButtonBehavior => ({
      kind: "action",
      onPress() {
        // An open menu can outlive its pill; a send to a gone agent would unarchive it.
        if (!rows.has(agentId)) return;
        void send(agentId, text).catch((error) => console.error("quick reply send failed", error));
        apply({ ...row.event, replies: [] });
      },
    });

    const pills: Pill[] = replies.slice(0, row.shown).map((text) => ({ title: text, icon: REPLY_ICON, behavior: action(text) }));
    const hidden = replies.slice(row.shown);
    if (hidden.length) {
      const items = hidden.map((title, index) => ({ kind: "item" as const, id: `more-${index}`, title, behavior: action(title) }));
      pills.push({ title: MORE_TITLE, icon: MENU_ICON, behavior: { kind: "menu", items } });
    }
    pills.forEach(({ title, icon, behavior }, index) => {
      // The last pill's icon measures the row.
      const shownIcon = index === pills.length - 1 ? probe((fit) => measured(row, generation, fit), icon, title) : icon;
      const id = `quick-replies-${agentId}-${index}`;
      row.pills.push(client.addComposerPill({ id, workspaceId, agentId, button: { title, label: title, icon: shownIcon, behavior } }));
    });
  }

  function measured(row: Row, generation: number, { overflow, width }: Fit): void {
    if (rows.get(row.event.agentId) !== row || row.render !== generation) return;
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
    const old = rows.get(event.agentId);
    if (old) clear(old);
    rows.delete(event.agentId);
    if (event.gone) return;
    const row: Row = { event, shown: event.replies.length, render: 0, pills: [] };
    rows.set(event.agentId, row);
    render(row);
  }

  return {
    apply,
    dispose() {
      for (const row of rows.values()) clear(row);
      rows.clear();
    },
  };
}
