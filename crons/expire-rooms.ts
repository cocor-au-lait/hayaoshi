import { defineScheduled } from "void";
import { getRoom } from "void/ws/server";
import { and, db, eq, lte } from "void/db";
import { hostRooms } from "../db/schema";

export const cron = "*/15 * * * *";

export default defineScheduled(async () => {
  const now = Date.now();
  const expired = await db.select().from(hostRooms).where(lte(hostRooms.expiresAt, now)).limit(100);
  for (const item of expired) {
    try {
      // 画像とルームの削除に成功してから予約を解放し、失敗時は次回再試行する。
      const room = getRoom("/api/room/[code]", { params: { code: item.code } });
      if (await room.actions.expire(item.hostId, now)) {
        await db
          .delete(hostRooms)
          .where(
            and(
              eq(hostRooms.hostId, item.hostId),
              eq(hostRooms.code, item.code),
              lte(hostRooms.expiresAt, now),
            ),
          );
      }
    } catch {
      // 外部ストレージの一時障害は次の実行で再試行する。
    }
  }
});
