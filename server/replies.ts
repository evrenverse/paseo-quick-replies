export type TimelineEntry = { turnId?: string; item: { type: string; text?: string } };

// Common requests at the end of a turn.
// The agent gets intents, not wording: it offers one only where it fits and words it itself.
export const INTENTS = [
  "agree or tell you to go ahead",
  "tell you to continue",
  "ask how it is going",
  "ask what is still open or left to do",
  "ask whether everything is done and the session can be closed",
  "ask for an overview after being away for a while",
  "ask which decisions or input you need from them",
  "say they did not understand and ask for a simpler explanation",
  "ask whether everything discussed made it into the spec or plan",
  "ask you to write the plan",
  "ask you to commit and push",
  "ask you to merge and clean up",
];

export const INSTRUCTION =
  "End every message that ends your turn with exactly one last line in this form: " +
  '<!-- replies: ["...", "..."] --> holding a JSON array of 2 to 4 replies the user is most likely to send next, ' +
  "the most likely first, in the user's language and voice: short and informal, at most about 25 characters each, " +
  "as the user would type them. Derive them from your message and the conversation. Each reply must give you " +
  "something to do or to answer; never offer one that only acknowledges, thanks, praises, signs off or declares the " +
  'work done (such as "ok", "thanks", "ok, thanks" or "fine, thanks, done"): sending it starts a turn that changes ' +
  "nothing. Offer agreement only when your message proposes something or asks for a decision. At the end of a turn " +
  "the user " +
  `often wants to ${INTENTS.join("; ")}. Offer such a reply only where it fits right now, and write it in your own ` +
  "words for this moment, adding a word or two of context where that helps (for example what to merge or which " +
  'point to explain). If your message gave a recommendation, the first reply accepts it (for example "as ' +
  'recommended" or the recommended options spelled out). If you asked several numbered questions, one reply answers ' +
  'all of them in one line (for example "1a 2a"). Write no such line when the message you answer came from another ' +
  'agent (Paseo marks it with kind="agent-message"). Never mention the line.';

export const MAX_REPLY = 40;

const BLOCK = /<!--\s*replies:\s*(\[(?:(?!<!--)[\s\S])*?\])\s*-->/g;

export function parseReplies(text: string): string[] {
  const json = [...text.matchAll(BLOCK)].at(-1)?.[1];
  if (!json) return [];
  let values: unknown[];
  try {
    // BLOCK only captures `[...]`, so whatever parses is an array.
    values = JSON.parse(json);
  } catch {
    return [];
  }
  const replies = values
    .filter((value) => typeof value === "string")
    .map((value) => value.trim())
    // A pill shows about 20 characters and a tap sends all of it, so a long reply could hide what it sends.
    .filter((reply) => reply.length > 0 && reply.length <= MAX_REPLY && !/[\r\n]/.test(reply));
  return [...new Set(replies)].slice(0, 4);
}

export function turnText(entries: readonly TimelineEntry[], turnId: string): string {
  return entries
    .filter((entry) => entry.turnId === turnId && entry.item.type === "assistant_message")
    .map((entry) => entry.item.text)
    .join("");
}
