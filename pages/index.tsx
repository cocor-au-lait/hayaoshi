import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { LocalRoom } from "@/components/local-room";
import "./style.css";

const roomNames = ["ぷりん", "だんご", "かすてら", "まかろん"];
const animalNames = ["きつね", "らっこ", "ねこ", "うさぎ"];
const roomIcons = ["🍮", "🍡", "🍰", "🍪"];
const animalIcons = ["🦊", "🦦", "🐈", "🐇"];

function randomIndex(length: number) {
  return Math.floor(Math.random() * length);
}

export default function HomePage() {
  const [roomIndex, setRoomIndex] = useState(0);
  const [animalIndex, setAnimalIndex] = useState(0);
  const [roomName, setRoomName] = useState(() => roomNames[roomIndex]);
  const [hostName, setHostName] = useState(() => animalNames[animalIndex]);
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"player" | "spectator">("player");
  const [session, setSession] = useState<{
    code: string;
    memberId: string;
    mode: "create" | "player" | "spectator";
  } | null>(null);

  // サーバー描画と初回表示を一致させ、ブラウザー側で候補を抽選する。
  useEffect(() => {
    shuffleRoom();
    shuffleHost();
    const timer = window.setTimeout(() => {
      setCode(new URLSearchParams(window.location.search).get("code") ?? "");
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  function shuffleRoom() {
    const index = randomIndex(roomNames.length);
    setRoomIndex(index);
    setRoomName(roomNames[index]);
  }

  function shuffleHost() {
    const index = randomIndex(animalNames.length);
    setAnimalIndex(index);
    setHostName(animalNames[index]);
  }

  if (session) {
    return (
      <LocalRoom
        code={session.code}
        memberId={session.memberId}
        name={hostName ?? "きつね"}
        icon={animalIcons[animalIndex] ?? "🦊"}
        mode={session.mode}
        onLeave={() => {
          setSession(null);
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
          開発中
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
              className="text-xl text-primary focus-visible:outline-2 focus-visible:outline-ring"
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
              className="text-xl text-primary focus-visible:outline-2 focus-visible:outline-ring"
              type="button"
              onClick={shuffleHost}
              aria-label="あなたの名前を再抽選"
            >
              ↻
            </button>
          </div>
          <Button
            className="mt-6 h-12 w-full"
            disabled={!import.meta.env.DEV || !hostName?.trim() || !roomName?.trim()}
            onClick={() => {
              setSession({
                code: crypto.randomUUID().replaceAll("-", "").slice(0, 12),
                memberId: crypto.randomUUID(),
                mode: "create",
              });
            }}
          >
            へやをつくる
          </Button>
          <small className="mt-2 block text-center text-muted-foreground">
            ローカル開発環境で利用できます
          </small>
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
            disabled={!import.meta.env.DEV || !code.trim() || !hostName?.trim()}
            onClick={() => {
              setSession({ code: code.trim(), memberId: crypto.randomUUID(), mode });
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
