// APIMart-style asynchronous image responses. Never submit a second generation
// just because the initial response contains a task ID rather than pixels.
export function isApimartImageApi(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "api.apimart.ai" || host === "api.apib.ai";
  } catch { return false; }
}

export function isWanImageModel(model: string): boolean {
  return /^wan2\.7-image(?:-pro)?$/i.test(model.trim());
}

// The older Seedream endpoints take aspect ratios, not OpenAI pixel sizes.
// 4.5 and 5.0 Lite have a 2K minimum; 4.0 supports a 1K tier.
export function buildApimartImagePayload(baseUrl: string, model: string, prompt: string, size: string | undefined, references: string[]): Record<string, unknown> | undefined {
  if (!isApimartImageApi(baseUrl)) return undefined;
  const normalized = model.trim().toLowerCase();
  const seedream = /^seedream-(?:4[.-][05]|5[.-]0-(?:lite|pro|flash)|5[.-]5)$/.test(normalized);
  if (!isWanImageModel(model) && !seedream) return undefined;
  const ratioOnly = /^seedream-(?:4[.-][05]|5[.-]0-lite)$/.test(normalized);
  const ratios: Record<string, string> = { "1024x1024": "1:1", "1024x1536": "2:3", "1536x1024": "3:2" };
  const ratio = ratioOnly && size ? ratios[size] : undefined;
  const actualSize = ratio || size;
  return {
    model, prompt, n: 1,
    ...(actualSize && actualSize !== "auto" ? { size: actualSize } : {}),
    ...(ratio ? { resolution: /^seedream-4[.-]0$/.test(normalized) ? "1K" : "2K" } : {}),
    ...(references.length ? { image_urls: references } : {}),
  };
}

export function apimartImageUsesRatioSize(baseUrl: string, model: string): boolean {
  return isApimartImageApi(baseUrl) && /^seedream-(?:4[.-][05]|5[.-]0-lite)$/i.test(model.trim());
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function readImageTaskId(value: unknown): string | undefined {
  const root = record(value);
  const item = record(Array.isArray(root.data) ? root.data[0] : root.data);
  const id = item.task_id;
  return (root.code === 200 || root.code === "200" || root.code === "success")
    && typeof id === "string" && /^task[-_][A-Za-z0-9_-]+$/.test(id) ? id : undefined;
}

export function buildImageTaskUrl(baseUrl: string, taskId: string): string {
  if (!/^task[-_][A-Za-z0-9_-]+$/.test(taskId)) throw new Error("生图任务 ID 无效");
  const base = baseUrl.trim().replace(/\/+$/, "")
    .replace(/\/images\/(?:generations|edits)$/i, "").replace(/\/images$/i, "");
  return `${base}/tasks/${encodeURIComponent(taskId)}`;
}

export type ImageTaskState =
  | { pending: true }
  | { pending: false; url: string; revisedPrompt?: string };

export function readImageTaskState(value: unknown): ImageTaskState {
  const root = record(value);
  const data = record(root.data);
  const error = record(data.error ?? root.error);
  const status = typeof data.status === "string" ? data.status.toLowerCase() : "";
  const message = typeof error.message === "string" ? error.message : "";
  if (root.code !== 200 && root.code !== "200" && root.code !== "success") {
    throw new Error(`生图任务查询失败：${message || String(root.code ?? "未知响应")}`);
  }
  if (["failed", "cancelled", "canceled"].includes(status)) {
    throw new Error(`生图任务${status === "failed" ? "失败" : "已取消"}：${message || status}`);
  }
  if (["submitted", "pending", "processing", "queued", "running", "in_progress"].includes(status)) return { pending: true };
  if (status !== "completed") throw new Error(`未知生图任务状态：${status || "未返回"}`);
  const images = record(data.result).images;
  if (Array.isArray(images)) {
    for (const image of images) {
      const item = record(image);
      const urls = Array.isArray(item.url) ? item.url : [item.url];
      const url = urls.find((entry): entry is string => typeof entry === "string" && /^https?:\/\//i.test(entry));
      if (url) return { pending: false, url, revisedPrompt: typeof item.revised_prompt === "string" ? item.revised_prompt : undefined };
    }
  }
  throw new Error("生图任务已完成，但未返回图片 URL");
}
