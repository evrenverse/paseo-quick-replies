import type { PluginClientContext } from "@getpaseo/plugin/client";
import { createPillBoard } from "./client/pills.ts";
import { createRow } from "./client/row.tsx";
import { sendRpc, suggestionsSub } from "./shared/contracts.ts";

export default function contribute(client: PluginClientContext): () => void {
  const board = createPillBoard((agentId, text) => client.rpc(sendRpc, { agentId, text }));
  const removeRow = client.addComposerPillItem({ id: "replies", title: "Quick replies", Component: createRow(board) });
  const subscription = client.subscribe(suggestionsSub, {}, board.apply);
  subscription.ready.catch((error) => console.error("quick replies subscription failed", error));
  return () => {
    subscription();
    removeRow();
    board.dispose();
  };
}
