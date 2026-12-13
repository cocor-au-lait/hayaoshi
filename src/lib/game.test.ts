import { describe, expect, test } from "bun:test";
import {
  addMember,
  removeMember,
  buzz,
  closeQuestion,
  prepareQuestion,
  nextQuestion,
  writeAnswer,
  reportAnswer,
  revealAnswer,
  startQuestion,
  viewRoom,
} from "./game";
import type { Room } from "./game";

function room(): Room {
  return {
    hostId: "h",
    phase: "preparing",
    started: false,
    question: null,
    members: [{ id: "h", name: "きつね", icon: "fox", role: "host", score: 0 }],
  };
}

describe("room progression", () => {
  test("明示的な退出で名前とアイコンを解放し、ホストは退出できない", () => {
    const state = room();
    addMember(state, { id: "p", name: "ねこ", icon: "cat", role: "player", score: 0 });
    prepareQuestion(state, "h", { id: "q", kind: "text", content: "question", solution: "answer" });
    startQuestion(state, "h");
    buzz(state, "p", "q");
    removeMember(state, "p");
    expect(state.members.some((member) => member.id === "p")).toBe(false);
    expect(state.question?.answers).toEqual([]);
    addMember(state, { id: "s", name: "ねこ", icon: "cat", role: "spectator", score: 0 });
    expect(() => {
      removeMember(state, "h");
    }).toThrow();
  });

  test("hides drafts and answers and awards points once", () => {
    const state = room();
    addMember(state, { id: "p", name: "たぬき", icon: "raccoon", role: "player", score: 0 });
    prepareQuestion(state, "h", { id: "q", kind: "text", content: "question", solution: "secret" });
    expect(viewRoom(state, "p").question).toBeNull();
    startQuestion(state, "h");
    expect(viewRoom(state, "p").question?.solution).toBeUndefined();
    expect(buzz(state, "p", "q")).toBe(1);
    expect(buzz(state, "p", "q")).toBe(1);
    closeQuestion(state, "h", "q");
    expect(() => buzz(state, "p", "q")).toThrow();
    revealAnswer(state, "h", "q");
    reportAnswer(state, "p", "q", true);
    reportAnswer(state, "p", "q", true);
    expect(state.members[1]?.score).toBe(1);
  });

  test("同じ絵文字を複数のメンバーが使えるが名前は重複できない", () => {
    const state = room();
    addMember(state, { id: "p", name: "ねこ", icon: "fox", role: "player", score: 0 });
    expect(state.members).toHaveLength(2);
    expect(() => {
      addMember(state, { id: "q", name: " ねこ ", icon: "cat", role: "player", score: 0 });
    }).toThrow("Member name is already in use");
  });
  test("rejects duplicate names and late players", () => {
    const state = room();
    expect(() => {
      addMember(state, { id: "p", name: " きつね ", icon: "cat", role: "player", score: 0 });
    }).toThrow();
    state.started = true;
    expect(() => {
      addMember(state, { id: "p", name: "ねこ", icon: "cat", role: "player", score: 0 });
    }).toThrow();
  });
  test("複数の問題を順番に進め、未公開の問題を参加者へ送らない", () => {
    let state = room();
    addMember(state, { id: "p", name: "たぬき", icon: "raccoon", role: "player", score: 0 });
    prepareQuestion(state, "h", { id: "q1", kind: "text", content: "first", solution: "one" });
    prepareQuestion(state, "h", { id: "q2", kind: "text", content: "second", solution: "two" });
    expect(viewRoom(state, "p").questions).toEqual([]);
    expect(viewRoom(state, "p").question).toBeNull();
    startQuestion(state, "h");
    state = structuredClone(state);
    state.question = structuredClone(state.question);
    buzz(state, "p", "q1");
    writeAnswer(state, "p", "q1", "reply");
    closeQuestion(state, "h", "q1");
    revealAnswer(state, "h", "q1");
    reportAnswer(state, "p", "q1", true);
    expect(viewRoom(state, "h").question?.answers[0]?.text).toBe("reply");
    nextQuestion(state, "h");
    expect(state.phase).toBe("open");
    expect(viewRoom(state, "p").question?.content).toBe("second");
    expect(viewRoom(state, "p").question?.solution).toBeUndefined();
    closeQuestion(state, "h", "q2");
    revealAnswer(state, "h", "q2");
    nextQuestion(state, "h");
    expect(state.phase).toBe("finished");
    expect(state.members[1]?.score).toBe(1);
  });
  test("問題文と画像を開始前は隠し、開始後は同時に表示する", () => {
    const state = room();
    addMember(state, { id: "p", name: "たぬき", icon: "raccoon", role: "player", score: 0 });
    prepareQuestion(state, "h", {
      id: "q",
      kind: "text",
      content: "問題文",
      imageKey: "image.png",
      solution: "答え",
    });
    expect(viewRoom(state, "p").question).toBeNull();
    expect(viewRoom(state, "p").questions).toEqual([]);
    startQuestion(state, "h");
    expect(viewRoom(state, "p").question?.content).toBe("問題文");
    expect(viewRoom(state, "p").question?.imageKey).toBe("image.png");
    expect(viewRoom(state, "p").question?.solution).toBeUndefined();
  });

  test("旧形式の画像問題を復元する", () => {
    const state = room();
    addMember(state, { id: "p", name: "たぬき", icon: "raccoon", role: "player", score: 0 });
    state.question = {
      id: "old",
      kind: "image",
      content: "old.png",
      solution: "答え",
      answers: [],
    };
    startQuestion(state, "h");
    expect(viewRoom(state, "p").question?.content).toBe("");
    expect(viewRoom(state, "p").question?.imageKey).toBe("old.png");
  });
});
