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
    "start",
    "buzz",
    "answer",
    "close",
    "reveal",
    "report",
    "next",
    "finish",
  ]),
  memberId: z.string().min(1).max(80),
  name: z.string().max(30).optional(),
  icon: z.string().max(20).optional(),
  role: z.enum(["player", "spectator"]).optional(),
  questionId: z.string().max(80).optional(),
  text: z.string().max(1000).optional(),
  solution: z.string().max(1000).optional(),
  correct: z.boolean().optional(),
  showAnswer: z.boolean().optional(),
});

const ServerMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), room: z.unknown(), memberId: z.string() }),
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
        if (!room || !event.name || !event.icon || !event.role) {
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
            reportAnswer(
              room,
              event.memberId,
              questionId,
              event.correct ?? false,
              event.showAnswer ?? false,
            );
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
        message: error instanceof Error ? error.message : "操作に失敗しました",
      });
    }
  },
});
