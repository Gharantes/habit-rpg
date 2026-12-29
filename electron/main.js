// The desktop app: one window showing the page, and the backend it calls.
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from "electron";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { backend } from "./backend.js";

// HABIT_RPG_DIR keeps tests away from the real save. The folder's name is from the Tauri version, whose saves carry on.
const dir = process.env.HABIT_RPG_DIR || join(app.getPath("appData"), "com.local.habitrpg");
const shared = process.env.HABIT_RPG_DIR ? join(dir, "shared.json") : join(app.getPath("appData"), "app-launcher", "shared.json");
mkdirSync(dir, { recursive: true });
app.setPath("userData", join(dir, "browser")); // Chromium's own files

const PAGE = (!app.isPackaged && process.env.DEV_URL) || "app://localhost/";
/** How long the app stays in the background to finish syncing once its window is closed. */
const QUIT_LIMIT = 20_000;
let finishing = false;

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function createWindow() {
  const win = new BrowserWindow({
    title: "Habit RPG",
    width: 1480,
    height: 940,
    useContentSize: true,
    minWidth: 1024,
    minHeight: 640,
    icon: join(app.getAppPath(), "icons/icon.png"),
    webPreferences: {
      preload: join(import.meta.dirname, "preload.cjs"),
      allowRunningInsecureContent: true, // ComfyUI may be on another computer, over plain http
    },
  });
  const page = win.webContents;
  page.setWindowOpenHandler(() => ({ action: "deny" }));
  page.on("will-navigate", (ev) => ev.url.startsWith(PAGE) || ev.preventDefault());
  page.on("context-menu", (_, { isEditable, selectionText, misspelledWord, dictionarySuggestions }) => {
    const fixes = misspelledWord ? dictionarySuggestions.map((label) => ({ label, click: () => page.replaceMisspelling(label) })) : [];
    if (fixes.length) fixes.push({ type: "separator" });
    if (isEditable) Menu.buildFromTemplate([...fixes, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }]).popup();
    else if (selectionText) Menu.buildFromTemplate([{ role: "copy" }]).popup();
  });
  if (!app.isPackaged) page.on("before-input-event", (_, key) => key.type === "keyDown" && key.key === "F12" && page.toggleDevTools());
  // The page saves and sends what is left first (`finish` in src/sync/run.ts).
  win.on("close", async (ev) => {
    if (finishing) return;
    ev.preventDefault();
    finishing = true;
    win.hide();
    const sent = page.executeJavaScript("window.finish?.()").catch(() => {});
    await Promise.race([sent, new Promise((done) => setTimeout(done, QUIT_LIMIT))]);
    win.destroy();
  });
  win.loadURL(PAGE);
}

/** The built page and its files, from dist/. */
async function servePage(request) {
  const { pathname } = new URL(request.url);
  // `..` is already resolved in URLs; an encoded slash could still lead out of the folder.
  if (/%2f|%5c/i.test(pathname)) return new Response(null, { status: 404 });
  const file = join(app.getAppPath(), "dist", pathname === "/" ? "index.html" : decodeURIComponent(pathname));
  return net.fetch(pathToFileURL(file).href).catch(() => new Response(null, { status: 404 }));
}

function start() {
  Menu.setApplicationMenu(null);
  protocol.handle("app", servePage);
  const installed = app.isPackaged ? { version: app.getVersion(), path: process.env.APPIMAGE || app.getPath("exe") } : undefined;
  const commands = backend({ dir, shared, installed, downloads: app.getPath("downloads"), home: app.getPath("home"), openPath: shell.openPath });
  // Errors go back as text: Electron would put its own words before them.
  ipcMain.handle("invoke", async (ev, command, args) => {
    if (!ev.senderFrame?.url.startsWith(PAGE) || !Object.hasOwn(commands, command)) return { error: `Unknown command: ${command}` };
    try {
      return { value: await commands[command](args) };
    } catch (e) {
      return { error: e.message };
    }
  });
  createWindow();
}

// Two copies would overwrite each other's save.
if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    // This copy is only finishing its sync, which the new one does again.
    if (finishing) {
      app.relaunch();
      return app.exit();
    }
    const [win] = BrowserWindow.getAllWindows();
    win?.restore();
    win?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(start)
    .catch((e) => {
      dialog.showErrorBox("Habit RPG could not start", e.message);
      app.exit(1);
    });
} else app.exit();
