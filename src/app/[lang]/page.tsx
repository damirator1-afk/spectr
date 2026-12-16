import { notFound } from "next/navigation";

import { LanguageSwitcher } from "@/components/language-switcher";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <>
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-end px-4 py-3">
          <LanguageSwitcher
            current={lang}
            path="/"
            labels={dict.languageSwitcher}
          />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-6 px-4 py-16">
        <p className="w-fit rounded-full bg-muted px-3 py-1 text-sm font-medium text-muted-foreground">
          {dict.home.badge}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {dict.home.title}
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          {dict.home.lead}
        </p>
        <p className="max-w-2xl rounded-lg border border-border bg-muted px-4 py-3 text-base">
          {dict.home.notice}
        </p>
      </main>
    </>
  );
}
