import { useState } from "react";
import { suggestHeroDescriptions } from "../ai/claude";
import { useGame } from "../context";
import { RedrawModal, WriteHelper } from "./AiHero";
import { Modal } from "./ui";

/** Shown on a fresh game (first launch or "Start a new game"); every field is optional. */
export function CharacterCreation() {
  const { state, dispatch } = useGame();
  const [name, setName] = useState(state.character.name);
  const [gender, setGender] = useState(state.character.ai?.gender ?? "");
  const [desc, setDesc] = useState(state.character.ai?.description ?? "");
  const [helping, setHelping] = useState(false);
  const [drawing, setDrawing] = useState(false);

  const finish = () => dispatch({ type: "finishCreation" });
  const save = () => {
    dispatch({ type: "updateCharacter", patch: { name: name.trim() || state.character.name } });
    dispatch({ type: "setAi", patch: { gender: gender || undefined, description: desc.trim() } });
  };

  // the hero picture is drawn from the saved state, so save first; leaving the drawing dialog ends creation
  if (drawing) return <RedrawModal onClose={finish} />;

  return (
    <Modal
      title="Create your character"
      onClose={finish}
      footer={
        <>
          <button className="btn ghost" onClick={finish} title="Keep the defaults; you can change all of this on the Hero page">
            Skip
          </button>
          <span className="spacer" />
          <button className="btn" disabled={!desc.trim()} title={desc.trim() ? "" : "Describe your hero first"} onClick={() => (save(), setDrawing(true))}>
            🎨 Create image
          </button>
          <button className="btn primary" onClick={() => (save(), finish())}>
            Start adventure
          </button>
        </>
      }
    >
      <div className="field">
        <label>Name</label>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label>Gender</label>
        <select value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="">Not set</option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
      </div>
      <div className="field">
        <label>
          Description{" "}
          <button className="btn small ghost" onClick={() => setHelping(true)}>
            ✨ Help me write it
          </button>
        </label>
        <textarea rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. a slim, cheeky young guy with messy white hair, sleepy blue eyes, a little smug" />
      </div>
      {helping && (
        <WriteHelper
          label="What should Claude expand?"
          initial={desc}
          placeholder="e.g. a cute boy with white fluffy hair, very huggable"
          suggest={(cfg, idea) => suggestHeroDescriptions(cfg, idea, { gender: gender || undefined })}
          onPick={setDesc}
          onClose={() => setHelping(false)}
        />
      )}
    </Modal>
  );
}
