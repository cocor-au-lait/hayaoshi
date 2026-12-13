import { describe, expect, test } from "bun:test";
import {
  addMember,
  buzz,
  closeQuestion,
  prepareQuestion,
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
    reportAnswer(state, "p", "q", true, false);
    reportAnswer(state, "p", "q", true, false);
    expect(state.members[1]?.score).toBe(1);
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
});
