import { NextResponse, type NextRequest } from "next/server";

import { hasLocale, pickLocale } from "@/i18n/config";

// Все страницы живут под /ru/... или /kk/... (ТЗ 36.2).
// Путь без языка перенаправляется на язык из браузера, по умолчанию — русский.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const firstSegment = pathname.split("/")[1] ?? "";

  if (hasLocale(firstSegment)) return;

  const locale = pickLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Не трогаем служебные пути Next.js и файлы с расширением (иконки, изображения).
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
