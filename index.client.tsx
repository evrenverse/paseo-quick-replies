import type { PluginClientContext } from "@getpaseo/plugin/client";
import { createPillBoard } from "./client/pills.ts";
import { probe } from "./client/probe.tsx";
import { sendRpc, suggestionsSub } from "./shared/contracts.ts";

export default function contribute(client: PluginClientContext): () => void {
  const board = createPillBoard(client, (agentId, text) => client.rpc(sendRpc, { agentId, text }), probe);
  const subscription = client.subscribe(suggestionsSub, {}, board.apply);
  subscription.ready.catch((error) => console.error("quick replies subscription failed", error));
  return () => {
    subscription();
    board.dispose();
  };
}
