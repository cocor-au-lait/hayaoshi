import { defineDurableState } from "void/durable";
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
} from "../src/lib/game";
import type { Member, Question, Room } from "../src/lib/game";

interface StoredRoom {
  room: Room | null;
  expiresAt: number;
}

// 呼び出し時に期限を検証する。期限切れデータの自動削除は別途実装する。
function activeRoom(state: StoredRoom): Room {
  if (!state.room || Date.now() >= state.expiresAt) {
    throw new Error("Room is unavailable");
  }
  return state.room;
}

const initialState: StoredRoom = { room: null, expiresAt: 0 };

// Void がメソッドを直列実行し、正常終了時に状態を保存する。
export const QuizRoom = defineDurableState({
  initialState,
  methods: {
    create(context, host: Member, expiresAt: number) {
      if (context.state.room || host.role !== "host" || host.score !== 0 || !host.id) {
        throw new Error("Room cannot be created");
      }
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        throw new Error("Invalid expiration");
      }
      const name = host.name.normalize("NFKC").trim();
      if (!name || name.length > 30 || !host.icon) {
        throw new Error("Invalid host");
      }
      context.state.room = {
        hostId: host.id,
        phase: "preparing",
        started: false,
        members: [{ ...host, name }],
        question: null,
      };
      context.state.expiresAt = expiresAt;
    },
    join(context, member: Member) {
      addMember(activeRoom(context.state), member);
    },
    read(context, memberId: string) {
      return viewRoom(activeRoom(context.state), memberId);
    },
    prepare(context, actorId: string, question: Omit<Question, "answers">) {
      prepareQuestion(activeRoom(context.state), actorId, question);
    },
    remove(context, actorId: string, questionId: string) {
      removeQuestion(activeRoom(context.state), actorId, questionId);
    },
    start(context, actorId: string) {
      startQuestion(activeRoom(context.state), actorId);
    },
    buzz(context, memberId: string, questionId: string) {
      return buzz(activeRoom(context.state), memberId, questionId);
    },
    answer(context, memberId: string, questionId: string, text: string) {
      writeAnswer(activeRoom(context.state), memberId, questionId, text);
    },
    close(context, actorId: string, questionId: string) {
      closeQuestion(activeRoom(context.state), actorId, questionId);
    },
    reveal(context, actorId: string, questionId: string) {
      revealAnswer(activeRoom(context.state), actorId, questionId);
    },
    report(context, memberId: string, questionId: string, correct: boolean) {
      reportAnswer(activeRoom(context.state), memberId, questionId, correct);
    },
    next(context, actorId: string) {
      nextQuestion(activeRoom(context.state), actorId);
    },
    finish(context, actorId: string) {
      finishRoom(activeRoom(context.state), actorId);
    },
  },
});

export default QuizRoom;
