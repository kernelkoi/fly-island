import assert from "node:assert/strict";
import test from "node:test";
import { detailBody, isChecklistDetail, parseTaskDetail } from "../../src/features/plugins/pluginDetailPayload.ts";

test("a payload that is not a detail answer is rejected, but an emptied task still parses", () => {
  assert.equal(parseTaskDetail(null), null);
  assert.equal(parseTaskDetail("nope"), null);
  assert.equal(parseTaskDetail(true), null);
  assert.equal(parseTaskDetail({}), null);
  // A task whose body was cleared — and whose title lived in that body — still opens: empty
  // everywhere reads as an empty popup, never as a broken one.
  const emptied = parseTaskDetail({ title: "", kind: "TEXT", content: "", desc: "", items: [] });
  assert.deepEqual(emptied, { title: "", kind: "TEXT", content: "", desc: "", items: [] });
  assert.equal(detailBody(emptied), "");
});

test("text fields default to empty strings and statuses collapse to checked or not", () => {
  const detail = parseTaskDetail({
    title: "正文任务",
    kind: "TEXT",
    content: "第一段\n第二段",
    items: [{ title: "买牛奶", status: 0 }, { title: "取快递", status: 1 }, { title: " ", status: 0 }, "junk", null],
  });
  assert.deepEqual(detail, {
    title: "正文任务",
    kind: "TEXT",
    content: "第一段\n第二段",
    desc: "",
    items: [{ id: "", title: "买牛奶", status: 0 }, { id: "", title: "取快递", status: 1 }],
  });
  assert.equal(isChecklistDetail(detail), false);
  assert.equal(detailBody(detail), "第一段\n第二段");
});

test("a checklist task reads its body from desc and lists its steps", () => {
  const detail = parseTaskDetail({
    title: "清单任务",
    kind: "CHECKLIST",
    content: "不被清单展示",
    desc: "清单描述",
    items: [{ id: "i1", title: "买牛奶", status: 0 }],
  });
  assert.equal(isChecklistDetail(detail), true);
  assert.equal(detailBody(detail), "清单描述");
  assert.deepEqual(detail.items, [{ id: "i1", title: "买牛奶", status: 0 }]);
  // A missing kind reads as a plain task: the body is `content`.
  const untyped = parseTaskDetail({ title: "无类型", content: "正文" });
  assert.equal(detailBody(untyped), "正文");
});
