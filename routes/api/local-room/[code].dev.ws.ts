import { z } from "zod";
import { defineRoom } from "void/ws";
import {
  addMember,
  buzz,
  closeQuestion,
  finishRoom,
  nextQuestion,
  prepareQuestion,
  reportAnswer,
  removeQuestion,
  revealAnswer,
  startQuestion,
  viewRoom,
  writeAnswer,
} from "../../../src/lib/game";
import type { Member, Room } from "../../../src/lib/game";

const ClientMessage = z.object({
  type: z.enum([
    "create",
    "join",
    "prepare",
    "remove",
    "start",
    "buzz",
    "answer",
    "close",
    "reveal",
    "report",
    "next",
    "finish",
    "delete-room",
  ]),
  memberId: z.string().min(1).max(80),
  name: z.string().max(30).optional(),
  icon: z.string().max(20).optional(),
  role: z.enum(["player", "spectator"]).optional(),
  questionId: z.string().max(80).optional(),
  text: z.string().max(1000).optional(),
  solution: z.string().max(1000).optional(),
  correct: z.boolean().optional(),
});

const errorMessages = {
  このルームは作成できません:
    "このルームは作成できません。ホーム画面から新しいルームを作成してください。",
  ルームに入室できません:
    "ルームが見つからないか、参加情報が不足しています。コードと名前を確認してください。",
  ルームに入室してください: "接続を確認できませんでした。再接続してください。",
  "Invalid member": "名前またはアイコンを確認してください。ルームが満員の場合は入室できません。",
  "Member name or icon is already in use":
    "名前またはアイコンが使われています。別のものを選んでください。",
  "The game has already started": "ゲーム開始後は観戦で参加できます。",
  "Host permission required": "この操作はホストだけが行えます。",
  "Player permission required": "早押しは参戦者だけが行えます。",
  "Question is no longer active": "問題の状態が変わりました。画面を確認してから操作してください。",
  "Invalid question": "問題文と正答を入力してください。",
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
  z.object({ type: z.literal("error"), message: z.string(), code: z.string().optional() }),
]);

// 開発環境専用ルートであり、本番向けの認証やルーム管理は実装していない。
export default defineRoom({
  messages: { client: ClientMessage, server: ServerMessage },
  onBeforeConnect(ctx) {
    // ローカルの同一オリジンからの接続だけを受け付ける。
    const origin = ctx.request.headers.get("origin");
    const url = new URL(ctx.request.url);
    if (
      !origin ||
      origin !== url.origin ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      return new Response("Forbidden", { status: 403 });
    }
    return undefined;
  },
  // 招待 URL を開いた時点で存在確認し、名前入力前に不在を案内する。
  async onRequest(ctx) {
    const url = new URL(ctx.request.url);
    if (
      ctx.request.method !== "GET" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      return new Response("Forbidden", { status: 403 });
    }
    const room = await ctx.storage.get<Room>("room");
    return Response.json(
      { exists: Boolean(room) },
      { status: room ? 200 : 404, headers: { "Cache-Control": "no-store" } },
    );
  },
  async onMessage(ctx, event) {
    try {
      let room = await ctx.storage.get<Room>("room");
      const connectionMember = z.object({ memberId: z.string() }).safeParse(ctx.connection.state);
      if (event.type === "create") {
        if (room || !event.name || !event.icon) {
          throw new Error("このルームは作成できません");
        }
        const host: Member = {
          id: event.memberId,
          name: event.name,
          icon: event.icon,
          role: "host",
          score: 0,
        };
        room = {
          hostId: host.id,
          phase: "preparing",
          started: false,
          members: [host],
          question: null,
        };
        ctx.connection.setState({ memberId: host.id });
      } else if (event.type === "join") {
        if (!room) {
          await ctx.connection.send({
            type: "error",
            code: "ROOM_NOT_FOUND",
            message: "ルームが見つかりません。招待 URL またはコードを確認してください。",
          });
          return;
        }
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
          !room ||
          !connectionMember.success ||
          connectionMember.data.memberId !== event.memberId
        ) {
          throw new Error("ルームに入室してください");
        }
        if (event.type === "delete-room") {
          if (room.hostId !== event.memberId) {
            throw new Error("Host permission required");
          }
          // 閉鎖を先に保存し、通知後の入室や操作で部屋を再利用できないようにする。
          await ctx.storage.delete("room");
          await ctx.room.broadcast({ type: "room-closed" });
          for (const connection of ctx.room.getConnections()) {
            connection.close(1000, "Room closed");
          }
          return;
        }
        const questionId = event.questionId ?? "";
        switch (event.type) {
          case "prepare":
            prepareQuestion(room, event.memberId, {
              id: questionId,
              kind: "text",
              content: event.text ?? "",
              solution: event.solution ?? "",
            });
            break;
          case "remove":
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
          case "finish":
            finishRoom(room, event.memberId);
            break;
        }
      }
      // 更新を保存してから、各メンバーに公開可能な状態を個別に送る。
      await ctx.storage.put("room", room);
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
      await ctx.connection.send({
        type: "error",
        message:
          error instanceof Error
            ? (Object.entries(errorMessages).find(([key]) => key === error.message)?.[1] ??
              "操作に失敗しました。入力やルームの状態を確認して、もう一度お試しください。")
            : "操作に失敗しました。もう一度お試しください。",
      });
    }
  },
});
