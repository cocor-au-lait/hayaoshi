import { HomeInviteForm } from "@/components/home-invite-form";
import { HomeHostForm } from "@/components/home-host-form";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { LocalRoom } from "@/components/local-room";
import { HostAuth } from "@/components/host-auth";
import { loadEmojis } from "@/components/emoji-picker";
import type { EmojiOption } from "@/components/emoji-picker";
import "./style.css";

const profileSchema = z.object({
  name: z.string().trim().min(1).max(30),
  icon: z.string().min(1).max(128),
  mode: z.enum(["player", "spectator"]),
});
const sessionSchema = profileSchema.extend({
  code: z.string().min(1).max(80),
  memberId: z.string().min(1),
  token: z.string().min(32).optional(),
  roomName: z.string().max(30).optional(),
  roomIcon: z.string().max(128).optional(),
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
export default function HomePage() {
  const [roomName, setRoomName] = useState("");
  const [hostName, setHostName] = useState("");
  const [emojis, setEmojis] = useState<Array<EmojiOption>>([]);
  const [emojiError, setEmojiError] = useState(false);
  const [roomIcon, setRoomIcon] = useState("");
  const [hostIcon, setHostIcon] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"player" | "spectator">("player");
  const [session, setSession] = useState<Session | null>(null);
  const [resume, setResume] = useState(false);
  const [invited, setInvited] = useState(false);
  const [ready, setReady] = useState(false);
  const [hostAllowed, setHostAllowed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [hostStatus, setHostStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const restoreToken = useRef("");
  const [inviteError, setInviteError] = useState<"missing" | "connection" | null>(null);

  // 名前入力や自動入室の前に、招待先のルームが存在するか確認する。
  useEffect(() => {
    let active = true;
    void loadEmojis()
      .then((options) => {
        if (!active) {
          return;
        }
        if (options.length === 0) {
          throw new Error("絵文字がありません");
        }
        setEmojis(options);
        setRoomIcon(options[Math.floor(Math.random() * options.length)]?.value ?? "");
        setHostIcon(options[Math.floor(Math.random() * options.length)]?.value ?? "");
      })
      .catch(() => {
        if (active) {
          setEmojiError(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function initialize() {
      const rawInviteCode = new URLSearchParams(window.location.search).get("code")?.trim() ?? "";
      const inviteCode = import.meta.env.DEV ? rawInviteCode : rawInviteCode.toUpperCase();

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
            if (
              previous &&
              previous.code === inviteCode &&
              (previous.mode !== "create" || import.meta.env.DEV)
            ) {
              setResume(true);
              setSession({ ...previous, token: previous.token ?? crypto.randomUUID() });
            }
          }
        } catch {
          if (controller.signal.aborted) {
            return;
          }
          setInviteError("connection");
        }
      }
      if (!inviteCode && import.meta.env.DEV) {
        const previous = readStored("hayaoshi.host.room", sessionSchema);
        if (previous?.mode === "create") {
          setResume(true);
          setSession(previous);
        }
      }
      localStorage.removeItem("hayaoshi.profile");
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
    if (session.mode === "create") {
      localStorage.setItem("hayaoshi.host.room", JSON.stringify(session));
      window.history.replaceState(null, "", "/");
    } else {
      window.history.replaceState(null, "", "/?code=" + encodeURIComponent(session.code));
    }
  }, [session]);

  const leaveRoom = useCallback(() => {
    if (session) {
      localStorage.removeItem("hayaoshi.room." + session.code);
      if (session.mode === "create") {
        localStorage.removeItem("hayaoshi.host.room");
      }
    }
    setSession(null);
    setInvited(false);
    setHostName("");
    setMode("player");
    window.history.replaceState(null, "", "/");
  }, [session]);

  useEffect(() => {
    if (!ready || invited || session || !hostAllowed || import.meta.env.DEV) {
      return;
    }
    const controller = new AbortController();
    if (!restoreToken.current) {
      restoreToken.current = crypto.randomUUID();
    }
    async function restoreHostRoom() {
      setHostStatus("loading");
      try {
        const response = await fetch("/api/host/rooms/resume", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: restoreToken.current }),
          signal: controller.signal,
        });
        if (response.status === 404) {
          setHostStatus("ready");
          return;
        }
        if (!response.ok) {
          throw new Error("ルームの確認に失敗した。");
        }
        const body: unknown = await response.json();
        const value = z
          .object({
            code: z.string().min(1),
            memberId: z.string().min(1),
            name: z.string().min(1),
            icon: z.string().min(1),
            roomName: z.string(),
            roomIcon: z.string(),
          })
          .parse(body);
        const next = { ...value, token: restoreToken.current, mode: "create" as const };
        localStorage.setItem("hayaoshi.host.room", JSON.stringify(next));
        localStorage.setItem("hayaoshi.room." + next.code, JSON.stringify(next));
        setResume(true);
        setSession(next);
        setHostStatus("ready");
      } catch {
        if (!controller.signal.aborted) {
          setHostStatus("error");
        }
      }
    }
    void restoreHostRoom();
    return () => {
      controller.abort();
    };
  }, [ready, invited, session, hostAllowed, restoreAttempt]);

  function enterRoom(next: Session, reconnect: boolean) {
    setResume(reconnect);
    setSession({ ...next, token: next.token ?? crypto.randomUUID() });
  }
  async function createRoom() {
    const next = {
      roomName,
      roomIcon,
      memberId: crypto.randomUUID(),
      token: crypto.randomUUID(),
      name: hostName,
      icon: hostIcon,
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
    try {
      const response = await fetch("/api/host/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setRestoreAttempt((value) => value + 1);
        }
        const failure = z.object({ error: z.string() }).safeParse(body);
        throw new Error(failure.success ? failure.data.error : "ルームを作成できなかった。");
      }
      const result = z.object({ code: z.string().min(1).max(80) }).parse(body);
      // 作成 API がホストを登録するため、同じ認証情報で参加する。
      const session = { ...next, code: result.code, mode: "create" as const };
      // 入室の通信前に保存し、リロード時もホストとして再接続できるようにする。
      localStorage.setItem("hayaoshi.room." + result.code, JSON.stringify(session));
      localStorage.setItem("hayaoshi.host.room", JSON.stringify(session));
      window.history.replaceState(null, "", "/");
      enterRoom(session, true);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "ルームを作成できなかった。");
    } finally {
      setCreating(false);
    }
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
          if (session.mode === "create") {
            setHostAllowed(false);
            setHostStatus("idle");
            setSession(null);
          } else {
            setCode(session.code);
            setHostName(session.name);
            setHostIcon(session.icon);
            setInvited(true);
            setSession(null);
          }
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
      <HomeInviteForm
        emojis={emojis}
        emojiError={emojiError}
        code={code}
        hostName={hostName}
        setHostName={setHostName}
        hostIcon={hostIcon}
        setHostIcon={setHostIcon}
        mode={mode}
        setMode={setMode}
        onJoin={() => {
          enterRoom(
            { code, memberId: crypto.randomUUID(), mode, name: hostName, icon: hostIcon },
            true,
          );
        }}
      />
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
      {!hostAllowed && (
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
      )}
      {(import.meta.env.DEV || hostAllowed) && !emojis.length && (
        <p role="status">
          {emojiError
            ? "絵文字を読み込めませんでした。再読み込みしてください。"
            : "絵文字を読み込み中..."}
        </p>
      )}
      {!import.meta.env.DEV && <HostAuth onAllowedChange={setHostAllowed} />}
      {(import.meta.env.DEV || hostAllowed) && (
        <HomeHostForm
          hostStatus={hostStatus}
          onRetry={() => {
            setRestoreAttempt((value) => value + 1);
          }}
          emojis={emojis}
          roomIcon={roomIcon}
          setRoomIcon={setRoomIcon}
          roomName={roomName}
          setRoomName={setRoomName}
          hostIcon={hostIcon}
          setHostIcon={setHostIcon}
          hostName={hostName}
          setHostName={setHostName}
          creating={creating}
          createError={createError}
          onCreateRoom={() => {
            void createRoom();
          }}
        />
      )}
      <footer className="py-12 text-center text-xs text-muted-foreground">
        ひらめきが集まる場所。
      </footer>
    </main>
  );
}
