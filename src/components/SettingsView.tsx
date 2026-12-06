import { useEffect, useRef, useState } from "react";
import { useGame } from "../context";
import { uid } from "../game";
import { makeInitialState } from "../seed";
import { exportFile, normalize, saveLocation, serializeForExport } from "../storage";
import type { Attribute, QuestMetric, QuestObjective } from "../types";
import { Avatar, readImage } from "./ui";
import { AiSettingsCard } from "./AiSettings";

const PALETTE = ["#e0685f", "#5fa8e0", "#6fd39a", "#b48ae6", "#e9b44c", "#e58fc0", "#4fd1c5", "#c0c0c0"];

export function SettingsView() {
  const { state, dispatch, today } = useGame();
  const c = state.character;
  const [where, setWhere] = useState("");
  const [msg, setMsg] = useState("");
  const avatarIn = useRef<HTMLInputElement>(null);
  const bannerIn = useRef<HTMLInputElement>(null);
  const importIn = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveLocation().then(setWhere).catch(() => setWhere("unknown"));
  }, []);

  const upload = async (file: File | undefined, key: "avatar" | "banner") => {
    if (!file) return;
    try {
      const url = key === "avatar" ? await readImage(file, 256, 256) : await readImage(file, 1600, 360);
      dispatch({ type: "updateCharacter", patch: { [key]: url } });
    } catch (e) {
      setMsg(String(e));
    }
  };

  const saveAttr = (a: Attribute) => dispatch({ type: "saveAttribute", attr: a });

  return (
    <div className="settings">
      <section className="card">
        <h3 className="card-title">🧙 Character</h3>
        <div className="row gap top">
          <div className="avatar-edit">
            <Avatar src={c.avatar} name={c.name} size={96} />
            <button className="btn small" onClick={() => avatarIn.current?.click()}>
              Upload portrait
            </button>
            {c.avatar && (
              <button className="btn ghost small" onClick={() => dispatch({ type: "updateCharacter", patch: { avatar: null } })}>
                Remove
              </button>
            )}
            <input ref={avatarIn} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0], "avatar")} />
          </div>
          <div className="grow">
            <div className="field">
              <label>Name</label>
              <input value={c.name} onChange={(e) => dispatch({ type: "updateCharacter", patch: { name: e.target.value } })} />
            </div>
            <div className="field">
              <label>Motto</label>
              <input value={c.motto} onChange={(e) => dispatch({ type: "updateCharacter", patch: { motto: e.target.value } })} />
            </div>
            <div className="field">
              <label>Banner image</label>
              <div className="row gap">
                <button className="btn small" onClick={() => bannerIn.current?.click()}>
                  Upload banner
                </button>
                {c.banner && (
                  <button className="btn ghost small" onClick={() => dispatch({ type: "updateCharacter", patch: { banner: null } })}>
                    Remove
                  </button>
                )}
              </div>
              <input ref={bannerIn} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0], "banner")} />
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">🎲 Gameplay</h3>
        <div className="field">
          <label>New day starts at</label>
          <select
            value={state.settings.dayStartHour}
            onChange={(e) => dispatch({ type: "updateSettings", patch: { dayStartHour: Number(e.target.value) } })}
          >
            {Array.from({ length: 13 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, "0")}:00{h === 0 ? " (midnight)" : ""}
              </option>
            ))}
          </select>
          <p className="hint">Night owl? Push the day boundary later so 1 AM still counts as “today”. Current game day: {today}.</p>
        </div>
        <div className="field">
          <label className="toggle">
            <input
              type="checkbox"
              checked={state.settings.restMode}
              onChange={(e) => dispatch({ type: "updateSettings", patch: { restMode: e.target.checked } })}
            />
            <span>Rest mode: missed dailies don't cost health (holidays, sick days)</span>
          </label>
        </div>

        <div className="field">
          <label>Max health</label>
          <input
            type="number"
            className="num"
            min={1}
            value={c.maxHp}
            onChange={(e) => dispatch({ type: "updateCharacter", patch: { maxHp: Number(e.target.value) || 1 } })}
          />
        </div>
        <div className="hint rules">
          <b>Rules of the realm</b>
          <br />• Each level needs a bit more XP than the last. Leveling up fully restores health.
          <br />• Dailies give +2% XP & gold per streak day (max +50%).
          <br />• Every attribute level costs 5 more points than the previous one.
          <br />• At 0 HP you faint: you lose this level's XP and 10% of your gold.
        </div>
      </section>

      <section className="card span2">
        <h3 className="card-title">✨ Attributes</h3>
        <p className="hint">These are the stats your tasks can raise. Rename them, recolor them, or invent your own (Creativity, Discipline, Cooking…).</p>
        <div className="attr-edit-list">
          {state.attributes.map((a) => (
            <div key={a.id} className="attr-edit">
              <input className="icon-custom" value={a.icon} maxLength={4} onChange={(e) => saveAttr({ ...a, icon: e.target.value })} />
              <input value={a.name} onChange={(e) => saveAttr({ ...a, name: e.target.value })} placeholder="Name" />
              <input
                className="short"
                value={a.short}
                maxLength={4}
                onChange={(e) => saveAttr({ ...a, short: e.target.value.toUpperCase() })}
                placeholder="ABR"
              />
              <input type="color" value={a.color} onChange={(e) => saveAttr({ ...a, color: e.target.value })} />
              <span className="muted">{c.attrs[a.id] ?? 0} pts</span>
              <button
                className="icon-btn"
                title="Delete attribute"
                onClick={() =>
                  confirm(`Delete ${a.name}? Its points and all task rewards for it will be removed.`) &&
                  dispatch({ type: "deleteAttribute", id: a.id })
                }
              >
                🗑
              </button>
            </div>
          ))}
        </div>
        <button
          className="btn small"
          onClick={() =>
            saveAttr({
              id: uid(),
              name: "New Attribute",
              short: "NEW",
              icon: "🔹",
              color: PALETTE[state.attributes.length % PALETTE.length],
            })
          }
        >
          ＋ Add attribute
        </button>
      </section>

      <section className="card">
        <h3 className="card-title">🛠️ Skills</h3>
        <p className="hint">Skills level up from the skill XP your tasks grant (Programming, Cooking, Guitar…).</p>
        <div className="attr-edit-list">
          {state.skills.map((k) => (
            <div key={k.id} className="attr-edit">
              <input className="icon-custom" value={k.icon} maxLength={4} onChange={(e) => dispatch({ type: "saveSkill", skill: { ...k, icon: e.target.value } })} />
              <input value={k.name} onChange={(e) => dispatch({ type: "saveSkill", skill: { ...k, name: e.target.value } })} placeholder="Name" />
              <input type="color" value={k.color} onChange={(e) => dispatch({ type: "saveSkill", skill: { ...k, color: e.target.value } })} />
              <span className="muted">{c.skillXp[k.id] ?? 0} XP</span>
              <button
                className="icon-btn"
                title="Delete skill"
                onClick={() => confirm(`Delete ${k.name}? Its XP and task rewards for it are removed.`) && dispatch({ type: "deleteSkill", id: k.id })}
              >
                🗑
              </button>
            </div>
          ))}
        </div>
        <button
          className="btn small"
          onClick={() =>
            dispatch({ type: "saveSkill", skill: { id: uid(), name: "New Skill", icon: "🔸", color: PALETTE[state.skills.length % PALETTE.length] } })
          }
        >
          ＋ Add skill
        </button>
      </section>

      <section className="card">
        <h3 className="card-title">📜 Daily Quest</h3>
        <label className="toggle">
          <input
            type="checkbox"
            checked={state.settings.dailyQuestEnabled}
            onChange={(e) => dispatch({ type: "updateSettings", patch: { dailyQuestEnabled: e.target.checked } })}
          />
          <span>Enabled: failing it costs 10 HP and halves XP & gold until the next one is cleared</span>
        </label>
        <div className="attr-edit-list">
          {state.dailyQuest.objectives.map((o, i) => {
            const set = (p: Partial<QuestObjective>) =>
              dispatch({ type: "saveQuestObjectives", objectives: state.dailyQuest.objectives.map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return (
              <div key={o.id} className="attr-edit">
                <input value={o.title} onChange={(e) => set({ title: e.target.value })} placeholder="Objective" />
                <select value={o.metric} onChange={(e) => set({ metric: e.target.value as QuestMetric })} style={{ width: 150 }}>
                  <option value="tasks">Tasks completed</option>
                  <option value="xp">XP earned</option>
                  <option value="habitUps">Good habit taps</option>
                  <option value="manual">Manual counter</option>
                </select>
                <input
                  type="number"
                  className="num"
                  min={1}
                  value={o.target}
                  onChange={(e) => set({ target: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                />
                <button
                  className="icon-btn"
                  title="Remove"
                  onClick={() => dispatch({ type: "saveQuestObjectives", objectives: state.dailyQuest.objectives.filter((_, j) => j !== i) })}
                >
                  🗑
                </button>
              </div>
            );
          })}
        </div>
        <button
          className="btn small"
          onClick={() =>
            dispatch({
              type: "saveQuestObjectives",
              objectives: [...state.dailyQuest.objectives, { id: uid(), title: "Push-ups", metric: "manual", target: 20 }],
            })
          }
        >
          ＋ Add objective
        </button>
        <p className="hint">Tracked objectives fill in by themselves; manual counters get +/− buttons on the Quests tab.</p>
      </section>

      <AiSettingsCard />

      <section className="card span2">
        <h3 className="card-title">💾 Save Data</h3>
        <p className="hint">
          Autosaved to <code>{where}</code> (the previous save is kept as <code>save.bak.json</code> next to it).
        </p>
        <div className="row gap wrap">
          <button
            className="btn"
            onClick={async () => {
              try {
                const p = await exportFile(serializeForExport(state), `habit-rpg-${today}.json`);
                setMsg(`Exported to ${p}`);
              } catch (e) {
                setMsg(`Export failed: ${e}`);
              }
            }}
          >
            Export save
          </button>
          <button className="btn" onClick={() => importIn.current?.click()}>
            Import save…
          </button>
          <input
            ref={importIn}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const next = normalize(JSON.parse(await f.text()));
                if (!confirm("Replace your current progress with this save?")) return;
                dispatch({ type: "replace", state: next });
                setMsg("Save imported.");
              } catch (err) {
                setMsg(`Import failed: ${err instanceof Error ? err.message : err}`);
              }
            }}
          />
          <span className="spacer" />
          <button
            className="btn danger"
            onClick={() => {
              if (!confirm("Start over? This erases your character, tasks and history.")) return;
              if (!confirm("Really? Consider exporting first. This cannot be undone.")) return;
              dispatch({ type: "replace", state: makeInitialState() });
              setMsg("New game started.");
            }}
          >
            Start a new game
          </button>
        </div>
        {msg && <p className="msg">{msg}</p>}
      </section>
    </div>
  );
}
