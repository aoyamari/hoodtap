// Reading the model's SSE stream (OpenAI-compatible chat completions) and cleaning the program text.
// Used by the eval gate and the preset recorder in Node, and by the live path in the browser.

export type StreamResult = {
  text: string;
  finish: string | null;
  usage: Record<string, unknown> | null;
  model: string | null;
  firstTokenMs: number | null;
  ms: number;
  done: boolean;
};

export class StreamError extends Error {
  constructor(public kind: "http" | "cut" | "finish", message: string, public status?: number, public partial?: StreamResult) {
    super(message);
    this.name = "StreamError";
  }
}

/** Remove a Markdown code fence around the program, also while it is still streaming. */
export function stripFences(text: string): string {
  return text.replace(/^\s*```[a-zA-Z-]*[ \t]*\n/, "").replace(/\n?```\s*$/, "");
}

/**
 * Reads the whole stream, calling onDelta for each content delta. Throws StreamError when the stream
 * ends without [DONE] ("cut") or with a finish reason other than "stop" ("finish"), per R14.
 */
export async function readStream(res: Response, onDelta?: (delta: string, text: string) => void, now: () => number = () => performance.now(), startedAt?: number): Promise<StreamResult> {
  // startedAt: when the request was sent, so first-token and total times match what the user waits
  const t0 = startedAt ?? now();
  const out: StreamResult = { text: "", finish: null, usage: null, model: null, firstTokenMs: null, ms: 0, done: false };
  if (!res.ok || !res.body) throw new StreamError("http", `HTTP ${res.status}`, res.status);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const line = (raw: string) => {
    if (!raw.startsWith("data:")) return;
    const data = raw.slice(5).trim();
    if (data === "[DONE]") { out.done = true; return; }
    let ev: any;
    try { ev = JSON.parse(data); } catch { return; }
    if (ev.model) out.model = String(ev.model);
    if (ev.usage) out.usage = ev.usage;
    const ch = ev.choices?.[0];
    const delta = ch?.delta?.content;
    if (typeof delta === "string" && delta) {
      if (out.firstTokenMs == null) out.firstTokenMs = Math.round(now() - t0);
      out.text += delta;
      onDelta?.(delta, out.text);
    }
    if (ch?.finish_reason) out.finish = String(ch.finish_reason);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      line(buf.slice(0, i).replace(/\r$/, ""));
      buf = buf.slice(i + 1);
    }
  }
  if (buf) line(buf);
  out.ms = Math.round(now() - t0);
  if (!out.done) throw new StreamError("cut", "the stream ended early", undefined, out);
  if (out.finish !== "stop") throw new StreamError("finish", `the model stopped with "${out.finish ?? "no reason"}"`, undefined, out);
  return out;
}
