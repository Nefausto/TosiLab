const fs = require("node:fs");
const path = require("node:path");

if (process.argv.length !== 4) throw new Error("Uso: node generar-ejercicios-demo.cjs <inventario.400.json> <catalogo.v1.json>");
const [index, catalog] = process.argv.slice(2).map(file => JSON.parse(fs.readFileSync(file, "utf8")));
const cards = new Map(catalog.items.map(entry => [entry.code, entry]));
const codes = new Set(index.items.map(entry => entry.code));
if (catalog.schemaVersion !== 1 || codes.size !== 400 || index.items.length !== 400 ||
    cards.size !== 50 || catalog.items.length !== 50 || [...cards.keys()].some(code => !codes.has(code))) {
  throw new Error("El inventario y el lote editorial no coinciden con TOSI-028 v1");
}
const status = {
  base: "Base sin ficha", variante: "Variante en inventario", adaptacion: "Adaptaci\u00f3n en inventario",
  sinonimo: "Sin\u00f3nimo", duplicado_conceptual: "Duplicado conceptual", pendiente: "Pendiente de revisi\u00f3n"
};
const entries = index.items.map(row => {
  const card = cards.get(row.code);
  if (!status[row.kind] || (row.parent && !codes.has(row.parent)) || (card && row.kind !== "base")) {
    throw new Error("Entrada editorial inv\u00e1lida: " + row.code);
  }
  const filters = [];
  if (card) {
    filters.push("ready");
    if (card.goal === "movilidad") filters.push("mobility");
    if (card.goal === "fuerza") filters.push("strength");
    const pattern = card.biomechanics.pattern;
    if (pattern.includes("dominante") && pattern.includes("cadera")) filters.push("hip");
    if ((pattern.includes("dominante") && pattern.includes("rodilla")) || ["FUN-02", "FUN-04"].includes(row.code)) filters.push("knee");
  }
  return {
    id: row.code, name: card?.name || row.label, region: row.region, parent: row.parent,
    status: card ? "Ficha en revisi\u00f3n" : status[row.kind], filters,
    tags: card ? [...card.aliases, ...card.equipment, card.goal, card.biomechanics.pattern] : [],
    ...(card ? { description: card.description.simple } : {})
  };
});
fs.writeFileSync(path.join(__dirname, "ejercicios-catalogo.js"),
  "// TOSI-028 v1. Generado por generar-ejercicios-demo.cjs; no editar.\n" +
  "window.tosiExerciseIndex = [\n" + entries.map(entry => "  " + JSON.stringify(entry)).join(",\n") + "\n];\n");
