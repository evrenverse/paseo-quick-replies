import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

const boardEvent = z.object({
  agentId: z.string(),
  workspaceId: z.string(),
  replies: z.array(z.string()),
  gone: z.boolean(),
});

export type BoardEvent = z.infer<typeof boardEvent>;

export const suggestionsSub = defineSubscription({
  name: "quick-replies.suggestions",
  input: z.object({}),
  event: boardEvent,
});

export const sendRpc = defineRpc({
  name: "quick-replies.send",
  input: z.object({ agentId: z.string(), text: z.string().min(1) }),
  output: z.object({ ok: z.literal(true) }),
});
