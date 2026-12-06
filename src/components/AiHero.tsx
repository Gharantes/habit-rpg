import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { claudeReady, expandCharacter, expandItem } from "../ai/claude";
import { useAiImage } from "../ai/images";
import { aiSettings, cancelJob, clearJob, generateHero, generateIcon, isBusy, outfitKey, useJob, type Job } from "../ai/jobs";
import { familyOf, modelName, profileFor } from "../ai/profiles";
import { requestDraw, setLastEquip, useComfy, useDrawRequests, useLastEquip } from "../ai/useComfy";
import { useGame } from "../context";
import { ITEMS, type ItemDef } from "../data/items";
import { uid } from "../game";
import { inTauri } from "../storage";
import type { Slot } from "../types";
import { Modal } from "./ui";

const SLOT_LABEL: Record<Slot, string> = { head: "Head", torso: "Body", legs: "Legs", feet: "Feet", weapon: "Weapon", offhand: "Off-hand" };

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

/** Keeps the AI picture in step with the equipment: reuse a picture for a known outfit, or draw a new one. */
export function AiWatcher() {
  const { state, dispatch } = useGame();
  const ref = useRef(state);
  ref.current = state;
  const cfg = aiSettings(state);
  const ai = state.character.ai;
  const key = outfitKey(state);
  const draws = useDrawRequests();
  const seenDraws = useRef(draws);
  const prevEq = useRef(state.character.equipment);

  useEffect(() => {
    const prev = prevEq.current;
    const cur = state.character.equipment;
    for (const slot of Object.keys(cur) as Slot[]) {
      if (cur[slot] && cur[slot] !== prev[slot]) setLastEquip({ slot, id: cur[slot]!, at: Date.now() });
    }
    prevEq.current = cur;
  }, [state.character.equipment]);

  useEffect(() => {
    if (!ai?.tags || !ai.model) return;
    const asked = draws !== seenDraws.current;
    seenDraws.current = draws;
    if (ai.outfitKey === key && !asked) return;
    if (ai.gallery[key] && !asked) {
      dispatch({ type: "aiShow", outfitKey: key });
      return;
    }
    if (!(cfg.autoOnEquip || asked) || isBusy()) return;
    generateHero(ref.current, dispatch).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ai?.outfitKey, ai?.tags, ai?.model, draws]);

  return null;
}

/** The AI hero picture with its controls (Hero tab). */
export function AiHeroPanel() {
  const { state, dispatch } = useGame();
  const cfg = aiSettings(state);
  const ai = state.character.ai;
  const comfy = useComfy(cfg.comfyUrl);
  const job = useJob();
  const img = useAiImage(ai?.image);
  const last = useLastEquip();
  const [describe, setDescribe] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const busy = !!job && !job.done && !job.error;
  const key = outfitKey(state);
  const lastItem = last && Date.now() - last.at < 10 * 60_000 && state.character.equipment[last.slot as Slot] === last.id ? ITEMS[last.id] : undefined;

  const retry = () => {
    const seed = Math.floor(Math.random() * 1e9);
    dispatch({ type: "setAi", patch: { seed } });
    generateHero({ ...state, character: { ...state.character, ai: { ...ai!, seed } } }, dispatch, { seed }).catch(() => {});
  };

  return (
    <>
      <div className="doll-stage ai-stage">
        {img ? (
          <img src={img} className={`ai-hero ${ai?.outfitKey !== key ? "stale" : ""}`} alt="Your hero" />
        ) : (
          <div className="ai-empty">
            <div style={{ fontSize: 40 }}>✍️</div>
            <b>{ai?.tags ? "No picture for this outfit yet" : "Describe your hero"}</b>
            <span className="hint">Write what your hero looks like and a local image model will draw them, wearing whatever you equip.</span>
          </div>
        )}
        {busy && job?.kind === "hero" && <div className="ai-busy">🎨</div>}
      </div>
      <JobBar job={job} />
      {lastItem && ai?.image && !busy && (
        <div className="equip-banner">
          <span>
            Wearing <b>{lastItem.name}</b>
          </span>
          <button className="btn small" onClick={retry} disabled={comfy.alive === false}>
            🎲 Retry
          </button>
          <button className="btn small ghost" onClick={() => (dispatch({ type: "unequip", slot: last!.slot as Slot }), setLastEquip(null))}>
            Unequip
          </button>
        </div>
      )}
      <div className="row gap center wrap">
        <button className="btn small" onClick={() => setDescribe(true)}>
          ✍️ {ai?.tags ? "Edit hero" : "Describe hero"}
        </button>
        {ai?.tags && (
          <>
            <ModelSelect models={comfy.models} value={ai.model} onChange={(model) => dispatch({ type: "setAi", patch: { model }, reset: true })} />
            <button className="btn small primary" disabled={busy || !comfy.alive} onClick={() => generateHero(state, dispatch).catch(() => {})}>
              🎨 Draw
            </button>
            <button className="btn small" disabled={busy || !comfy.alive} onClick={retry} title="Try a different variation (new seed)">
              🎲 Retry
            </button>
            {ai.lastPrompt && (
              <button className="btn small ghost" onClick={() => setShowPrompt((v) => !v)}>
                {showPrompt ? "Hide prompt" : "Prompt"}
              </button>
            )}
          </>
        )}
      </div>
      {showPrompt && ai?.lastPrompt && <p className="prompt-box">{ai.lastPrompt}</p>}
      {comfy.alive === false && <ComfyOffline url={cfg.comfyUrl} launcher={cfg.launcher} />}
      {describe && <DescribeHeroModal models={comfy.models} onClose={() => setDescribe(false)} />}
    </>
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

function DescribeHeroModal({ models, onClose }: { models: string[]; onClose: () => void }) {
  const { state, dispatch } = useGame();
  const cfg = aiSettings(state);
  const ai = state.character.ai;
  const [desc, setDesc] = useState(ai?.description ?? "");
  const [model, setModel] = useState(ai?.model || models.find((m) => familyOf(m) === "animagine") || models[0] || "");
  const [tags, setTags] = useState(ai?.tags ?? "");
  const [base, setBase] = useState(ai?.base ?? { top: "", bottom: "", shoes: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const expand = async () => {
    setErr("");
    if (!claudeReady(cfg)) {
      setTags(desc);
      setErr("No Claude API key set: your description is used as-is. Add one in Settings → AI generation, or switch to your Claude subscription there.");
      return;
    }
    setBusy(true);
    try {
      const r = await expandCharacter(cfg, familyOf(model), desc);
      setTags(r.tags);
      setBase({ top: r.top, bottom: r.bottom, shoes: r.shoes });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    dispatch({
      type: "setAi",
      patch: { description: desc, tags: tags || desc, base, model, seed: ai?.seed ?? Math.floor(Math.random() * 1e9) },
      reset: true,
    });
    requestDraw();
    onClose();
  };

  return (
    <Modal
      title="Describe your hero"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!(tags || desc).trim() || !model} onClick={save}>
            Save &amp; draw
          </button>
        </>
      }
    >
      <div className="field">
        <label>In your own words</label>
        <textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. a slim, cheeky young guy with messy white hair, sleepy blue eyes, a little smug" />
      </div>
      <div className="row gap wrap">
        <div className="field grow">
          <label>Image model</label>
          <ModelSelect models={models} value={model} onChange={setModel} />
        </div>
        <button className="btn" disabled={busy || !desc.trim()} onClick={expand} style={{ alignSelf: "flex-end" }}>
          {busy ? "Claude is thinking…" : "✨ Expand with Claude"}
        </button>
      </div>
      {err && <p className="hint warn">{err}</p>}
      <div className="field">
        <label>Prompt tags for your hero (editable)</label>
        <textarea rows={3} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Filled in by Claude, or type tags yourself" />
      </div>
      <div className="row gap wrap">
        {(["top", "bottom", "shoes"] as const).map((k) => (
          <div className="field grow" key={k}>
            <label>Base {k} (when nothing is equipped)</label>
            <input value={base[k]} onChange={(e) => setBase({ ...base, [k]: e.target.value })} />
          </div>
        ))}
      </div>
      <p className="hint">
        Art style words from Settings are added to every picture: <i>{cfg.style || "(none)"}</i>
      </p>
    </Modal>
  );
}

/** Design a new piece of equipment: describe it, Claude writes the prompts, ComfyUI draws the icon. */
export function ForgeModal({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useGame();
  const cfg = aiSettings(state);
  const comfy = useComfy(cfg.comfyUrl);
  const job = useJob();
  const [slot, setSlot] = useState<Slot>("torso");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [model, setModel] = useState(cfg.iconModel);
  const [icon, setIcon] = useState("");
  const [look, setLook] = useState("");
  const [emoji, setEmoji] = useState("✨");
  const [img, setImg] = useState<string | null>(null);
  const [step, setStep] = useState<"" | "claude" | "draw">("");
  const [err, setErr] = useState("");
  const preview = useAiImage(img);
  const ckpt = model || comfy.models.find((m) => familyOf(m) === "sd15") || comfy.models[0] || "";

  const draw = async (tags: string) => {
    setStep("draw");
    try {
      setImg(await generateIcon(state, ckpt, tags));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setStep("");
    }
  };

  const create = async () => {
    setErr("");
    let tags = icon;
    if (!tags) {
      if (claudeReady(cfg)) {
        setStep("claude");
        try {
          const r = await expandItem(cfg, familyOf(ckpt), slot, name, desc);
          setName((n) => n || r.name);
          setIcon(r.icon);
          setLook(r.look);
          setEmoji(r.emoji || "✨");
          tags = r.icon;
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
          setStep("");
          return;
        }
      } else {
        tags = desc;
        setIcon(desc);
        setLook(desc);
      }
    }
    await draw(tags);
  };

  const save = (equip: boolean) => {
    const item: ItemDef = {
      id: `c_${uid().slice(0, 8)}`,
      name: name.trim() || "Custom item",
      icon: emoji,
      kind: "equip",
      rarity: "common",
      price: 0,
      desc: desc.trim(),
      slot,
      stats: {},
      look: look || icon || desc,
      img: img ?? undefined,
      custom: true,
    };
    dispatch({ type: "addCustomItem", item, equip });
    onClose();
  };

  const busy = step !== "" || (!!job && !job.done && !job.error);
  return (
    <Modal
      title="⚒️ Forge an item"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={busy || !(img || desc)} onClick={() => save(false)}>
            Put in bag
          </button>
          <button className="btn primary" disabled={busy || !(img || desc)} onClick={() => save(true)}>
            Save &amp; equip
          </button>
        </>
      }
    >
      <div className="forge">
        <div className="forge-preview">
          {preview ? <img src={preview} alt="" /> : <span style={{ fontSize: 56 }}>{emoji}</span>}
          {img && (
            <button className="btn small" disabled={busy || !comfy.alive} onClick={() => draw(icon || desc)}>
              🎲 Redraw icon
            </button>
          )}
        </div>
        <div className="grow">
          <div className="row gap wrap">
            <div className="field">
              <label>Slot</label>
              <select value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
                {(Object.keys(SLOT_LABEL) as Slot[]).map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field grow">
              <label>Name (optional)</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude can name it" />
            </div>
          </div>
          <div className="field">
            <label>What does it look like?</label>
            <textarea rows={3} value={desc} onChange={(e) => (setDesc(e.target.value), setIcon(""), setLook(""))} placeholder="e.g. an oversized black hoodie with a silver moon print" />
          </div>
          <div className="row gap wrap">
            <div className="field grow">
              <label>Icon model</label>
              <ModelSelect models={comfy.models} value={ckpt} onChange={setModel} />
            </div>
            <button className="btn primary" style={{ alignSelf: "flex-end" }} disabled={busy || !desc.trim() || !comfy.alive || !ckpt} onClick={create}>
              {step === "claude" ? "Claude is thinking…" : step === "draw" ? "Drawing…" : img ? "✨ Recreate" : "✨ Create"}
            </button>
          </div>
          {(icon || look) && (
            <>
              <div className="field">
                <label>Icon prompt (editable)</label>
                <textarea rows={2} value={icon} onChange={(e) => setIcon(e.target.value)} />
              </div>
              <div className="field">
                <label>How it looks on your hero (editable)</label>
                <textarea rows={2} value={look} onChange={(e) => setLook(e.target.value)} />
              </div>
            </>
          )}
          <JobBar job={job} kind="icon" />
          {err && <p className="hint warn">{err}</p>}
          {comfy.alive === false && <ComfyOffline url={cfg.comfyUrl} launcher={cfg.launcher} />}
          <p className="hint">Forged items are cosmetic: they change how your hero looks, not their stats.</p>
        </div>
      </div>
    </Modal>
  );
}
