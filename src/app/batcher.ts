// R18: stream deltas reach the Renderer at most every 50 ms, plus one final flush. The Renderer
// re-parses the whole program on every update, so per-token updates cost seconds on a phone.
export type Batcher = { push(delta: string): void; end(): void; cancel(): void; readonly text: string };

export function createBatcher(flush: (text: string) => void, ms = 50): Batcher {
  let text = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  const clear = () => { if (timer) clearTimeout(timer); timer = null; };
  return {
    get text() { return text; },
    push(delta) {
      if (closed) return;
      text += delta;
      if (!timer) timer = setTimeout(() => { timer = null; if (!closed) flush(text); }, ms);
    },
    end() { if (closed) return; clear(); closed = true; flush(text); },
    cancel() { clear(); closed = true; },
  };
}

/**
 * Replays a recorded program with the live rhythm: chunks of `chunk` characters every `every` ms,
 * through the same 50 ms batcher. Returns a cancel function.
 */
export function replay(program: string, onText: (text: string) => void, onDone: () => void, opts: { chunk?: number; every?: number; batchMs?: number } = {}): () => void {
  const { chunk = 48, every = 8, batchMs = 50 } = opts;
  const b = createBatcher(onText, batchMs);
  let i = 0;
  const timer = setInterval(() => {
    if (i >= program.length) {
      clearInterval(timer);
      b.end();
      onDone();
      return;
    }
    b.push(program.slice(i, i + chunk));
    i += chunk;
  }, every);
  return () => { clearInterval(timer); b.cancel(); };
}
