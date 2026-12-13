import { describe, expect, test } from "bun:test";
import { getEmojis } from "unicode-emoji";
import { loadEmojis } from "../components/emoji-picker";

describe("絵文字の一覧", () => {
  test("すべての絵文字とバリエーションに親のカテゴリを付ける", async () => {
    const options = await loadEmojis();
    const expected = getEmojis().flatMap((emoji) =>
      [emoji, ...(emoji.variations ?? [])].map((item) => ({
        value: item.emoji,
        name: item.description,
        keywords: emoji.keywords,
        group: emoji.group,
      })),
    );
    expect(new Set(options.map((option) => option.value)).size).toBeGreaterThan(3900);
    expect(options.some((option) => option.value === "🫍")).toBe(true);
    expect(options.some((option) => option.value === "👋🏽")).toBe(true);
    expect(options).toHaveLength(3944);
    expect(options).toEqual(expected);
    expect(new Set(options.map((option) => option.group)).size).toBe(9);
  });
});
