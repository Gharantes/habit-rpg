import { useEffect, useMemo, useRef, useState } from "react";
import { ITEMS } from "../data/items";
import { drawFrame, itemLayers, sheet } from "../sprites/doll";
import type { Appearance } from "../types";
import { useAiImage } from "../ai/images";

/**
 * An item's icon. Wearable items are drawn from the same sprite the hero wears
 * (cropped to the item and recoloured), so the icon matches the look. Other
 * items fall back to their emoji.
 */
export function ItemIcon({ id, size = 32, bodyType = "male", className }: { id: string; size?: number; bodyType?: Appearance["bodyType"]; className?: string }) {
  const it = ITEMS[id];
  const layers = useMemo(() => itemLayers(id, bodyType), [id, bodyType]);
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const aiImg = useAiImage(it?.img);

  useEffect(() => {
    if (!layers.length) return;
    let alive = true;
    Promise.all(layers.map(sheet))
      .then((sheets) => {
        const cv = ref.current;
        if (!alive || !cv) return;
        const off = document.createElement("canvas");
        off.width = off.height = 192;
        const octx = off.getContext("2d", { willReadFrequently: true })!;
        drawFrame(octx, sheets, layers, 0);
        const px = octx.getImageData(0, 0, 192, 192).data;
        let x0 = 192, y0 = 192, x1 = -1, y1 = -1;
        for (let y = 0; y < 192; y++)
          for (let x = 0; x < 192; x++)
            if (px[(y * 192 + x) * 4 + 3] > 0) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
        if (x1 < 0) return setFailed(true);
        const w = x1 - x0 + 1;
        const h = y1 - y0 + 1;
        const ctx = cv.getContext("2d")!;
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.imageSmoothingEnabled = false;
        const fit = (cv.width * 0.9) / Math.max(w, h);
        const s = fit >= 1 ? Math.floor(fit) : fit;
        ctx.drawImage(off, x0, y0, w, h, (cv.width - w * s) / 2, (cv.height - h * s) / 2, w * s, h * s);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [layers]);

  if (!it) return null;
  if (it.img)
    return aiImg ? (
      <img src={aiImg} alt="" className={`item-art ${className ?? ""}`} style={{ width: size, height: size }} draggable={false} />
    ) : (
      <span className={`item-emoji ${className ?? ""}`} style={{ fontSize: size * 0.8, width: size, height: size }}>
        {it.icon}
      </span>
    );
  if (!layers.length || failed)
    return (
      <span className={`item-emoji ${className ?? ""}`} style={{ fontSize: size * 0.8, width: size, height: size }}>
        {it.icon}
      </span>
    );
  const res = size * 2;
  return <canvas ref={ref} width={res} height={res} className={`item-sprite ${className ?? ""}`} style={{ width: size, height: size }} />;
}
