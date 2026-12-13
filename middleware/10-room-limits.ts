import { defineMiddleware } from "void";
import { RequestLimiter } from "../durable-objects/request-limiter";

export default defineMiddleware(async (context, next) => {
  const path = new URL(context.req.url).pathname;
  if (
    !import.meta.env.DEV &&
    (path.startsWith("/api/room/") || path.startsWith("/api/host/rooms"))
  ) {
    // 認証前の存在確認や接続も含め、アプリ全体のアクセス量に上限を設ける。
    const result = await RequestLimiter.get("room-requests-daily").consume(
      5000,
      24 * 60 * 60 * 1000,
    );
    if (!result.allowed) {
      return context.json({ error: "本日の利用上限に達した。" }, 429);
    }
  }
  if (
    !import.meta.env.DEV &&
    (path === "/api/auth/sign-in/social" || path === "/api/auth/callback/github")
  ) {
    // 不特定多数の OAuth 開始とアカウント作成を抑え、認証用 DB の増加を抑制する。
    const authLimit = await RequestLimiter.get("github-auth-daily").consume(
      100,
      24 * 60 * 60 * 1000,
    );
    if (!authLimit.allowed) {
      return context.json({ error: "本日の認証上限に達した。" }, 429);
    }
  }
  await next();
  return;
});
