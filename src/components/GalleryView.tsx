import { useEffect, useState } from "react";
import { listAiImages, newImageName, saveAiImage, useAiImage } from "../ai/images";
import { Tabs } from "./Board";
import { Modal } from "./ui";

type Filter = "all" | "upload" | "ai";
// Names start with their kind: upload-…, hero-… / icon-… (drawn with AI).
const kindOf = (name: string) => (name.startsWith("upload-") ? "upload" : "ai");

/** Every picture the app keeps: your uploads and the ones drawn with AI. */
export function GalleryView() {
  const [names, setNames] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const refresh = () => listAiImages().then(setNames).catch((e) => setErr(String(e)));
  useEffect(() => void refresh(), []);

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
    <section className="card">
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
            <Thumb key={n} name={n} onClick={() => setOpen(n)} />
          ))}
        </div>
      )}
      {open && <Full name={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Thumb({ name, onClick }: { name: string; onClick: () => void }) {
  const url = useAiImage(name);
  return (
    <button className="gallery-cell" onClick={onClick} title={name}>
      {url && <img src={url} alt={name} loading="lazy" />}
      <span className="chip">{kindOf(name) === "upload" ? "Uploaded" : "AI"}</span>
    </button>
  );
}

function Full({ name, onClose }: { name: string; onClose: () => void }) {
  const url = useAiImage(name);
  return (
    <Modal title={name} onClose={onClose} wide>
      {url && <img className="gallery-full" src={url} alt={name} />}
    </Modal>
  );
}
