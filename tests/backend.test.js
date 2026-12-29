// Checks of the desktop side: saves, images and Claude Code's answers. Run with `npm test`.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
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

/** A stand-in for the sync service, with the documents it holds. */
async function fakeService(t) {
  const docs = new Map();
  let versions = 0;
  const server = createServer(async (req, res) => {
    const chunks = await req.toArray();
    const body = Buffer.concat(chunks);
    const answer = (status, content = "", headers = {}) => res.writeHead(status, headers).end(content);
    if (req.headers.authorization !== "Bearer good") return answer(401);
    if (req.url === "/v1/devices/me") return answer(204);
    const id = req.url.split("/")[4];
    const doc = docs.get(id);
    if (!id) return answer(200, JSON.stringify({ docs: Object.fromEntries([...docs].map(([k, d]) => [k, d.version])) }));
    if (req.method === "GET") return doc ? answer(200, doc.body, { etag: `"${doc.version}"` }) : answer(404);
    if (req.headers["if-none-match"] === "*" ? doc : req.headers["if-match"] !== `"${doc?.version}"`) return answer(412);
    docs.set(id, { body, version: `v${++versions}` });
    answer(200, JSON.stringify({ version: `v${versions}` }));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return { docs, address: `http://127.0.0.1:${server.address().port}` };
}

test("the save is replaced on the service only by one that knows the last version", async (t) => {
  const { address } = await fakeService(t);
  const { dir, b } = setup(t);
  assert.equal(b.sync_connection().connected, false);
  await assert.rejects(b.sync_connect({ address, key: "bad", device: "PC" }), /refused/);
  await assert.rejects(b.sync_connect({ address: "http://example.com", key: "good", device: "PC" }), /https/);
  assert.ok(!existsSync(join(dir, "sync.json")));
  await b.sync_connect({ address: `${address}/`, key: " good ", device: "PC" });
  assert.deepEqual(b.sync_connection(), { address, device: "PC", connected: true });
  assert.equal(await b.sync_load(), null);
  const v = await b.sync_store({ body: "é", base: null });
  assert.equal(await b.sync_store({ body: "x", base: null }), null);
  assert.equal(await b.sync_store({ body: "x", base: "other" }), null);
  assert.deepEqual(await b.sync_load(), { version: v, body: "é" });
  assert.deepEqual(await b.sync_list(), { save: v });
});

test("pictures reach the other computer, and so does deleting one", async (t) => {
  const { address, docs } = await fakeService(t);
  const [one, two] = [setup(t).b, setup(t).b];
  for (const b of [one, two]) await b.sync_connect({ address, key: "good", device: "PC" });
  const sync = async (b) => b.sync_pictures({ docs: await b.sync_list() });
  const old = "icon-1700000000000-aaaaa.png";
  const recent = "icon-1800000000000-bbbbb.png";
  one.save_image({ name: old, data: "AAEC" });
  one.save_image({ name: recent, data: "AAED" });
  assert.equal(await sync(one), false);
  assert.equal(await sync(two), true);
  assert.equal(await sync(two), false);
  assert.deepEqual(two.list_images(), [recent, old]);
  assert.equal(two.load_image({ name: old }), "AAEC");

  two.delete_image({ name: old });
  await sync(two);
  assert.equal(docs.get("pic-icon-1700000000000-aaaaa").body.length, 0);
  assert.deepEqual(two.list_images(), [recent], "it doesn't come back");
  assert.equal(await sync(one), true);
  assert.deepEqual(one.list_images(), [recent]);
  assert.equal(await sync(one), false);
});

test("the sync connection is shared through app-launcher", async (t) => {
  const { address } = await fakeService(t);
  const { dir } = setup(t);
  const shared = join(dir, "shared.json");
  const make = () => backend({ dir, shared, downloads: dir, home: dir });
  const read = () => JSON.parse(readFileSync(shared, "utf8"));
  await make().sync_connect({ address, key: "good", device: "PC" });
  writeFileSync(shared, "{}");
  make().open_shared({ own: {} });
  assert.deepEqual(read().sync, { address, key: "good", device: "PC" }, "this app's own is added");
  writeFileSync(shared, JSON.stringify({ sync: { address: "", key: "" } }));
  assert.equal(make().sync_connection().connected, false, "cleared in the launcher");
});
