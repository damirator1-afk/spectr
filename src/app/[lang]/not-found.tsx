import Link from "next/link";
import { lang } from "next/root-params";

import { defaultLocale, hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function NotFound() {
  const value = await lang();
  const locale = value && hasLocale(value) ? value : defaultLocale;
  const dict = await getDictionary(locale);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">{dict.notFound.title}</h1>
      <Link
        href={`/${locale}`}
        className="inline-flex min-h-11 w-fit items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {dict.notFound.backHome}
      </Link>
    </main>
  );
}
