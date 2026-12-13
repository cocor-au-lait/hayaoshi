export type Role = "host" | "player" | "spectator";
export type Phase = "preparing" | "open" | "closed" | "revealed" | "finished";

export interface Member {
  id: string;
  name: string;
  icon: string;
  role: Role;
  score: number;
}

export interface Answer {
  memberId: string;
  text: string;
  correct: boolean | null;
  public: boolean;
}

export interface Question {
  id: string;
  kind: "text" | "image";
  content: string;
  solution: string;
  answers: Array<Answer>;
}

export interface Room {
  hostId: string;
  phase: Phase;
  started: boolean;
  members: Array<Member>;
  question: Question | null;
}

export function addMember(room: Room, member: Member): void {
  // 表記の揺れを正規化してから、同じルーム内の名前を照合する。
  const normalizedName = member.name.normalize("NFKC").trim();
  if (!normalizedName || normalizedName.length > 30 || !member.icon) {
    throw new Error("Invalid member");
  }
  if (member.role === "host" || member.score !== 0 || room.members.length >= 31) {
    throw new Error("Invalid member");
  }
  // 最初の出題後は参戦枠を固定し、観戦での入室を許可する。
  if (room.started && member.role === "player") {
    throw new Error("The game has already started");
  }
  if (
    room.members.some(
      (existing) =>
        existing.id === member.id ||
        existing.name.normalize("NFKC").trim() === normalizedName ||
        existing.icon === member.icon,
    )
  ) {
    throw new Error("Member name or icon is already in use");
  }
  room.members.push({ ...member, name: normalizedName });
}

function requireHost(room: Room, actorId: string): void {
  if (room.hostId !== actorId) {
    throw new Error("Host permission required");
  }
}

function requireQuestion(room: Room, questionId: string, phase: Phase): Question {
  if (room.phase !== phase || !room.question || room.question.id !== questionId) {
    throw new Error("Question is no longer active");
  }
  return room.question;
}

export function prepareQuestion(
  room: Room,
  actorId: string,
  question: Omit<Question, "answers">,
): void {
  requireHost(room, actorId);
  if (
    room.phase !== "preparing" ||
    !question.id ||
    !question.content.trim() ||
    !question.solution.trim()
  ) {
    throw new Error("Invalid question");
  }
  room.question = { ...question, answers: [] };
}

export function startQuestion(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "preparing" || !room.question) {
    throw new Error("Question is not ready");
  }
  room.phase = "open";
  room.started = true;
}

export function buzz(room: Room, memberId: string, questionId: string): number {
  const question = requireQuestion(room, questionId, "open");
  if (!room.members.some((member) => member.id === memberId && member.role === "player")) {
    throw new Error("Player permission required");
  }
  // 回答配列の順序を受付順位とし、同じ押下の再送は既存順位を返す。
  const existing = question.answers.findIndex((answer) => answer.memberId === memberId);
  if (existing !== -1) {
    return existing + 1;
  }
  question.answers.push({ memberId, text: "", correct: null, public: false });
  return question.answers.length;
}

export function writeAnswer(room: Room, memberId: string, questionId: string, text: string): void {
  const question = requireQuestion(room, questionId, "open");
  const answer = question.answers.find((item) => item.memberId === memberId);
  if (!answer || text.length > 1000) {
    throw new Error("Invalid answer");
  }
  answer.text = text;
}

export function closeQuestion(room: Room, actorId: string, questionId: string): void {
  requireHost(room, actorId);
  requireQuestion(room, questionId, "open");
  room.phase = "closed";
}

export function revealAnswer(room: Room, actorId: string, questionId: string): void {
  requireHost(room, actorId);
  requireQuestion(room, questionId, "closed");
  room.phase = "revealed";
}

export function reportAnswer(
  room: Room,
  memberId: string,
  questionId: string,
  correct: boolean,
  makePublic: boolean,
): void {
  const question = requireQuestion(room, questionId, "revealed");
  const answer = question.answers.find((item) => item.memberId === memberId);
  const member = room.members.find((item) => item.id === memberId && item.role === "player");
  if (!answer || !member || typeof correct !== "boolean" || typeof makePublic !== "boolean") {
    throw new Error("Invalid report");
  }
  // 同一申告の再送では加点を繰り返さず、申告内容の変更は拒否する。
  if (answer.correct !== null) {
    if (answer.correct === correct && answer.public === makePublic) {
      return;
    }
    throw new Error("Answer already reported");
  }
  answer.correct = correct;
  answer.public = makePublic;
  if (correct) {
    member.score += 1;
  }
}

export function nextQuestion(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "revealed") {
    throw new Error("Answer has not been revealed");
  }
  room.question = null;
  room.phase = "preparing";
}

export function finishRoom(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "revealed" && room.phase !== "preparing") {
    throw new Error("Cannot finish now");
  }
  room.question = null;
  room.phase = "finished";
}

export function viewRoom(room: Room, memberId: string) {
  const viewer = room.members.find((member) => member.id === memberId);
  if (!viewer) {
    throw new Error("Member permission required");
  }
  const question = room.question;
  // 接続者ごとに送信内容を組み立て、未公開の問題と正答を除外する。
  const showProblem = viewer.role === "host" || room.phase !== "preparing";
  const showSolution = viewer.role === "host" || room.phase === "revealed";
  return {
    phase: room.phase,
    started: room.started,
    members: room.members.map(({ id, name, icon, role, score }) => ({
      id,
      name,
      icon,
      role,
      score,
    })),
    question:
      question && showProblem
        ? {
            id: question.id,
            kind: question.kind,
            content: question.content,
            solution: showSolution ? question.solution : undefined,
            answers: question.answers.map((answer, index) => ({
              memberId: answer.memberId,
              rank: index + 1,
              text: answer.memberId === memberId || answer.public ? answer.text : undefined,
              correct: answer.correct,
            })),
          }
        : null,
  };
}
