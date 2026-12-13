import { and, db, eq, lte } from "void/db";
import { hostRooms } from "../../db/schema";

const ROOM_LIFETIME_MS = 6 * 60 * 60 * 1000;

// 有効期限切れの予約だけを上書きし、同じホストの同時作成を DB で防ぐ。
export async function reserveHostRoom(hostId: string, code: string, now = Date.now()) {
  if (!hostId || !/^[A-Z0-9]{6,16}$/.test(code) || !Number.isSafeInteger(now)) {
    throw new Error("Invalid room reservation");
  }
  const rows = await db
    .insert(hostRooms)
    .values({ hostId, code, expiresAt: now + ROOM_LIFETIME_MS })
    .onConflictDoUpdate({
      target: hostRooms.hostId,
      set: { code, expiresAt: now + ROOM_LIFETIME_MS },
      setWhere: lte(hostRooms.expiresAt, now),
    })
    .returning({ code: hostRooms.code, expiresAt: hostRooms.expiresAt });
  return rows[0] ?? null;
}

// 古いルームの削除が新しい予約を消さないよう、両方の識別子を照合する。
export async function releaseHostRoom(hostId: string, code: string) {
  await db.delete(hostRooms).where(and(eq(hostRooms.hostId, hostId), eq(hostRooms.code, code)));
}
