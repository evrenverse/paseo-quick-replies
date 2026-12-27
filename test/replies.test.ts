import { test } from "node:test";
import assert from "node:assert/strict";
import { INSTRUCTION, INTENTS, MAX_REPLY, parseReplies, turnText } from "../server/replies.ts";

test("no block gives no replies", () => assert.deepEqual(parseReplies("Shall I merge?"), []));
test("parses the block", () =>
  assert.deepEqual(parseReplies('Question?\n\n<!-- replies: ["1a 2a", "as recommended"] -->'), ["1a 2a", "as recommended"]));
test("last block wins", () =>
  assert.deepEqual(parseReplies('Format: `<!-- replies: ["x"] -->`\nOk?\n<!-- replies: ["yes"] -->'), ["yes"]));
test("an unclosed earlier block does not swallow the real one", () =>
  assert.deepEqual(parseReplies('Format `<!-- replies: [` and so on.\nOk?\n<!-- replies: ["yes"] -->'), ["yes"]));
test("whitespace and newlines inside the comment", () =>
  assert.deepEqual(parseReplies('<!--replies:[\n"a"\n]-->'), ["a"]));
test("malformed JSON gives no replies", () => assert.deepEqual(parseReplies('<!-- replies: ["a", -->'), []));
test("non-array gives no replies", () => assert.deepEqual(parseReplies('<!-- replies: {"a": 1} -->'), []));
test("keeps trimmed non-empty unique strings", () =>
  assert.deepEqual(parseReplies('<!-- replies: ["  yes ", "yes", "", 3, "no"] -->'), ["yes", "no"]));
test("at most four", () =>
  assert.deepEqual(parseReplies('<!-- replies: ["1","2","3","4","5","6"] -->'), ["1", "2", "3", "4"]));
test("drops replies longer than a pill can nearly show", () =>
  assert.deepEqual(parseReplies(`<!-- replies: ["${"x".repeat(MAX_REPLY + 1)}", "${"y".repeat(MAX_REPLY)}"] -->`), [
    "y".repeat(MAX_REPLY),
  ]));
test("drops replies with a line break", () =>
  assert.deepEqual(parseReplies('<!-- replies: ["yes\\nand push", "ok\\r", "fine"] -->'), ["ok", "fine"]));
test("turnText joins the turn's assistant messages in order", () =>
  assert.equal(turnText([
    { turnId: "t1", item: { type: "assistant_message", text: "a" } },
    { turnId: "t2", item: { type: "assistant_message", text: "x" } },
    { turnId: "t1", item: { type: "reasoning", text: "r" } },
    { turnId: "t1", item: { type: "assistant_message", text: "b" } },
  ], "t1"), "ab"));
test("a block split across entries still parses", () =>
  assert.deepEqual(parseReplies(turnText([
    { turnId: "t", item: { type: "assistant_message", text: 'Ok?\n<!-- replies: ["y' } },
    { turnId: "t", item: { type: "assistant_message", text: 'es"] -->' } },
  ], "t")), ["yes"]));

test("the instruction gives the user's usual messages as intents, worded the way the user words them", () => {
  for (const intent of INTENTS) assert.ok(INSTRUCTION.includes(intent), intent);
  assert.ok(INSTRUCTION.includes("only where it fits"), "offered only when it makes sense");
  assert.ok(INSTRUCTION.includes("in the exact words the user has used"), "the user's wording first");
  assert.ok(INSTRUCTION.includes("acknowledges, thanks, praises, signs off or declares the work done"), "no reply that gives the agent nothing to do");
  assert.ok(INSTRUCTION.includes("agreement only when your message proposes something"), "no bare ok after a status update");
  assert.ok(INSTRUCTION.includes("with no details added unless"), "a bare phrase stays bare");
  assert.ok(INSTRUCTION.includes("1 to 3 replies"), "one fitting reply is enough");
  assert.ok(INSTRUCTION.includes("at most about 25 characters"), "the app cuts longer pill labels");
  assert.ok(!INSTRUCTION.includes("does not wait"), "a line ends every turn for the user");
  // Paseo 0.18.2 and later mark agent messages with a trailing <paseo-message kind="agent-message" .../>.
  assert.ok(INSTRUCTION.includes('kind="agent-message"'), "names the mark every Paseo version uses");
  assert.ok(!INSTRUCTION.includes("<paseo-system"), "no wrapper only old Paseo versions use");
  assert.ok(INSTRUCTION.includes("while no person has written to you"), "no line where only agents read");
});

test("a reply with a comma parses unchanged", () =>
  assert.deepEqual(parseReplies('Done.\n<!-- replies: ["are we done, can the session close?"] -->'), [
    "are we done, can the session close?",
  ]));
