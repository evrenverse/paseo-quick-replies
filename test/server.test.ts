import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import contribute from "../index.server.ts";
import { INSTRUCTION } from "../server/replies.ts";
import type { BoardEvent } from "../shared/contracts.ts";

type Handler = (first: unknown, context: unknown) => unknown;

const replied = { entries: [{ turnId: "t1", item: { type: "assistant_message", text: 'Ok?\n<!-- replies: ["yes"] -->' } }] };
const agent = { id: "a1", workspaceId: "w1", background: false };
const completed = { agent, turnId: "t1", outcome: { kind: "completed" } };
const entry = (replies: string[], gone = false): BoardEvent => ({ agentId: "a1", workspaceId: "w1", replies, gone });
const openRequest = (over: object = {}) => ({
  agentId: "a1",
  workspaceId: "w1",
  provider: "claude",
  purpose: "interactive",
  background: false,
  ...over,
});
// The subscription handler starts its work and returns; this lets that work run.
const settle = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve!: (value: any) => void;
  const promise = new Promise<any>((done) => (resolve = done));
  return { promise, resolve };
}

function setup(t: TestContext) {
  const log = t.mock.method(console, "log", () => {});
  const error = t.mock.method(console, "error", () => {});
  const hooks = new Map<string, Handler>();
  const handlers = new Map<string, Handler>();
  contribute({
    addHook: (name: string, handler: Handler) => hooks.set(name, handler),
    handle: (contract: { name: string }, handler: Handler) => handlers.set(contract.name, handler),
  } as unknown as PluginServerContext);

  const refetch = t.mock.fn(async (_options: unknown): Promise<unknown> => replied);
  const send = t.mock.fn(async (_text: string, _options: unknown) => {});
  const ref = t.mock.fn((_agentId: string) => ({ timeline: { refetch }, send }));
  const list = t.mock.fn(async (): Promise<{ entries: unknown[] }> => ({ entries: [] }));
  const paseo = { agents: { ref, list } };

  const hook = (name: string, payload: unknown) => hooks.get(name)!(payload, { paseo });
  const open = (over?: object) => hook("agent.open.before", { request: openRequest(over) });
  async function subscribe(push?: (event: BoardEvent) => Promise<void>) {
    const events: BoardEvent[] = [];
    const controller = new AbortController();
    const returned = handlers.get("quick-replies.suggestions")!(
      {},
      {
        paseo,
        signal: controller.signal,
        push: push ?? (async (event: BoardEvent) => void events.push(event)),
      },
    );
    await settle();
    return { events, controller, returned };
  }
  return { hooks, handlers, hook, open, subscribe, paseo, refetch, send, ref, list, log, error };
}

test("open.before leaves background agents and history opens alone", async (t) => {
  const { open, subscribe } = setup(t);
  assert.equal(await open({ background: true }), undefined);
  assert.equal(await open({ purpose: "history" }), undefined);
  assert.deepEqual((await subscribe()).events, []);
});

test("open.before appends the instruction and changes nothing else", async (t) => {
  const { open } = setup(t);
  assert.deepEqual(await open({ appendSystemPrompt: ["x"] }), openRequest({ appendSystemPrompt: ["x", INSTRUCTION] }));
  assert.deepEqual(await open(), openRequest({ appendSystemPrompt: [INSTRUCTION] }));
});

test("open.before leaves agents without a workspace alone, since they can show no pill", async (t) => {
  const { open, subscribe, error } = setup(t);
  assert.equal(await open({ workspaceId: null }), undefined);
  assert.equal(await open({ workspaceId: undefined }), undefined);
  assert.deepEqual((await subscribe()).events, []);
  assert.equal(error.mock.callCount(), 0);
});

test("a turn of an agent without a workspace lists nothing", async (t) => {
  const { hook, subscribe, error } = setup(t);
  const { events } = await subscribe();
  assert.equal(await hook("agent.turn.after", { ...completed, agent: { ...agent, workspaceId: null } }), undefined);
  await settle();
  assert.deepEqual(events, []);
  assert.deepEqual((await subscribe()).events, []);
  assert.equal(error.mock.callCount(), 0);
});

test("a subscriber receives agents opened before", async (t) => {
  const { open, subscribe } = setup(t);
  await open();
  assert.deepEqual((await subscribe()).events, [entry([])]);
});

test("a completed turn publishes its replies", async (t) => {
  const { hook, subscribe, refetch, ref, log, error } = setup(t);
  const { events } = await subscribe();
  await hook("agent.turn.after", completed);
  await settle();
  assert.deepEqual(events, [entry(["yes"])]);
  assert.deepEqual(ref.mock.calls[0]!.arguments, ["a1"]);
  assert.deepEqual(refetch.mock.calls[0]!.arguments, [{ direction: "tail", limit: 1, wholeTurns: true }]);
  assert.equal(log.mock.callCount(), 0, "no log line per turn");
  assert.equal(error.mock.callCount(), 0);
});

test("a failing timeline read is logged, not thrown", async (t) => {
  const { open, hook, subscribe, refetch, error } = setup(t);
  await open();
  const { events } = await subscribe();
  refetch.mock.mockImplementation(async () => {
    throw new Error("offline");
  });
  assert.equal(await hook("agent.turn.after", completed), undefined);
  await settle();
  assert.deepEqual(events, [entry([])]);
  assert.equal(error.mock.callCount(), 1);
});

test("a turn without an id or without completion reads nothing and clears", async (t) => {
  const { hook, subscribe, refetch } = setup(t);
  const { events } = await subscribe();
  for (const over of [{ turnId: null }, { outcome: { kind: "canceled", reason: "stop" } }]) {
    await hook("agent.turn.after", completed);
    await hook("agent.turn.after", { ...completed, ...over });
  }
  await settle();
  assert.equal(refetch.mock.callCount(), 2);
  assert.deepEqual(events, [entry(["yes"]), entry([]), entry(["yes"]), entry([])]);
});

test("a background agent's turn is ignored", async (t) => {
  const { hook, subscribe, refetch } = setup(t);
  const { events } = await subscribe();
  await hook("agent.turn.after", { ...completed, agent: { ...agent, background: true } });
  await settle();
  assert.equal(refetch.mock.callCount(), 0);
  assert.deepEqual(events, []);
});

test("a starting turn clears the replies", async (t) => {
  const { hook, subscribe } = setup(t);
  const { events } = await subscribe();
  await hook("agent.turn.after", completed);
  await hook("agent.turn.before", { agent, turnId: "t2" });
  await settle();
  assert.deepEqual(events, [entry(["yes"]), entry([])]);
});

test("a turn that starts during the timeline read gets none of the old replies", async (t) => {
  const { open, hook, subscribe, refetch } = setup(t);
  await open();
  const { events } = await subscribe();
  const read = deferred();
  refetch.mock.mockImplementation(() => read.promise);
  const after = hook("agent.turn.after", completed);
  await hook("agent.turn.before", { agent, turnId: "t2" });
  read.resolve(replied);
  await after;
  await settle();
  assert.deepEqual(events, [entry([])]);
});

test("agent.archive.after reports the agent as gone", async (t) => {
  const { open, hook, subscribe } = setup(t);
  await open();
  const { events } = await subscribe();
  await hook("agent.archive.after", { agent });
  await settle();
  assert.deepEqual(events, [entry([]), entry([], true)]);
});

test("close.after keeps the agent and its replies", async (t) => {
  const { hooks, hook, subscribe } = setup(t);
  await hook("agent.turn.after", completed);
  // The daemon closes idle runtimes on its own, so no hook may react to it.
  assert.equal(hooks.has("agent.close.after"), false);
  assert.deepEqual((await subscribe()).events, [entry(["yes"])]);
});

test("an archive during the timeline read brings no replies back", async (t) => {
  const { open, hook, subscribe, refetch } = setup(t);
  await open();
  const { events } = await subscribe();
  const read = deferred();
  refetch.mock.mockImplementation(() => read.promise);
  const after = hook("agent.turn.after", completed);
  await hook("agent.archive.after", { agent });
  read.resolve(replied);
  await after;
  await settle();
  assert.deepEqual(events, [entry([]), entry([], true)]);
});

test("the snapshot holds only listed agents that can show pills", async (t) => {
  const { subscribe, list } = setup(t);
  list.mock.mockImplementation(async () => ({
    entries: [
      { agent: { id: "a1", workspaceId: "w1", status: "idle" } },
      { agent: { id: "a2", workspaceId: "w1", status: "idle", background: true } },
      { agent: { id: "a3", workspaceId: "w1", status: "idle", archivedAt: "2026-11-27T00:00:00Z" } },
      { agent: { id: "a4", workspaceId: "w1", status: "closed" } },
      { agent: { id: "a5", status: "idle" } },
    ],
  }));
  assert.deepEqual((await subscribe()).events, [entry([]), { ...entry([]), agentId: "a4" }]);
});

test("a failing agent list is logged and the known agents still arrive", async (t) => {
  const { open, subscribe, list, error } = setup(t);
  await open();
  list.mock.mockImplementation(async () => {
    throw new Error("offline");
  });
  assert.deepEqual((await subscribe()).events, [entry([])]);
  assert.equal(error.mock.callCount(), 1);
});

test("agent.archive.after during the agent list keeps the agent out of the snapshot", async (t) => {
  const { hook, subscribe, list } = setup(t);
  // a2 was archived and brought back before the list was requested, so the list result still counts for it.
  await hook("agent.archive.after", { agent: { ...agent, id: "a2" } });
  const listed = deferred();
  list.mock.mockImplementation(() => listed.promise);
  const { events } = await subscribe();
  await hook("agent.archive.after", { agent });
  listed.resolve({
    entries: [
      { agent: { id: "a1", workspaceId: "w1", status: "idle" } },
      { agent: { id: "a2", workspaceId: "w1", status: "idle" } },
    ],
  });
  await settle();
  assert.deepEqual(events, [{ ...entry([]), agentId: "a2" }]);
});

test("a turn that starts during the agent list keeps the agent in the snapshot", async (t) => {
  const { hook, subscribe, list } = setup(t);
  const listed = deferred();
  list.mock.mockImplementation(() => listed.promise);
  const { events } = await subscribe();
  await hook("agent.turn.before", { agent, turnId: "t1" });
  listed.resolve({ entries: [{ agent: { id: "a1", workspaceId: "w1", status: "running" } }] });
  await settle();
  assert.deepEqual(events, [entry([])]);
});

test("a subscription stays open until its signal aborts", async (t) => {
  const { open, hook, subscribe } = setup(t);
  await open();
  const { events, controller, returned } = await subscribe();
  // A returned promise would close the subscription when it settles.
  assert.equal(returned, undefined);
  controller.abort();
  await hook("agent.archive.after", { agent });
  await settle();
  assert.deepEqual(events, [entry([])]);
});

test("a subscription released during the agent list gets nothing", async (t) => {
  const { open, hook, handlers, paseo } = setup(t);
  await open();
  const push = t.mock.fn(async () => {});
  const controller = new AbortController();
  handlers.get("quick-replies.suggestions")!({}, { paseo, push, signal: controller.signal });
  controller.abort();
  await settle();
  await hook("agent.archive.after", { agent });
  await settle();
  assert.equal(push.mock.callCount(), 0);
});

test("a failing push is logged and reaches no hook", async (t) => {
  const { hook, subscribe, log, error } = setup(t);
  await subscribe(async () => {
    throw new Error("gone");
  });
  await hook("agent.turn.after", completed);
  await settle();
  assert.equal(log.mock.callCount(), 0);
  assert.equal(error.mock.callCount(), 1);
});

test("a hook logs its own failure and returns nothing", async (t) => {
  const { hook, error } = setup(t);
  const names = ["agent.open.before", "agent.turn.before", "agent.turn.after", "agent.archive.after"];
  for (const name of names) {
    assert.equal(await hook(name, {}), undefined);
    assert.equal(await hook(name, undefined), undefined);
  }
  assert.equal(error.mock.callCount(), names.length * 2);
});

test("the send RPC steers the agent", async (t) => {
  const { handlers, paseo, send, ref } = setup(t);
  const result = await handlers.get("quick-replies.send")!({ agentId: "a1", text: "how is it going?" }, { paseo });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(ref.mock.calls[0]!.arguments, ["a1"]);
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(send.mock.calls[0]!.arguments, ["how is it going?", { activeTurnBehavior: "steer" }]);
});
