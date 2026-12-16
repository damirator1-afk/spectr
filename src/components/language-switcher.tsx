import Link from "next/link";

import { locales, type Locale } from "@/i18n/config";

type Props = {
  current: Locale;
  /** Путь страницы без префикса языка, например "/" или "/catalog". */
  path: string;
  labels: { label: string } & Record<Locale, string>;
};

// Переключатель — обычные ссылки на ту же страницу на другом языке:
// работает без JavaScript и с клавиатуры (ТЗ 18.5).
export function LanguageSwitcher({ current, path, labels }: Props) {
  const suffix = path === "/" ? "" : path;

  return (
    <nav aria-label={labels.label}>
      <ul className="flex gap-1 text-sm">
        {locales.map((locale) => {
          const isCurrent = locale === current;
          return (
            <li key={locale}>
              <Link
                href={`/${locale}${suffix}`}
                hrefLang={locale}
                lang={locale}
                aria-current={isCurrent ? "page" : undefined}
                className={
                  "inline-flex min-h-11 items-center rounded-md px-3 underline-offset-4 " +
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground " +
                  (isCurrent
                    ? "bg-muted font-semibold"
                    : "text-muted-foreground hover:text-foreground hover:underline")
                }
              >
                {labels[locale]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
