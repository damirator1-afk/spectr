import { describe, expect, it } from "vitest";

import kk from "@/i18n/dictionaries/kk.json";
import ru from "@/i18n/dictionaries/ru.json";

// Русская и казахская версии должны быть равнофункциональны (ТЗ 18.6, REQ-164):
// одинаковые ключи и ни одной пустой строки.
function keys(value: unknown, prefix = ""): string[] {
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) =>
      keys(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return [prefix];
}

function emptyValues(value: unknown, prefix = ""): string[] {
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) =>
      emptyValues(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return typeof value === "string" && value.trim() === "" ? [prefix] : [];
}

describe("словари ru и kk", () => {
  it("содержат одинаковые ключи", () => {
    expect(keys(kk).sort()).toEqual(keys(ru).sort());
  });

  it("не содержат пустых строк", () => {
    expect(emptyValues(ru)).toEqual([]);
    expect(emptyValues(kk)).toEqual([]);
  });

  it("казахский текст не скопирован с русского", () => {
    const ruFlat = keys(ru);
    const same = ruFlat.filter((key) => {
      const get = (obj: unknown) =>
        key.split(".").reduce<unknown>((acc, part) => (acc as Record<string, unknown>)?.[part], obj);
      return get(ru) === get(kk);
    });
    // Названия языков в переключателе одинаковы на обоих языках — это нормально.
    expect(same).toEqual(["languageSwitcher.ru", "languageSwitcher.kk"]);
  });
});
