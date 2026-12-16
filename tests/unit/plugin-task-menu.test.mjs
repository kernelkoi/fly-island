import assert from "node:assert/strict";
import test from "node:test";
import { pluginMoveTargets, taskMenuActions } from "../../src/features/plugins/pluginTaskMenuActions.ts";

const controls = { deleteTask: true, schedule: true, moveTask: true, focus: true };
const row = (id, status = "running", prefixes) => ({
  id, title: id, status, updatedAt: 1, listId: id.split(":")[0], action: null,
  actionPrefixes: prefixes ?? [`due.${id.replace(":", ".")}.`, `delete.${id.replace(":", ".")}.`, `move.${id.replace(":", ".")}.`],
});
const targets = [{ id: "inbox", name: "Inbox" }, { id: "p2", name: "Study" }];

test("an open row with its namespaces gets every menu item", () => {
  const actions = taskMenuActions(row("p1:t1"), controls, targets);
  assert.equal(actions.schedule, true);
  assert.equal(actions.move, true);
  assert.equal(actions.remove, true);
  assert.equal(actions.movePrefix, "move.p1.t1.");
});

test("a completed row keeps only deletion", () => {
  const actions = taskMenuActions(row("p1:t1", "completed"), controls, targets);
  assert.deepEqual([actions.schedule, actions.move, actions.remove], [false, false, true]);
});

test("row controls and undeclared namespaces hide their items", () => {
  const plain = row("p1:t1", "running", []);
  assert.deepEqual(taskMenuActions(plain, controls, targets), { schedule: false, move: false, remove: false, movePrefix: null });
  assert.equal(taskMenuActions(row("p1:t1"), { ...controls, schedule: false }, targets).schedule, false);
  assert.equal(taskMenuActions(row("p1:t1"), { ...controls, deleteTask: false }, targets).remove, false);
});

test("move needs a declared namespace, the control, and another destination", () => {
  const onlyOwnList = [{ id: "p1", name: "Work" }];
  assert.equal(taskMenuActions(row("p1:t1"), controls, onlyOwnList).move, false);
  assert.equal(taskMenuActions(row("p1:t1"), { ...controls, moveTask: false }, targets).move, false);
  assert.equal(taskMenuActions(row("p1:t1", "running", ["due.p1.t1."]), controls, targets).move, false);
});

test("destinations put the inbox first, then the other named lists by name", () => {
  const lists = [
    { key: "id:p3", id: "p3", name: "Zeta", count: 0 },
    { key: "id:inbox", id: "inbox", name: "Inbox", count: 2 },
    { key: "id:p2", id: "p2", name: "Alpha", count: 1 },
    { key: "name:loose", id: null, name: "Loose", count: 1 },
  ];
  assert.deepEqual(pluginMoveTargets(lists, "Inbox"), [
    { id: "inbox", name: "Inbox" },
    { id: "p2", name: "Alpha" },
    { id: "p3", name: "Zeta" },
  ]);
});
