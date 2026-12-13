import { describe, expect, test } from "bun:test";
import { animals } from "./avatars";

describe("動物の候補", () => {
  test("名前とアイコンはそれぞれ重複せず、参加人数に足りる", () => {
    expect(animals.length).toBeGreaterThanOrEqual(40);
    expect(new Set(animals.map((animal) => animal.name)).size).toBe(animals.length);
    expect(new Set(animals.map((animal) => animal.icon)).size).toBe(animals.length);
  });
});
