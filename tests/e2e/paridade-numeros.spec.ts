import { test, expect } from "@playwright/test";
import { TELAS, VARIACOES, abrirSessao, abrirTela, numerosDaTela } from "./numeros-comum";
import { REFERENCIA } from "./numeros-referencia";

// Fase 7a.DC, critério 1: por tela, os números formatados de antes são os de
// depois, descontadas só as retiradas do §4.7 da spec. Nos dois sentidos: número
// que some sem estar em RETIRADAS e número que aparece sem estar em NOVOS
// (o mesmo dado noutro lugar da tela) são vermelhos.
const RETIRADAS: Record<string, string[]> = {};
const NOVOS: Record<string, string[]> = {};

for (const t of [...TELAS, ...VARIACOES]) {
  test(`paridade de números: ${t.nome}`, async ({ page }) => {
    await abrirSessao(page, { portfolio: t.portfolio });
    await abrirTela(page, t);
    const esperado = REFERENCIA[t.nome]
      .filter((n) => !(RETIRADAS[t.nome] || []).includes(n))
      .concat(NOVOS[t.nome] || [])
      .sort();
    expect(await numerosDaTela(page, t)).toEqual(esperado);
  });
}

// A prosa da tese sintética não cita número, e o capítulo 4 com a fixture padrão
// diz "falta a cotação" (o caso cheio é diag-aportes-completo).
test("a referência não está vazia: as telas com número têm número", () => {
  const vazias = Object.keys(REFERENCIA).filter((k) => !REFERENCIA[k].length);
  expect(vazias).toEqual(["dossie", "diag-aportes"]);
});
