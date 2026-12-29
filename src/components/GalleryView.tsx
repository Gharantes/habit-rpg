import { useEffect, useState } from "react";
import { ask } from "../ask";
import { deleteAiImage, listAiImages, newImageName, onPicturesChanged, saveAiImage, useAiImage } from "../ai/images";
import { useGame } from "../context";
import { ITEMS } from "../data/items";
import { Tabs } from "./Board";
import { Modal } from "./ui";

type Filter = "all" | "upload" | "ai";
// Names start with their kind: upload-…, hero-… / icon-… (drawn with AI).
const kindOf = (name: string) => (name.startsWith("upload-") ? "upload" : "ai");

/** image name -> where the game uses it, so nothing in use gets deleted by accident. */
function useUsages(): Map<string, string[]> {
  const { state } = useGame();
  const uses = new Map<string, string[]>();
  const add = (name: string | null | undefined, what: string) => name && uses.set(name, [...(uses.get(name) ?? []), what]);
  for (const it of Object.values(ITEMS)) add(it.img, `Icon of item "${it.name}"`);
  const ai = state.character.ai;
  add(ai?.image, "Your hero's current look");
  for (const name of new Set(Object.values(ai?.gallery ?? {}))) if (name !== ai?.image) add(name, "A saved hero outfit");
  return uses;
}

/** Every picture the app keeps: your uploads and the ones drawn with AI. */
export function GalleryView() {
  const [names, setNames] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const usages = useUsages();
  const refresh = () => listAiImages().then(setNames).catch((e) => setErr(String(e)));
  useEffect(() => {
    refresh();
    return onPicturesChanged(refresh);
  }, []);

  const upload = async (files: FileList | null) => {
    setErr("");
    for (const file of Array.from(files ?? [])) {
      try {
        // stored pictures are PNG, so re-encode whatever came in (capped so files stay reasonable)
        const bmp = await createImageBitmap(file);
        const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.round(bmp.width * k);
        c.height = Math.round(bmp.height * k);
        c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
        await saveAiImage(newImageName("upload"), c.toDataURL("image/png").split(",")[1]);
      } catch {
        setErr(`"${file.name}" isn't a picture.`);
      }
    }
    refresh();
  };

  const shown = names.filter((n) => n.endsWith(".png") && (filter === "all" || kindOf(n) === filter));
  return (
    <section>
      <h3 className="card-title">🖼️ Gallery</h3>
      <div className="gallery-head">
        <Tabs value={filter} onChange={setFilter} options={[["all", `All (${names.length})`], ["upload", "Uploaded"], ["ai", "AI generated"]]} />
        <label className="btn primary small">
          ⬆ Upload images
          <input type="file" accept="image/*" multiple hidden onChange={(e) => (upload(e.target.files), (e.target.value = ""))} />
        </label>
        {err && <span className="hint" style={{ color: "var(--hp)" }}>{err}</span>}
      </div>
      {shown.length === 0 ? (
        <p className="muted">No pictures here yet.</p>
      ) : (
        <div className="gallery-grid">
          {shown.map((n) => (
            <Thumb key={n} name={n} used={usages.get(n)} onClick={() => setOpen(n)} />
          ))}
        </div>
      )}
      {open && (
        <Full
          name={open}
          used={usages.get(open)}
          onClose={() => setOpen(null)}
          onDelete={async () => {
            const used = usages.get(open);
            const msg = used ? `This picture is in use:\n• ${used.join("\n• ")}\n\nDelete it anyway? Those places will lose their picture.` : "Delete this picture? This can't be undone.";
            if (!(await ask(msg))) return;
            try {
              await deleteAiImage(open);
              setOpen(null);
            } catch (e) {
              setErr(String(e));
            }
            refresh();
          }}
        />
      )}
    </section>
  );
}

/** The gallery as a picker: click a picture to choose it. */
export function GalleryPicker({ onPick }: { onPick: (name: string) => void }) {
  const [names, setNames] = useState<string[] | null>(null);
  useEffect(() => void listAiImages().then(setNames).catch(() => setNames([])), []);
  if (!names) return <p className="hint">Loading…</p>;
  if (!names.length) return <p className="hint">Your gallery is empty.</p>;
  return (
    <div className="gallery-grid picker">
      {names.filter((n) => n.endsWith(".png")).map((n) => (
        <Thumb key={n} name={n} onClick={() => onPick(n)} />
      ))}
    </div>
  );
}

function Thumb({ name, used, onClick }: { name: string; used?: string[]; onClick: () => void }) {
  const url = useAiImage(name);
  return (
    <button className="gallery-cell" onClick={onClick} title={name}>
      {url && <img src={url} alt={name} loading="lazy" />}
      <span className="chip">{kindOf(name) === "upload" ? "Uploaded" : "AI"}</span>
      {used && <span className="chip in-use" title={used.join("\n")}>🔗 In use</span>}
    </button>
  );
}

function Full({ name, used, onClose, onDelete }: { name: string; used?: string[]; onClose: () => void; onDelete: () => void }) {
  const url = useAiImage(name);
  return (
    <Modal title={name} onClose={onClose} wide footer={<button className="btn danger" onClick={onDelete}>🗑 Delete</button>}>
      {url && <img className="gallery-full" src={url} alt={name} />}
      <p className="hint">{used ? <>🔗 In use: {used.join(" · ")}</> : "Not used anywhere."}</p>
    </Modal>
  );
}
