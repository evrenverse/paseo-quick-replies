import { test } from "node:test";
import assert from "node:assert/strict";
import { AgentBoard } from "../server/board.ts";
import type { BoardEvent } from "../shared/contracts.ts";

function setup() {
  const board = new AgentBoard();
  const events: BoardEvent[] = [];
  const off = board.onChange((event) => events.push(event));
  return { board, events, off };
}

const entry = (replies: string[], gone = false): BoardEvent => ({ agentId: "a", workspaceId: "w", replies, gone });

test("open adds an unknown agent once", () => {
  const { board, events } = setup();
  board.open("a", "w");
  board.open("a", "w");
  assert.deepEqual(events, [entry([])]);
});

test("setReplies adds an unknown agent", () => {
  const { board, events } = setup();
  board.setReplies("a", "w", ["yes"]);
  assert.deepEqual(events, [entry(["yes"])]);
  assert.deepEqual(board.snapshot(), [entry(["yes"])]);
});

test("open keeps existing replies", () => {
  const { board } = setup();
  board.setReplies("a", "w", ["yes"]);
  board.open("a", "w");
  assert.deepEqual(board.snapshot(), [entry(["yes"])]);
});

test("clear emits only when there were replies", () => {
  const { board, events } = setup();
  board.setReplies("a", "w", ["yes"]);
  board.clear("a");
  board.clear("a");
  board.clear("unknown");
  assert.deepEqual(events, [entry(["yes"]), entry([])]);
  assert.deepEqual(board.snapshot(), [entry([])]);
});

test("remove reports a known agent as gone and forgets it", () => {
  const { board, events } = setup();
  board.open("a", "w");
  board.remove("a");
  board.remove("unknown");
  assert.deepEqual(events, [entry([]), entry([], true)]);
  assert.deepEqual(board.snapshot(), []);
});

test("unsubscribing stops further events", () => {
  const { board, events, off } = setup();
  off();
  board.open("a", "w");
  assert.deepEqual(events, []);
});
