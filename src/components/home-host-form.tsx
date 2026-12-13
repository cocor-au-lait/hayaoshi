import { Button } from "@/components/ui/button";
import { EmojiPicker } from "@/components/emoji-picker";
import type { EmojiOption } from "@/components/emoji-picker";

export function HomeHostForm({
  hostStatus,
  onRetry,
  emojis,
  roomIcon,
  setRoomIcon,
  roomName,
  setRoomName,
  hostIcon,
  setHostIcon,
  hostName,
  setHostName,
  creating,
  createError,
  onCreateRoom,
}: {
  hostStatus: "idle" | "loading" | "ready" | "error";
  onRetry: () => void;
  emojis: Array<EmojiOption>;
  roomIcon: string;
  setRoomIcon: (value: string) => void;
  roomName: string;
  setRoomName: (value: string) => void;
  hostIcon: string;
  setHostIcon: (value: string) => void;
  hostName: string;
  setHostName: (value: string) => void;
  creating: boolean;
  createError: string;
  onCreateRoom: () => void;
}) {
  return (
    <section className="mx-auto max-w-xl" aria-label="ルーム作成">
      {hostStatus === "loading" && <p role="status">ルームを確認中...</p>}
      {hostStatus === "error" && (
        <div role="alert" className="space-y-2">
          <p>ルームを確認できなかった。</p>
          <Button
            variant="outline"
            onClick={() => {
              onRetry();
            }}
          >
            再試行
          </Button>
        </div>
      )}
      {(import.meta.env.DEV || hostStatus === "ready") && (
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
            <EmojiPicker
              emojis={emojis}
              label="部屋のアイコン"
              value={roomIcon}
              onChange={setRoomIcon}
            />
            <input
              className="min-w-0 w-full border-0 bg-transparent text-foreground outline-none"
              id="room-name"
              required
              maxLength={30}
              value={roomName}
              onChange={(event) => {
                setRoomName(event.target.value);
              }}
            />
          </div>
          <label className="mt-4 mb-2 block text-sm font-medium" htmlFor="host-name">
            あなたの名前
          </label>
          <div className="flex h-12 items-center gap-3 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
            <EmojiPicker
              emojis={emojis}
              label="あなたのアイコン"
              value={hostIcon}
              onChange={setHostIcon}
            />
            <input
              className="min-w-0 w-full border-0 bg-transparent text-foreground outline-none"
              id="host-name"
              required
              maxLength={30}
              value={hostName}
              onChange={(event) => {
                setHostName(event.target.value);
              }}
            />
          </div>
          <Button
            className="mt-6 h-12 w-full"
            disabled={
              (!import.meta.env.DEV && hostStatus !== "ready") ||
              creating ||
              !emojis.length ||
              !roomIcon ||
              !hostIcon ||
              !hostName.trim() ||
              !roomName.trim()
            }
            onClick={onCreateRoom}
          >
            へやをつくる
          </Button>
          {createError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {createError}
            </p>
          )}
          {import.meta.env.DEV && (
            <small className="mt-2 block text-center text-muted-foreground">
              ローカル開発環境で利用できます
            </small>
          )}
        </article>
      )}
    </section>
  );
}
