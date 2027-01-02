import { test, expect, Page } from "@playwright/test";
import path from "path";
import fs from "fs";

const FIXTURE = fs.readFileSync(
  path.join(__dirname, "../fixtures/portfolio.test.json.enc"),
  "utf-8",
);

async function mockPortfolio(page: Page) {
  await page.route("**/portfolio.json.enc", (route) =>
    route.fulfill({ status: 200, body: FIXTURE, contentType: "text/plain" }),
  );
}

test.describe("PIN flow", () => {
  test.beforeEach(async ({ page }) => {
    // 7a.W.3.b: storage limpo passou a levar ao ENROLLMENT (parear o
    // aparelho), não à tela de PIN. Estes testes medem o desbloqueio do dia a
    // dia, então semeiam um aparelho já pareado: `pin` sem `pinTimestamp` faz
    // a migração criar o envelope no boot e o auto-resume sair cedo, deixando
    // a tela de PIN em cena, que é exatamente o cenário sob teste.
    await page.addInitScript(() => {
      localStorage.clear();
      localStorage.setItem("pin", "123456");
    });
    await mockPortfolio(page);
  });

  test("PIN de 6 digitos correto -> raio-x", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".pin-screen")).toBeVisible();
    await page.locator("input.pin-input").fill("123456");
    await page.locator("button.pin-submit").click();
    await expect(page.locator(".raiox")).toBeVisible({ timeout: 10_000 });
  });

  test("PIN com menos de 6 digitos -> botao desabilitado", async ({ page }) => {
    await page.goto("/");
    await page.locator("input.pin-input").fill("12345");
    await expect(page.locator("button.pin-submit")).toBeDisabled();
    await expect(page.locator(".pin-screen")).toBeVisible();
  });

  test("PIN errado -> mensagem + aba continua em PIN", async ({ page }) => {
    await page.goto("/");
    await page.locator("input.pin-input").fill("999999");
    await page.locator("button.pin-submit").click();
    await expect(page.locator(".pin-error")).toContainText("PIN incorreto", {
      timeout: 5_000,
    });
    await expect(page.locator(".pin-screen")).toBeVisible();
  });

  test("5 erros consecutivos -> bloqueio 5 min persistido em localStorage", async ({
    page,
  }) => {
    await page.goto("/");
    for (let i = 0; i < 5; i++) {
      await page.locator("input.pin-input").fill("999999");
      await page.locator("button.pin-submit").click();
      // Espera a tentativa ser contada, não um tempo fixo: o PBKDF2 demora mais no CI.
      await expect.poll(() => page.evaluate(() => Number(localStorage.getItem("pinFails") || 0)), { timeout: 10_000 }).toBe(i + 1);
    }
    const until = await page.evaluate(() =>
      Number(localStorage.getItem("pinBlockUntil") || 0),
    );
    const agora = Date.now();
    expect(until - agora).toBeGreaterThan(4 * 60_000);
    expect(until - agora).toBeLessThan(6 * 60_000);
    const fails = await page.evaluate(() =>
      Number(localStorage.getItem("pinFails") || 0),
    );
    expect(fails).toBe(5);
  });

  test("PIN correto apos erros reseta contador pinFails", async ({ page }) => {
    await page.goto("/");
    for (let i = 0; i < 3; i++) {
      await page.locator("input.pin-input").fill("999999");
      await page.locator("button.pin-submit").click();
      // Espera a tentativa ser contada, não um tempo fixo: o PBKDF2 demora mais no CI.
      await expect.poll(() => page.evaluate(() => Number(localStorage.getItem("pinFails") || 0)), { timeout: 10_000 }).toBe(i + 1);
    }
    await page.locator("input.pin-input").fill("123456");
    await page.locator("button.pin-submit").click();
    await expect(page.locator(".raiox")).toBeVisible({ timeout: 10_000 });
    const fails = await page.evaluate(() => localStorage.getItem("pinFails"));
    expect(fails).toBeNull();
  });
});
