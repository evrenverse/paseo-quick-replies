import { test } from "node:test";
import assert from "node:assert/strict";
import { createPillBoard } from "../client/pills.ts";
import type { Fit } from "../client/pills.ts";

function setup(send: (agentId: string, text: string) => Promise<unknown> = async () => {}) {
  const sent: [string, string][] = [];
  const board = createPillBoard((agentId, text) => {
    sent.push([agentId, text]);
    return send(agentId, text);
  });
  let changes = 0;
  board.subscribe(() => (changes += 1));
  const row = (agentId = "a1") => {
    const pills = board.pills(agentId);
    return pills && { shown: pills.shown, hidden: pills.hidden };
  };
  // The rendered row plays the measurement.
  const measure = (fit: Fit) => board.pills("a1")?.measure(fit);
  const send1 = (text: string) => board.pills("a1")?.send(text);
  return { board, sent, row, measure, send: send1, changes: () => changes };
}

const event = (replies: string[], agentId = "a1", gone = false) => ({ agentId, workspaceId: "w1", replies, gone });
const OVERFLOW = { overflow: true, width: 500 };

test("the row holds the agent's replies, and listeners hear of it", () => {
  const { board, row, changes } = setup();
  board.apply(event(["1a 2a", "as recommended"]));
  assert.deepEqual(row(), { shown: ["1a 2a", "as recommended"], hidden: [] });
  assert.equal(changes(), 1);
});

test("without replies the row is empty", () => {
  const { board, row } = setup();
  board.apply(event([]));
  assert.deepEqual(row(), { shown: [], hidden: [] });
});

test("a new event replaces the agent's row", () => {
  const { board, row } = setup();
  board.apply(event(["1a 2a", "as recommended"]));
  board.apply(event(["ok"]));
  assert.deepEqual(row(), { shown: ["ok"], hidden: [] });
});

test("pressing a reply sends it and empties the row at once", () => {
  // Never settles, so the row must not wait for the send.
  const { board, sent, row, send } = setup(() => new Promise(() => {}));
  board.apply(event(["1a 2a", "as recommended"]));
  send("1a 2a");
  assert.deepEqual(sent, [["a1", "1a 2a"]]);
  assert.deepEqual(row(), { shown: [], hidden: [] });
});

test("gone removes only that agent's row", () => {
  const { board, row } = setup();
  board.apply(event(["yes"]));
  board.apply(event(["no"], "a2"));
  board.apply(event([], "a1", true));
  assert.equal(row("a1"), undefined);
  assert.deepEqual(row("a2"), { shown: ["no"], hidden: [] });
});

test("replies that do not fit move behind More, the last one first", () => {
  const { board, row, measure } = setup();
  board.apply(event(["1a 2a", "as recommended", "fine"]));
  measure(OVERFLOW);
  assert.deepEqual(row(), { shown: ["1a 2a", "as recommended"], hidden: ["fine"] });
  measure(OVERFLOW);
  assert.deepEqual(row(), { shown: ["1a 2a"], hidden: ["as recommended", "fine"] });
  measure(OVERFLOW);
  measure(OVERFLOW);
  assert.deepEqual(row(), { shown: [], hidden: ["1a 2a", "as recommended", "fine"] });
});

test("a reply behind More sends its text and empties the row", () => {
  const { board, sent, row, measure, send } = setup();
  board.apply(event(["yes", "no"]));
  measure(OVERFLOW);
  assert.deepEqual(row()?.hidden, ["no"]);
  send("no");
  assert.deepEqual(sent, [["a1", "no"]]);
  assert.deepEqual(row(), { shown: [], hidden: [] });
});

test("a popover left open sends nothing and brings no row back after gone or dispose", () => {
  const { board, sent } = setup();
  board.apply(event(["yes", "no"]));
  const open = board.pills("a1");
  board.apply(event([], "a1", true));
  open?.send("no");
  board.apply(event(["yes", "no"], "a2"));
  const other = board.pills("a2");
  board.dispose();
  other?.send("no");
  assert.equal(sent.length, 0, "a send would unarchive the agent");
  assert.equal(board.pills("a1"), undefined);
  assert.equal(board.pills("a2"), undefined);
});

test("a failing send is logged, not thrown", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const failure = new Error("offline");
  const { board, send } = setup(() => Promise.reject(failure));
  board.apply(event(["yes"]));
  send("yes");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(log.mock.callCount(), 1);
  assert.equal(log.mock.calls[0].arguments.at(-1), failure);
});

test("a row that fits stays the same object; a wider row brings the replies back", () => {
  const { board, row, measure, changes } = setup();
  board.apply(event(["yes", "no"]));
  measure(OVERFLOW);
  const before = board.pills("a1");
  const heard = changes();
  measure({ overflow: false, width: 500 });
  // React re-renders forever on a new snapshot object for the same row.
  assert.equal(board.pills("a1"), before);
  assert.equal(changes(), heard);
  measure({ overflow: false, width: 800 });
  assert.deepEqual(row(), { shown: ["yes", "no"], hidden: [] });
});

test("a measurement of an older row is ignored, and a new event starts with every reply", () => {
  const { board, row } = setup();
  board.apply(event(["yes", "no"]));
  const first = board.pills("a1");
  first?.measure(OVERFLOW);
  first?.measure(OVERFLOW);
  assert.deepEqual(row(), { shown: ["yes"], hidden: ["no"] });
  board.apply(event(["x"]));
  assert.deepEqual(row(), { shown: ["x"], hidden: [] });
});

test("a measurement after gone brings no row back", () => {
  const { board } = setup();
  board.apply(event(["yes"]));
  const old = board.pills("a1");
  board.apply(event([], "a1", true));
  old?.measure(OVERFLOW);
  old?.measure({ overflow: false, width: 900 });
  assert.equal(board.pills("a1"), undefined);
});

test("an unsubscribed listener hears nothing more", () => {
  const { board } = setup();
  let heard = 0;
  const unsubscribe = board.subscribe(() => (heard += 1));
  board.apply(event(["yes"]));
  unsubscribe();
  board.apply(event(["no"]));
  assert.equal(heard, 1);
});
