import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBatcher, replay } from "./batcher";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("createBatcher (R18)", () => {
  it("flushes the accumulated text at most every 50 ms and once more at the end", () => {
    const flush = vi.fn();
    const b = createBatcher(flush, 50);
    for (let i = 0; i < 20; i++) { b.push("x"); vi.advanceTimersByTime(5); } // 100 ms of 5 ms deltas
    expect(flush).toHaveBeenCalledTimes(2);
    expect(flush.mock.calls[0][0]).toBe("x".repeat(10));
    b.push("y");
    b.end();
    expect(flush).toHaveBeenLastCalledWith("x".repeat(20) + "y");
    vi.advanceTimersByTime(200);
    expect(flush).toHaveBeenCalledTimes(3);
  });
  it("cancel clears the pending flush and ignores later deltas", () => {
    const flush = vi.fn();
    const b = createBatcher(flush, 50);
    b.push("a");
    b.cancel();
    b.push("b");
    vi.advanceTimersByTime(500);
    expect(flush).not.toHaveBeenCalled();
  });
});

describe("replay", () => {
  it("streams the program in chunks with the live rhythm and ends with the full text", () => {
    const seen: string[] = [];
    const done = vi.fn();
    const program = "p".repeat(1000);
    replay(program, (t) => seen.push(t), done);
    vi.advanceTimersByTime(1000);
    expect(done).toHaveBeenCalledOnce();
    expect(seen.at(-1)).toBe(program);
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.length).toBeLessThan(10); // ~21 chunks at 8 ms → ~4 batched updates, not 21
  });
  it("cancel stops a replay mid-way", () => {
    const seen: string[] = [];
    const done = vi.fn();
    const cancel = replay("q".repeat(1000), (t) => seen.push(t), done);
    vi.advanceTimersByTime(60);
    cancel();
    const n = seen.length;
    vi.advanceTimersByTime(1000);
    expect(seen.length).toBe(n);
    expect(done).not.toHaveBeenCalled();
  });
});
