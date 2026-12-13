import { Button } from "@/components/ui/button";
import { EmojiPicker } from "@/components/emoji-picker";
import type { EmojiOption } from "@/components/emoji-picker";

export function HomeInviteForm({
  emojis,
  emojiError,
  code,
  hostName,
  setHostName,
  hostIcon,
  setHostIcon,
  mode,
  setMode,
  onJoin,
}: {
  emojis: Array<EmojiOption>;
  emojiError: boolean;
  code: string;
  hostName: string;
  setHostName: (value: string) => void;
  hostIcon: string;
  setHostIcon: (value: string) => void;
  mode: "player" | "spectator";
  setMode: (value: "player" | "spectator") => void;
  onJoin: () => void;
}) {
  return (
    <main className="mx-auto max-w-md space-y-5 p-6">
      {!emojis.length && (
        <p role="status">
          {emojiError
            ? "絵文字を読み込めませんでした。再読み込みしてください。"
            : "絵文字を読み込み中..."}
        </p>
      )}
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
      <EmojiPicker emojis={emojis} label="アイコン" value={hostIcon} onChange={setHostIcon} />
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
        disabled={!emojis.length || !hostIcon || !hostName.trim()}
        onClick={() => {
          onJoin();
        }}
      >
        参加する
      </Button>
    </main>
  );
}
