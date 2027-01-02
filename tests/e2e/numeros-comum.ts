import { expect, Page } from "@playwright/test";
import fs from "fs";
import path from "path";
import { cifrar } from "./comite-comum";

// Fase 7a.DC.1 — apoio comum da paridade de números e do modo discreto: abre a
// sessão com TODOS os payloads sintéticos, percorre as telas e extrai os
// números formatados do que está à vista. Não é spec.

const F = (n: string) => fs.readFileSync(path.join(__dirname, "../fixtures/" + n), "utf-8");
const MAPA: Record<string, string> = JSON.parse(F("dossies_map.test.json"));
const AGORA = "2026-08-20T15:00:00Z";

// `portfolio` troca a fixture da carteira; `tela` é o seletor da seção; `antes` prepara a tela (abre acordeão, digita).
export type Tela = { nome: string; hash: string; tela: string; pronto?: string; portfolio?: string; antes?: (page: Page) => Promise<void> };

const abrirAcordeoes = (sel: string) => async (page: Page) => {
  for (const b of await page.locator(sel).all()) {
    if ((await b.getAttribute("aria-expanded")) === "false") await b.click();
  }
};

export const TELAS: Tela[] = [
  { nome: "hoje", hash: "#", tela: ".raiox" },
  { nome: "historico", hash: "#/raiox/chart", tela: ".tela-patrimonio" },
  { nome: "reserva", hash: "#/raiox/reserva", tela: ".tela-reserva", pronto: '[data-testid="reserva-valor"]' },
  { nome: "rentabilidade", hash: "#rentabilidade", tela: ".tela-rentabilidade", pronto: '[data-testid="ponte"]', antes: abrirAcordeoes(".tela-rentabilidade button[aria-expanded]") },
  { nome: "proventos", hash: "#proventos", tela: ".tela-proventos" },
  { nome: "dy", hash: "#/proventos/dy", tela: ".tela-dy" },
  { nome: "renda", hash: "#/raiox/renda", tela: ".tela-renda", pronto: ".renda-hoje" },
  { nome: "alocacao", hash: "#alocacao", tela: ".tela-alocacao", pronto: ".aloca-cat", antes: abrirAcordeoes(".tela-alocacao button[aria-expanded]") },
  { nome: "ativo", hash: "#ativo/HGLG11", tela: ".tela-ativo" },
  { nome: "dossie", hash: "#/dossie/HGLG11", tela: ".tela-dossie", pronto: ".dossie-tese" },
  { nome: "diagnostico", hash: "#/raiox/diagnostico", tela: ".tela-diag-indice" },
  { nome: "diag-risco", hash: "#/raiox/diagnostico/risco", tela: ".tela-diagnostico", pronto: ".diag-ler" },
  { nome: "diag-politica", hash: "#/raiox/diagnostico/politica", tela: ".tela-diag-politica", pronto: ".diag-ler" },
  { nome: "diag-selecao", hash: "#/raiox/diagnostico/selecao", tela: ".tela-diag-selecao", pronto: ".diag-ler" },
  { nome: "diag-aportes", hash: "#/raiox/diagnostico/aportes", tela: ".tela-diag-aportes", pronto: ".diag-ler" },
  { nome: "diag-construcao", hash: "#/raiox/diagnostico/construcao", tela: ".tela-diag-construcao", pronto: ".diag-ler" },
  { nome: "projecao", hash: "#/raiox/projecao", tela: ".tela-projecao", pronto: ".proj-cap" },
  { nome: "relatorio", hash: "#/raiox/relatorio", tela: ".tela-relatorio", pronto: ".rel-corpo" },
  {
    nome: "aportar", hash: "#aportar", tela: ".tela-aportar",
    antes: async (page) => {
      await page.locator(".tela-aportar input").first().fill("10000");
      await expect(page.locator(".aporte-compra-qty").first()).not.toBeEmpty();
    },
  },
];

// Telas de apoio só da paridade: variações que a lista principal não abre.
const faceta = (n: number) => async (page: Page) => {
  for (let i = 0; i < n; i++) { await page.locator("#hero").click(); await page.waitForTimeout(500); }
};
export const VARIACOES: Tela[] = [
  { nome: "hoje-divisao", hash: "#", tela: ".raiox", antes: faceta(1) },
  { nome: "hoje-7-dias", hash: "#", tela: ".raiox", antes: faceta(2) },
  { nome: "hoje-origem", hash: "#", tela: ".raiox", antes: faceta(3) },
  {
    nome: "rentabilidade-eua-usd", hash: "#rentabilidade", tela: ".tela-rentabilidade", pronto: '[data-testid="ponte"]',
    antes: async (page) => {
      await page.locator(".tela-rentabilidade .escopo-toggle button", { hasText: "EUA" }).click();
      await page.locator(".tela-rentabilidade .moeda-toggle button", { hasText: "USD" }).click();
    },
  },
  { nome: "diag-aportes-completo", hash: "#/raiox/diagnostico/aportes", tela: ".tela-diag-aportes", pronto: ".diag-ler", portfolio: "portfolio_selecao_aportes" },
  { nome: "diagnostico-completo", hash: "#/raiox/diagnostico", tela: ".tela-diag-indice", portfolio: "portfolio_selecao_aportes" },
  { nome: "diag-selecao-completo", hash: "#/raiox/diagnostico/selecao", tela: ".tela-diag-selecao", pronto: ".diag-ler", portfolio: "portfolio_selecao_aportes" },
];

export async function abrirSessao(page: Page, o: { discreto?: boolean; tema?: "dark"; portfolio?: string } = {}) {
  await page.clock.setFixedTime(new Date(AGORA));
  const txt = (r: any, body: string, status = 200) => r.fulfill({ status, body, contentType: "text/plain" });
  await page.route("**/*.json.enc*", (r) => {
    const nome = r.request().url().split("/").pop()!.split("?")[0];
    if (nome === "portfolio.json.enc") return txt(r, F(`${o.portfolio ?? "portfolio"}.test.json.enc`));
    if (nome === "relatorios_index.json.enc") return txt(r, F("relatorios_index.test.json.enc"));
    if (nome === "dossies_index.json.enc") return txt(r, F("dossies_index.test.json.enc"));
    if (nome.startsWith("relatorio_2026-04")) return txt(r, F("relatorio_2026-04.test.json.enc"));
    if (nome.startsWith("relatorio_")) return txt(r, F("relatorio_2026-05.test.json.enc"));
    const arq = MAPA[nome] && `dossie_${MAPA[nome]}.test.json.enc`;
    if (arq && fs.existsSync(path.join(__dirname, "../fixtures", arq))) return txt(r, F(arq));
    return txt(r, "", 404);
  });
  const envelope = (p: any) => JSON.stringify({ cifra: p ? cifrar(JSON.stringify(p)) : null, gravada_em: p ? AGORA : null });
  const json = (r: any, body: string) => r.fulfill({ status: 200, body, contentType: "application/json" });
  await page.route("**/reserva", (r) => json(r, envelope({
    versao: 1, lido_em: "2026-08-20T13:00:00Z", atualizado_pelo_banco_em: "2026-08-20T10:00:00Z",
    status_item: "UPDATED", execucao_item: "SUCCESS", total: 12345.67, n_posicoes: 7, n_sem_saldo: 0,
  })));
  await page.route("**/conferencia", (r) => json(r, envelope(null)));
  await page.route("**/olho", (r) => json(r, envelope(null)));
  await page.addInitScript(({ d, t, agora }) => {
    localStorage.setItem("pin", "123456");
    localStorage.setItem("pinTimestamp", String(Date.parse(agora) - 86_400_000));
    if (d) localStorage.setItem("discreto", "1");
    if (t) localStorage.setItem("tema", t);
  }, { d: !!o.discreto, t: o.tema ?? null, agora: AGORA });
  await page.goto("/");
  await expect(page.locator(".raiox")).toBeVisible({ timeout: 10_000 });
}

export async function abrirTela(page: Page, t: Tela) {
  await page.evaluate((h) => { location.hash = h; }, t.hash);
  await expect(page.locator(t.tela)).toBeVisible();
  if (t.pronto) await expect(page.locator(`${t.tela} ${t.pronto}`).first()).toBeVisible({ timeout: 10_000 });
  await page.waitForFunction((s) => getComputedStyle(document.querySelector(s)!).transform === "none", t.tela);
  if (t.antes) await t.antes(page);
  await page.evaluate((s) => document.querySelectorAll(s + " details").forEach((d) => ((d as HTMLDetailsElement).open = true)), t.tela);
  // A contagem animada do aporte (700 ms) assenta antes da leitura.
  await page.waitForTimeout(900);
}

// Moeda, percentual, pontos e quantidade de cotas, normalizados (espaço comum,
// "−" para qualquer menos), sem repetição e em ordem.
const RE = /(?:[+\-−]\s?)?(?:US\$|R\$|\$)\s?[+\-−]?\d[\d.,]*(?:\s(?:mil|mi)\b|[kM]\b)?|[+\-−±]?\d[\d.,]*\s?(?:%|pp\b|pontos?\b|cotas?\b)/g;
export function numeros(texto: string): string[] {
  const achados = (texto.replace(/[\u00a0\u202f]/g, " ").match(RE) || [])
    .map((s) => s.replace(/^-|(?<=\$\s?)-/g, "−").replace(/\s+/g, " ").trim());
  return [...new Set(achados)].sort();
}

export async function numerosDaTela(page: Page, t: Tela): Promise<string[]> {
  return numeros(await page.locator(t.tela).innerText());
}
