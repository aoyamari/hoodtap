// /api/generate core with injected dependencies, so tests and the eval gate run the exact same code
// the Edge function runs. Contract: R7 pass-through, R8 strict payload, R9 limits, R23 fail closed.
import { parsePayload, renderUserMessage } from "../../src/domain/request.ts";
import { LIVE_LIMITS, MODEL_PARAMS } from "../../src/domain/params.ts";
import { PROMPT_HASH, SYSTEM_PROMPT } from "../../src/generated/system-prompt.ts";

export type GenerateDeps = {
  env: (name: string) => string | undefined;
  /** Increments today's counter (key = UTC date) and returns the new value. */
  incrementDaily: (utcDate: string) => Promise<number>;
  fetch: typeof fetch;
  now?: () => Date;
  log?: (message: string) => void;
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_r, reject) => { t = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms); })]).finally(() => clearTimeout(t));
}

export function buildModelRequest(model: string, userText: string) {
  return { model, messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userText }], ...MODEL_PARAMS };
}

export async function handleGenerate(req: Request, deps: GenerateDeps): Promise<Response> {
  const log = deps.log ?? ((m: string) => console.error(m));
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > 96 * 1024) return json(413, { error: "request too large" });
  const parsed = parsePayload(await req.text());
  if (!parsed.ok) return json(parsed.status, { error: parsed.error });

  const key = deps.env("DEEPSEEK_API_KEY"), base = deps.env("DEEPSEEK_BASE_URL"), model = deps.env("DEEPSEEK_MODEL");
  if (!key || !base || !model) {
    log("hoodtap generate: model configuration missing");
    return json(503, { error: "live_unavailable" });
  }

  // R9 + R23: count before calling the model; if the counter cannot be read in 2 s, do not call it.
  const cap = Number(deps.env("DAILY_CAP") ?? LIVE_LIMITS.dailyCapDefault) || LIVE_LIMITS.dailyCapDefault;
  const day = (deps.now?.() ?? new Date()).toISOString().slice(0, 10);
  let used: number;
  try {
    used = await withTimeout(deps.incrementDaily(day), LIVE_LIMITS.blobsTimeoutMs);
  } catch (e) {
    log(`hoodtap generate: daily counter unavailable (${(e as Error).message})`);
    return json(503, { error: "live_unavailable" });
  }
  if (used > cap) return json(429, { error: "daily_cap" });

  let upstream: Response;
  try {
    upstream = await deps.fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "text/event-stream" },
      body: JSON.stringify(buildModelRequest(model, renderUserMessage(parsed.payload))),
      signal: req.signal,
    });
  } catch {
    log("hoodtap generate: model request failed");
    return json(502, { error: "upstream_unreachable" });
  }
  if (!upstream.ok || !upstream.body) {
    log(`hoodtap generate: model answered HTTP ${upstream.status}`);
    return json(502, { error: "upstream_error", status: upstream.status });
  }
  return new Response(upstream.body, {
    status: 200,
    headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-hoodtap-prompt": PROMPT_HASH.slice(0, 12) },
  });
}
