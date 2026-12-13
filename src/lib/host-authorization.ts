import { accountTable } from "@auth-schema";
import { and, db, eq } from "void/db";
import { env } from "void/env";

// GitHub のユーザー名は変更できるため、数値 ID の許可リストを照合する。
export async function isAllowedHost(userId: string): Promise<boolean> {
  const allowed = new Set(
    (env.ALLOWED_GITHUB_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => /^\d+$/.test(id)),
  );
  if (allowed.size === 0) {
    return false;
  }
  const accounts = await db
    .select({ id: accountTable.accountId })
    .from(accountTable)
    .where(and(eq(accountTable.userId, userId), eq(accountTable.providerId, "github")));
  return accounts.some((account) => allowed.has(account.id));
}
