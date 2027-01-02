import { REFERENCIA } from "./numeros-referencia";

// Fase 7a.DC: o que cada tela tem de mostrar depois da reconstrução, a partir da
// referência congelada. Usado pela paridade e pelo modo discreto. Não é spec.
type Retirada = { n: string; porque: string };
type Novo = { n: string; de: string };
export const RETIRADAS: Record<string, Retirada[]> = {
  "hoje-7-dias": [{ n: "+R$ 3.100,00", porque: "§4.7 item 2: o mesmo valor está no selo do Hoje, com ▲ no lugar do +" }],
  "hoje-origem": [{ n: "+11,18%", porque: "§4.7 item 2: xirr_origem dá lugar ao XIRR da janela Desde da Rentabilidade" }],
};
export const NOVOS: Record<string, Novo[]> = {
  hoje: ["+ R$ 20.640,00", "37,0%", "63,0%", "R$ 149.640,00", "R$ 87.720,00"].map((n) => ({ n, de: "hoje-divisao" })),
  // O mesmo número dos Detalhes da Rentabilidade e do capítulo 3, janela Desde.
  "hoje-completo": [{ n: "11,4%", de: "diag-aportes-completo" }],
};

// Chave da referência que deixou de ser uma visão própria → a tela que recebeu
// os números dela. Cada número tem de estar no destino ou em RETIRADAS.
export const DISSOLVIDAS: Record<string, string> = {
  "hoje-divisao": "hoje", "hoje-7-dias": "hoje", "hoje-origem": "hoje",
};

// Variação nova, sem referência própria → a chave de que ela parte.
export const BASE: Record<string, string> = { "hoje-completo": "hoje" };

export const retirados = (k: string) => (RETIRADAS[k] || []).map((r) => r.n);
export function esperadoDe(k: string): string[] {
  const base = BASE[k];
  return [...new Set((base ? esperadoDe(base) : REFERENCIA[k])
    // A referência guardou o ponto final da frase junto do número; a leitura de hoje, não.
    .map((n) => n.replace(/[.,]+$/, ""))
    .filter((n) => !retirados(k).includes(n))
    .concat((NOVOS[k] || []).map((x) => x.n)))].sort();
}
