// The sync service (obsidian-clone's sync-server) as this app uses it: the save is one document, and
// each picture is another. An empty picture is one that was deleted.
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { readShared, saveShared } from "./shared.js";

const DOCS = "/v1/habit-rpg/docs";
const PICTURE = /^([\w-]{1,60})\.png$/;
const PICTURE_ID = /^pic-([\w-]{1,60})$/;
const NOT_THE_SERVICE = "That address doesn't answer like the sync service. Check it in Settings → Sync.";

function readJson(file, or) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return or;
  }
}

function replaceFile(file, data, options) {
  writeFileSync(`${file}.tmp`, data, options);
  renameSync(`${file}.tmp`, file);
}

/** `dir` holds the app's files, `images` its pictures, and `shared` is app-launcher's file. */
export function syncService({ dir, images, shared }) {
  const ownFile = join(dir, "sync.json");
  const picturesFile = join(dir, "sync-pictures.json");
  // The key and device name the service was last told.
  let named = "";

  /** app-launcher's connection, or this app's own when it has none. */
  function connection() {
    const all = readShared(shared)?.sync;
    const { address, key, device } = (typeof all?.address === "string" ? all : readJson(ownFile, null)) ?? {};
    const text = (v) => (typeof v === "string" ? v.trim() : "");
    return { address: text(address), key: text(key), device: text(device).slice(0, 40) || hostname().slice(0, 40) || "Computer" };
  }

  async function send(method, path, expected, { to = connection(), headers, body } = {}) {
    const url = URL.parse(to.address);
    const local = url?.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
    if (url?.protocol !== "https:" && !local) throw new Error("The address has to start with https://, like https://personal-sync.example.workers.dev");
    if (!/^[\x21-\x7e]+$/.test(to.key)) throw new Error("That isn't an access key. Paste the whole key, without spaces.");
    let res, bytes;
    try {
      // A redirect could hand the key to another site.
      res = await fetch(new URL(path, url), { method, body, redirect: "error", headers: { ...headers, authorization: `Bearer ${to.key}` }, signal: AbortSignal.timeout(5 * 60_000) });
      bytes = Buffer.from(await res.arrayBuffer());
    } catch {
      throw new Error("Couldn't reach the sync service. Your changes are safe here and will sync later.");
    }
    if (res.status === 401) throw new Error("The sync service refused this device's access key. Paste a new one in Settings → Sync.");
    if (res.status >= 500) throw new Error(`The sync service had a problem (${res.status}). It will be tried again later.`);
    if (!expected.includes(res.status)) throw new Error(NOT_THE_SERVICE);
    return { status: res.status, version: res.headers.get("etag")?.replace(/^W\//, "").replaceAll('"', ""), bytes };
  }

  /** An answer's JSON, which must pass `valid`. */
  function parse({ bytes }, valid) {
    let v;
    try {
      v = JSON.parse(bytes.toString());
    } catch {}
    if (!valid(v)) throw new Error(NOT_THE_SERVICE);
    return v;
  }

  async function nameDevice(to) {
    await send("PUT", "/v1/devices/me", [204], { to, body: JSON.stringify({ name: to.device }) });
    named = to.key + to.device;
  }

  /** A document, or null. */
  async function get(id) {
    const { status, version, bytes } = await send("GET", `${DOCS}/${id}`, [200, 404]);
    if (status === 404) return null;
    if (!version) throw new Error(NOT_THE_SERVICE);
    return { version, bytes };
  }

  /** Replaces version `base` (null: there must be none yet); the new version, or null when another device wrote first. */
  async function put(id, body, base) {
    const headers = base === null ? { "if-none-match": "*" } : { "if-match": `"${base}"` };
    const answer = await send("PUT", `${DOCS}/${id}`, [200, 412], { headers, body });
    return answer.status === 412 ? null : parse(answer, (v) => typeof v?.version === "string").version;
  }

  // The pictures' versions, those deleted on the service, and those deleted here but not there yet.
  const p = { versions: {}, gone: {}, deleted: [], ...readJson(picturesFile, {}) };
  const savePictures = () => replaceFile(picturesFile, JSON.stringify(p));

  return {
    /** The connection made in this app as app-launcher's file has it, if any. */
    own() {
      const sync = readJson(ownFile, null);
      return sync ? { sync } : {};
    },

    /** Notes that the player deleted a picture, to delete it on the service too. */
    deleted(name) {
      if (!p.deleted.includes(name)) p.deleted.push(name);
      savePictures();
    },

    commands: {
      sync_connection() {
        const { address, key, device } = connection();
        return { address, device, connected: !!(address && key) };
      },

      /** Connects once the service accepts the key. */
      async sync_connect({ address, key, device }) {
        const to = { address: address.trim().replace(/\/+$/, ""), key: key.trim(), device: device.trim() };
        if (!to.device || to.device.length > 40) throw new Error("Give this device a name of 1 to 40 characters");
        await nameDevice(to);
        replaceFile(ownFile, JSON.stringify(to), { mode: 0o600 });
        saveShared(shared, { sync: to });
      },

      sync_devices: async () => parse(await send("GET", "/v1/devices", [200]), (v) => Array.isArray(v?.devices)).devices,
      /** Lets another device in; resolves to what to paste there. */
      async sync_add_device() {
        const { key } = parse(await send("POST", "/v1/devices", [201]), (v) => typeof v?.key === "string");
        return { address: connection().address, key };
      },
      async sync_remove_device({ id }) {
        await send("DELETE", `/v1/devices/${encodeURIComponent(id)}`, [204, 404]);
      },

      /** Every document's version, by id. */
      async sync_list() {
        const to = connection();
        if (named !== to.key + to.device) await nameDevice(to);
        return parse(await send("GET", DOCS, [200]), (v) => !!v?.docs && typeof v.docs === "object").docs;
      },

      async sync_load() {
        const doc = await get("save");
        return doc && { version: doc.version, body: doc.bytes.toString() };
      },
      sync_store: ({ body, base }) => put("save", body, base),

      /** Keeps a copy of the save before another one takes its place; returns its path. */
      sync_backup({ data }) {
        const path = join(dir, `save.before-sync-${Date.now()}.json`);
        writeFileSync(path, data);
        return path;
      },

      /** Sends and receives pictures, given the service's `docs`; resolves to whether any here changed. */
      async sync_pictures({ docs }) {
        let changed = false;
        for (const name of [...p.deleted]) {
          const id = `pic-${PICTURE.exec(name)?.[1]}`;
          if (docs[id] && p.gone[name] !== docs[id]) {
            const version = await put(id, "", docs[id]);
            if (!version) continue; // another device wrote first: next time
            docs[id] = p.gone[name] = version;
          }
          delete p.versions[name];
          p.deleted = p.deleted.filter((n) => n !== name);
          savePictures();
        }

        for (const [id, version] of Object.entries(docs)) {
          const base = PICTURE_ID.exec(id)?.[1];
          if (!base) continue;
          const name = `${base}.png`;
          const file = join(images, name);
          if (p.deleted.includes(name) || p.gone[name] === version || (p.versions[name] === version && existsSync(file))) continue;
          const doc = await get(id);
          if (!doc || p.deleted.includes(name)) continue;
          if (doc.bytes.length) {
            const tmp = join(dir, "picture.tmp");
            writeFileSync(tmp, doc.bytes);
            // The gallery sorts by time, which the name has.
            const made = Number(/-(\d{13})-/.exec(name)?.[1]) / 1000;
            if (made) utimesSync(tmp, made, made);
            renameSync(tmp, file);
            p.versions[name] = doc.version;
          } else {
            rmSync(file, { force: true });
            delete p.versions[name];
            p.gone[name] = doc.version;
          }
          changed = true;
          savePictures();
        }

        for (const name of readdirSync(images)) {
          const id = `pic-${PICTURE.exec(name)?.[1]}`;
          if (!PICTURE.test(name) || docs[id] || !existsSync(join(images, name))) continue;
          const bytes = readFileSync(join(images, name));
          if (!bytes.length) continue;
          const version = await put(id, bytes, null);
          if (!version) continue;
          p.versions[name] = version;
          savePictures();
        }
        return changed;
      },
    },
  };
}
