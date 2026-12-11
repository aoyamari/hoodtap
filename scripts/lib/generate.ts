// Calls the real /api/generate code in-process (same validation, template, prompt and locked
// parameters as the Edge function), reading the key from the environment the caller loaded.
import { handleGenerate } from "../../netlify/shared/generate-core";
import { readStream, stripFences, type StreamResult } from "../../src/domain/stream";
import type { EvidencePayload } from "../../src/domain/request";

export function requireModelEnv() {
  const missing = ["DEEPSEEK_API_KEY", "DEEPSEEK_BASE_URL", "DEEPSEEK_MODEL"].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`model environment not loaded (${missing.join(", ")} missing); load it with: set -a; . ~/.config/hoodtap/deepseek.env >/dev/null 2>&1; set +a`);
}

let calls = 0;
export async function generate(payload: EvidencePayload): Promise<StreamResult & { program: string }> {
  const req = new Request("http://127.0.0.1/api/generate", { method: "POST", body: JSON.stringify(payload), headers: { "content-type": "application/json" } });
  const t0 = performance.now();
  const res = await handleGenerate(req, {
    env: (n) => process.env[n],
    incrementDaily: async () => ++calls,
    fetch,
    log: (m) => console.error(m),
  });
  if (!res.ok) throw new Error(`generate answered HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const r = await readStream(res, undefined, () => performance.now(), t0);
  return { ...r, program: stripFences(r.text) };
}
