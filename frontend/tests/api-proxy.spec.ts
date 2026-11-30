import { expect, test } from "@playwright/test";

test.skip(!process.env.BLOCK_TRADE_E2E_URL, "Requer Next.js e Django em execução.");

test("o navegador recebe o cookie CSRF e o envia ao Django pelo Next.js", async ({ page }) => {
  await page.goto("/");

  const health = await page.evaluate(async () => {
    const response = await fetch("/api/v1/health/");
    return { status: response.status, data: await response.json() };
  });
  expect(health).toEqual({ status: 200, data: { status: "ok", database: "ok" } });

  const session = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/session");
    return { status: response.status, data: await response.json() };
  });
  expect(session).toEqual({ status: 200, data: { user: null } });

  const cookie = (await page.context().cookies()).find(({ name }) => name === "csrftoken");
  expect(cookie?.value).toBeTruthy();
  const responses = await page.evaluate(async (token) => {
    const data = JSON.stringify({ email: "e2e@example.invalid", password: "incorrect-test-password" });
    const headers = { "Content-Type": "application/json" };
    const missing = await fetch("/api/v1/auth/login", { method: "POST", headers, body: data });
    const supplied = await fetch("/api/v1/auth/login", {
      method: "POST", headers: { ...headers, "X-CSRFToken": token ?? "" }, body: data,
    });
    return [missing.status, supplied.status];
  }, cookie?.value);
  expect(responses).toEqual([403, 401]);
});
