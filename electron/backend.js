// What the page can ask of the computer (called through `invoke` in src/storage.ts): the save file,
// generated images and Claude Code. Failures are thrown as errors whose message is shown to the player.
import { execFile, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { text } from "node:stream/consumers";
import { promisify } from "node:util";
import { openShared, readShared, saveShared } from "./shared.js";
import { syncService } from "./sync.js";

const WIN = process.platform === "win32";
const CLAUDE_EXE = WIN ? "claude.exe" : "claude";

/** `dir` holds the save; `shared` is app-launcher's file and `installed` this app's version and path; `openPath` opens a file as a double-click does and resolves to an error or "". */
export function backend({ dir, shared, installed, downloads, home, openPath }) {
  const saveFile = join(dir, "save.json");
  const images = join(dir, "ai");
  mkdirSync(images, { recursive: true });
  const sync = syncService({ dir, images, shared });

  /** Only plain file names inside the app's ai folder (no paths). */
  const imageFile = (name) => {
    if (typeof name !== "string" || !/^[\w.-]+$/.test(name) || /^\.|\.\./.test(name)) throw new Error("bad image name");
    return join(images, name);
  };

  return {
    /** The saved game's JSON, or null on first launch. */
    load_state: () => (existsSync(saveFile) ? readFileSync(saveFile, "utf8") : null),

    /** Writes a temp file, keeps the previous save as a backup, then swaps the temp file into place. */
    save_state({ data }) {
      const tmp = join(dir, "save.tmp");
      writeFileSync(tmp, data, { flush: true });
      if (existsSync(saveFile)) copyFileSync(saveFile, join(dir, "save.bak.json"));
      renameSync(tmp, saveFile);
    },

    save_location: () => saveFile,

    ...sync.commands,

    /** Settings shared with other apps (see shared.js). */
    open_shared: ({ own }) => openShared(shared, { ...own, ...sync.own() }, installed),
    save_shared: ({ changes }) => saveShared(shared, changes),

    /** Writes an export into Downloads and returns its path. */
    export_save({ data, fileName }) {
      const path = join(downloads, fileName.replace(/[^\w.-]/g, "") || "habit-rpg-export.json");
      writeFileSync(path, data);
      return path;
    },

    /** Images travel as base64. */
    save_image: ({ name, data }) => writeFileSync(imageFile(name), data, "base64"),
    load_image({ name }) {
      const file = imageFile(name);
      return existsSync(file) ? readFileSync(file, "base64") : null;
    },
    delete_image({ name }) {
      rmSync(imageFile(name), { force: true });
      sync.deleted(name);
    },
    /** Every stored image's name, newest first. */
    list_images: () =>
      readdirSync(images)
        .map((name) => ({ name, time: statSync(join(images, name)).mtimeMs }))
        .sort((a, b) => b.time - a.time)
        .map((f) => f.name),

    /** Starts ComfyUI through the player's launcher script, in a window of its own. */
    async start_comfy({ script }) {
      if (!/^\.(bat|cmd)$/i.test(extname(script)) || !existsSync(script)) throw new Error(`Launcher not found (needs a .bat): ${script}`);
      const error = await openPath(script);
      if (error) throw new Error(error);
    },

    /** Runs Claude Code headless with no tools (uses the logged-in Claude subscription); resolves to its reply. */
    async claude_code({ system, prompt, model }) {
      const path = await findClaude(home, readShared(shared)?.claude?.path);
      if (!path) throw new Error("Claude Code not found. Install it, then run `claude` once in a terminal to log in.");
      const cwd = join(dir, "claude");
      mkdirSync(cwd, { recursive: true });
      const args = ["-p", "--output-format", "json", "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence", "--effort", "low", "--system-prompt", system];
      if (model) args.push("--model", model);
      const { CLAUDECODE: _, ...env } = process.env;
      const child = spawn(path, args, { cwd, env, windowsHide: true });
      const failed = new Promise((_, reject) => child.on("error", (e) => reject(new Error(`Could not start Claude Code (${path}): ${e.message}`))));
      child.stdin.on("error", () => {}); // it may exit before reading everything
      child.stdin.end(prompt);
      const [stdout, stderr] = await Promise.race([Promise.all([text(child.stdout), text(child.stderr)]), failed]);
      return parseReply(stdout, stderr);
    },
  };
}

/** The reply in `claude --output-format json`'s output. */
export function parseReply(stdout, stderr) {
  let v;
  try {
    v = JSON.parse(stdout);
  } catch {
    throw new Error(stderr.trim() || `Claude Code gave no answer: ${stdout.slice(0, 300)}`);
  }
  if (v?.is_error || v?.subtype !== "success") throw new Error(typeof v?.result === "string" ? v.result : "Claude Code failed");
  return v.result ?? "";
}

/** Where npm's claude.cmd leads: Node doesn't start .cmd files. Undefined when it isn't an .exe. */
function shimTarget(shim) {
  const target = /"%(?:~dp0|dp0%)\\([^"]+\.exe)"/i.exec(readFileSync(shim, "utf8"))?.[1];
  return target && join(dirname(shim), target);
}

/** The first Claude Code found: at `configured`, on PATH, from the native installer, or the VS Code extension's. */
async function findClaude(home, configured) {
  const found = await promisify(execFile)(WIN ? "where.exe" : "which", ["claude"], { windowsHide: true }).catch(() => ({ stdout: "" }));
  const onPath = [configured, ...found.stdout.split(/\r?\n/)].filter((p) => p && existsSync(p));
  const paths = WIN ? onPath.map((p) => (/\.exe$/i.test(p) ? p : /\.cmd$/i.test(p) ? shimTarget(p) : undefined)) : onPath;
  paths.push(join(home, ".local", "bin", CLAUDE_EXE), join(home, ".claude", "local", CLAUDE_EXE));
  for (const editor of [".vscode", ".vscode-insiders", ".cursor", ".windsurf"]) {
    const extensions = join(home, editor, "extensions");
    const names = existsSync(extensions) ? readdirSync(extensions).filter((n) => n.startsWith("anthropic.claude-code-")) : [];
    names.sort((a, b) => b.localeCompare(a, "en", { numeric: true })); // newest version first
    paths.push(...names.map((n) => join(extensions, n, "resources", "native-binary", CLAUDE_EXE)));
  }
  return paths.find((p) => p && existsSync(p));
}
