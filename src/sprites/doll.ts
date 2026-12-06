// Paper-doll compositing for LPC sprites: picks the layers for an outfit,
// palette-swaps them (skin, hair, eyes, cloth, metal) and caches the results.
import { ITEMS } from "../data/items";
import type { Appearance, Slot } from "../types";
import manifestJson from "./manifest.json";
import palettesJson from "./palettes.json";

export type Anim = "idle" | "walk" | "slash" | "thrust" | "spellcast" | "hurt";
type SheetAnim = Exclude<Anim, "idle">;

interface Layer {
  src: string;
  size: number;
  frames: number;
  z: number;
}
interface Piece {
  material: string | null;
  base: string | null;
  layers: Record<string, Record<SheetAnim, Layer[]>>;
}

const MANIFEST = manifestJson as unknown as Record<string, Piece>;
export const PALETTES = palettesJson as Record<string, Record<string, string[]>>;

export const SKINS = ["light", "amber", "olive", "taupe", "bronze", "brown", "black", "pale_green", "lavender", "blue"];
export const HAIR_COLORS = ["black", "raven", "dark_brown", "chestnut", "light_brown", "ginger", "redhead", "blonde", "platinum", "white", "gray", "pink", "purple", "blue", "green"];
export const EYE_COLORS = ["brown", "blue", "green", "gray", "purple", "red", "orange", "yellow"];
export const HAIR_STYLES: [string, string][] = [
  ["hair_messy", "Messy"],
  ["hair_plain", "Plain"],
  ["hair_bob", "Bob"],
  ["hair_pixie", "Pixie"],
  ["hair_ponytail", "Ponytail"],
  ["hair_long", "Long"],
  ["hair_spiked", "Spiked"],
  ["hair_buzzcut", "Buzzcut"],
];

export interface DrawLayer {
  layer: Layer;
  map: [string, string][];
}

export interface DollSpec {
  appearance: Appearance;
  equipment: Partial<Record<Slot, string>>;
}

function pairs(material: string, base: string, target: string): [string, string][] {
  const from = PALETTES[material]?.[base];
  const to = PALETTES[material]?.[target];
  if (!from || !to || base === target) return [];
  return from.map((c, i) => [c.toLowerCase(), (to[i] ?? to[to.length - 1]).toLowerCase()]);
}

/** The attack animation an outfit uses (from its weapon). */
export function attackAnim(spec: DollSpec): SheetAnim {
  const w = spec.equipment.weapon ? ITEMS[spec.equipment.weapon] : undefined;
  return w?.anim ?? "slash";
}

export function layersFor(spec: DollSpec, anim: Anim): DrawLayer[] {
  const a = spec.appearance;
  const bt = a.bodyType;
  const sheet: SheetAnim = anim === "idle" ? "walk" : anim;
  const out: (DrawLayer & { z: number })[] = [];

  const add = (pieceId: string, map: [string, string][]) => {
    const p = MANIFEST[pieceId];
    if (!p) return;
    let ls = p.layers[bt]?.[sheet];
    // pieces without this animation fall back to their walk pose
    if (!ls?.length && sheet !== "walk" && sheet !== "hurt") ls = p.layers[bt]?.walk;
    for (const layer of ls ?? []) out.push({ layer, map, z: layer.z });
  };

  const skin = pairs("body", "light", a.skin);
  add("body", skin);
  add(bt === "female" ? "head_female" : "head_male", [...skin, ...pairs("eye", "blue", a.eyeColor)]);
  if (!spec.equipment.head || !/helm|barbuta/.test(spec.equipment.head)) {
    add(a.hairStyle, pairs("hair", "orange", a.hairColor));
  }
  for (const id of Object.values(spec.equipment)) {
    const it = id ? ITEMS[id] : undefined;
    if (!it?.sprite) continue;
    const p = MANIFEST[it.sprite.piece];
    const map = p?.material && p.base && it.sprite.color ? pairs(p.material, p.base, it.sprite.color) : [];
    add(it.sprite.piece, map);
  }
  return out.sort((x, y) => x.z - y.z);
}

/** Just one item's layers (standing pose), recoloured as it is worn. */
export function itemLayers(itemId: string, bodyType: Appearance["bodyType"]): DrawLayer[] {
  const it = ITEMS[itemId];
  const p = it?.sprite ? MANIFEST[it.sprite.piece] : undefined;
  if (!it?.sprite || !p) return [];
  const map = p.material && p.base && it.sprite.color ? pairs(p.material, p.base, it.sprite.color) : [];
  const by = p.layers[bodyType] ?? Object.values(p.layers)[0];
  const ls = by?.walk?.length ? by.walk : (Object.values(by ?? {}).find((l) => l.length) ?? []);
  return [...ls].sort((a, b) => a.z - b.z).map((layer) => ({ layer, map }));
}

// ------------------------------------------------------------- image cache

const cache = new Map<string, Promise<HTMLCanvasElement>>();

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("sprite " + src));
    img.src = src;
  });
}

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export function sheet(d: DrawLayer): Promise<HTMLCanvasElement> {
  const key = d.layer.src + "|" + d.map.map((p) => p.join(">")).join(",");
  let p = cache.get(key);
  if (!p) {
    p = loadImage(d.layer.src).then((img) => {
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      if (d.map.length) {
        const lut = new Map<number, number[]>();
        for (const [f, t] of d.map) {
          const [r, g, b] = hex(f);
          lut.set((r << 16) | (g << 8) | b, hex(t));
        }
        const data = ctx.getImageData(0, 0, c.width, c.height);
        const px = data.data;
        for (let i = 0; i < px.length; i += 4) {
          if (!px[i + 3]) continue;
          const to = lut.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
          if (to) {
            px[i] = to[0];
            px[i + 1] = to[1];
            px[i + 2] = to[2];
          }
        }
        ctx.putImageData(data, 0, 0);
      }
      return c;
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Frames in an animation (from the body layer). */
export function frameCount(layers: DrawLayer[], anim: Anim) {
  if (anim === "idle") return 1;
  return Math.max(1, ...layers.filter((l) => l.layer.size === 64).map((l) => l.layer.frames));
}

/**
 * Draws one frame onto a 192×192 logical canvas with the 64px character
 * centred at (64, 64), leaving room for oversize weapon swings.
 */
export function drawFrame(ctx: CanvasRenderingContext2D, sheets: HTMLCanvasElement[], layers: DrawLayer[], frame: number) {
  ctx.clearRect(0, 0, 192, 192);
  layers.forEach((l, i) => {
    const s = sheets[i];
    if (!s) return;
    const size = l.layer.size;
    const f = Math.min(frame, l.layer.frames - 1);
    const off = 64 - (size - 64) / 2;
    ctx.drawImage(s, f * size, 0, size, size, off, off, size, size);
  });
}
