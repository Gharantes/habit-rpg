import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { claudeReady, suggestHeroDescriptions } from "../ai/claude";
import { useAiImage } from "../ai/images";
import { aiSettings, cancelJob, clearJob, companionPrompt, drawHero, generateHero, heroNegative, heroPrompt, isBusy, outfitKey, useJob, type Job } from "../ai/jobs";
import { companionOutfitKey } from "../game";
import type { Companion } from "../types";
import { familyOf, modelName, profileFor } from "../ai/profiles";
import { useComfy } from "../ai/useComfy";
import { useGame } from "../context";
import { inTauri } from "../storage";
import type { AiSettings } from "../types";
import { Modal } from "./ui";

/** Model dropdown: every checkpoint ComfyUI has, labelled with its family and speed. */
export function ModelSelect({ models, value, onChange }: { models: string[]; value: string; onChange: (v: string) => void }) {
  const list = value && !models.includes(value) ? [value, ...models] : models;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">Choose a model…</option>}
      {list.map((m) => {
        const p = profileFor(m);
        return (
          <option key={m} value={m}>
            {modelName(m)} · {p.family === "sd15" ? "fast" : "detailed"} (~{p.seconds}s)
          </option>
        );
      })}
    </select>
  );
}

export function JobBar({ job, kind }: { job: Job | null; kind?: Job["kind"] }) {
  if (!job || (kind && job.kind !== kind)) return null;
  const secs = Math.round((Date.now() - job.startedAt) / 1000);
  if (job.error)
    return (
      <div className="job-bar error">
        <span>⚠️ {job.error}</span>
        <button className="btn ghost small" onClick={clearJob}>
          OK
        </button>
      </div>
    );
  return (
    <div className="job-bar">
      <span>{job.done ? "✓ Done" : `${job.label} ${secs}s`}</span>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${Math.round(job.progress * 100)}%`, background: "var(--accent)" }} />
      </div>
      {!job.done && (
        <button className="btn ghost small" onClick={cancelJob}>
          Cancel
        </button>
      )}
    </div>
  );
}

/** Keeps the AI picture in step with the equipment: reuse a picture for a known outfit, or (if allowed in Settings) draw a new one. */
export function AiWatcher() {
  const { state, dispatch } = useGame();
  const ref = useRef(state);
  ref.current = state;
  const cfg = aiSettings(state);
  const ai = state.character.ai;
  const key = outfitKey(state);

  useEffect(() => {
    if (!ai?.tags || !ai.model || ai.outfitKey === key) return;
    if (ai.gallery[key]) {
      dispatch({ type: "aiShow", outfitKey: key });
      return;
    }
    if (!cfg.autoOnEquip || isBusy()) return;
    generateHero(ref.current, dispatch).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ai?.outfitKey, ai?.tags, ai?.model]);

  return null;
}

/** The AI hero picture (Hero tab); the brush opens the redraw dialog. */
export function AiHeroPanel() {
  const { state } = useGame();
  const ai = state.character.ai;
  const job = useJob();
  const img = useAiImage(ai?.image);
  const [redraw, setRedraw] = useState(false);
  const busy = job?.kind === "hero" && !job.done && !job.error;
  const key = outfitKey(state);

  return (
    <div className="doll-stage ai-stage">
      {img ? (
        <img src={img} className={`ai-hero ${ai?.outfitKey !== key ? "stale" : ""}`} alt="Your hero" />
      ) : (
        <div className="ai-empty">
          <div style={{ fontSize: 40 }}>✍️</div>
          <b>{ai?.description ? "No picture for this outfit yet" : "Describe your hero"}</b>
          <span className="hint">
            {ai?.description ? "Press 🖌️ to draw your hero in this outfit." : "Open “About your hero” and press Edit to describe them, then press 🖌️ to draw them."}
          </span>
        </div>
      )}
      <button className={`brush-btn ${busy ? "busy" : ""}`} title={busy ? "Drawing…" : "Redraw your hero"} onClick={() => setRedraw(true)}>
        🖌️
      </button>
      {redraw && <RedrawModal onClose={() => setRedraw(false)} />}
    </div>
  );
}

/** Draw a new picture: see the exact prompt first, then keep, retry or discard the result. With `comp`, draws that companion instead of the hero. */
export function RedrawModal({ onClose, comp }: { onClose: () => void; comp?: Companion }) {
  const { state, dispatch } = useGame();
  const cfg = aiSettings(state);
  const ai = state.character.ai;
  const comfy = useComfy(cfg.comfyUrl);
  const job = useJob();
  const current = useAiImage(comp ? comp.image : ai?.image);
  const seed0 = comp ? comp.seed : ai?.seed;
  const [model, setModel] = useState(ai?.model ?? "");
  const [tags, setTags] = useState("");
  const [base, setBase] = useState<Companion["base"]>();
  const [positive, setPositive] = useState("");
  const [building, setBuilding] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ image: string; seed: number; prompt: string } | null>(null);
  const fresh = useAiImage(result?.image);
  const drawing = job?.kind === "hero" && !job.done && !job.error;

  useEffect(() => {
    if (!model && comfy.models.length) setModel(comfy.models.find((m) => familyOf(m) === "animagine") ?? comfy.models[0]);
  }, [model, comfy.models]);

  // the prompt depends on the model (tag style, prefix/suffix), so it's rebuilt when the model changes
  useEffect(() => {
    if (!model) return;
    let live = true;
    setBuilding(true);
    setErr("");
    (comp ? companionPrompt(state, comp, model) : heroPrompt(state, model).then((r) => ({ ...r, base: undefined })))
      .then((r) => live && (setTags(r.tags), setPositive(r.positive), setBase(r.base)))
      .catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setBuilding(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  const draw = (seed: number) =>
    drawHero(state, model, positive, seed)
      .then((image) => setResult({ image, seed, prompt: positive }))
      .catch(() => {}); // shown by the job bar

  const close = () => {
    if (drawing) cancelJob();
    onClose();
  };

  const save = () => {
    if (!result) return;
    if (comp) dispatch({ type: "companionImage", id: comp.id, outfitKey: companionOutfitKey(comp), image: result.image, prompt: result.prompt, tags, base });
    else {
      dispatch({ type: "aiImage", outfitKey: outfitKey(state), image: result.image, prompt: result.prompt });
      dispatch({ type: "setAi", patch: { seed: result.seed, model, tags } });
    }
    onClose();
  };

  const canDraw = !!positive.trim() && !!model && !building && !drawing && comfy.alive !== false;

  return (
    <Modal
      title={comp ? `Draw ${comp.name}` : "Redraw your hero"}
      onClose={close}
      wide
      footer={
        <>
          <span className="spacer" />
          {result ? (
            <>
              <button className="btn ghost" onClick={close} title="The picture stays in your Gallery">
                Discard
              </button>
              <button className="btn" disabled={!canDraw} onClick={() => draw(Math.floor(Math.random() * 1e9))} title="Draw again with a new seed; this one stays in your Gallery">
                🎲 Retry
              </button>
              <button className="btn primary" disabled={drawing} onClick={save}>
                Save
              </button>
            </>
          ) : (
            <>
              <button className="btn ghost" onClick={close}>
                Cancel
              </button>
              <button className="btn primary" disabled={!canDraw} onClick={() => draw(seed0 ?? Math.floor(Math.random() * 1e9))}>
                🎨 Draw
              </button>
            </>
          )}
        </>
      }
    >
      <div className="redraw-pics">
        <figure>
          <figcaption>Current</figcaption>
          {current ? <img src={current} alt="Current hero" /> : <span className="hint">No picture yet</span>}
        </figure>
        <figure>
          <figcaption>New</figcaption>
          {fresh ? <img src={fresh} alt="New hero" /> : <span className="hint">{drawing ? "Drawing…" : "Press Draw"}</span>}
        </figure>
      </div>
      <JobBar job={job} kind="hero" />
      {comfy.alive === false && <ComfyOffline url={cfg.comfyUrl} launcher={cfg.launcher} />}
      <div className="field">
        <label>Image model</label>
        <ModelSelect models={comfy.models} value={model} onChange={setModel} />
      </div>
      <div className="field">
        <label>Prompt sent to ComfyUI {building && <span className="hint">· Claude is writing it…</span>}</label>
        <textarea rows={6} value={positive} disabled={building} onChange={(e) => setPositive(e.target.value)} />
        {model && (
          <span className="hint">
            Negative prompt: <i>{heroNegative(model)}</i> · seed {result?.seed ?? seed0 ?? "new"}
          </span>
        )}
      </div>
      {err && <p className="hint warn">{err}</p>}
    </Modal>
  );
}

export function ComfyOffline({ url, launcher }: { url: string; launcher: string }) {
  const [msg, setMsg] = useState("");
  return (
    <p className="hint" style={{ textAlign: "center" }}>
      ComfyUI isn't answering at {url}.{" "}
      {inTauri && launcher && (
        <button
          className="btn small"
          onClick={() =>
            invoke("start_comfy", { script: launcher })
              .then(() => setMsg("Starting… this takes ~20 s."))
              .catch((e) => setMsg(String(e)))
          }
        >
          ▶ Start ComfyUI
        </button>
      )}{" "}
      {msg}
    </p>
  );
}

/** Edit the hero's description; saving never redraws. */
export function DescribeHeroModal({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useGame();
  const ai = state.character.ai;
  const [desc, setDesc] = useState(ai?.description ?? "");
  const [helping, setHelping] = useState(false);
  return (
    <Modal
      title="Describe your hero"
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => (dispatch({ type: "setAi", patch: { description: desc } }), onClose())}>
            Save
          </button>
        </>
      }
    >
      <div className="field">
        <label>
          In your own words{" "}
          <button className="btn small ghost" onClick={() => setHelping(true)}>
            ✨ Help me write it
          </button>
        </label>
        <textarea autoFocus rows={7} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. a slim, cheeky young guy with messy white hair, sleepy blue eyes, a little smug" />
      </div>
      <p className="hint">Saving doesn't change the picture. Press 🖌️ on your hero to redraw them.</p>
      {helping && <HeroDescriptionHelper current={desc} onPick={setDesc} onClose={() => setHelping(false)} />}
    </Modal>
  );
}

function HeroDescriptionHelper({ current, onPick, onClose }: { current: string; onPick: (d: string) => void; onClose: () => void }) {
  const { state } = useGame();
  const ai = state.character.ai;
  return (
    <WriteHelper
      label="What should Claude expand?"
      initial={current}
      placeholder="e.g. a cute boy with white fluffy hair, very huggable"
      suggest={(cfg, idea) => suggestHeroDescriptions(cfg, idea, { gender: ai?.gender, age: ai?.age })}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

/** "Help me write it": the player says what they want, Claude offers options, clicking one picks it. */
export function WriteHelper<T>({
  title = "Help me write it",
  label,
  initial = "",
  placeholder,
  suggest,
  render = (o) => String(o),
  onPick,
  onClose,
}: {
  title?: string;
  label: string;
  initial?: string;
  placeholder: string;
  suggest: (cfg: AiSettings, idea: string) => Promise<T[]>;
  render?: (o: T) => ReactNode;
  onPick: (o: T) => void;
  onClose: () => void;
}) {
  const { state } = useGame();
  const cfg = aiSettings(state);
  const [idea, setIdea] = useState(initial);
  const [options, setOptions] = useState<T[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      setOptions(await suggest(cfg, idea));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  return (
    <Modal title={title} onClose={onClose}>
      <div className="field">
        <label>{label}</label>
        <textarea autoFocus rows={4} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder={placeholder} />
      </div>
      <button className="btn primary" disabled={busy || !idea.trim() || !claudeReady(cfg)} onClick={go}>
        {busy ? "Claude is thinking…" : options.length ? "Try again" : "OK"}
      </button>
      {!claudeReady(cfg) && <p className="hint warn">Set up Claude in Settings → AI generation first.</p>}
      {err && <p className="hint warn">{err}</p>}
      {options.map((o, i) => (
        <button key={i} className="btn ghost" style={{ display: "block", width: "100%", textAlign: "left", marginTop: 8, whiteSpace: "normal" }} onClick={() => (onPick(o), onClose())}>
          {render(o)}
        </button>
      ))}
    </Modal>
  );
}
