// Checks of the desktop side: saves, images and Claude Code's answers. Run with `npm test`.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { backend, parseReply } from "../electron/backend.js";

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "habit-rpg-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const opened = [];
  return { dir, opened, b: backend({ dir, downloads: dir, home: dir, openPath: async (p) => (opened.push(p), "") }) };
}

test("a save replaces the last one, which is kept as a backup", (t) => {
  const { dir, b } = setup(t);
  assert.equal(b.load_state(), null);
  b.save_state({ data: '{"n":"é 1"}' });
  b.save_state({ data: '{"n":2}' });
  assert.equal(b.load_state(), '{"n":2}');
  assert.equal(readFileSync(join(dir, "save.bak.json"), "utf8"), '{"n":"é 1"}');
});

test("images are stored by plain names only, and listed newest first", (t) => {
  const { dir, b } = setup(t);
  b.save_image({ name: "icon-1.png", data: "AAEC" });
  b.save_image({ name: "icon-2.png", data: "AAED" });
  utimesSync(join(dir, "ai/icon-1.png"), 1, 1);
  assert.deepEqual(b.list_images(), ["icon-2.png", "icon-1.png"]);
  assert.equal(b.load_image({ name: "icon-1.png" }), "AAEC");
  b.delete_image({ name: "icon-1.png" });
  b.delete_image({ name: "icon-1.png" });
  assert.equal(b.load_image({ name: "icon-1.png" }), null);
  for (const name of ["", ".", "..", "../save.json", "a/b.png", "C:\\x.png", undefined]) assert.throws(() => b.load_image({ name }), /bad image name/);
});

test("exports can't leave the Downloads folder", (t) => {
  const { dir, b } = setup(t);
  assert.equal(b.export_save({ data: "x", fileName: "a/b:c.json" }), join(dir, "abc.json"));
  assert.equal(b.export_save({ data: "x", fileName: "é" }), join(dir, "habit-rpg-export.json"));
});

test("only a script that exists is started", async (t) => {
  const { dir, opened, b } = setup(t);
  const script = join(dir, "start me.bat");
  await assert.rejects(b.start_comfy({ script }), /not found/);
  writeFileSync(script, "");
  await b.start_comfy({ script });
  await assert.rejects(b.start_comfy({ script: join(dir, "save.exe") }), /not found/);
  assert.deepEqual(opened, [script]);
});

test("Claude Code's answer or its error is read", () => {
  assert.equal(parseReply('{"subtype":"success","result":"hi"}\n', ""), "hi");
  assert.throws(() => parseReply('{"subtype":"success","is_error":true,"result":"Log in"}', ""), /Log in/);
  assert.throws(() => parseReply("", "boom"), /boom/);
  assert.throws(() => parseReply("odd", ""), /no answer: odd/);
});

test("shared settings win, and only changes are written back", (t) => {
  const { dir } = setup(t);
  const shared = join(dir, "shared.json");
  const b = backend({ dir, shared, installed: { version: "1.2.3", path: "/app" }, downloads: dir, home: dir });
  const own = { claude: { via: "code", key: "own" }, apps: { "habit-rpg": { comfyUrl: "c" } } };
  const read = () => JSON.parse(readFileSync(shared, "utf8"));

  assert.equal(b.open_shared({ own }), null);
  b.save_shared({ changes: own });
  assert.throws(read, /ENOENT/); // no launcher, no file

  writeFileSync(shared, '{"claude":{"key":"new","path":"/claude"},"apps":{"obsidian-clone":{"claudeModel":"opus"}}}');
  const all = b.open_shared({ own });
  assert.deepEqual(all.claude, { via: "code", key: "new", path: "/claude" });
  assert.deepEqual(all.apps["habit-rpg"], { comfyUrl: "c", installed: { version: "1.2.3", path: "/app" } });
  assert.deepEqual(read(), all);

  b.save_shared({ changes: { claude: { via: "api", key: undefined }, apps: { "habit-rpg": {} } } });
  assert.deepEqual(read(), { ...all, claude: { ...all.claude, via: "api" } });
});
