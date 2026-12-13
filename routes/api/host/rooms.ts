import { z } from "zod";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { db, eq } from "void/db";
import { hostRooms } from "../../../db/schema";
import { getRoom } from "void/ws/server";
import { RequestLimiter } from "../../../durable-objects/request-limiter";
import { isAllowedHost } from "../../../src/lib/host-authorization";
import { releaseHostRoom, reserveHostRoom } from "../../../src/lib/host-room-registry";

const requestSchema = z.object({
  memberId: z.uuid(),
  token: z.string().min(32).max(128),
  name: z.string().trim().min(1).max(30),
  icon: z.string().min(1).max(128),
  roomName: z.string().trim().min(1).max(30),
  roomIcon: z.string().min(1).max(128),
});

export const POST = defineHandler(async (context) => {
  const origin = context.req.header("origin");
  if (!origin || origin !== new URL(context.req.url).origin) {
    return context.json({ error: "不正なリクエストである。" }, 403);
  }
  const user = requireAuth(context);
  if (!(await isAllowedHost(user.id))) {
    return context.json({ error: "ホスト権限がない。" }, 403);
  }
  // 認可されたホストによる連続作成も制限し、画像操作の総量を抑える。
  const limit = await RequestLimiter.get("create-" + user.id).consume(20, 24 * 60 * 60 * 1000);
  if (!limit.allowed) {
    return context.json({ error: "本日の作成上限に達した。" }, 429);
  }
  const body: unknown = await context.req.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return context.json({ error: "入力内容を確認すること。" }, 400);
  }
  const { memberId, token, icon, roomName, roomIcon } = parsed.data;
  const name = parsed.data.name.normalize("NFKC").trim();
  if (!name || name.length > 30) {
    return context.json({ error: "名前を確認すること。" }, 400);
  }
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const code = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const reservation = await reserveHostRoom(user.id, code);
  if (!reservation) {
    return context.json({ error: "すでに作成したルームがある。" }, 409);
  }
  const room = getRoom("/api/room/[code]", { params: { code } });
  try {
    // 認証済みの作成者だけが内部アクションを呼び、ホストの秘密情報を記録する。
    await room.actions.initialize(
      { id: memberId, name, icon, role: "host", score: 0 },
      user.id,
      token,
      roomName,
      roomIcon,
      reservation.expiresAt,
    );
  } catch (error) {
    // 初期化の結果が不明な場合も、古いルームが残ったまま枠を解放しない。
    try {
      if (await room.actions.closeByOwner(user.id)) {
        await releaseHostRoom(user.id, code);
      }
    } catch {
      // 削除の結果を確認できないときは予約を保持し、定期処理に任せる。
    }
    throw error;
  }
  return context.json({ code }, 201);
});

// 保存済みセッションを失ったホストも、自分のルームを閉じられる。
export const DELETE = defineHandler(async (context) => {
  const origin = context.req.header("origin");
  if (!origin || origin !== new URL(context.req.url).origin) {
    return context.json({ error: "不正なリクエストである。" }, 403);
  }
  const user = requireAuth(context);
  if (!(await isAllowedHost(user.id))) {
    return context.json({ error: "ホスト権限がない。" }, 403);
  }
  const [reservation] = await db
    .select()
    .from(hostRooms)
    .where(eq(hostRooms.hostId, user.id))
    .limit(1);
  if (!reservation) {
    return context.json({ closed: true });
  }
  const room = getRoom("/api/room/[code]", { params: { code: reservation.code } });
  if (!(await room.actions.closeByOwner(user.id))) {
    return context.json({ error: "ルームを閉じられなかった。" }, 409);
  }
  await releaseHostRoom(user.id, reservation.code);
  return context.json({ closed: true });
});
