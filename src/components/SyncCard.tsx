import { useEffect, useState } from "react";
import { ask } from "../ask";
import { inApp, invoke } from "../storage";
import { syncNow, useSyncStatus } from "../sync/run";

interface Device {
  id: string;
  name: string;
  /** this computer */
  current: boolean;
}

/** Settings → Sync: connects this computer to the sync service and lists the others. */
export function SyncCard() {
  const s = useSyncStatus();
  const [form, setForm] = useState({ address: "", key: "", device: "" });
  const [devices, setDevices] = useState<Device[]>([]);
  const [added, setAdded] = useState<{ address: string; key: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** Runs one of the card's actions, showing its error. */
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    await work().catch((e) => setError(e instanceof Error ? e.message : String(e)));
    setBusy(false);
  };
  const loadDevices = async () => setDevices(await invoke<Device[]>("sync_devices"));

  useEffect(() => {
    if (inApp) run(async () => {
      const { address, device } = await invoke<{ address: string; device: string }>("sync_connection");
      setForm({ address, device, key: "" });
    });
  }, []);
  useEffect(() => {
    if (s.connected) run(loadDevices);
  }, [s.connected]);

  if (!inApp) return null;

  // The form comes back when the service no longer takes the key.
  const refused = !!s.error?.includes("access key");
  const field = (key: keyof typeof form, label: string, placeholder: string) => (
    <div className="field">
      <label htmlFor={`sync-${key}`}>{label}</label>
      <input
        id={`sync-${key}`}
        type={key === "key" ? "password" : "text"}
        value={form[key]}
        placeholder={placeholder}
        maxLength={key === "device" ? 40 : undefined}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <section className="card span2">
      <h3 className="card-title">🔄 Sync</h3>
      <p className="hint">
        Keeps your game the same on all your computers, through the same Cloudflare service as Obsidian Clone. With App Launcher, both apps share this connection.
      </p>
      {!s.connected || refused ? (
        <>
          {field("address", "Address", "https://personal-sync.….workers.dev")}
          {field("key", "Access key", "Paste the access key")}
          {field("device", "This device", "Desktop")}
          <button className="btn primary" disabled={busy} onClick={() => run(() => invoke("sync_connect", form).then(syncNow))}>
            Connect
          </button>
        </>
      ) : (
        <>
          <div className="row gap">
            <span className="grow" role="status">
              {s.running ? "Syncing…" : s.error ? "Not synced" : s.last ? `Last synced ${new Date(s.last).toLocaleTimeString()}` : "Not synced yet"}
            </span>
            <button className="btn" disabled={s.running} onClick={syncNow}>
              Sync now
            </button>
          </div>
          <div className="attr-edit-list">
            {devices.map((d) => (
              <div key={d.id} className="row gap">
                <span className="grow">
                  {d.name}
                  {d.current && " (this one)"}
                </span>
                {!d.current && (
                  <button
                    className="btn small"
                    disabled={busy}
                    onClick={async () => {
                      if (!(await ask(`Remove "${d.name}"? It stops syncing in all your apps. What is on it stays there.`))) return;
                      run(() => invoke("sync_remove_device", { id: d.id }).then(loadDevices));
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
          <button className="btn small" disabled={busy} onClick={() => run(async () => (setAdded(await invoke("sync_add_device")), await loadDevices()))}>
            ＋ Add a device
          </button>
          {added && (
            <>
              <p className="hint">On the other computer, paste these in App Launcher → Settings → Sync, or in the app's own Settings → Sync. The key is shown only once.</p>
              <div className="field">
                <label htmlFor="sync-new-address">Address</label>
                <input id="sync-new-address" readOnly value={added.address} onFocus={(e) => e.target.select()} />
              </div>
              <div className="field">
                <label htmlFor="sync-new-key">Access key</label>
                <input id="sync-new-key" readOnly value={added.key} onFocus={(e) => e.target.select()} />
              </div>
            </>
          )}
        </>
      )}
      {(error || (!s.running && s.error)) && (
        <p className="msg" role="alert">
          {error || s.error}
        </p>
      )}
    </section>
  );
}
