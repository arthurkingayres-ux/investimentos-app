// F5.1: o CLAUDE.md deste repo publico e curto, aponta e nao revela.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const texto = () => fs.readFileSync(path.join(RAIZ, "CLAUDE.md"), "utf8");

test("CLAUDE.md cabe em 4000 bytes", () => {
  assert.ok(Buffer.byteLength(texto(), "utf8") <= 4000);
});

test("CLAUDE.md carrega as seis ancoras da spec", () => {
  const t = texto();
  for (const a of ["público", "satélite", "pull --rebase", "npm run test:worker", "DESIGN.md", "lista_branca.py"]) {
    assert.ok(t.includes(a), a);
  }
});

test("CLAUDE.md nao cita o que nao pode ser publicado", () => {
  const t = texto();
  for (const proibido of [".local.json", "investimentos-data"]) {
    assert.ok(!t.includes(proibido), proibido);
  }
});
