// Settings shared with other apps through app-launcher's file, which exists once the launcher was opened.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const APP = "habit-rpg";

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** `over` on top of `base`, key by key. */
function merge(base, over) {
  if (over === undefined) return base;
  if (!isObject(base) || !isObject(over)) return over;
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) if (value !== undefined) out[key] = merge(out[key], value);
  return out;
}

/** The file's content; null when it's missing or broken, which leaves it alone. */
export function readShared(file) {
  try {
    const shared = JSON.parse(readFileSync(file, "utf8"));
    return isObject(shared) ? shared : null;
  } catch {
    return null;
  }
}

function write(file, shared) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(shared, null, 2), { mode: 0o600 });
  renameSync(tmp, file);
}

/** The shared settings over this app's `own`, or null. Adds to the file what only this app has, and where it's installed. */
export function openShared(file, own, installed) {
  const shared = readShared(file);
  if (!shared) return null;
  const all = merge(merge(own, shared), installed && { apps: { [APP]: { installed } } });
  try {
    if (!isDeepStrictEqual(all, shared)) write(file, all);
  } catch (e) {
    console.error("Could not write the shared settings", e);
  }
  return all;
}

/** Puts `changes` in the file, leaving the rest as other apps set it. */
export function saveShared(file, changes) {
  const shared = readShared(file);
  if (shared) write(file, merge(shared, changes));
}
