import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { LocalRoom } from "@/components/local-room";
import { HostAuth } from "@/components/host-auth";
import { animals } from "@/lib/avatars";
import "./style.css";

const profileSchema = z.object({
  name: z.string().trim().min(1).max(30),
  icon: z.string().min(1),
  mode: z.enum(["player", "spectator"]),
});
const sessionSchema = profileSchema.extend({
  code: z.string().min(1).max(80),
  memberId: z.string().min(1),
  token: z.string().min(32).optional(),
  roomName: z.string().max(30).optional(),
  roomIcon: z.string().max(20).optional(),
  mode: z.enum(["create", "player", "spectator"]),
});
type Session = z.infer<typeof sessionSchema>;

function readStored<T>(key: string, schema: z.ZodType<T>) {
  try {
    const value = localStorage.getItem(key);
    if (!value) {
      return undefined;
    }
    const parsed = schema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
const roomNames = ["ぷりん", "だんご", "かすてら", "まかろん"];
const animalNames = animals.map((animal) => animal.name);
const roomIcons = ["🍮", "🍡", "🍰", "🍪"];
const animalIcons = animals.map((animal) => animal.icon);

function randomIndex(length: number) {
  return Math.floor(Math.random() * length);
}

export default function HomePage() {
  const [roomIndex, setRoomIndex] = useState(0);
  const [animalIndex, setAnimalIndex] = useState(0);
  const [roomName, setRoomName] = useState(() => roomNames[roomIndex]);
  const [hostName, setHostName] = useState<string>(() => animalNames[animalIndex] ?? "");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"player" | "spectator">("player");
  const [session, setSession] = useState<Session | null>(null);
  const [resume, setResume] = useState(false);
  const [invited, setInvited] = useState(false);
  const [ready, setReady] = useState(false);
  const [hostAllowed, setHostAllowed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [existingRoom, setExistingRoom] = useState(false);
  const [inviteError, setInviteError] = useState<"missing" | "connection" | null>(null);

  // 名前入力や自動入室の前に、招待先のルームが存在するか確認する。
  useEffect(() => {
    const controller = new AbortController();
    async function initialize() {
      const rawInviteCode = new URLSearchParams(window.location.search).get("code")?.trim() ?? "";
      const inviteCode = import.meta.env.DEV ? rawInviteCode : rawInviteCode.toUpperCase();
      shuffleRoom();
      shuffleHost();
      if (inviteCode) {
        setCode(inviteCode);
        setInvited(true);
        try {
          const response = await fetch(
            (import.meta.env.DEV ? "/api/local-room/" : "/api/room/") +
              encodeURIComponent(inviteCode),
            {
              cache: "no-store",
              signal: controller.signal,
            },
          );
          if (response.status === 404) {
            setInviteError("missing");
          } else if (!response.ok) {
            setInviteError("connection");
          } else {
            const previous = readStored("hayaoshi.room." + inviteCode, sessionSchema);
            const profile = readStored("hayaoshi.profile", profileSchema);
            if (previous && previous.code === inviteCode) {
              setResume(true);
              setSession({ ...previous, token: previous.token ?? crypto.randomUUID() });
            } else if (profile) {
              setResume(true);
              setSession({
                ...profile,
                code: inviteCode,
                memberId: crypto.randomUUID(),
                token: crypto.randomUUID(),
              });
            }
          }
        } catch {
          if (controller.signal.aborted) {
            return;
          }
          setInviteError("connection");
        }
      }
      setReady(true);
    }
    const timer = window.setTimeout(() => {
      void initialize();
    }, 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);
  // 参加成功を受け取ってから保存し、入室失敗時に不正な参加状態を残さない。
  const saveSession = useCallback(() => {
    if (!session) {
      return;
    }
    localStorage.setItem("hayaoshi.room." + session.code, JSON.stringify(session));
    localStorage.setItem(
      "hayaoshi.profile",
      JSON.stringify({
        name: session.name,
        icon: session.icon,
        mode: session.mode === "spectator" ? "spectator" : "player",
      }),
    );
    window.history.replaceState(null, "", "/?code=" + encodeURIComponent(session.code));
  }, [session]);

  const leaveRoom = useCallback(() => {
    if (session) {
      localStorage.removeItem("hayaoshi.room." + session.code);
    }
    setSession(null);
    setInvited(false);
    window.history.replaceState(null, "", "/");
  }, [session]);

  function enterRoom(next: Session, reconnect: boolean) {
    setResume(reconnect);
    setSession({ ...next, token: next.token ?? crypto.randomUUID() });
  }
  async function createRoom() {
    const next = {
      roomName: roomName ?? "",
      roomIcon: roomIcons[roomIndex] ?? "🍮",
      memberId: crypto.randomUUID(),
      token: crypto.randomUUID(),
      name: hostName,
      icon: animalIcons[animalIndex] ?? "🦊",
    };
    if (import.meta.env.DEV) {
      enterRoom(
        { ...next, code: crypto.randomUUID().replaceAll("-", "").slice(0, 12), mode: "create" },
        false,
      );
      return;
    }
    setCreating(true);
    setCreateError("");
    setExistingRoom(false);
    try {
      const response = await fetch("/api/host/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        setExistingRoom(response.status === 409);
        const failure = z.object({ error: z.string() }).safeParse(body);
        throw new Error(failure.success ? failure.data.error : "ルームを作成できなかった。");
      }
      const result = z.object({ code: z.string().min(1).max(80) }).parse(body);
      // 作成 API がホストを登録するため、同じ認証情報で参加する。
      const session = { ...next, code: result.code, mode: "create" as const };
      // 入室の通信前に保存し、リロード時もホストとして再接続できるようにする。
      localStorage.setItem("hayaoshi.room." + result.code, JSON.stringify(session));
      window.history.replaceState(null, "", "/?code=" + encodeURIComponent(result.code));
      enterRoom(session, true);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "ルームを作成できなかった。");
    } finally {
      setCreating(false);
    }
  }

  async function closeExistingRoom() {
    setCreating(true);
    setCreateError("");
    try {
      const response = await fetch("/api/host/rooms", { method: "DELETE" });
      if (!response.ok) {
        throw new Error("ルームを閉じられなかった。");
      }
      setExistingRoom(false);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "ルームを閉じられなかった。");
    } finally {
      setCreating(false);
    }
  }

  function shuffleRoom() {
    const index = randomIndex(roomNames.length);
    setRoomIndex(index);
    setRoomName(roomNames[index]);
  }

  function shuffleHost() {
    const index = randomIndex(animalNames.length);
    setAnimalIndex(index);
    setHostName(animalNames[index] ?? "");
  }

  if (session) {
    return (
      <LocalRoom
        code={session.code}
        memberId={session.memberId}
        token={session.token ?? ""}
        roomName={session.roomName ?? ""}
        roomIcon={session.roomIcon ?? ""}
        name={session.name}
        icon={session.icon}
        mode={session.mode}
        resume={resume}
        onJoined={saveSession}
        onBack={() => {
          setCode(session.code);
          setHostName(session.name);
          setInvited(true);
          setSession(null);
        }}
        onSpectate={() => {
          setResume(true);
          setSession({ ...session, mode: "spectator" });
        }}
        onLeave={leaveRoom}
      />
    );
  }

  if (!ready) {
    return <main className="p-6">読み込み中...</main>;
  }

  if (inviteError) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive"
        >
          <h1 className="text-lg font-semibold">
            {inviteError === "missing" ? "ルームが見つかりません" : "ルームを確認できません"}
          </h1>
          <p>
            {inviteError === "missing"
              ? "招待 URL またはルームコードを確認してください。"
              : "サーバーへの接続を確認して、再度お試しください。"}
          </p>
        </div>
      </main>
    );
  }

  if (invited) {
    return (
      <main className="mx-auto max-w-md space-y-5 p-6">
        <h1 className="text-2xl font-bold">ルームに参加</h1>
        <p>コード {code}</p>
        <label className="block">
          名前
          <input
            className="mt-2 w-full rounded-md border border-input p-3"
            value={hostName}
            maxLength={30}
            onChange={(event) => {
              setHostName(event.target.value);
            }}
          />
        </label>
        <label className="block">
          アイコン
          <select
            className="mt-2 w-full rounded-md border border-input p-3"
            value={animalIndex}
            onChange={(event) => {
              setAnimalIndex(Number(event.target.value));
            }}
          >
            {animalIcons.map((icon, index) => (
              <option key={icon} value={index}>
                {icon} {animalNames[index]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          参加方法
          <select
            className="mt-2 w-full rounded-md border border-input p-3"
            value={mode}
            onChange={(event) => {
              setMode(event.target.value === "spectator" ? "spectator" : "player");
            }}
          >
            <option value="player">参戦</option>
            <option value="spectator">観戦</option>
          </select>
        </label>
        <Button
          disabled={!hostName.trim()}
          onClick={() => {
            enterRoom(
              {
                code,
                memberId: crypto.randomUUID(),
                mode,
                name: hostName,
                icon: animalIcons[animalIndex] ?? "🦊",
              },
              true,
            );
          }}
        >
          参加する
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 sm:px-8">
      <header className="flex h-17 items-center justify-between border-b sm:h-21">
        <a className="text-xl font-bold text-foreground no-underline" href="/">
          🎈 <span>はやおしのへや</span>
        </a>
        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
          {import.meta.env.DEV ? "開発中" : "早押しクイズ"}
        </span>
      </header>
      <section className="relative py-12 sm:py-18">
        <p className="text-sm font-semibold tracking-wide text-primary">
          みんなであつまって、ひらめきを競おう
        </p>
        <h1 className="my-5 text-5xl font-bold leading-tight tracking-tight sm:text-7xl">
          ひらめいたら、
          <br />
          <span className="text-primary">いちばんに。</span>
        </h1>
        <p className="leading-8 text-muted-foreground">
          好きな問題を持ち寄って、友だちと早押しクイズ。
          <br />
          観戦だけでも楽しめる、小さなクイズのへや。
        </p>
        <div
          className="relative mx-auto mt-8 grid size-36 -rotate-6 place-items-center rounded-full bg-secondary text-6xl sm:absolute sm:top-20 sm:right-[9%] sm:mt-0 sm:size-52 sm:text-8xl"
          aria-hidden="true"
        >
          <span>💡</span>
          <span>⚡</span>
          <span>🎉</span>
        </div>
      </section>
      <section className="grid gap-6 md:grid-cols-2" aria-label="ルームの操作">
        <article className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8">
          <div className="grid size-13 place-items-center rounded-xl bg-secondary text-2xl">✨</div>
          <h2 className="mt-5 mb-1 text-2xl font-semibold">へやをつくる</h2>
          <p className="mt-1 mb-6 text-sm leading-7 text-muted-foreground">
            ホストになって、クイズをはじめよう。
          </p>
          {!import.meta.env.DEV && <HostAuth onAllowedChange={setHostAllowed} />}
          <label className="mt-4 mb-2 block text-sm font-medium" htmlFor="room-name">
            へやの名前
          </label>
          <div className="flex h-12 items-center gap-3 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
            <span aria-hidden="true">{roomIcons[roomIndex]}</span>
            <input
              className="min-w-0 w-full border-0 bg-transparent text-foreground outline-none"
              id="room-name"
              maxLength={30}
              value={roomName}
              onChange={(event) => {
                setRoomName(event.target.value);
              }}
            />
            <button
              className="cursor-pointer text-xl text-primary focus-visible:outline-2 focus-visible:outline-ring"
              type="button"
              onClick={shuffleRoom}
              aria-label="へやの名前を再抽選"
            >
              ↻
            </button>
          </div>
          <label className="mt-4 mb-2 block text-sm font-medium" htmlFor="host-name">
            あなたの名前
          </label>
          <div className="flex h-12 items-center gap-3 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
            <span aria-hidden="true">{animalIcons[animalIndex]}</span>
            <input
              className="min-w-0 w-full border-0 bg-transparent text-foreground outline-none"
              id="host-name"
              maxLength={30}
              value={hostName}
              onChange={(event) => {
                setHostName(event.target.value);
              }}
            />
            <button
              className="cursor-pointer text-xl text-primary focus-visible:outline-2 focus-visible:outline-ring"
              type="button"
              onClick={shuffleHost}
              aria-label="あなたの名前を再抽選"
            >
              ↻
            </button>
          </div>
          <Button
            className="mt-6 h-12 w-full"
            disabled={
              (!import.meta.env.DEV && !hostAllowed) ||
              creating ||
              !hostName.trim() ||
              !roomName?.trim()
            }
            onClick={() => void createRoom()}
          >
            へやをつくる
          </Button>
          {createError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {createError}
            </p>
          )}
          {existingRoom && (
            <Button
              className="mt-2 w-full"
              variant="outline"
              disabled={creating}
              onClick={() => void closeExistingRoom()}
            >
              作成済みのルームを閉じる
            </Button>
          )}
          {import.meta.env.DEV && (
            <small className="mt-2 block text-center text-muted-foreground">
              ローカル開発環境で利用できます
            </small>
          )}
        </article>
        <article className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8">
          <div className="grid size-13 place-items-center rounded-xl bg-secondary text-2xl">🔑</div>
          <h2 className="mt-5 mb-1 text-2xl font-semibold">へやにはいる</h2>
          <p className="mt-1 mb-6 text-sm leading-7 text-muted-foreground">
            教えてもらったコードで参加しよう。
          </p>
          <label className="mt-4 mb-2 block text-sm font-medium" htmlFor="room-code">
            ルームコード
          </label>
          <div className="flex h-12 items-center gap-3 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
            <input
              className="min-w-0 w-full border-0 bg-transparent text-foreground outline-none"
              id="room-code"
              placeholder="コードを入力"
              autoComplete="off"
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
              }}
            />
          </div>
          <label className="mt-4 block text-sm font-medium" htmlFor="join-mode">
            参加方法
          </label>
          <select
            id="join-mode"
            className="mt-2 w-full rounded-md border border-input bg-background p-3"
            value={mode}
            onChange={(event) => {
              setMode(event.target.value === "spectator" ? "spectator" : "player");
            }}
          >
            <option value="player">参戦</option>
            <option value="spectator">観戦</option>
          </select>
          <Button
            className="mt-6 h-12 w-full"
            variant="outline"
            disabled={!code.trim() || !hostName.trim()}
            onClick={() => {
              enterRoom(
                {
                  code: import.meta.env.DEV ? code.trim() : code.trim().toUpperCase(),
                  memberId: crypto.randomUUID(),
                  mode,
                  name: hostName,
                  icon: animalIcons[animalIndex] ?? "🦊",
                },
                true,
              );
            }}
          >
            へやにはいる
          </Button>
          <small className="mt-2 block text-center text-muted-foreground">
            上の「あなたの名前」で入室します
          </small>
          <div className="mt-8 flex gap-3 rounded-lg bg-muted p-4 text-sm leading-6 text-muted-foreground">
            👀 <span>参加するか、観戦するかは入室時に選べます。</span>
          </div>
        </article>
      </section>
      <footer className="py-12 text-center text-xs text-muted-foreground">
        ひらめきが集まる場所。
      </footer>
    </main>
  );
}
