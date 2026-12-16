import { expect, test } from "@playwright/test";

test.describe("главная страница", () => {
  test("корень перенаправляет на русскую версию по умолчанию", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/ru$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  });

  test("корень перенаправляет на казахскую версию, если браузер на казахском", async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: "kk-KZ" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/kk$/);
    await context.close();
  });

  test("русская версия: заголовок и честная пометка о каркасе", async ({ page }) => {
    await page.goto("/ru");
    await expect(
      page.getByRole("heading", { level: 1, name: "Маркетплейс услуг — в разработке" }),
    ).toBeVisible();
    await expect(page.getByText("Технический каркас", { exact: true })).toBeVisible();
  });

  test("казахская версия: заголовок и атрибут lang", async ({ page }) => {
    await page.goto("/kk");
    await expect(page.locator("html")).toHaveAttribute("lang", "kk");
    await expect(
      page.getByRole("heading", { level: 1, name: "Қызметтер маркетплейсі — әзірленуде" }),
    ).toBeVisible();
  });

  test("переключатель языка ведёт на ту же страницу на другом языке", async ({ page }) => {
    await page.goto("/ru");
    await page.getByRole("link", { name: "Қазақша" }).click();
    await expect(page).toHaveURL(/\/kk$/);
    await page.getByRole("link", { name: "Русский" }).click();
    await expect(page).toHaveURL(/\/ru$/);
  });

  test("переключатель доступен с клавиатуры", async ({ page }) => {
    await page.goto("/ru");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Қазақша" })).toBeFocused();
  });

  test("нет горизонтальной прокрутки", async ({ page }) => {
    await page.goto("/kk");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("неизвестная страница — 404 на языке пользователя", async ({ page }) => {
    const response = await page.goto("/kk/takoy-stranicy-net");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Бет табылмады" })).toBeVisible();
  });

  test("страница отдаёт заголовки безопасности", async ({ request }) => {
    const response = await request.get("/ru");
    const headers = response.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  test("каркас закрыт от индексации поисковиками", async ({ page }) => {
    await page.goto("/ru");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  });
});
