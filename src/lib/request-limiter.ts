export interface RequestLimitState {
  count: number;
  resetAt: number;
}

export interface RequestLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

// 固定窓の状態だけを保持し、要求の内容や識別子は保存しない。
export function checkRequestLimit(
  state: RequestLimitState,
  limit: number,
  windowMs: number,
  now: number,
) {
  if (
    !Number.isSafeInteger(limit) ||
    limit <= 0 ||
    !Number.isSafeInteger(windowMs) ||
    windowMs <= 0 ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    !Number.isSafeInteger(now + windowMs)
  ) {
    throw new Error("Invalid rate limit parameters");
  }

  const current = now >= state.resetAt ? { count: 0, resetAt: now + windowMs } : state;
  const allowed = current.count < limit;
  const count = current.count + (allowed ? 1 : 0);
  return {
    state: { count, resetAt: current.resetAt },
    result: { allowed, remaining: Math.max(0, limit - count), resetAt: current.resetAt },
  };
}
