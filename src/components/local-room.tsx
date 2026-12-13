import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compressQuestionImage } from "@/lib/image-client";

// サーバーから受け取る状態を検証してから画面に反映する。
const roomSchema = z.object({
  phase: z.enum(["preparing", "open", "closed", "revealed", "finished"]),
  started: z.boolean(),
  name: z.string(),
  icon: z.string(),
  totalQuestions: z.number(),
  questionNumber: z.number(),
  questions: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["text", "image"]),
      content: z.string(),
      imageKey: z.string().optional(),
      solution: z.string(),
    }),
  ),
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
      imageKey: z.string().optional(),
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
  token: string;
  roomName: string;
  roomIcon: string;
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
  token,
  roomName,
  roomIcon,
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
  const [removeImage, setRemoveImage] = useState(false);
  const [imageData, setImageData] = useState("");
  const [imageLoading, setImageLoading] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageLoadId = useRef(0);
  const [displayImage, setDisplayImage] = useState<{
    id: string;
    key: string;
    data: string;
  } | null>(null);
  const requestedImage = useRef("");
  const [imageFailed, setImageFailed] = useState(false);
  const [solution, setSolution] = useState("");
  const [answer, setAnswer] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const restoredQuestion = useRef<string | null>(null);
  const joined = useRef(false);
  const roomClosed = useRef(false);
  const pendingQuestion = useRef<{
    id: string;
    content: string;
    solution: string;
    imageChange: "new" | "remove" | "keep";
    oldImageKey: string;
  } | null>(null);

  useEffect(() => {
    const url = new URL(
      `${import.meta.env.DEV ? "/api/local-room/" : "/api/room/"}${encodeURIComponent(code)}`,
      window.location.href,
    );
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const connection = new WebSocket(url);
    socket.current = connection;
    // 切断時に応答が届かなかった画像は、再接続後の状態受信で取得し直す。
    requestedImage.current = "";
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
      setImageFailed(false);
      connection.send(
        JSON.stringify({
          type: mode === "create" && !resume && !joined.current ? "create" : "join",
          memberId,
          token,
          roomName,
          roomIcon,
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
      if (
        payload.type === "image" &&
        "questionId" in payload &&
        "data" in payload &&
        "key" in payload &&
        typeof payload.key === "string" &&
        typeof payload.questionId === "string" &&
        typeof payload.data === "string" &&
        payload.data.startsWith("data:image/png;base64,")
      ) {
        setDisplayImage({ id: payload.questionId, key: payload.key, data: payload.data });
        setImageFailed(false);
        return;
      }
      if (payload.type === "left") {
        roomClosed.current = true;
        onLeave();
        return;
      }
      if (payload.type === "room-closed") {
        roomClosed.current = true;
        onLeave();
        return;
      }
      if (payload.type === "state" && "room" in payload) {
        const parsed = roomSchema.safeParse(payload.room);
        if (parsed.success) {
          setRoom(parsed.data);
          const pending = pendingQuestion.current;
          if (
            pending &&
            parsed.data.questions.some(
              (item) =>
                item.id === pending.id &&
                item.content === pending.content &&
                (pending.imageChange === "new"
                  ? Boolean(item.imageKey) && item.imageKey !== pending.oldImageKey
                  : pending.imageChange === "remove"
                    ? !item.imageKey
                    : (item.imageKey ?? "") === pending.oldImageKey) &&
                item.solution === pending.solution,
            )
          ) {
            pendingQuestion.current = null;
            setEditingId(null);
            setQuestion("");
            setSolution("");
            setImageData("");
            if (imageInput.current) {
              imageInput.current.value = "";
            }
            setRemoveImage(false);
          }
          setConnected(true);
          if (!joined.current) {
            setMessage("");
            setErrorCode("");
          }
          joined.current = true;
          const current = parsed.data.question;
          if (current?.imageKey && requestedImage.current !== current.imageKey) {
            requestedImage.current = current.imageKey;
            connection.send(JSON.stringify({ type: "image", memberId, questionId: current.id }));
          }
          if (current && restoredQuestion.current !== current.id) {
            restoredQuestion.current = current.id;
            if (mode !== "create" || parsed.data.phase !== "preparing") {
              setQuestion(current.content);
              setSolution(current.solution ?? "");
            }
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
        if ("code" in payload && payload.code === "IMAGE_UNAVAILABLE") {
          setImageFailed(true);
        }
        setMessage(String(payload.message));
        setErrorCode(
          "code" in payload && typeof payload.code === "string" ? payload.code : "ERROR",
        );
      }
    });
    connection.addEventListener("close", () => {
      window.clearTimeout(timer);
      if (socket.current === connection && !roomClosed.current) {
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
  }, [
    code,
    memberId,
    token,
    roomName,
    roomIcon,
    name,
    icon,
    mode,
    resume,
    onJoined,
    onLeave,
    attempt,
  ]);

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
  const ranking =
    room?.members.filter((member) => member.role === "player").sort((a, b) => b.score - a.score) ??
    [];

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
          <h1 className="text-2xl font-bold">
            {room ? room.icon + " " + room.name : "クイズのへや"}
          </h1>
          <p className="text-muted-foreground">
            コード {code}
            {import.meta.env.DEV ? " · ローカル開発用" : ""}
          </p>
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
        <Button
          variant="outline"
          disabled={!connected}
          onClick={() => {
            if (host) {
              send("delete-room");
            } else {
              send("leave");
            }
          }}
        >
          {host ? "部屋を閉じる" : "退出"}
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
            {errorCode !== "ROOM_CLOSED" && <p>ルームに参加できませんでした。</p>}
            {errorCode === "GAME_STARTED" && (
              <Button onClick={onSpectate}>観戦で参加する</Button>
            )}{" "}
            <Button variant="outline" onClick={errorCode === "ROOM_CLOSED" ? onLeave : onBack}>
              {errorCode === "ROOM_CLOSED" ? "ホームへ" : "戻る"}
            </Button>
          </div>
        ) : (
          <p>接続中...</p>
        )
      ) : (
        <fieldset disabled={!connected} className="space-y-6 disabled:opacity-60">
          <section className="rounded-xl border p-5">
            <h2 className="mb-3 text-lg font-semibold">メンバー</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              参加者 {room.members.filter((member) => member.role !== "host").length} / 30
              人（ホストを除く）
            </p>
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
            {host && room.phase !== "preparing" && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditingId(null);
                    setQuestion("");
                    setSolution("");
                    setAnswer("");
                    send("reset");
                  }}
                >
                  問題作成へ戻る
                </Button>
                <span className="text-sm text-muted-foreground">
                  問題を残し、回答と得点をリセットする
                </span>
              </div>
            )}
            {room.phase !== "preparing" && room.phase !== "finished" && (
              <p className="text-sm text-muted-foreground">
                {room.questionNumber} / {room.totalQuestions} 問
              </p>
            )}
            {host && room.phase === "preparing" && (
              <div className="space-y-3">
                <h3 className="font-semibold">準備済みの問題（{room.totalQuestions} 問）</h3>
                <ol className="space-y-2">
                  {room.questions.map((item, index) => (
                    <li className="rounded-md border p-3" key={item.id}>
                      <p className="whitespace-pre-wrap">
                        {index + 1} 問目　{item.content || "画像の問題"} {item.imageKey && "📷"}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            imageLoadId.current += 1;
                            setImageLoading(false);
                            if (imageInput.current) {
                              imageInput.current.value = "";
                            }
                            setEditingId(item.id);
                            setRemoveImage(false);
                            setImageData("");
                            if (item.imageKey) {
                              send("image", { questionId: item.id });
                            }
                            setQuestion(item.content);
                            setSolution(item.solution);
                          }}
                        >
                          編集
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            send("remove", { questionId: item.id });
                            if (editingId === item.id) {
                              setEditingId(null);
                              setQuestion("");
                              setSolution("");
                            }
                          }}
                        >
                          削除
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
                <h3 className="font-semibold">{editingId ? "問題を編集" : "問題を追加"}</h3>
                <label className="block">
                  問題文
                  <textarea
                    className={field}
                    value={question}
                    onChange={(event) => {
                      setQuestion(event.target.value);
                    }}
                  />
                </label>
                <div className="space-y-2">
                  <label className="block">
                    画像（任意・PNG）
                    <input
                      className={field}
                      type="file"
                      ref={imageInput}
                      accept="image/png"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) {
                          return;
                        }
                        const loadId = ++imageLoadId.current;
                        setImageData("");
                        setImageLoading(true);
                        void compressQuestionImage(file)
                          .then((data) => {
                            if (imageLoadId.current !== loadId) {
                              return;
                            }
                            setImageData(data);
                            setRemoveImage(false);
                          })
                          .catch((error: unknown) => {
                            if (imageLoadId.current !== loadId) {
                              return;
                            }
                            setMessage(
                              error instanceof Error
                                ? error.message
                                : "画像を読み取れませんでした。",
                            );
                            setErrorCode("ERROR");
                          })
                          .finally(() => {
                            if (imageLoadId.current === loadId) {
                              setImageLoading(false);
                            }
                          });
                      }}
                    />
                  </label>
                  {(imageData ||
                    (!removeImage &&
                      editingId &&
                      displayImage?.id === editingId &&
                      displayImage.key ===
                        room.questions.find((item) => item.id === editingId)?.imageKey &&
                      displayImage.data)) && (
                    <img
                      className="max-h-72 max-w-full rounded-md object-contain"
                      src={imageData || displayImage?.data}
                      alt="問題画像のプレビュー"
                    />
                  )}
                  {(imageData ||
                    (!removeImage &&
                      editingId &&
                      room.questions.find((item) => item.id === editingId)?.imageKey)) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        imageLoadId.current += 1;
                        setImageLoading(false);
                        if (imageInput.current) {
                          imageInput.current.value = "";
                        }
                        setImageData("");
                        setRemoveImage(true);
                      }}
                    >
                      画像を外す
                    </Button>
                  )}
                </div>{" "}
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
                  disabled={
                    imageLoading ||
                    !question.trim() ||
                    !solution.trim() ||
                    (!editingId && room.totalQuestions >= 20)
                  }
                  onClick={() => {
                    const id = editingId ?? crypto.randomUUID();
                    const oldImageKey =
                      room.questions.find((item) => item.id === id)?.imageKey ?? "";
                    pendingQuestion.current = {
                      id,
                      content: question,
                      solution,
                      imageChange: imageData ? "new" : removeImage ? "remove" : "keep",
                      oldImageKey,
                    };
                    send("prepare", {
                      questionId: id,
                      text: question,
                      solution,
                      imageData,
                      removeImage,
                    });
                  }}
                >
                  {editingId ? "変更を保存" : "問題を追加"}
                </Button>
                <Button
                  className="ml-2"
                  disabled={imageLoading || room.totalQuestions === 0}
                  onClick={() => {
                    send("start");
                  }}
                >
                  出題する
                </Button>
              </div>
            )}
            {current && room.phase !== "preparing" && (
              <div className="space-y-4">
                {current.content && (
                  <p className="whitespace-pre-wrap text-xl">{current.content}</p>
                )}
                {current.imageKey &&
                  (displayImage?.id === current.id && displayImage.key === current.imageKey ? (
                    <img
                      className="max-h-[70vh] max-w-full object-contain"
                      src={displayImage.data}
                      alt="問題画像"
                    />
                  ) : imageFailed ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setImageFailed(false);
                        send("image", { questionId: current.id });
                      }}
                    >
                      画像を再取得
                    </Button>
                  ) : (
                    <p>画像を読み込み中...</p>
                  ))}
              </div>
            )}{" "}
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
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      send("report", { questionId: current.id, correct: true });
                    }}
                  >
                    正解
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      send("report", { questionId: current.id, correct: false });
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
                  {room.questionNumber >= room.totalQuestions ? "結果を見る" : "次の問題"}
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
                {ranking.map((member) => (
                  <li key={member.id}>
                    {ranking.findIndex((item) => item.score === member.score) + 1} 位　{member.icon}{" "}
                    {member.name}　{member.score} 点
                  </li>
                ))}{" "}
              </ol>
            )}
          </section>
        </fieldset>
      )}
    </main>
  );
}
