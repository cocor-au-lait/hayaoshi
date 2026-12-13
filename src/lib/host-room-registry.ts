import { and, db, eq } from "void/db";
import { hostRooms } from "../../db/schema";

const ROOM_LIFETIME_MS = 6 * 60 * 60 * 1000;

// 古い予約の削除が完了するまで、新たな予約を作成しない。
export async function reserveHostRoom(hostId: string, code: string, now = Date.now()) {
  if (!hostId || !/^[A-Z0-9]{6,16}$/.test(code) || !Number.isSafeInteger(now)) {
    throw new Error("Invalid room reservation");
  }
  const rows = await db
    .insert(hostRooms)
    .values({ hostId, code, expiresAt: now + ROOM_LIFETIME_MS })
    .onConflictDoNothing()
    .returning({ code: hostRooms.code, expiresAt: hostRooms.expiresAt });
  return rows[0] ?? null;
}

// 古いルームの削除が新しい予約を消さないよう、両方の識別子を照合する。
export async function releaseHostRoom(hostId: string, code: string) {
  await db.delete(hostRooms).where(and(eq(hostRooms.hostId, hostId), eq(hostRooms.code, code)));
}
