import { useId, useMemo, useRef, useState } from "react";
import type { Group } from "unicode-emoji";

export type EmojiOption = { value: string; name: string; keywords: Array<string>; group?: Group };

const categories: Array<{ group: Group | "all"; label: string; icon: string }> = [
  { group: "all", label: "すべて", icon: "✨" },
  { group: "smileys-emotion", label: "表情と感情", icon: "😀" },
  { group: "people-body", label: "人と体", icon: "👋" },
  { group: "animals-nature", label: "動物と自然", icon: "🐻" },
  { group: "food-drink", label: "食べ物と飲み物", icon: "🍔" },
  { group: "travel-places", label: "旅行と場所", icon: "🚗" },
  { group: "activities", label: "アクティビティ", icon: "⚽" },
  { group: "objects", label: "もの", icon: "💡" },
  { group: "symbols", label: "記号", icon: "💚" },
  { group: "flags", label: "旗", icon: "🚩" },
];

export async function loadEmojis(): Promise<Array<EmojiOption>> {
  const { getEmojis } = await import("unicode-emoji");
  return getEmojis().flatMap((emoji) =>
    [emoji, ...(emoji.variations ?? [])].map((item) => ({
      value: item.emoji,
      name: item.description,
      keywords: emoji.keywords,
      group: emoji.group,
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
  const [category, setCategory] = useState<Group | "all">("all");
  const [page, setPage] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return emojis.filter(
      (emoji) =>
        (category === "all" || emoji.group === category) &&
        (!term ||
          `${emoji.name} ${emoji.keywords.join(" ")} ${emoji.value}`.toLowerCase().includes(term)),
    );
  }, [query, emojis, category]);
  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        className="cursor-pointer rounded-md p-2 text-2xl focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed"
        aria-label={`${label}を選択: ${value}`}
        disabled={emojis.length === 0}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {value}
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute left-0 z-20 w-72 max-w-[calc(100vw-2rem)] rounded-md border bg-background p-3 shadow-lg max-sm:fixed max-sm:inset-x-4 max-sm:top-1/2 max-sm:w-auto max-sm:max-w-none max-sm:-translate-y-1/2"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              triggerRef.current?.focus();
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
          <div
            className="mt-2 flex overflow-x-auto border-b"
            role="group"
            aria-label="絵文字のカテゴリ"
          >
            {categories.map((item) => (
              <button
                key={item.group}
                type="button"
                className={`min-h-11 min-w-11 cursor-pointer border-b-2 p-2 text-lg hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring ${category === item.group ? "border-primary bg-muted" : "border-transparent"}`}
                aria-label={item.label}
                aria-pressed={category === item.group}
                title={item.label}
                onClick={() => {
                  setCategory(item.group);
                  setPage(0);
                }}
              >
                <span aria-hidden="true">{item.icon}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm font-medium">
            {categories.find((item) => item.group === category)?.label}
          </p>
          <div className="mt-2 grid max-h-64 grid-cols-6 overflow-y-auto" aria-label="絵文字一覧">
            {results.slice(page * 120, (page + 1) * 120).map((emoji, index) => (
              <button
                key={emoji.value + "-" + String(index)}
                type="button"
                className="min-h-11 cursor-pointer rounded p-1 text-2xl hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={emoji.name}
                aria-pressed={emoji.value === value}
                onClick={() => {
                  onChange(emoji.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                {emoji.value}
              </button>
            ))}
          </div>
          {results.length === 0 && (
            <p className="mt-2 text-sm" role="status">
              絵文字が見つかりません。
            </p>
          )}
          <div className="mt-2 flex items-center justify-between text-sm">
            <button
              type="button"
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              disabled={page === 0}
              onClick={() => {
                setPage(page - 1);
              }}
            >
              前へ
            </button>
            <span aria-live="polite">
              {page + 1} / {Math.max(1, Math.ceil(results.length / 120))}
            </span>
            <button
              type="button"
              className="min-h-11 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              disabled={(page + 1) * 120 >= results.length}
              onClick={() => {
                setPage(page + 1);
              }}
            >
              次へ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
