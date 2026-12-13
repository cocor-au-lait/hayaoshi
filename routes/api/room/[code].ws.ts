import { z } from "zod";
import { defineRoom } from "void/ws";
import {
  addMember,
  buzz,
  closeQuestion,
  finishRoom,
  nextQuestion,
  prepareQuestion,
  questionImageKey,
  reportAnswer,
  resetRoom,
  removeQuestion,
  removeMember,
  revealAnswer,
  startQuestion,
  viewRoom,
  writeAnswer,
} from "../../../src/lib/game";
import type { Member, Question, Room } from "../../../src/lib/game";
import { decodeQuestionImage } from "../../../src/lib/question-image";

const ClientMessage = z.object({
  type: z.enum([
    "join",
    "prepare",
    "image",
    "remove",
    "start",
    "buzz",
    "answer",
    "close",
    "reveal",
    "report",
    "next",
    "finish",
    "reset",
    "delete-room",
    "leave",
  ]),
  memberId: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9-]+$/),
  token: z.string().min(32).max(128).optional(),
  name: z.string().max(30).optional(),
  roomName: z.string().max(30).optional(),
  roomIcon: z.string().max(128).optional(),
  icon: z.string().max(128).optional(),
  role: z.enum(["player", "spectator"]).optional(),
  questionId: z.string().max(80).optional(),
  text: z.string().max(1000).optional(),
  solution: z.string().max(1000).optional(),
  kind: z.enum(["text", "image"]).optional(),
  imageData: z.string().max(2_800_000).optional(),
  removeImage: z.boolean().optional(),
  correct: z.boolean().optional(),
});

const errorMessages = {
  このルームは作成できません:
    "このルームは作成できません。ホーム画面から新しいルームを作成してください。",
  ルームに入室できません:
    "ルームが見つからないか、参加情報が不足しています。コードと名前を確認してください。",
  ルームに入室してください: "接続を確認できませんでした。再接続してください。",
  "Invalid session": "参加情報を確認できませんでした。名前を設定し直してください。",
  "Invalid member": "名前またはアイコンを確認してください。ルームが満員の場合は入室できません。",
  "Member name is already in use": "名前が使われています。別の名前を入力してください。",
  "The game has already started": "ゲーム開始後は観戦で参加できます。",
  "Host permission required": "この操作はホストだけが行えます。",
  "Player permission required": "早押しは参戦者だけが行えます。",
  "Question is no longer active": "問題の状態が変わりました。画面を確認してから操作してください。",
  "Invalid question": "問題文と正答を入力してください。",
  "Invalid image": "画像を読み取れません。2 MiB 以下の PNG 画像を選び直してください。",
  "Image unavailable": "画像を取得できません。ルームの状態を確認してください。",
  "Too many questions": "問題は 20 問まで登録できます。",
  "Cannot edit questions": "ゲーム開始後は問題を変更できません。",
  "Question not found": "問題が見つかりません。画面を確認してください。",
  "Question is not ready": "問題を保存してから出題してください。",
  "Invalid answer": "早押し後に 1,000 文字以内で回答してください。",
  "Invalid report": "正誤を申告できませんでした。画面を確認してください。",
  "Answer already reported": "この問題の正誤は申告済みです。",
  "Answer has not been revealed": "正答を公開してから次の問題へ進んでください。",
  "Cannot finish now": "問題を締め切り、正答を公開してから終了してください。",
  "Member permission required": "ルームへの参加情報を確認できませんでした。",
};

// 内部エラーをそのまま画面へ出さず、操作できる案内へ変換する。
const ServerMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), room: z.unknown(), memberId: z.string() }),
  z.object({ type: z.literal("room-closed") }),
  z.object({ type: z.literal("left") }),
  z.object({ type: z.literal("image"), questionId: z.string(), key: z.string(), data: z.string() }),
  z.object({ type: z.literal("error"), message: z.string(), code: z.string().optional() }),
]);

// R2 への待機中も同じ部屋の状態更新が重ならないよう、イベントを到着順に処理する。
const roomQueues = new Map<string, Promise<undefined>>();

// 外部からの作成・削除も WebSocket の操作と同じ待ち行列で直列化する。
async function withRoomLock<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const previous = roomQueues.get(id) ?? Promise.resolve(undefined);
  const { promise, resolve } = Promise.withResolvers<undefined>();
  const tail = previous.then(() => promise);
  roomQueues.set(id, tail);
  await previous;
  try {
    return await operation();
  } finally {
    resolve(undefined);
    if (roomQueues.get(id) === tail) {
      roomQueues.delete(id);
    }
  }
}

// 開発環境専用ルートであり、本番向けの認証やルーム管理は実装していない。
export default defineRoom({
  messages: { client: ClientMessage, server: ServerMessage },
  onBeforeConnect(ctx) {
    // ローカルの同一オリジンからの接続だけを受け付ける。
    const origin = ctx.request.headers.get("origin");
    const url = new URL(ctx.request.url);
    if (!origin || origin !== url.origin || !/^[A-F0-9]{12}$/.test(ctx.params["code"] ?? "")) {
      return new Response("Forbidden", { status: 403 });
    }
    return undefined;
  },
  // 招待 URL を開いた時点で存在確認し、名前入力前に不在を案内する。
  actions: {
    // 作成者は認証済み HTTP ハンドラーで確定し、クライアントからの作成要求は受け付けない。
    async initialize(
      ctx,
      host: Member,
      owner: string,
      token: string,
      name: string,
      icon: string,
      expiresAt: number,
    ) {
      return withRoomLock(ctx.id, async () => {
        if (await ctx.storage.get("room")) {
          throw new Error("Room already exists");
        }
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
        const hash = Array.from(new Uint8Array(digest), (value) =>
          value.toString(16).padStart(2, "0"),
        ).join("");
        const room: Room = {
          hostId: host.id,
          name,
          icon,
          phase: "preparing",
          started: false,
          members: [host],
          question: null,
        };
        await ctx.storage.transaction(async (tx) => {
          await tx.put("room", room);
          await tx.put("token:" + host.id, hash);
          await tx.put("owner", owner);
          await tx.put("expiresAt", expiresAt);
        });
      });
    },
    // 呼び出し元の HTTP ハンドラーで認証した所有者だけにホスト情報を返す。
    async resumeHost(ctx, owner: string, token: string) {
      return withRoomLock(ctx.id, async () => {
        const room = await ctx.storage.get<Room>("room");
        const storedOwner = await ctx.storage.get<string>("owner");
        const expiresAt = (await ctx.storage.get<number>("expiresAt")) ?? 0;
        if (!room || !owner || storedOwner !== owner || expiresAt <= Date.now()) {
          return null;
        }
        const host = room.members.find(
          (member) => member.id === room.hostId && member.role === "host",
        );
        if (!host || token.length < 32 || token.length > 128) {
          return null;
        }
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
        const hash = Array.from(new Uint8Array(digest), (value) =>
          value.toString(16).padStart(2, "0"),
        ).join("");
        await ctx.storage.put("token:" + host.id, hash);
        // 認証情報の更新後に旧接続を切り、古いトークンでの操作を防ぐ。
        for (const connection of ctx.room.getConnections()) {
          const state = z.object({ memberId: z.string() }).safeParse(connection.state);
          if (state.success && state.data.memberId === host.id) {
            connection.close(1000, "Host session replaced");
          }
        }
        return {
          id: host.id,
          name: host.name,
          icon: host.icon,
          roomName: room.name,
          roomIcon: room.icon,
        };
      });
    },
    async closeByOwner(ctx, expectedOwner: string) {
      return withRoomLock(ctx.id, async () => {
        const owner = await ctx.storage.get<string>("owner");
        const room = await ctx.storage.get<Room>("room");
        if (!owner && !room) {
          return true;
        }
        if (owner !== expectedOwner) {
          return false;
        }
        const images = (room?.questions ?? (room?.question ? [room.question] : []))
          .map(questionImageKey)
          .filter((key): key is string => key !== undefined);
        const pending = (await ctx.storage.get<Array<string>>("imageCleanup")) ?? [];
        if (images.length || pending.length) {
          await ctx.env.QUIZ_IMAGES.delete([...images, ...pending]);
        }
        await ctx.storage.deleteAll();
        await ctx.room.broadcast({ type: "room-closed" });
        for (const connection of ctx.room.getConnections()) {
          connection.close(1000, "Room closed");
        }
        return true;
      });
    },
    async expire(ctx, expectedOwner: string, now: number) {
      return withRoomLock(ctx.id, async () => {
        const owner = await ctx.storage.get<string>("owner");
        const expiresAt = (await ctx.storage.get<number>("expiresAt")) ?? 0;
        if (!owner && !(await ctx.storage.get("room"))) {
          return true;
        }
        if (owner !== expectedOwner || expiresAt > now) {
          return false;
        }
        const room = await ctx.storage.get<Room>("room");
        const images = (room?.questions ?? (room?.question ? [room.question] : []))
          .map(questionImageKey)
          .filter((key): key is string => key !== undefined);
        const pending = (await ctx.storage.get<Array<string>>("imageCleanup")) ?? [];
        if (images.length || pending.length) {
          await ctx.env.QUIZ_IMAGES.delete([...images, ...pending]);
        }
        await ctx.storage.deleteAll();
        await ctx.room.broadcast({ type: "room-closed" });
        for (const connection of ctx.room.getConnections()) {
          connection.close(1000, "Room expired");
        }
        return true;
      });
    },
  },
  async onRequest(ctx) {
    if (ctx.request.method !== "GET") {
      return new Response("Method not allowed", { status: 405 });
    }
    // 形式が不正な招待コードも存在しない部屋として扱い、接続エラーと区別する。
    if (!/^[A-F0-9]{12}$/.test(ctx.params["code"] ?? "")) {
      return Response.json(
        { exists: false },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    const room = await ctx.storage.get<Room>("room");
    const expiresAt = (await ctx.storage.get<number>("expiresAt")) ?? 0;
    return Response.json(
      { exists: Boolean(room && expiresAt > Date.now()) },
      {
        status: room && expiresAt > Date.now() ? 200 : 404,
        headers: { "Cache-Control": "no-store" },
      },
    );
  },
  async onMessage(ctx, event) {
    const roomId = ctx.id;
    const previous = roomQueues.get(roomId) ?? Promise.resolve(undefined);
    const { promise: completion, resolve: release } = Promise.withResolvers<undefined>();
    const tail = previous.then(() => completion);
    roomQueues.set(roomId, tail);
    await previous;
    let rollbackImage: string | undefined;
    let previousImage: string | undefined;
    let departingMember: string | undefined;
    let pendingToken: { key: string; hash: string } | undefined;
    try {
      // 過剰なメッセージと画像操作による利用量の増大をルーム単位で抑える。
      const quota = (await ctx.storage.get<{ messages: number; uploads: number; reads: number }>(
        "quota",
      )) ?? { messages: 0, uploads: 0, reads: 0 };
      const isUpload = event.type === "prepare" && Boolean(event.imageData);
      const isRead = event.type === "image";
      if (
        (event.type !== "delete-room" && event.type !== "leave" && quota.messages >= 10_000) ||
        (isUpload && quota.uploads >= 60) ||
        (isRead && quota.reads >= 1000)
      ) {
        await ctx.connection.send({ type: "error", message: "ルームの利用上限に達した。" });
        return;
      }
      quota.messages += 1;
      if (isUpload) {
        quota.uploads += 1;
      }
      if (isRead) {
        quota.reads += 1;
      }
      await ctx.storage.put("quota", quota);
      const pendingDeletes = await ctx.storage.get<Array<string>>("imageCleanup");
      if (pendingDeletes?.length) {
        try {
          await ctx.env.QUIZ_IMAGES.delete(pendingDeletes);
          await ctx.storage.delete("imageCleanup");
        } catch {
          // 後続の操作で削除を再試行する。
        }
      }
      const room = await ctx.storage.get<Room>("room");
      const expiresAt = (await ctx.storage.get<number>("expiresAt")) ?? 0;
      if (!room || expiresAt <= Date.now()) {
        await ctx.connection.send({
          type: "error",
          code: "ROOM_NOT_FOUND",
          message: "ルームが見つからないか、有効期限が切れている。",
        });
        return;
      }
      const connectionMember = z.object({ memberId: z.string() }).safeParse(ctx.connection.state);
      if (event.type === "join") {
        if (!event.token) {
          throw new Error("Invalid session");
        }
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(event.token));
        const hash = Array.from(new Uint8Array(digest), (value) =>
          value.toString(16).padStart(2, "0"),
        ).join("");
        const key = "token:" + event.memberId;
        const stored = await ctx.storage.get<string>(key);
        if (stored && stored !== hash) {
          throw new Error("Invalid session");
        }
        // 既存のローカルルームも再入室できるよう、未登録の参加情報を初回に保存する。
        if (!stored) {
          if (room.members.some((member) => member.id === event.memberId)) {
            throw new Error("Invalid session");
          }
          pendingToken = { key, hash };
        }
      }
      if (event.type === "join") {
        if (!event.name || !event.icon || !event.role) {
          throw new Error("ルームに入室できません");
        }
        const existing = room.members.find((member) => member.id === event.memberId);
        if (!existing && room.started && event.role === "player") {
          await ctx.connection.send({
            type: "error",
            code: "GAME_STARTED",
            message: "ゲーム開始後は観戦で参加できます。",
          });
          return;
        }
        if (!existing) {
          addMember(room, {
            id: event.memberId,
            name: event.name,
            icon: event.icon,
            role: event.role,
            score: 0,
          });
        }
        ctx.connection.setState({ memberId: event.memberId });
      } else {
        if (
          !connectionMember.success ||
          connectionMember.data.memberId !== event.memberId ||
          !room.members.some((member) => member.id === event.memberId)
        ) {
          throw new Error("ルームに入室してください");
        }
        if (event.type === "delete-room") {
          if (room.hostId !== event.memberId) {
            throw new Error("Host permission required");
          }
          // 閉鎖を先に保存し、通知後の入室や操作で部屋を再利用できないようにする。
          const images = (room.questions ?? (room.question ? [room.question] : []))
            .map(questionImageKey)
            .filter((key): key is string => key !== undefined);
          const pending = (await ctx.storage.get<Array<string>>("imageCleanup")) ?? [];
          if (images.length || pending.length) {
            await ctx.env.QUIZ_IMAGES.delete([...images, ...pending]);
            await ctx.storage.delete("imageCleanup");
          }
          const owner = await ctx.storage.get<string>("owner");
          // 状態を無効化してから枠を解放し、旧ルームと新ルームの同時利用を防ぐ。
          await ctx.storage.deleteAll();
          if (owner) {
            try {
              await ctx.env.DB.prepare("DELETE FROM host_rooms WHERE host_id = ? AND code = ?")
                .bind(owner, ctx.params["code"] ?? "")
                .run();
            } catch {
              // 枠の解放に失敗した場合も閉鎖を通知し、定期処理で再試行する。
            }
          }
          await ctx.room.broadcast({ type: "room-closed" });
          for (const connection of ctx.room.getConnections()) {
            connection.close(1000, "Room closed");
          }
          return;
        }
        const questionId = event.questionId ?? "";
        switch (event.type) {
          case "leave":
            removeMember(room, event.memberId);
            departingMember = event.memberId;
            break;
          case "prepare": {
            if (room.hostId !== event.memberId) {
              throw new Error("Host permission required");
            }
            const existing =
              room.questions?.find((item) => item.id === questionId) ??
              (room.question?.id === questionId ? room.question : undefined);
            const oldImage = questionImageKey(existing);
            let imageKey = event.removeImage ? undefined : oldImage;
            let bytes: Uint8Array | undefined;
            if (event.imageData) {
              bytes = decodeQuestionImage(event.imageData);
              imageKey = "rooms/" + (ctx.params["code"] ?? "") + "/" + crypto.randomUUID() + ".png";
            }
            const question: Omit<Question, "answers"> = {
              id: questionId,
              kind: "text",
              content: event.text ?? "",
              solution: event.solution ?? "",
            };
            if (imageKey) {
              question.imageKey = imageKey;
            }
            prepareQuestion(room, event.memberId, question);
            if (bytes && imageKey) {
              rollbackImage = imageKey;
              await ctx.env.QUIZ_IMAGES.put(imageKey, bytes, {
                httpMetadata: { contentType: "image/png" },
              });
            }
            if (oldImage && oldImage !== imageKey) {
              previousImage = oldImage;
            }
            break;
          }
          case "image": {
            const current =
              room.questions?.find((item) => item.id === questionId) ??
              (room.question?.id === questionId ? room.question : undefined);
            if (
              !current ||
              !questionImageKey(current) ||
              (room.hostId !== event.memberId &&
                (room.phase === "preparing" ||
                  room.phase === "finished" ||
                  room.question?.id !== questionId))
            ) {
              throw new Error("Image unavailable");
            }
            const key = questionImageKey(current);
            if (!key) {
              throw new Error("Image unavailable");
            }
            const object = await ctx.env.QUIZ_IMAGES.get(key);
            if (!object) {
              throw new Error("Image unavailable");
            }
            const bytes = new Uint8Array(await object.arrayBuffer());
            let binary = "";
            for (const byte of bytes) {
              binary += String.fromCharCode(byte);
            }
            await ctx.connection.send({
              type: "image",
              questionId,
              key,
              data: "data:image/png;base64," + btoa(binary),
            });
            return;
          }
          case "remove":
            previousImage = questionImageKey(
              room.questions?.find((item) => item.id === questionId) ??
                (room.question?.id === questionId ? room.question : undefined),
            );
            removeQuestion(room, event.memberId, questionId);
            break;
          case "start":
            startQuestion(room, event.memberId);
            break;
          case "buzz":
            buzz(room, event.memberId, questionId);
            break;
          case "answer":
            writeAnswer(room, event.memberId, questionId, event.text ?? "");
            break;
          case "close":
            closeQuestion(room, event.memberId, questionId);
            break;
          case "reveal":
            revealAnswer(room, event.memberId, questionId);
            break;
          case "report":
            reportAnswer(room, event.memberId, questionId, event.correct ?? false);
            break;
          case "next":
            nextQuestion(room, event.memberId);
            break;
          case "reset":
            resetRoom(room, event.memberId);
            break;
          case "finish":
            finishRoom(room, event.memberId);
            break;
        }
      }
      // 更新を保存してから、各メンバーに公開可能な状態を個別に送る。
      // 古い画像の削除予定と問題の更新を同時に保存し、削除失敗時に再試行する。
      await ctx.storage.transaction(async (transaction) => {
        await transaction.put("room", room);
        if (departingMember) {
          await transaction.delete("token:" + departingMember);
        }
        if (pendingToken) {
          await transaction.put(pendingToken.key, pendingToken.hash);
        }
        if (previousImage) {
          const pending = (await transaction.get<Array<string>>("imageCleanup")) ?? [];
          await transaction.put("imageCleanup", [...pending, previousImage]);
        }
      });
      rollbackImage = undefined;
      if (departingMember) {
        // 同じ参加者の別タブにも退出を通知し、古い接続からの操作を防ぐ。
        for (const connection of ctx.room.getConnections()) {
          const state = z.object({ memberId: z.string() }).safeParse(connection.state);
          if (state.success && state.data.memberId === departingMember) {
            await connection.send({ type: "left" });
            connection.close(1000, "Member left");
          }
        }
      }
      for (const connection of ctx.room.getConnections()) {
        const parsedState = z.object({ memberId: z.string() }).safeParse(connection.state);
        const state = parsedState.success ? parsedState.data : undefined;
        if (state?.memberId && room.members.some((member) => member.id === state.memberId)) {
          await connection.send({
            type: "state",
            room: viewRoom(room, state.memberId),
            memberId: state.memberId,
          });
        }
      }
    } catch (error) {
      if (rollbackImage) {
        try {
          await ctx.env.QUIZ_IMAGES.delete(rollbackImage);
        } catch {
          const pending = (await ctx.storage.get<Array<string>>("imageCleanup")) ?? [];
          await ctx.storage.put("imageCleanup", [...pending, rollbackImage]);
        }
      }
      await ctx.connection.send({
        type: "error",
        code: event.type === "image" ? "IMAGE_UNAVAILABLE" : undefined,
        message:
          error instanceof Error
            ? (Object.entries(errorMessages).find(([key]) => key === error.message)?.[1] ??
              "操作に失敗しました。入力やルームの状態を確認して、もう一度お試しください。")
            : "操作に失敗しました。もう一度お試しください。",
      });
    } finally {
      release(undefined);
      if (roomQueues.get(roomId) === tail) {
        roomQueues.delete(roomId);
      }
    }
  },
});
