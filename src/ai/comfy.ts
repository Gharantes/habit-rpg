// Minimal ComfyUI API client: list models, queue a text-to-image workflow,
// follow its progress over the websocket and fetch the finished picture.
// ComfyUI must run with --enable-cors-header so the app can call it.
import { profileFor } from "./profiles";

export interface GenRequest {
  ckpt: string;
  positive: string;
  negative: string;
  width: number;
  height: number;
  seed: number;
}

const trim = (url: string) => url.replace(/\/+$/, "");

export async function comfyAlive(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${trim(url)}/system_stats`, { signal: AbortSignal.timeout(2500) });
    return r.ok;
  } catch {
    return false;
  }
}

/** Checkpoint files installed in ComfyUI/models/checkpoints. */
export async function listCheckpoints(url: string): Promise<string[]> {
  const r = await fetch(`${trim(url)}/object_info/CheckpointLoaderSimple`);
  if (!r.ok) throw new Error(`ComfyUI answered ${r.status}`);
  const j = await r.json();
  return (j?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] as string[]) ?? [];
}

/** The API-format graph: checkpoint -> prompts -> sampler -> decode -> save. */
export function workflow(req: GenRequest) {
  const p = profileFor(req.ckpt);
  const clip: [string, number] = p.clipSkip ? ["10", 0] : ["4", 1];
  const g: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {
    "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: req.ckpt } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: req.positive, clip } },
    "7": { class_type: "CLIPTextEncode", inputs: { text: req.negative, clip } },
    "5": { class_type: "EmptyLatentImage", inputs: { width: req.width, height: req.height, batch_size: 1 } },
    "3": {
      class_type: "KSampler",
      inputs: {
        seed: req.seed,
        steps: p.steps,
        cfg: p.cfg,
        sampler_name: p.sampler,
        scheduler: p.scheduler,
        denoise: 1,
        model: ["4", 0],
        positive: ["6", 0],
        negative: ["7", 0],
        latent_image: ["5", 0],
      },
    },
    "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "habitrpg", images: ["8", 0] } },
  };
  if (p.clipSkip) g["10"] = { class_type: "CLIPSetLastLayer", inputs: { stop_at_clip_layer: -2, clip: ["4", 1] } };
  return g;
}

export class ComfyError extends Error {}

/**
 * Runs one generation. Resolves with the PNG as base64.
 * `onProgress` gets 0..1 while sampling.
 */
export async function generate(url: string, req: GenRequest, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<string> {
  const base = trim(url);
  const clientId = crypto.randomUUID();
  let ws: WebSocket | null = null;
  try {
    ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws?clientId=${clientId}`);
  } catch {
    ws = null; // progress is optional; we still poll for the result
  }

  const res = await fetch(`${base}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow(req), client_id: clientId }),
  });
  const queued = await res.json().catch(() => ({}));
  if (!res.ok || !queued.prompt_id) {
    ws?.close();
    const nodeErr = queued?.node_errors && Object.keys(queued.node_errors).length ? JSON.stringify(queued.node_errors) : "";
    const why = queued?.error?.message || nodeErr || `HTTP ${res.status}`;
    throw new ComfyError(`ComfyUI rejected the job: ${why}`);
  }
  const promptId: string = queued.prompt_id;

  if (ws) {
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      try {
        const m = JSON.parse(ev.data);
        if (m.type === "progress" && m.data?.prompt_id === promptId) onProgress?.(m.data.value / m.data.max);
      } catch {
        /* binary previews etc. */
      }
    };
  }

  const onAbort = () => fetch(`${base}/interrupt`, { method: "POST" }).catch(() => {});
  signal?.addEventListener("abort", onAbort);
  try {
    // poll history until the job is done (simple and survives websocket hiccups)
    for (;;) {
      if (signal?.aborted) throw new ComfyError("Cancelled");
      await new Promise((r) => setTimeout(r, 1000));
      const h = await fetch(`${base}/history/${promptId}`).then((r) => r.json()).catch(() => null);
      const job = h?.[promptId];
      if (!job) continue;
      if (job.status?.status_str === "error") {
        const msg = job.status?.messages?.find((x: [string, { exception_message?: string }]) => x[0] === "execution_error")?.[1]?.exception_message;
        throw new ComfyError(`Generation failed: ${msg ?? "unknown error"}`);
      }
      const img = job.outputs?.["9"]?.images?.[0];
      if (!img) continue;
      const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder ?? "", type: img.type ?? "output" });
      const blob = await fetch(`${base}/view?${q}`).then((r) => r.blob());
      onProgress?.(1);
      return await blobToBase64(blob);
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    ws?.close();
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
