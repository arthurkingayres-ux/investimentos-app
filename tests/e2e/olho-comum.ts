import { expect, Page } from "@playwright/test";
import path from "path";
import fs from "fs";
import { cifrar, decifrar } from "./comite-comum";

// 7a.BX.4: apoio comum dos testes do Olho. O payload em claro é a fixture
// SINTÉTICA tests/fixtures/olho.sintetico.json (repo público: tickers EMPR3,
// FUND11 e vizinhos inventados, URLs em exemplo.invalid), cifrada na hora com o
// segredo de teste. O Worker é falso: page.route("**/olho").

const F = (n: string) => fs.readFileSync(path.join(__dirname, "../fixtures/" + n), "utf-8");
const PORTFOLIO = F("portfolio.test.json.enc");
const IDX_REL = F("relatorios_index.test.json.enc");
const IDX_DOSSIES_CLARO = decifrar(F("dossies_index.test.json.enc"));
const SMAL11 = F("dossie_SMAL11.test.json.enc");
const MAPA: Record<string, string> = JSON.parse(F("dossies_map.test.json"));

function isoDiasAtras(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const z = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// A fixture com a última rodada há 2 dias (vigília em dia); `mudar` ajusta o resto.
export function payload(mudar?: (p: any) => void): any {
  const p = JSON.parse(F("olho.sintetico.json"));
  const rodada = isoDiasAtras(2);
  p.ultima_rodada.data = rodada;
  p.primeira_rodada = isoDiasAtras(9);
  for (const a of p.alertas) a.data_rodada = rodada;
  if (mudar) mudar(p);
  return p;
}

export { isoDiasAtras };

// 7a.CV.3: um evento societário sintético (contrato de `eventos_vigentes`,
// src/olho/payload.py do repo principal). Tickers inventados.
export function evento(mudar: Record<string, any> = {}): any {
  return {
    ticker: "FUND11", tipo: "incorporacao", estagio: "aprovado", data_efetiva: null, ativo_destino: null,
    trecho: "a assembleia aprovou a incorporação do Fundo", titulo: "Fato relevante de exemplo",
    url: "https://exemplo.invalid/doc/900010", fonte: "fnet", categoria: "Fato Relevante",
    data_entrega: isoDiasAtras(5), data_rodada: isoDiasAtras(2), ...mudar,
  };
}

// Posições sintéticas dos tickers dados: sem posição o ativo "não tem tela".
export function comPosicoes(...tickers: string[]) {
  return (j: any) => {
    for (const t of tickers) j.posicoes.push({ ...j.posicoes[0], ticker: t });
  };
}

// Dossiê sintético mínimo (schema dossie_empresa_v1) de uma empresa vigiada.
function dossie(ticker: string, categoria: string): any {
  return {
    schema: "dossie_empresa_v1",
    ticker,
    nome: "Empresa de Exemplo " + ticker,
    escopo: "Brasil",
    categoria,
    ri_portal_url: null,
    aberto_em: "2026-01-02",
    tese: {
      resumo: "Tese sintética de exemplo.",
      quebra_se: "Margem abaixo de 20% por dois trimestres seguidos.",
      revisada_em: null,
    },
    ultima_verificacao_leve: null,
    timeline: [],
  };
}

// 7a.CT.1: dossiê sintético com a tese plantada (visão, plantio, confronto,
// adendo e resumo do ano). Texto inventado; o repo é público.
export function dossiePlantado(ticker: string, mudar?: (d: any) => void): any {
  const d = dossie(ticker, "FII");
  d.tese = {
    resumo: "Leitura técnica sintética de exemplo.",
    quebra_se: "Vacância acima de 15% por dois trimestres seguidos.",
    revisada_em: null,
    visao: [
      { n: 2, texto: "Segunda premissa sintética." },
      { n: 1, texto: "Primeira premissa sintética." },
      { n: 3, texto: "Terceira premissa sintética." },
    ],
    plantada_em: "2026-12-21",
    confronto_em: "2027-06-21",
    adendos: [{ data: "2026-12-21", metade: "tecnica", texto: "Adendo sintético de exemplo." }],
    resumos_anuais: [
      { ano: 2025, periodo: { de: "2025-01-01", ate: "2025-12-31" }, estado: "com_fato", texto: "Resumo sintético de 2025.", entradas: ["2025-03-01"] },
      { ano: 2026, periodo: { de: "2026-12-21", ate: "2026-12-31" }, estado: "sem_fato_novo", texto: "Resumo sintético de 2026.", entradas: ["2026-12-21"] },
    ],
    selo: "sintetico",
  };
  if (mudar) mudar(d);
  return d;
}

const SINTETICOS: Record<string, any> = {
  "d_olho_empr3.json.enc": dossie("EMPR3", "Ação BR"),
  "d_olho_fund11.json.enc": dossie("FUND11", "FII"),
};

export type AbrirOlho = {
  payload?: any | null; // null = KV sem a chave (cifra null)
  status?: number; // status HTTP de GET /olho (padrão 200)
  doCache?: boolean; // resposta com `x-olho-cache: 1` (cópia do service worker)
  gravadaEm?: string;
  tema?: "dark" | null;
  hash?: string;
  erros?: string[];
  pedidos?: string[]; // recebe a URL de cada GET /olho
  dossies?: Record<string, any>; // ticker -> dossiê em claro que substitui o da fixture
  agora?: string; // 7a.CV.3: relógio do aparelho travado neste instante (ISO com fuso)
  portfolio?: (j: any) => void; // 7a.CT.2: ajusta o portfolio sintético da fixture antes de cifrar
};

export async function abrirOlho(page: Page, o: AbrirOlho = {}) {
  if (o.agora) await page.clock.setFixedTime(new Date(o.agora));
  let corpoPortfolio = PORTFOLIO;
  if (o.portfolio) {
    const j = decifrar(PORTFOLIO);
    o.portfolio(j);
    corpoPortfolio = cifrar(JSON.stringify(j));
  }
  await page.route("**/portfolio.json.enc", (r) => r.fulfill({ status: 200, body: corpoPortfolio, contentType: "text/plain" }));
  await page.route("**/relatorios_index.json.enc", (r) => r.fulfill({ status: 200, body: IDX_REL, contentType: "text/plain" }));
  const idx = JSON.parse(JSON.stringify(IDX_DOSSIES_CLARO));
  idx.dossies.push(
    { ticker: "EMPR3", nome: "Empresa de Exemplo EMPR3", categoria: "Ação BR", escopo: "Brasil", arquivo: "d_olho_empr3.json.enc", sha256: "x" },
    { ticker: "FUND11", nome: "FUND11", categoria: "FII", escopo: "Brasil", arquivo: "d_olho_fund11.json.enc", sha256: "x" },
  );
  const idxCifrado = cifrar(JSON.stringify(idx));
  await page.route("**/dossies_index.json.enc", (r) => r.fulfill({ status: 200, body: idxCifrado, contentType: "text/plain" }));
  const cifrados: Record<string, string> = {};
  await page.route("**/d_*.json.enc", (r) => {
    const nome = r.request().url().split("/").pop()!.split("?")[0];
    const tk = MAPA[nome];
    if (tk && o.dossies?.[tk]) {
      return r.fulfill({ status: 200, body: cifrar(JSON.stringify(o.dossies[tk])), contentType: "text/plain" });
    }
    if (SINTETICOS[nome] && o.dossies?.[SINTETICOS[nome].ticker]) {
      return r.fulfill({ status: 200, body: cifrar(JSON.stringify(o.dossies[SINTETICOS[nome].ticker])), contentType: 'text/plain' });
    }
    if (SINTETICOS[nome]) {
      cifrados[nome] ??= cifrar(JSON.stringify(SINTETICOS[nome]));
      return r.fulfill({ status: 200, body: cifrados[nome], contentType: "text/plain" });
    }
    // SMAL11 (ETF da fixture da suíte) fica fora da vigília.
    if (nome === "d_994811e40d13819a.json.enc") return r.fulfill({ status: 200, body: SMAL11, contentType: "text/plain" });
    return r.fulfill({ status: 404, body: "", contentType: "text/plain" });
  });
  const p = o.payload === undefined ? payload() : o.payload;
  const corpo = p
    ? { cifra: cifrar(JSON.stringify(p)), gravada_em: o.gravadaEm ?? new Date().toISOString() }
    : { cifra: null, gravada_em: null };
  await page.route("**/olho", (route) => {
    o.pedidos?.push(route.request().url());
    return route.fulfill({
      status: o.status ?? 200,
      contentType: "application/json",
      headers: o.doCache ? { "x-olho-cache": "1" } : {},
      body: (o.status ?? 200) === 200 ? JSON.stringify(corpo) : "",
    });
  });
  if (o.erros) {
    const erros = o.erros;
    page.on("pageerror", (e) => erros.push("pageerror: " + e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || m.text().includes("Alpine Expression Error")) erros.push("console: " + m.text());
    });
  }
  await page.addInitScript((tema) => {
    localStorage.setItem("pin", "123456");
    localStorage.setItem("pinTimestamp", String(Date.now() - 24 * 60 * 60 * 1000));
    if (tema) localStorage.setItem("tema", tema);
  }, o.tema ?? null);
  await page.goto("/");
  await expect(page.locator(".raiox")).toBeVisible({ timeout: 10_000 });
  if (o.hash) await page.evaluate((h) => (location.hash = h), o.hash);
}

// Nenhum descendente passa da largura da viewport (sem rolagem lateral).
export async function semTransbordo(page: Page, seletor: string) {
  const largura = page.viewportSize()!.width;
  const fora = await page.locator(seletor).evaluate((raiz, w) => {
    const r: string[] = [];
    for (const el of [raiz, ...Array.from(raiz.querySelectorAll("*"))]) {
      const b = (el as HTMLElement).getBoundingClientRect();
      if (b.width && b.right > w + 0.5) r.push((el as HTMLElement).className || el.tagName);
    }
    return r;
  }, largura);
  expect(fora).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);
}
