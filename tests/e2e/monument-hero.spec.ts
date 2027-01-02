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

async function autenticar(page: Page) {
  await mockPortfolio(page);
  await page.addInitScript(() => {
    localStorage.setItem("pin", "123456");
    localStorage.setItem(
      "pinTimestamp",
      String(Date.now() - 1 * 24 * 60 * 60 * 1000),
    );
  });
  await page.goto("/");
  await expect(page.locator(".raiox")).toBeVisible({ timeout: 10_000 });
}

const MONO_HINT = /SF Mono|Cascadia|JetBrains|Menlo|Consolas|ui-monospace|monospace/i;

test.describe("Monument visual (7a.I.2)", () => {
  test("patrimônio na fonte do app, o maior texto da tela, com os centavos menores", async ({ page }) => {
    await autenticar(page);
    const m = await page.locator("#hero-patrimonio").evaluate((el) => {
      const tam = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
      const outros = [...document.querySelectorAll(".raiox *")].filter((e) => !el.contains(e) && e.textContent!.trim());
      return { fonte: getComputedStyle(el).fontFamily, valor: tam(el), centavos: tam(el.querySelector("small")!), maiorDosOutros: Math.max(...outros.map(tam)) };
    });
    expect(m.fonte).not.toMatch(MONO_HINT);
    expect(m.valor).toBeGreaterThan(m.maiorDosOutros * 1.5);
    expect(m.centavos).toBeLessThan(m.valor / 2);
  });

  test("ticker-vm-grande em #ativo usa a fonte do app", async ({ page }) => {
    await autenticar(page);
    await page.goto("/#ativo/HGLG11");
    const tickerVm = page.locator(".ticker-vm-grande");
    await expect(tickerVm).toBeVisible({ timeout: 10_000 });
    const style = await tickerVm.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return {
        fontFamily: cs.fontFamily,
        fontWeight: cs.fontWeight,
      };
    });
    expect(style.fontFamily).not.toMatch(MONO_HINT);
    expect(style.fontWeight).toBe("800");
  });
});
