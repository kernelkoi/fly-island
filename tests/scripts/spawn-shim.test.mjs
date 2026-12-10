import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { windowsShim } from "../../scripts/spawn-shim.mjs";

test("the shim line is quoted so cmd.exe keeps a path with spaces whole", () => {
  const call = windowsShim("C:\\Program Files\\nodejs\\pnpm.cmd", ["run", "build"], "cmd.exe");
  assert.equal(call.command, "cmd.exe");
  assert.deepEqual(call.args, ["/d", "/s", "/c", '""C:\\Program Files\\nodejs\\pnpm.cmd" run build"']);
  assert.equal(call.windowsVerbatimArguments, true);
  // An argument with whitespace is quoted too, so the shim still receives it as one value.
  assert.equal(windowsShim("pnpm.cmd", ["run", "a b"], "cmd.exe").args[3], '"pnpm.cmd run "a b""');
});

test("a shim under a path with spaces runs with its argument", {
  skip: process.platform !== "win32" ? "cmd.exe shims only exist on Windows" : false,
}, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "fly island shim "));
  try {
    const shim = path.join(dir, "hi.cmd");
    writeFileSync(shim, '@echo off\r\n> "%~dp0got.txt" echo %~1\r\n');
    const call = windowsShim(shim, ["hello world"], process.env.ComSpec ?? "cmd.exe");
    const result = spawnSync(call.command, call.args, {
      encoding: "utf8",
      windowsVerbatimArguments: call.windowsVerbatimArguments,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(path.join(dir, "got.txt"), "utf8").trim(), "hello world");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
