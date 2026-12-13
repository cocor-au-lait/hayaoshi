import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

// サーバーから受け取る状態を検証してから画面に反映する。
const roomSchema = z.object({
  phase: z.enum(["preparing", "open", "closed", "revealed", "finished"]),
  started: z.boolean(),
  members: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      icon: z.string(),
      role: z.enum(["host", "player", "spectator"]),
      score: z.number(),
    }),
  ),
  question: z
    .object({
      id: z.string(),
      kind: z.enum(["text", "image"]),
      content: z.string(),
      solution: z.string().optional(),
      answers: z.array(
        z.object({
          memberId: z.string(),
          rank: z.number(),
          text: z.string().optional(),
          correct: z.boolean().nullable(),
        }),
      ),
    })
    .nullable(),
});
type RoomView = z.infer<typeof roomSchema>;
type Operation = Record<string, string | boolean>;

interface Props {
  code: string;
  memberId: string;
  name: string;
  icon: string;
  mode: "create" | "player" | "spectator";
  resume: boolean;
  onJoined: () => void;
  onSpectate: () => void;
  onBack: () => void;
  onLeave: () => void;
}

export function LocalRoom({
  code,
  memberId,
  name,
  icon,
  mode,
  resume,
  onJoined,
  onSpectate,
  onBack,
  onLeave,
}: Props) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [message, setMessage] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [connected, setConnected] = useState(false);
  const [question, setQuestion] = useState("");
  const [solution, setSolution] = useState("");
  const [answer, setAnswer] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const restoredQuestion = useRef<string | null>(null);
  const joined = useRef(false);

  useEffect(() => {
    const url = new URL(`/api/local-room/${encodeURIComponent(code)}`, window.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const connection = new WebSocket(url);
    socket.current = connection;
    // 応答がない接続を接続中のまま放置せず、再試行できるようにする。
    const timer = window.setTimeout(() => {
      if (socket.current === connection) {
        socket.current = null;
        connection.close();
        setMessage("サーバーから応答がありません。接続先を確認して再試行してください。");
        setErrorCode("DISCONNECTED");
        setConnected(false);
      }
    }, 10_000);
    connection.addEventListener("open", () => {
      connection.send(
        JSON.stringify({
          type: mode === "create" && !resume && !joined.current ? "create" : "join",
          memberId,
          name,
          icon,
          role: mode === "create" ? "player" : mode,
        }),
      );
    });
    connection.addEventListener("message", (event) => {
      window.clearTimeout(timer);
      let payload: unknown;
      try {
        payload = JSON.parse(String(event.data));
      } catch {
        setMessage("サーバーからの応答を読み取れませんでした。再試行してください。");
        setErrorCode("DISCONNECTED");
        setConnected(false);
        return;
      }
      if (typeof payload !== "object" || payload === null || !("type" in payload)) {
        setMessage("サーバーからの応答を読み取れませんでした。再接続してください。");
        setErrorCode("DISCONNECTED");
        setConnected(false);
        return;
      }
      if (payload.type === "state" && "room" in payload) {
        const parsed = roomSchema.safeParse(payload.room);
        if (parsed.success) {
          setRoom(parsed.data);
          setConnected(true);
          if (!joined.current) {
            setMessage("");
            setErrorCode("");
          }
          joined.current = true;
          const current = parsed.data.question;
          if (current && restoredQuestion.current !== current.id) {
            restoredQuestion.current = current.id;
            setQuestion(current.content);
            setSolution(current.solution ?? "");
            setAnswer(current.answers.find((item) => item.memberId === memberId)?.text ?? "");
          }
          if (!current) {
            restoredQuestion.current = null;
          }
          onJoined();
        } else {
          setMessage("ルーム情報を読み取れませんでした。再接続してください。");
          setErrorCode("DISCONNECTED");
          setConnected(false);
        }
      }
      if (payload.type === "error" && "message" in payload) {
        setMessage(String(payload.message));
        setErrorCode(
          "code" in payload && typeof payload.code === "string" ? payload.code : "ERROR",
        );
      }
    });
    connection.addEventListener("close", () => {
      window.clearTimeout(timer);
      if (socket.current === connection) {
        setConnected(false);
        setMessage("接続が切れました。再接続してください。");
        setErrorCode("DISCONNECTED");
      }
    });
    return () => {
      window.clearTimeout(timer);
      socket.current = null;
      connection.close();
    };
  }, [code, memberId, name, icon, mode, resume, onJoined, attempt]);

  function send(type: string, fields: Operation = {}) {
    if (socket.current?.readyState !== WebSocket.OPEN) {
      setMessage("サーバーに接続できません。再接続してください。");
      setErrorCode("DISCONNECTED");
      return;
    }
    setMessage("");
    setErrorCode("");
    socket.current.send(JSON.stringify({ type, memberId, ...fields }));
  }

  const current = room?.question;
  const host = mode === "create";
  const myAnswer = current?.answers.find((item) => item.memberId === memberId);

  useEffect(() => {
    // 入力中のスペースとキーの自動リピートを早押しとして扱わない。
    function onKey(event: KeyboardEvent) {
      if (
        event.code !== "Space" ||
        event.repeat ||
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (connected && room?.phase === "open" && mode === "player" && !myAnswer && current) {
        event.preventDefault();
        socket.current?.send(JSON.stringify({ type: "buzz", memberId, questionId: current.id }));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [room, mode, myAnswer, current, memberId, connected]);

  const field = "w-full rounded-md border border-input bg-background px-3 py-2";
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">クイズのへや</h1>
          <p className="text-muted-foreground">コード {code} · ローカル開発用</p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            void navigator.clipboard
              .writeText(new URL("/?code=" + encodeURIComponent(code), window.location.href).href)
              .catch(() => {
                setMessage(
                  "招待 URL をコピーできませんでした。ブラウザーのアドレスを共有してください。",
                );
                setErrorCode("ERROR");
              });
          }}
        >
          招待 URL をコピー
        </Button>
        <Button variant="outline" onClick={onLeave}>
          退出
        </Button>
      </header>
      {message && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-semibold">
              {errorCode === "DISCONNECTED" ? "接続エラー" : "操作できませんでした"}
            </p>
            <p className="text-sm leading-6">{message}</p>
            {errorCode === "DISCONNECTED" && (
              <Button
                variant="outline"
                onClick={() => {
                  setMessage("");
                  setErrorCode("");
                  setConnected(false);
                  setAttempt((value) => value + 1);
                }}
              >
                再接続
              </Button>
            )}
            {room && errorCode !== "DISCONNECTED" && (
              <Button
                variant="outline"
                onClick={() => {
                  setMessage("");
                  setErrorCode("");
                }}
              >
                閉じる
              </Button>
            )}
          </div>
        </div>
      )}
      {!room ? (
        message ? (
          <div className="space-y-3">
            <p>ルームに参加できませんでした。</p>
            {errorCode === "GAME_STARTED" && (
              <Button onClick={onSpectate}>観戦で参加する</Button>
            )}{" "}
            <Button variant="outline" onClick={onBack}>
              戻る
            </Button>
          </div>
        ) : (
          <p>接続中...</p>
        )
      ) : (
        <fieldset disabled={!connected} className="space-y-6 disabled:opacity-60">
          <section className="rounded-xl border p-5">
            <h2 className="mb-3 text-lg font-semibold">メンバー</h2>
            <ul className="flex flex-wrap gap-3">
              {room.members.map((member) => (
                <li className="rounded-md bg-muted px-3 py-2" key={member.id}>
                  {member.icon} {member.name} ·{" "}
                  {member.role === "host" ? "ホスト" : member.role === "player" ? "参戦" : "観戦"} ·{" "}
                  {member.score} 点
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-4 rounded-xl border p-5">
            {room.phase === "finished" ? (
              <h2 className="text-xl font-bold">最終結果</h2>
            ) : (
              <h2 className="text-xl font-bold">
                {room.phase === "preparing"
                  ? "問題の準備中"
                  : room.phase === "open"
                    ? "出題中"
                    : room.phase === "closed"
                      ? "締め切り"
                      : "答え"}
              </h2>
            )}
            {host && room.phase === "preparing" && (
              <div className="space-y-3">
                <label className="block">
                  問題文
                  <textarea
                    className={field}
                    value={question}
                    onChange={(e) => {
                      setQuestion(e.target.value);
                    }}
                  />
                </label>
                <label className="block">
                  正答
                  <textarea
                    className={field}
                    value={solution}
                    onChange={(e) => {
                      setSolution(e.target.value);
                    }}
                  />
                </label>
                <Button
                  onClick={() => {
                    send("prepare", { questionId: crypto.randomUUID(), text: question, solution });
                  }}
                >
                  問題を保存
                </Button>
                <Button
                  className="ml-2"
                  disabled={!current}
                  onClick={() => {
                    send("start");
                  }}
                >
                  出題する
                </Button>
                <Button
                  className="ml-2"
                  variant="outline"
                  onClick={() => {
                    send("finish");
                  }}
                >
                  終了する
                </Button>
              </div>
            )}
            {current && room.phase !== "preparing" && (
              <p className="whitespace-pre-wrap text-xl">{current.content}</p>
            )}
            {current?.solution && room.phase === "revealed" && (
              <p className="whitespace-pre-wrap rounded-md bg-muted p-3">
                正答　{current.solution}
              </p>
            )}
            {room.phase === "open" && mode === "player" && current && (
              <Button
                disabled={!!myAnswer}
                onClick={() => {
                  socket.current?.send(
                    JSON.stringify({ type: "buzz", memberId, questionId: current.id }),
                  );
                }}
              >
                {myAnswer ? `${String(myAnswer.rank)} 番目に押しました` : "早押し！　Space"}
              </Button>
            )}
            {room.phase === "open" && myAnswer && current && (
              <div className="flex gap-2">
                <input
                  className={field}
                  placeholder="回答を記入（任意）"
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                  }}
                />
                <Button
                  onClick={() => {
                    send("answer", { questionId: current.id, text: answer });
                  }}
                >
                  保存
                </Button>
              </div>
            )}
            {host && room.phase === "open" && current && (
              <Button
                onClick={() => {
                  send("close", { questionId: current.id });
                }}
              >
                締め切る
              </Button>
            )}
            {host && room.phase === "closed" && current && (
              <Button
                onClick={() => {
                  send("reveal", { questionId: current.id });
                }}
              >
                答えを公開
              </Button>
            )}
            {room.phase === "revealed" && myAnswer && myAnswer.correct === null && current && (
              <div className="space-y-3">
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={showAnswer}
                    onChange={(e) => {
                      setShowAnswer(e.target.checked);
                    }}
                  />
                  記入した回答を公開する
                </label>
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      send("report", { questionId: current.id, correct: true, showAnswer });
                    }}
                  >
                    正解
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      send("report", { questionId: current.id, correct: false, showAnswer });
                    }}
                  >
                    不正解
                  </Button>
                </div>
              </div>
            )}
            {host && room.phase === "revealed" && (
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    setQuestion("");
                    setSolution("");
                    setAnswer("");
                    send("next");
                  }}
                >
                  次の問題
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    send("finish");
                  }}
                >
                  終了して結果を見る
                </Button>
              </div>
            )}
            {current && current.answers.length > 0 && (
              <div>
                <h3 className="font-semibold">早押し順</h3>
                <ol className="mt-2 space-y-1">
                  {current.answers.map((item) => (
                    <li key={item.memberId}>
                      {item.rank} 位　
                      {room.members.find((member) => member.id === item.memberId)?.name}{" "}
                      {item.correct === true ? "○" : item.correct === false ? "×" : ""}{" "}
                      {item.text && `　${item.text}`}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {room.phase === "finished" && (
              <ol className="space-y-2">
                {[...room.members]
                  .filter((member) => member.role === "player")
                  .sort((a, b) => b.score - a.score)
                  .map((member) => (
                    <li key={member.id}>
                      {member.icon} {member.name}　{member.score} 点
                    </li>
                  ))}
              </ol>
            )}
          </section>
        </fieldset>
      )}
    </main>
  );
}
