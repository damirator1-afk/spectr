import "server-only";

import type { Locale } from "./config";
import type ru from "./dictionaries/ru.json";

// Русский словарь — эталон структуры. Казахский обязан иметь те же ключи
// (проверяется тестом tests/unit/dictionaries.test.ts).
export type Dictionary = typeof ru;

const dictionaries: Record<Locale, () => Promise<Dictionary>> = {
  ru: () => import("./dictionaries/ru.json").then((m) => m.default),
  kk: () => import("./dictionaries/kk.json").then((m) => m.default),
};

export function getDictionary(locale: Locale): Promise<Dictionary> {
  return dictionaries[locale]();
}
