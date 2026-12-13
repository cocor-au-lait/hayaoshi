import { z } from "zod";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { db, eq } from "void/db";
import { getRoom } from "void/ws/server";
import { hostRooms } from "../../../../db/schema";
import { isAllowedHost } from "../../../../src/lib/host-authorization";
import { releaseHostRoom } from "../../../../src/lib/host-room-registry";

export const POST = defineHandler(async (context) => {
  const origin = context.req.header("origin");
  if (!origin || origin !== new URL(context.req.url).origin) {
    return context.json({ error: "不正なリクエストである。" }, 403);
  }
  const user = requireAuth(context);
  if (!(await isAllowedHost(user.id))) {
    return context.json({ error: "ホスト権限がない。" }, 403);
  }
  const body: unknown = await context.req.json().catch(() => null);
  const parsed = z.object({ token: z.uuid() }).safeParse(body);
  if (!parsed.success) {
    return context.json({ error: "再接続情報が不正である。" }, 400);
  }
  const [reservation] = await db
    .select()
    .from(hostRooms)
    .where(eq(hostRooms.hostId, user.id))
    .limit(1);
  if (!reservation) {
    return context.json({ error: "ルームは存在しない。" }, 404);
  }
  const room = getRoom("/api/room/[code]", { params: { code: reservation.code } });
  if (reservation.expiresAt <= Date.now()) {
    // 期限切れの画像と状態を削除できるまで予約を保持する。
    if (await room.actions.expire(user.id, Date.now())) {
      await releaseHostRoom(user.id, reservation.code);
      return context.json({ error: "ルームは存在しない。" }, 404);
    }
    return context.json({ error: "期限切れのルームを片付けている。" }, 503);
  }
  // 認証済みホストだけが接続用トークンを更新し、別端末でも自身の部屋に戻れる。
  const host = await room.actions.resumeHost(user.id, parsed.data.token);
  if (!host) {
    return context.json({ error: "ルームの復元に失敗した。" }, 503);
  }
  return context.json({
    code: reservation.code,
    memberId: host.id,
    name: host.name,
    icon: host.icon,
    roomName: host.roomName ?? "",
    roomIcon: host.roomIcon ?? "",
  });
});
