import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { db, and, eq } from "void/db";
import { env } from "void/env";
import { accountTable } from "@auth-schema";

export const GET = defineHandler(async (context) => {
  const user = requireAuth(context);
  const allowed = new Set(
    (env.ALLOWED_GITHUB_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => /^\d+$/.test(id)),
  );
  if (allowed.size === 0) {
    return context.json({ allowed: false }, 403);
  }

  // 表示名は変更できるため、GitHub の不変な数値 ID で許可対象を判定する。
  const accounts = await db
    .select({ id: accountTable.accountId })
    .from(accountTable)
    .where(and(eq(accountTable.userId, user.id), eq(accountTable.providerId, "github")));
  if (!accounts.some((account) => allowed.has(account.id))) {
    return context.json({ allowed: false }, 403);
  }
  return context.json({ allowed: true });
});
