import { test, expect } from "@playwright/test";
import { TELAS, VARIACOES, abrirSessao, abrirTela, numerosDaTela } from "./numeros-comum";
import { REFERENCIA } from "./numeros-referencia";
import { BASE, DISSOLVIDAS, NOVOS, RETIRADAS, esperadoDe, retirados } from "./paridade-comum";

// Fase 7a.DC, critério 1: por tela, os números formatados de antes são os de
// depois, descontadas só as retiradas do §4.7 da spec. Nos dois sentidos: número
// que some sem estar em RETIRADAS e número que aparece sem estar em NOVOS são
// vermelhos. NOVOS não é válvula livre: cada entrada cita a chave de REFERENCIA
// de onde o número veio, e ele tem de existir lá.
for (const t of [...TELAS, ...VARIACOES]) {
  test(`paridade de números: ${t.nome}`, async ({ page }) => {
    await abrirSessao(page, { portfolio: t.portfolio });
    await abrirTela(page, t);
    expect(await numerosDaTela(page, t)).toEqual(esperadoDe(t.nome));
  });
}

test("NOVOS e RETIRADAS: todo número existe na referência que a entrada cita", () => {
  for (const [tela, novos] of Object.entries(NOVOS)) {
    for (const { n, de } of novos) expect(REFERENCIA[de] || [], `${tela}: ${n} de ${de}`).toContain(n);
  }
  for (const [chave, fora] of Object.entries(RETIRADAS)) {
    for (const { n, porque } of fora) {
      expect(REFERENCIA[chave] || [], `${chave}: ${n}`).toContain(n);
      expect(porque, `${chave}: ${n} sem o item do §4.7`).toMatch(/§4\.7/);
    }
  }
});

test("nenhuma chave da referência sai do teste em silêncio", () => {
  const abertas = [...TELAS, ...VARIACOES].map((t) => t.nome).filter((n) => !BASE[n]);
  expect([...abertas, ...Object.keys(DISSOLVIDAS)].sort()).toEqual(Object.keys(REFERENCIA).sort());
  for (const [chave, destino] of Object.entries(DISSOLVIDAS)) {
    const la = esperadoDe(destino);
    const perdidos = REFERENCIA[chave].filter((n) => !la.includes(n) && !retirados(chave).includes(n));
    expect(perdidos, `${chave} → ${destino}`).toEqual([]);
  }
});

// A prosa da tese sintética não cita número, e o capítulo 4 com a fixture padrão
// diz "falta a cotação" (o caso cheio é diag-aportes-completo).
test("a referência não está vazia: as telas com número têm número", () => {
  const vazias = Object.keys(REFERENCIA).filter((k) => !REFERENCIA[k].length);
  expect(vazias).toEqual(["dossie", "diag-aportes"]);
});
