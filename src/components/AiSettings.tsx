import { ask } from "../ask";
import { CLAUDE_MODELS } from "../ai/claude";
import { DEFAULT_AI, aiSettings } from "../ai/jobs";
import { profileFor } from "../ai/profiles";
import { share } from "../ai/shared";
import { useComfy } from "../ai/useComfy";
import { useGame } from "../context";
import type { AiSettings } from "../types";
import { ComfyOffline, ModelSelect } from "./AiHero";

export function AiSettingsCard() {
  const { state, dispatch } = useGame();
  const cfg = aiSettings(state);
  const comfy = useComfy(cfg.comfyUrl);
  const set = (p: Partial<AiSettings>) => {
    dispatch({ type: "updateSettings", patch: { ai: { ...cfg, ...p } } });
    share(p);
  };
  const base = state.character.ai?.base ?? {
    top: "",
    bottom: "",
    shoes: "bare feet",
  };

  return (
    <>
      <section className="card span2">
        <h3 className="card-title">🖌️ ComfyUI</h3>
        <p className="hint">Pictures are drawn on this PC by ComfyUI.</p>
        <div className="ai-grid">
          <div className="field">
            <label>ComfyUI address</label>
            <input
              value={cfg.comfyUrl}
              onChange={(e) => set({ comfyUrl: e.target.value })}
            />
            <span className="hint">
              {comfy.alive === null
                ? "Checking…"
                : comfy.alive
                  ? `✅ Connected, ${comfy.models.length} model${comfy.models.length === 1 ? "" : "s"}: ${comfy.models.map((m) => profileFor(m).label.split(" (")[0]).join(", ") || "none yet"}`
                  : "❌ Not running"}
            </span>
          </div>
          <div className="field">
            <label>ComfyUI launcher (.bat)</label>
            <input
              value={cfg.launcher}
              onChange={(e) => set({ launcher: e.target.value })}
            />
            {comfy.alive === false && (
              <ComfyOffline url={cfg.comfyUrl} launcher={cfg.launcher} />
            )}
          </div>
          <div className="field">
            <label>Art style (added to every picture)</label>
            <input
              value={cfg.style}
              onChange={(e) => set({ style: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Default model for item icons</label>
            <ModelSelect
              models={comfy.models}
              value={cfg.iconModel}
              onChange={(iconModel) => set({ iconModel })}
            />
          </div>
        </div>
        <label className="toggle">
          <input
            type="checkbox"
            checked={cfg.autoOnEquip}
            onChange={(e) => set({ autoOnEquip: e.target.checked })}
          />
          <span>Redraw my hero automatically when I equip something new</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={!!cfg.drawQuestCreations} onChange={(e) => set({ drawQuestCreations: e.target.checked })} />
          <span>Draw quest creations with ComfyUI</span>
        </label>
      </section>

      <section className="card span2">
        <h3 className="card-title">✨ Claude</h3>
        <p className="hint">
          Optional. Turns your descriptions into good prompts and merges your
          gear into the hero's prompt.
        </p>
        <div className="ai-grid">
          <div className="field">
            <label>How to reach Claude</label>
            <div className="seg">
              <button
                className={cfg.claudeVia === "code" ? "on" : ""}
                onClick={() => set({ claudeVia: "code" })}
              >
                My Claude subscription
              </button>
              <button
                className={cfg.claudeVia === "api" ? "on" : ""}
                onClick={() => set({ claudeVia: "api" })}
              >
                API key
              </button>
            </div>
            {cfg.claudeVia === "code" ? (
              <span className="hint">
                Runs Claude Code in the background (no tools), billed to the
                plan you're logged into. Needs Claude Code installed and logged
                in.
              </span>
            ) : (
              <>
                <input
                  type="password"
                  value={cfg.claudeKey}
                  placeholder="sk-ant-…"
                  onChange={(e) => set({ claudeKey: e.target.value.trim() })}
                />
                <span className="hint">
                  From console.anthropic.com. API usage is billed separately
                  from a Claude subscription and needs credits there. Stored
                  only in your local save (left out of exports).
                </span>
              </>
            )}
          </div>
          <div className="field">
            <label>Claude model</label>
            <select
              value={cfg.claudeModel}
              onChange={(e) => set({ claudeModel: e.target.value })}
            >
              {CLAUDE_MODELS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <span className="hint">
              {cfg.claudeVia === "code"
                ? "Counts toward your plan's usage limits."
                : "Each prompt costs about a cent or less."}
            </span>
          </div>
          <div className="field span2">
            <label>Quest writing style</label>
            <textarea
              rows={3}
              value={cfg.questTone}
              onChange={(e) => set({ questTone: e.target.value })}
            />
          </div>
          <div className="field span2">
            <label>Guild board instructions</label>
            <textarea
              rows={4}
              value={cfg.questNoticePrompt}
              onChange={(e) => set({ questNoticePrompt: e.target.value })}
            />
            <span className="hint">{"{style}"} = the writing style above, {"{maxRank}"} = highest rank allowed.</span>
          </div>
          <div className="field span2">
            <label>Quest step instructions</label>
            <textarea
              rows={10}
              value={cfg.questStepPrompt}
              onChange={(e) => set({ questStepPrompt: e.target.value })}
            />
            <span className="hint">{"{style}"} = the writing style above, {"{maxSteps}"} = longest a quest may run.</span>
          </div>
          <div className="field span2">
            <button
              onClick={async () =>
                (await ask("Replace the quest style and instructions with the defaults? Your edits will be lost.")) &&
                set({
                  questTone: DEFAULT_AI.questTone,
                  questNoticePrompt: DEFAULT_AI.questNoticePrompt,
                  questStepPrompt: DEFAULT_AI.questStepPrompt,
                })
              }
            >
              ↺ Revert quest prompts to default
            </button>
          </div>
        </div>
      </section>

      <section className="card span2">
        <h3 className="card-title">👕 Hero's base outfit</h3>
        <div className="ai-grid">
          {(["top", "bottom"] as const).map((k) => (
            <div className="field" key={k}>
              <label>Hero's base {k} (when nothing is equipped)</label>
              {/* no reset/redraw: the current pictures stay until you redraw */}
              <input
                value={base[k]}
                onChange={(e) =>
                  dispatch({
                    type: "setAi",
                    patch: { base: { ...base, [k]: e.target.value } },
                  })
                }
              />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
