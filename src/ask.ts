import { confirm } from "@tauri-apps/plugin-dialog";
import { inTauri } from "./storage";

/** OK/Cancel question: a native OS dialog in the app, the browser's confirm() in dev. */
export const ask = (message: string): Promise<boolean> =>
  inTauri ? confirm(message, { title: "Habit RPG", kind: "warning" }) : Promise.resolve(window.confirm(message));
