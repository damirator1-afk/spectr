import { notFound } from "next/navigation";

// Любой неизвестный адрес внутри /ru/... и /kk/... показывает 404 на языке
// пользователя (src/app/[lang]/not-found.tsx), а не стандартную английскую страницу.
export default function CatchAllPage() {
  notFound();
}
