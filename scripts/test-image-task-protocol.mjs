import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../lib/image-task-protocol.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { buildApimartImagePayload, apimartImageUsesRatioSize, readImageTaskId, readImageTaskState, buildImageTaskUrl, isApimartImageApi, isWanImageModel } =
  await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

const base = "https://api.apimart.ai/v1";
const taskId = "task_01HX_example";
const url = "https://example.com/result.png";
for (const code of [200, "200", "success"]) {
  assert.equal(readImageTaskId({ code, data: [{ task_id: taskId, status: "processing" }] }), taskId);
}
assert.equal(readImageTaskId({ data: [{ b64_json: "AQID" }] }), undefined);
assert.equal(readImageTaskId({ code: 200, data: [{ task_id: "../../bad" }] }), undefined);
assert.equal(buildImageTaskUrl(base + "/images/generations", taskId), base + "/tasks/" + taskId);
assert.throws(() => buildImageTaskUrl(base, "../bad"), /ID/);
assert.equal(isApimartImageApi(base), true);
assert.equal(isApimartImageApi("https://api.apimart.ai.example.org/v1"), false);
assert.equal(isWanImageModel("wan2.7-image"), true);
assert.equal(isWanImageModel("wan2.7-image-pro"), true);
for (const status of ["submitted", "pending", "processing", "queued", "running"]) {
  assert.deepEqual(readImageTaskState({ code: 200, data: { status } }), { pending: true });
}
assert.deepEqual(readImageTaskState({ code: 200, data: { status: "completed", result: { images: [{ url: [url], revised_prompt: "revised" }] } } }),
  { pending: false, url, revisedPrompt: "revised" });
assert.throws(() => readImageTaskState({ code: 200, data: { status: "failed", error: { message: "provider failure" } } }), /provider failure/);
assert.throws(() => readImageTaskState({ code: 200, data: { status: "cancelled" } }), /取消/);
assert.throws(() => readImageTaskState({ code: 200, data: { status: "completed", result: { images: [] } } }), /URL/);
assert.throws(() => readImageTaskState({ code: 401, error: { message: "unauthorized" } }), /unauthorized/);
assert.deepEqual(buildApimartImagePayload(base, "wan2.7-image", "test", "1024x1024", ["data:image/png;base64,AQID"]),
  { model: "wan2.7-image", prompt: "test", n: 1, size: "1024x1024", image_urls: ["data:image/png;base64,AQID"] });
assert.deepEqual(buildApimartImagePayload(base, "seedream-4.5", "test", "1024x1536", []),
  { model: "seedream-4.5", prompt: "test", n: 1, size: "2:3", resolution: "2K" });
assert.equal(buildApimartImagePayload(base, "seedream-4-0", "test", "1024x1024", []).resolution, "1K");
assert.equal(buildApimartImagePayload(base, "seedream-5-0-lite", "test", "1536x1024", []).size, "3:2");
assert.equal(buildApimartImagePayload(base, "seedream-5-0-pro", "test", "1024x1024", []).size, "1024x1024");
assert.equal(buildApimartImagePayload(base, "seedream-4.5", "test", "auto", []).size, undefined);
assert.equal(buildApimartImagePayload("https://other.example/v1", "seedream-4.5", "test", "1024x1024", []), undefined);
assert.equal(apimartImageUsesRatioSize(base, "seedream-5-0-lite"), true);
assert.equal(apimartImageUsesRatioSize(base, "wan2.7-image"), false);
console.log("Image task protocol regression tests passed.");
