import { test } from "node:test";
import assert from "node:assert/strict";
import type { PluginButtonBehavior, PluginComposerPillContribution, PluginText } from "@getpaseo/plugin/client";
import { createPillBoard } from "../client/pills.ts";
import type { Fit } from "../client/pills.ts";

function setup(send: (agentId: string, text: string) => Promise<unknown> = async () => {}) {
  const live: PluginComposerPillContribution<PluginText>[] = [];
  const sent: [string, string][] = [];
  // The last pill's icon measures the row; the test plays the measurement.
  const reports: ((fit: Fit) => void)[] = [];
  const probed: string[] = [];
  let added = 0;
  const board = createPillBoard(
    {
      addComposerPill(pill) {
        live.push(pill);
        added += 1;
        return {
          remove() {
            const index = live.indexOf(pill);
            if (index !== -1) live.splice(index, 1);
          },
          update() {},
        };
      },
    },
    (agentId, text) => {
      sent.push([agentId, text]);
      return send(agentId, text);
    },
    (report, icon, label) => {
      reports.push(report);
      probed.push(label);
      return `probe-${icon}`;
    },
  );
  const labels = (agentId?: string) =>
    live.filter((pill) => !agentId || pill.agentId === agentId).map((pill) => pill.button.label);
  const find = (label: string) => {
    const pill = live.find((candidate) => candidate.button.label === label);
    assert.ok(pill, `no pill ${label}`);
    return pill;
  };
  const measure = (fit: Fit) => reports[reports.length - 1](fit);
  const menuTitles = () => menu(find("More").button.behavior).map((item) => item.title);
  return { board, live, sent, labels, find, reports, probed, measure, menuTitles, added: () => added };
}

const event = (replies: string[], agentId = "a1", gone = false) => ({ agentId, workspaceId: "w1", replies, gone });
const OVERFLOW = { overflow: true, width: 500 };

function press(behavior: PluginButtonBehavior<PluginText>): void {
  assert.ok(behavior.kind === "action");
  void behavior.onPress();
}

function menu(behavior: PluginButtonBehavior<PluginText>) {
  assert.ok(behavior.kind === "menu");
  return behavior.items.map((item) => {
    assert.ok(item.kind === "item");
    return item;
  });
}

test("the row holds only the agent's replies, and the last one measures the row", () => {
  const { board, live, labels, probed } = setup();
  board.apply(event(["1a 2a", "as recommended"]));
  assert.deepEqual(labels(), ["1a 2a", "as recommended"]);
  for (const pill of live) {
    assert.equal(pill.button.title, pill.button.label);
    assert.equal(pill.workspaceId, "w1");
    assert.equal(pill.agentId, "a1");
  }
  assert.deepEqual(live.map((pill) => pill.button.icon), ["Sparkles", "probe-Sparkles"]);
  assert.deepEqual(probed, ["as recommended"]);
});

test("without replies the row stays empty", () => {
  const { board, live, reports } = setup();
  board.apply(event([]));
  assert.deepEqual(live, []);
  assert.equal(reports.length, 0);
});

test("a new event replaces the agent's pills", () => {
  const { board, labels } = setup();
  board.apply(event(["1a 2a", "as recommended"]));
  board.apply(event(["ok"]));
  assert.deepEqual(labels(), ["ok"]);
});

test("pressing a reply sends it and empties the row at once", () => {
  // Never settles, so the pills must not wait for the send.
  const { board, sent, live, find } = setup(() => new Promise(() => {}));
  board.apply(event(["1a 2a", "as recommended"]));
  press(find("1a 2a").button.behavior);
  assert.deepEqual(sent, [["a1", "1a 2a"]]);
  assert.deepEqual(live, []);
});

test("gone removes only that agent's pills", () => {
  const { board, labels } = setup();
  board.apply(event(["yes"]));
  board.apply(event(["no"], "a2"));
  board.apply(event([], "a1", true));
  assert.deepEqual(labels("a1"), []);
  assert.deepEqual(labels("a2"), ["no"]);
});

test("replies that do not fit move into a More menu at the end, the last one first", () => {
  const { board, live, labels, measure, menuTitles, probed } = setup();
  board.apply(event(["1a 2a", "as recommended", "fine"]));
  measure(OVERFLOW);
  assert.deepEqual(labels(), ["1a 2a", "as recommended", "More"]);
  assert.deepEqual(menuTitles(), ["fine"]);
  assert.deepEqual(live.map((pill) => pill.button.icon), ["Sparkles", "Sparkles", "probe-MessageCircle"]);
  assert.equal(probed.at(-1), "More");
  measure(OVERFLOW);
  assert.deepEqual(labels(), ["1a 2a", "More"]);
  assert.deepEqual(menuTitles(), ["as recommended", "fine"]);
  measure(OVERFLOW);
  measure(OVERFLOW);
  assert.deepEqual(labels(), ["More"]);
  assert.deepEqual(menuTitles(), ["1a 2a", "as recommended", "fine"]);
});

test("a reply moved into the menu sends its text and empties the row", () => {
  const { board, sent, live, measure, find } = setup();
  board.apply(event(["yes", "no"]));
  measure(OVERFLOW);
  const [item] = menu(find("More").button.behavior);
  assert.equal(item.title, "no");
  press(item.behavior);
  assert.deepEqual(sent, [["a1", "no"]]);
  assert.deepEqual(live, []);
});

test("a menu left open sends nothing and brings no pill back after gone or dispose", () => {
  const { board, sent, live, find, measure } = setup();
  board.apply(event(["yes", "no"]));
  measure(OVERFLOW);
  const [item] = menu(find("More").button.behavior);
  board.apply(event([], "a1", true));
  press(item.behavior);
  assert.deepEqual(live, []);
  board.apply(event(["yes", "no"], "a2"));
  measure(OVERFLOW);
  const [other] = menu(find("More").button.behavior);
  board.dispose();
  press(other.behavior);
  assert.equal(sent.length, 0, "a send would unarchive the agent");
  assert.deepEqual(live, []);
});

test("ids are unique, name their agent and pass paseo's id rule", () => {
  const { board, live, find, measure } = setup();
  board.apply(event(["yes", "no", "fine"], "0b9c1f2e-1111-4222-8333-944445555666"));
  measure(OVERFLOW);
  board.apply(event(["yes"], "a2"));
  const ids = live.map((pill) => pill.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const pill of live) assert.ok(pill.id.includes(pill.agentId), pill.id);
  const items = menu(find("More").button.behavior).map((item) => item.id);
  assert.equal(new Set(items).size, items.length);
  // The app refuses any other button or menu item id.
  for (const id of [...ids, ...items]) assert.match(id, /^[a-z][a-z0-9-]*$/);
});

test("a failing send is logged, not thrown", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const failure = new Error("offline");
  const { board, find } = setup(() => Promise.reject(failure));
  board.apply(event(["yes"]));
  press(find("yes").button.behavior);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(log.mock.callCount(), 1);
  assert.equal(log.mock.calls[0].arguments.at(-1), failure);
});

test("a row that fits stays as it is; a wider row brings the replies back", () => {
  const { board, labels, measure, added } = setup();
  board.apply(event(["yes", "no"]));
  measure(OVERFLOW);
  const before = added();
  measure({ overflow: false, width: 500 });
  assert.equal(added(), before, "no re-render while it fits");
  assert.deepEqual(labels(), ["yes", "More"]);
  measure({ overflow: false, width: 800 });
  assert.deepEqual(labels(), ["yes", "no"]);
});

test("a measurement of a replaced row is ignored, and a new event starts with every reply", () => {
  const { board, labels, reports } = setup();
  board.apply(event(["yes", "no"]));
  const first = reports[reports.length - 1];
  first(OVERFLOW);
  first(OVERFLOW);
  assert.deepEqual(labels(), ["yes", "More"]);
  board.apply(event(["x"]));
  assert.deepEqual(labels(), ["x"]);
});

test("a measurement after gone brings no pill back", () => {
  const { board, live, reports } = setup();
  board.apply(event(["yes"]));
  const probe = reports[reports.length - 1];
  board.apply(event([], "a1", true));
  probe(OVERFLOW);
  probe({ overflow: false, width: 900 });
  assert.deepEqual(live, []);
});
