// OpenAI-compatible client for the DeepSeek endpoint configured in ~/.config/hoodtap/deepseek.env.
// The key is read from the environment only; nothing here prints it or the base URL.
const BASE = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
const KEY = process.env.DEEPSEEK_API_KEY;
export const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";
if (!KEY) throw new Error("DEEPSEEK_API_KEY missing (source ~/.config/hoodtap/deepseek.env first)");
export async function chat({ messages, max_tokens = 8000, temperature = 0.2, json = false, stream = false, onDelta, extra = {} }) {
  const t0 = performance.now();
  const body = { model: MODEL, messages, max_tokens, temperature, stream, ...extra };
  if (json) body.response_format = { type: "json_object" };
  if (stream) body.stream_options = { include_usage: true };
  const r = await fetch(BASE + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + KEY }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  if (!stream) {
    const d = await r.json();
    return { text: d.choices?.[0]?.message?.content ?? "", reasoningChars: (d.choices?.[0]?.message?.reasoning_content ?? "").length, model: d.model, usage: d.usage, finish: d.choices?.[0]?.finish_reason, ms: Math.round(performance.now() - t0) };
  }
  let text = "", reasoningChars = 0, model = null, usage = null, finish = null, firstTokenMs = null, buf = "";
  const dec = new TextDecoder();
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      model = j.model ?? model; if (j.usage) usage = j.usage;
      const ch = j.choices?.[0]; if (!ch) continue;
      if (ch.finish_reason) finish = ch.finish_reason;
      const d = ch.delta ?? {};
      if (d.reasoning_content) reasoningChars += d.reasoning_content.length;
      if (d.content) { if (firstTokenMs == null) firstTokenMs = Math.round(performance.now() - t0); text += d.content; onDelta?.(d.content); }
    }
  }
  return { text, reasoningChars, model, usage, finish, firstTokenMs, ms: Math.round(performance.now() - t0) };
}
