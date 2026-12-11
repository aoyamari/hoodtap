import { describe, expect, it } from "vitest";
import { StreamError, readStream, stripFences } from "./stream";

const sse = (...events: string[]) => new Response(events.map((e) => `data: ${e}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
const delta = (c: string, finish?: string) => JSON.stringify({ model: "m", choices: [{ delta: { content: c }, finish_reason: finish ?? null }] });

describe("readStream", () => {
  it("collects deltas, the finish reason and usage", async () => {
    const seen: string[] = [];
    const r = await readStream(sse(delta("root = "), delta("App()", "stop"), JSON.stringify({ choices: [], usage: { cost: 0.001 } }), "[DONE]"), (d) => seen.push(d));
    expect(r.text).toBe("root = App()");
    expect(seen).toEqual(["root = ", "App()"]);
    expect(r).toMatchObject({ finish: "stop", usage: { cost: 0.001 }, model: "m", done: true });
  });
  it("handles events split across network chunks and CRLF line ends", async () => {
    const body = `data: ${delta("ab")}\r\n\r\ndata: ${delta("cd", "stop")}\r\n\r\ndata: [DONE]\r\n\r\n`;
    const enc = new TextEncoder().encode(body);
    const stream = new ReadableStream({ start(c) { for (let i = 0; i < enc.length; i += 7) c.enqueue(enc.slice(i, i + 7)); c.close(); } });
    expect((await readStream(new Response(stream))).text).toBe("abcd");
  });
  it("rejects a cut stream and a non-stop finish (R14)", async () => {
    await expect(readStream(sse(delta("root"))).catch((e) => e)).resolves.toMatchObject({ kind: "cut" });
    const e = await readStream(sse(delta("root", "length"), "[DONE]")).catch((x) => x);
    expect(e).toBeInstanceOf(StreamError);
    expect(e.kind).toBe("finish");
    expect(e.partial.text).toBe("root");
  });
  it("rejects an HTTP error with its status", async () => {
    await expect(readStream(new Response("{}", { status: 429 }))).rejects.toMatchObject({ kind: "http", status: 429 });
  });
});

describe("stripFences", () => {
  it("removes a code fence, including a partial one while streaming", () => {
    expect(stripFences("```openui\nroot = App()\n```")).toBe("root = App()");
    expect(stripFences("```\nroot = App(")).toBe("root = App(");
    expect(stripFences("root = App()")).toBe("root = App()");
  });
});
