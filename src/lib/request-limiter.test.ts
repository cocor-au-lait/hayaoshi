import { describe, expect, test } from "bun:test";
import { checkRequestLimit } from "./request-limiter";

describe("固定窓のリクエスト制限", () => {
  test("上限まで許可し、その後は窓を延長せず拒否する", () => {
    const first = checkRequestLimit({ count: 0, resetAt: 0 }, 2, 1000, 100);
    expect(first.result).toEqual({ allowed: true, remaining: 1, resetAt: 1100 });
    const second = checkRequestLimit(first.state, 2, 1000, 200);
    expect(second.result).toEqual({ allowed: true, remaining: 0, resetAt: 1100 });
    const denied = checkRequestLimit(second.state, 2, 1000, 300);
    expect(denied.result).toEqual({ allowed: false, remaining: 0, resetAt: 1100 });
    expect(denied.state).toEqual(second.state);
    expect(first.state).toEqual({ count: 1, resetAt: 1100 });
  });

  test("期限ちょうどで新しい窓を開始する", () => {
    const next = checkRequestLimit({ count: 2, resetAt: 1100 }, 2, 1000, 1100);
    expect(next).toEqual({
      state: { count: 1, resetAt: 2100 },
      result: { allowed: true, remaining: 1, resetAt: 2100 },
    });
  });

  test("不正な制限値と時刻を拒否する", () => {
    const state = { count: 0, resetAt: 0 };
    for (const [limit, windowMs, now] of [
      [0, 1, 0],
      [1.5, 1, 0],
      [1, 0, 0],
      [1, Infinity, 0],
      [1, 1, -1],
      [1, 1, Number.MAX_SAFE_INTEGER],
    ]) {
      expect(() => checkRequestLimit(state, limit!, windowMs!, now!)).toThrow();
    }
  });
});
