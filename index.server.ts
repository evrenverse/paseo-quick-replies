import type { PluginServerContext, PluginSubscriptionContext } from "@getpaseo/plugin/server";
import { AgentBoard } from "./server/board.ts";
import { INSTRUCTION, parseReplies, turnText } from "./server/replies.ts";
import { sendRpc, suggestionsSub } from "./shared/contracts.ts";
import type { BoardEvent } from "./shared/contracts.ts";

// A hook never throws, so an agent always opens and runs as without the plugin.
async function guard<T>(hook: string, body: () => T | Promise<T>): Promise<T | undefined> {
  try {
    return await body();
  } catch (error) {
    console.error(`${hook} failed`, error);
  }
}

export default function contribute(server: PluginServerContext): () => void {
  const board = new AgentBoard();
  // Bumped when an agent leaves its turn, so a read that was pending meanwhile is dropped.
  const generations = new Map<string, number>();
  const bump = (agentId: string) => generations.set(agentId, (generations.get(agentId) ?? 0) + 1);
  // Only archives count against a pending agent list: a turn starting meanwhile does not make its entry wrong.
  const archives = new Map<string, number>();

  server.addHook("agent.open.before", (payload) =>
    guard("agent.open.before", () => {
      const { request } = payload;
      // A history open only reads the timeline, also of an archived agent. Without a workspace no pill can show;
      // Paseo's own helpers (titles, branch names, commit messages) open that way.
      if (request.background || request.purpose === "history" || !request.workspaceId) return;
      board.open(request.agentId, request.workspaceId);
      return { ...request, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), INSTRUCTION] };
    }),
  );

  server.addHook("agent.turn.before", (payload) =>
    guard("agent.turn.before", () => {
      bump(payload.agent.id);
      board.clear(payload.agent.id);
    }),
  );

  server.addHook("agent.turn.after", (payload, { paseo }) =>
    guard("agent.turn.after", async () => {
      const { agent, turnId, outcome } = payload;
      if (agent.background) return;
      if (outcome.kind !== "completed" || turnId === null) return board.clear(agent.id);
      const generation = generations.get(agent.id);
      const { entries } = await paseo.agents
        .ref(agent.id)
        .timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
      if (generations.get(agent.id) !== generation) return;
      const replies = parseReplies(turnText(entries, turnId));
      if (agent.workspaceId) board.setReplies(agent.id, agent.workspaceId, replies);
    }),
  );

  // No close hook: the daemon closes idle runtimes on its own, and such an agent stays visible and resumes on send.
  server.addHook("agent.archive.after", (payload) =>
    guard("agent.archive.after", () => {
      const { id } = payload.agent;
      bump(id);
      archives.set(id, (archives.get(id) ?? 0) + 1);
      board.remove(id);
    }),
  );

  async function stream({ paseo, push, signal }: PluginSubscriptionContext<BoardEvent>): Promise<void> {
    try {
      const before = new Map(archives);
      // shortcut: first page only (200 agents), follow pageInfo.nextCursor once more than 200 are unarchived.
      const { entries } = await paseo.agents.list();
      for (const { agent } of entries) {
        if (archives.get(agent.id) !== before.get(agent.id)) continue;
        if (agent.workspaceId && !agent.archivedAt && !agent.background) {
          board.open(agent.id, agent.workspaceId);
        }
      }
    } catch (error) {
      console.error("agent list failed", error);
    }
    if (signal.aborted) return;
    const send = async (event: BoardEvent) => {
      try {
        await push(event);
      } catch (error) {
        console.error("push failed", error);
      }
    };
    // No await between snapshot and listener, so no change falls between them.
    for (const event of board.snapshot()) void send(event);
    signal.addEventListener("abort", board.onChange(send), { once: true });
  }

  // Returns nothing: a returned promise would close the subscription when it settles.
  server.handle(suggestionsSub, (_input, context) => {
    void stream(context);
  });

  server.handle(sendRpc, async ({ agentId, text }, { paseo }) => {
    await paseo.agents.ref(agentId).send(text, { activeTurnBehavior: "steer" });
    return { ok: true as const };
  });

  return () => {};
}
