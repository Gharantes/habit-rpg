import { useEffect, useRef, type ReactNode } from "react";
import type { Attribute, Reward, Skill } from "../types";

export function Bar({
  value,
  max,
  color,
  label,
  icon,
}: {
  value: number;
  max: number;
  color: string;
  label: string;
  icon: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="bar">
      <div className="bar-head">
        <span>
          {icon} {label}
        </span>
        <span className="bar-num">
          {Math.floor(value)} / {max}
        </span>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // only the top dialog closes, so Escape in a nested one doesn't also drop its parent
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && [...document.querySelectorAll(".modal")].pop() === ref.current && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function RewardChips({ reward, attributes, skills = [] }: { reward: Reward; attributes: Attribute[]; skills?: Skill[] }) {
  return (
    <div className="chips">
      {reward.xp > 0 && <span className="chip xp">+{reward.xp} XP</span>}
      {reward.gold > 0 && <span className="chip gold">+{reward.gold}g</span>}
      {attributes.map((a) =>
        reward.attrs[a.id] ? (
          <span key={a.id} className="chip" style={{ color: a.color, borderColor: a.color + "55" }}>
            +{reward.attrs[a.id]} {a.short}
          </span>
        ) : null,
      )}
      {skills.map((k) =>
        reward.skills?.[k.id] ? (
          <span key={k.id} className="chip" style={{ color: k.color, borderColor: k.color + "55" }} title={`${k.name} skill XP`}>
            {k.icon} +{reward.skills[k.id]}
          </span>
        ) : null,
      )}
    </div>
  );
}

export function Avatar({ src, name, size = 96 }: { src: string | null; name: string; size?: number }) {
  if (src) return <img className="avatar" src={src} alt="" style={{ width: size, height: size }} />;
  return (
    <div className="avatar avatar-default" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {(name.trim()[0] ?? "?").toUpperCase()}
    </div>
  );
}

/** Reads an image file and returns a resized, center-cropped JPEG data URL. */
export function readImage(file: File, w: number, h: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const scale = Math.max(w / img.width, h / img.height);
      const sw = w / scale;
      const sh = h / scale;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = URL.createObjectURL(file);
  });
}
