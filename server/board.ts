import type { BoardEvent } from "../shared/contracts.ts";

type Entry = { workspaceId: string; replies: string[] };

export class AgentBoard {
  private agents = new Map<string, Entry>();
  private listeners = new Set<(e: BoardEvent) => void>();

  open(agentId: string, workspaceId: string): void {
    if (!this.agents.has(agentId)) this.setReplies(agentId, workspaceId, []);
  }

  setReplies(agentId: string, workspaceId: string, replies: string[]): void {
    const entry = { workspaceId, replies };
    this.agents.set(agentId, entry);
    this.emit(agentId, entry);
  }

  clear(agentId: string): void {
    const entry = this.agents.get(agentId);
    if (entry?.replies.length) this.setReplies(agentId, entry.workspaceId, []);
  }

  remove(agentId: string): void {
    const entry = this.agents.get(agentId);
    if (!entry) return;
    this.agents.delete(agentId);
    this.emit(agentId, entry, true);
  }

  snapshot(): BoardEvent[] {
    return [...this.agents].map(([agentId, entry]) => ({ agentId, ...entry, gone: false }));
  }

  onChange(listener: (e: BoardEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(agentId: string, entry: Entry, gone = false): void {
    for (const listener of this.listeners) listener({ agentId, ...entry, gone });
  }
}
