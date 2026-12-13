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
}

export interface Question {
  id: string;
  kind: "text" | "image";
  content: string;
  imageKey?: string;
  solution: string;
  answers: Array<Answer>;
}

export interface Room {
  hostId: string;
  name?: string;
  icon?: string;
  phase: Phase;
  started: boolean;
  members: Array<Member>;
  question: Question | null;
  questions?: Array<Question>;
  questionIndex?: number;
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
        existing.id === member.id || existing.name.normalize("NFKC").trim() === normalizedName,
    )
  ) {
    throw new Error("Member name is already in use");
  }
  room.members.push({ ...member, name: normalizedName });
}

// 明示的な退出では席と名前を解放し、切断やリロードでは状態を保持する。
export function removeMember(room: Room, memberId: string): void {
  const index = room.members.findIndex((member) => member.id === memberId);
  if (index < 0 || room.members[index]?.role === "host") {
    throw new Error("Member permission required");
  }
  room.members.splice(index, 1);
  const questions = room.questions ?? (room.question ? [room.question] : []);
  for (const question of questions) {
    question.answers = question.answers.filter((answer) => answer.memberId !== memberId);
  }
  if (room.question) {
    room.question.answers = room.question.answers.filter((answer) => answer.memberId !== memberId);
  }
}

function requireHost(room: Room, actorId: string): void {
  if (room.hostId !== actorId) {
    throw new Error("Host permission required");
  }
}

function requireQuestion(room: Room, questionId: string, phase: Phase): Question {
  // 復元後も問題一覧の現在位置を正とし、回答の更新先を一致させる。
  if (room.questions && room.questionIndex !== undefined) {
    room.question = room.questions[room.questionIndex] ?? null;
  }
  if (room.phase !== phase || !room.question || room.question.id !== questionId) {
    throw new Error("Question is no longer active");
  }
  return room.question;
}

// 旧形式で保存されたルームの問題も、問題一覧の先頭として引き継ぐ。
function roomQuestions(room: Room): Array<Question> {
  room.questions ??= room.question ? [room.question] : [];
  room.questionIndex ??= 0;
  return room.questions;
}

// 旧形式の画像問題も、保存済みの画像キーとして読み出す。
export function questionImageKey(question: Question | undefined): string | undefined {
  return question?.imageKey ?? (question?.kind === "image" ? question.content : undefined);
}

function questionText(question: Question): string {
  return question.kind === "image" ? "" : question.content;
}

export function prepareQuestion(
  room: Room,
  actorId: string,
  question: Omit<Question, "answers">,
): void {
  requireHost(room, actorId);
  if (
    room.phase !== "preparing" ||
    room.started ||
    !question.id ||
    !question.content.trim() ||
    !question.solution.trim()
  ) {
    throw new Error("Invalid question");
  }
  const questions = roomQuestions(room);
  const index = questions.findIndex((item) => item.id === question.id);
  if (index === -1) {
    if (questions.length >= 20) {
      throw new Error("Too many questions");
    }
    questions.push({ ...question, answers: [] });
  } else {
    questions[index] = { ...question, answers: [] };
  }
  room.question = questions[0] ?? null;
}

export function removeQuestion(room: Room, actorId: string, questionId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "preparing" || room.started) {
    throw new Error("Cannot edit questions");
  }
  const questions = roomQuestions(room);
  const index = questions.findIndex((question) => question.id === questionId);
  if (index === -1) {
    throw new Error("Question not found");
  }
  questions.splice(index, 1);
  room.question = questions[0] ?? null;
}

export function startQuestion(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "preparing" || !room.question) {
    throw new Error("Question is not ready");
  }
  const questions = roomQuestions(room);
  if (!questions.length) {
    throw new Error("Question is not ready");
  }
  room.questionIndex = 0;
  room.question = questions[0] ?? null;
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
  question.answers.push({ memberId, text: "", correct: null });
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
): void {
  const question = requireQuestion(room, questionId, "revealed");
  const answer = question.answers.find((item) => item.memberId === memberId);
  const member = room.members.find((item) => item.id === memberId && item.role === "player");
  if (!answer || !member || typeof correct !== "boolean") {
    throw new Error("Invalid report");
  }
  // 同一申告の再送では加点を繰り返さず、申告内容の変更は拒否する。
  if (answer.correct !== null) {
    if (answer.correct === correct) {
      return;
    }
    throw new Error("Answer already reported");
  }
  answer.correct = correct;
  if (correct) {
    member.score += 1;
  }
}

export function nextQuestion(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "revealed") {
    throw new Error("Answer has not been revealed");
  }
  const questions = roomQuestions(room);
  const index = (room.questionIndex ?? 0) + 1;
  room.questionIndex = index;
  room.question = questions[index] ?? null;
  room.phase = room.question ? "open" : "finished";
}

export function resetRoom(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase === "preparing") {
    throw new Error("Cannot reset now");
  }
  // 最初から再開するため、全問題の回答と参加者の得点を同時に初期化する。
  const questions = roomQuestions(room);
  for (const question of questions) {
    question.answers = [];
  }
  for (const member of room.members) {
    member.score = 0;
  }
  room.questionIndex = 0;
  room.question = questions[0] ?? null;
  room.phase = "preparing";
  room.started = false;
}

export function finishRoom(room: Room, actorId: string): void {
  requireHost(room, actorId);
  if (room.phase !== "revealed" || (room.questionIndex ?? 0) + 1 < roomQuestions(room).length) {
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
    name: room.name ?? "クイズのへや",
    icon: room.icon ?? "🍮",
    started: room.started,
    totalQuestions: room.questions?.length ?? (room.question ? 1 : 0),
    questionNumber:
      room.phase === "preparing"
        ? 0
        : Math.min((room.questionIndex ?? 0) + 1, room.questions?.length ?? 1),
    questions:
      viewer.role === "host" && room.phase === "preparing"
        ? roomQuestions(room).map((item) => ({
            id: item.id,
            kind: item.kind,
            content: questionText(item),
            imageKey: questionImageKey(item),
            solution: item.solution,
          }))
        : [],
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
            content: questionText(question),
            imageKey: questionImageKey(question),
            solution: showSolution ? question.solution : undefined,
            answers: question.answers.map((answer, index) => ({
              memberId: answer.memberId,
              rank: index + 1,
              text:
                answer.memberId === memberId || answer.correct !== null ? answer.text : undefined,
              correct: answer.correct,
            })),
          }
        : null,
  };
}
