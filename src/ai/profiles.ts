// How to prompt each family of image model. Picked from the checkpoint's file name,
// so any model dropped into ComfyUI's models/checkpoints folder shows up and works.

export type Family = "animagine" | "illustrious" | "pony" | "sdxl" | "sd15";

export interface Profile {
  family: Family;
  label: string;
  /** added at the start of every positive prompt */
  prefix: string;
  /** added at the end of every positive prompt */
  suffix: string;
  negative: string;
  hero: { w: number; h: number };
  icon: { w: number; h: number };
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  /** "CLIP skip 2", which anime SD1.5 / Pony models expect */
  clipSkip: boolean;
  /** rough seconds per image on an 8 GB card, for the UI */
  seconds: number;
}

const BAD = "lowres, bad anatomy, bad hands, extra fingers, missing fingers, extra limbs, text, error, cropped, signature, watermark, username, blurry, jpeg artifacts";

const PROFILES: Record<Family, Omit<Profile, "family">> = {
  animagine: {
    label: "Animagine XL (anime)",
    prefix: "",
    suffix: "masterpiece, high score, great score, absurdres",
    negative: `${BAD}, worst quality, low quality, low score, bad score, average score`,
    hero: { w: 832, h: 1216 },
    icon: { w: 1024, h: 1024 },
    steps: 26,
    cfg: 5.5,
    sampler: "euler_ancestral",
    scheduler: "normal",
    clipSkip: false,
    seconds: 50,
  },
  illustrious: {
    label: "Illustrious / NoobAI XL (anime)",
    prefix: "",
    suffix: "masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest",
    negative: `${BAD}, worst quality, low quality, displeasing, very displeasing`,
    hero: { w: 832, h: 1216 },
    icon: { w: 1024, h: 1024 },
    steps: 26,
    cfg: 5.5,
    sampler: "euler_ancestral",
    scheduler: "normal",
    clipSkip: false,
    seconds: 50,
  },
  pony: {
    label: "Pony Diffusion V6 XL (anime/cartoon)",
    prefix: "score_9, score_8_up, score_7_up, source_anime,",
    suffix: "",
    negative: `${BAD}, score_4, score_5, score_6, 3d, realistic`,
    hero: { w: 832, h: 1216 },
    icon: { w: 1024, h: 1024 },
    steps: 26,
    cfg: 7,
    sampler: "euler_ancestral",
    scheduler: "normal",
    clipSkip: true,
    seconds: 50,
  },
  sdxl: {
    label: "SDXL model",
    prefix: "",
    suffix: "high quality, detailed",
    negative: `${BAD}, worst quality, low quality`,
    hero: { w: 832, h: 1216 },
    icon: { w: 1024, h: 1024 },
    steps: 26,
    cfg: 6,
    sampler: "dpmpp_2m",
    scheduler: "karras",
    clipSkip: false,
    seconds: 50,
  },
  sd15: {
    label: "SD 1.5 model (fast, lower detail)",
    prefix: "",
    suffix: "masterpiece, best quality",
    negative: `${BAD}, worst quality, low quality, deformed`,
    hero: { w: 512, h: 768 },
    icon: { w: 512, h: 512 },
    steps: 24,
    cfg: 7,
    sampler: "dpmpp_2m",
    scheduler: "karras",
    clipSkip: false,
    seconds: 8,
  },
};

export function familyOf(ckpt: string): Family {
  const n = ckpt.toLowerCase();
  if (n.includes("pony")) return "pony";
  if (n.includes("animagine")) return "animagine";
  if (n.includes("illustrious") || n.includes("noob")) return "illustrious";
  if (/xl|sdxl/.test(n)) return "sdxl";
  return "sd15";
}

export function profileFor(ckpt: string): Profile {
  const family = familyOf(ckpt);
  return { family, ...PROFILES[family] };
}

/** "animagine-xl-4.0-opt.safetensors" -> "animagine-xl-4.0-opt" */
export const modelName = (ckpt: string) => ckpt.replace(/\.(safetensors|ckpt)$/i, "").replace(/^.*[\\/]/, "");

/** Fixed framing for the hero picture (full body, plain background). */
export const HERO_FRAMING = "solo, full body, standing, front view, looking at viewer, simple background, white background";
export const HERO_NEGATIVE = "multiple views, out of frame, cut off feet, close-up, portrait";
export const ICON_FRAMING = "no humans, still life, object focus, single object, centered, simple background, white background, game item icon";
export const ICON_NEGATIVE = "person, 1boy, 1girl, hands, multiple objects, text";
// monsters can be people, so no "no humans"; their own tags say what the creature is
export const MONSTER_FRAMING = "solo, full body, centered, simple background, white background, game enemy";
export const MONSTER_NEGATIVE = "multiple views, cropped, out of frame, text";
