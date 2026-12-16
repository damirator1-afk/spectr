// Языки интерфейса. Казахский и русский равнофункциональны (ТЗ 18.4, 18.6).
export const locales = ["ru", "kk"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "ru";

export function hasLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/**
 * Выбирает язык по заголовку Accept-Language браузера.
 * Учитывает веса q; при равенстве — порядок в заголовке.
 * Если ни один из поддерживаемых языков не указан — язык по умолчанию.
 */
export function pickLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return defaultLocale;

  const candidates = acceptLanguage
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const qParam = params.find((p) => p.trim().startsWith("q="));
      const q = qParam ? Number(qParam.trim().slice(2)) : 1;
      const language = tag.trim().toLowerCase().split("-")[0];
      return { language, q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((c) => c.language && c.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const candidate of candidates) {
    if (hasLocale(candidate.language)) return candidate.language;
  }
  return defaultLocale;
}

/** Убирает префикс языка из пути: "/kk/catalog" → "/catalog". */
export function stripLocale(pathname: string): string {
  const [, first, ...rest] = pathname.split("/");
  if (first && hasLocale(first)) {
    return "/" + rest.join("/");
  }
  return pathname;
}
