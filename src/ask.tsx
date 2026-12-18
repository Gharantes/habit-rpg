import { useEffect, useState } from "react";
import { Modal } from "./components/ui";

type Req = { message: string; resolve: (ok: boolean) => void };
let show: ((r: Req) => void) | null = null;

/** In-app OK/Cancel dialog, resolves true on OK. Rendered by <AskHost /> in App. */
// shortcut: a second ask() while one is open replaces it and the first never resolves; queue them if that ever happens.
export const ask = (message: string) =>
  new Promise<boolean>((resolve) => (show ? show({ message, resolve }) : resolve(window.confirm(message))));

export function AskHost() {
  const [req, setReq] = useState<Req | null>(null);
  useEffect(() => {
    show = setReq;
    return () => void (show = null);
  }, []);
  useEffect(() => {
    if (!req) return;
    // capture phase, so Escape cancels only this dialog and not a modal underneath
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      done(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  if (!req) return null;
  function done(ok: boolean) {
    setReq(null);
    req!.resolve(ok);
  }
  return (
    <Modal
      title="Are you sure?"
      onClose={() => done(false)}
      footer={
        <>
          <span className="spacer" />
          <button className="btn ghost" onClick={() => done(false)}>
            Cancel
          </button>
          <button className="btn danger" autoFocus onClick={() => done(true)}>
            OK
          </button>
        </>
      }
    >
      <p style={{ margin: 0, whiteSpace: "pre-line" }}>{req.message}</p>
    </Modal>
  );
}
