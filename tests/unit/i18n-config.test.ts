import { describe, expect, it } from "vitest";

import { defaultLocale, hasLocale, pickLocale, stripLocale } from "@/i18n/config";

describe("hasLocale", () => {
  it("принимает только ru и kk", () => {
    expect(hasLocale("ru")).toBe(true);
    expect(hasLocale("kk")).toBe(true);
    expect(hasLocale("en")).toBe(false);
    expect(hasLocale("")).toBe(false);
    expect(hasLocale("RU")).toBe(false);
  });
});

describe("pickLocale", () => {
  it("без заголовка — язык по умолчанию", () => {
    expect(pickLocale(null)).toBe(defaultLocale);
    expect(pickLocale("")).toBe(defaultLocale);
  });

  it("выбирает казахский, если он первый", () => {
    expect(pickLocale("kk-KZ,kk;q=0.9,ru;q=0.8")).toBe("kk");
  });

  it("выбирает русский, если он первый", () => {
    expect(pickLocale("ru-RU,ru;q=0.9,kk;q=0.8")).toBe("ru");
  });

  it("учитывает веса q, а не только порядок", () => {
    expect(pickLocale("ru;q=0.5,kk;q=0.9")).toBe("kk");
  });

  it("пропускает неподдерживаемые языки", () => {
    expect(pickLocale("en-US,en;q=0.9,kk;q=0.5")).toBe("kk");
    expect(pickLocale("en-US,de;q=0.9")).toBe(defaultLocale);
  });

  it("игнорирует языки с q=0 и мусор в заголовке", () => {
    expect(pickLocale("kk;q=0,ru;q=0.1")).toBe("ru");
    expect(pickLocale(";;;,,")).toBe(defaultLocale);
  });
});

describe("stripLocale", () => {
  it("убирает префикс языка", () => {
    expect(stripLocale("/kk/catalog")).toBe("/catalog");
    expect(stripLocale("/ru")).toBe("/");
  });

  it("не трогает пути без языка", () => {
    expect(stripLocale("/catalog")).toBe("/catalog");
    expect(stripLocale("/")).toBe("/");
  });
});
