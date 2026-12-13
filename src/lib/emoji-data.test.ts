import { describe, expect, test } from "bun:test";
import { loadEmojis } from "../components/emoji-picker";

describe("絵文字の一覧", () => {
  test("新しい絵文字と肌色の異なる組み合わせを含む", async () => {
    const options = await loadEmojis();
    const values = new Set(options.map((option) => option.value));
    expect(values.size).toBeGreaterThan(3900);
    expect(values.has("🫍")).toBe(true);
    expect(values.has("👋🏽")).toBe(true);
  });
});
