import { useMemo, useState } from "react";
export type EmojiOption = { value: string; name: string; keywords: Array<string> };

export async function loadEmojis(): Promise<Array<EmojiOption>> {
  const { getEmojis } = await import("unicode-emoji");
  return getEmojis().flatMap((emoji) =>
    [emoji, ...(emoji.variations ?? [])].map((item) => ({
      value: item.emoji,
      name: item.description,
      keywords: emoji.keywords,
    })),
  );
}

export function EmojiPicker({
  value,
  onChange,
  label,
  emojis,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  emojis: Array<EmojiOption>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? emojis.filter((emoji) =>
          `${emoji.name} ${emoji.keywords.join(" ")} ${emoji.value}`.toLowerCase().includes(term),
        )
      : emojis;
  }, [query, emojis]);
  return (
    <div className="relative">
      <button
        type="button"
        className="cursor-pointer disabled:cursor-not-allowed rounded-md p-2 text-2xl focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`${label}を選択: ${value}`}
        disabled={emojis.length === 0}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {value}
      </button>
      {open && (
        <div
          className="absolute z-20 w-72 rounded-md border bg-background p-3 shadow-lg"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
            }
          }}
        >
          <label className="block text-sm">
            絵文字を検索
            <input
              className="mt-1 w-full rounded-md border border-input p-2"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              placeholder="英語または絵文字"
            />
          </label>
          <div className="mt-2 grid max-h-64 grid-cols-6 overflow-y-auto" aria-label="絵文字一覧">
            {results.slice(page * 120, (page + 1) * 120).map((emoji, index) => (
              <button
                key={emoji.value + "-" + String(index)}
                type="button"
                className="cursor-pointer rounded p-1 text-2xl hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={emoji.name}
                aria-pressed={emoji.value === value}
                onClick={() => {
                  onChange(emoji.value);
                  setOpen(false);
                }}
              >
                {emoji.value}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between text-sm">
            <button
              type="button"
              className="cursor-pointer disabled:cursor-not-allowed"
              disabled={page === 0}
              onClick={() => {
                setPage(page - 1);
              }}
            >
              前へ
            </button>
            <span>
              {page + 1} / {Math.max(1, Math.ceil(results.length / 120))}
            </span>
            <button
              type="button"
              className="cursor-pointer disabled:cursor-not-allowed"
              disabled={(page + 1) * 120 >= results.length}
              onClick={() => {
                setPage(page + 1);
              }}
            >
              次へ
            </button>
          </div>
          {results.length === 0 && <p className="text-sm">絵文字が見つかりません。</p>}
        </div>
      )}
    </div>
  );
}
