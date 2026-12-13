import { describe, expect, test } from "bun:test";
import { decodeQuestionImage } from "./question-image";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+n3c8AAAAASUVORK5CYII=";

describe("問題画像の検証", () => {
  test("PNG の実データを受け付ける", () => {
    expect(decodeQuestionImage(png).length).toBeGreaterThan(33);
  });

  test("PNG 以外や偽装したヘッダーを拒否する", () => {
    expect(() => decodeQuestionImage(png.replace("image/png", "image/jpeg"))).toThrow();
    expect(() =>
      decodeQuestionImage("data:image/png;base64," + btoa("not an image".repeat(5))),
    ).toThrow();
  });

  test("途中で切れた PNG を拒否する", () => {
    const bytes = decodeQuestionImage(png);
    const truncated = "data:image/png;base64," + btoa(String.fromCharCode(...bytes.slice(0, -12)));
    expect(() => decodeQuestionImage(truncated)).toThrow();
  });

  test("寸法が上限を超える PNG を拒否する", () => {
    const bytes = decodeQuestionImage(png);
    new DataView(bytes.buffer).setUint32(16, 1921);
    const modified = "data:image/png;base64," + btoa(String.fromCharCode(...bytes));
    expect(() => decodeQuestionImage(modified)).toThrow();
  });
});
