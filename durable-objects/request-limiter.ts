import { defineDurableState } from "void/durable";
import { checkRequestLimit } from "../src/lib/request-limiter";
import type { RequestLimitResult } from "../src/lib/request-limiter";

// 同一の制限対象とポリシーには同じインスタンス名を使い、機密値を名前に含めない。
// Void は同一インスタンスのメソッドを直列化し、成功時に状態を保存する。
export const RequestLimiter = defineDurableState({
  initialState: { count: 0, resetAt: 0 },
  methods: {
    consume(context, limit: number, windowMs: number): RequestLimitResult {
      const next = checkRequestLimit(context.state, limit, windowMs, Date.now());
      context.state = next.state;
      return next.result;
    },
  },
});

export default RequestLimiter;
