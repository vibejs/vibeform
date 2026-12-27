import { existsSync, readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

interface Entry {
  readonly title: string;
  readonly message: string;
  readonly fixes: readonly string[];
  readonly docs: string;
}

it("has a fix for every error code of the source", () => {
  const source = readdirSync("src")
    .filter((file) => !file.includes(".test"))
    .map((file) => readFileSync(`src/${file}`, "utf8"))
    .join("");
  const errors = JSON.parse(readFileSync("errors.json", "utf8")) as Record<string, Entry>;
  expect(Object.keys(errors)).toEqual([...new Set(source.match(/FORM\d{3}/g))].toSorted());
  for (const { title, message, fixes, docs } of Object.values(errors)) {
    expect([title, message, ...fixes]).not.toContain("");
    expect(fixes).not.toHaveLength(0);
    expect(existsSync(docs.replace("https://github.com/vibejs/vibeform/blob/main/", ""))).toBe(
      true,
    );
  }
});
