const approved = [
  [null, "Pack Duo", 60, 69999, "Packs"],
  ["Pack Recuperación", "Pack Recuperación", 45, 119999, "Packs"],
  ["Pack Gym Recovery", "Pack Gym Recovery", 45, 119999, "Packs"],
  ["Pack Estrés Off", "Pack Estrés Off", 60, 119999, "Packs"],
  ["Pack Adultos Mayores", "Pack Adultos Mayores", 60, 67500, "Packs"],
  ["cuerpo-completo", "Masaje de cuerpo completo (60 min)", 60, 40000, "Masajes"],
  ["localizado", "Masaje localizado (45min)", 45, 35000, "Masajes"],
  ["Masaje descontracturante", "Masaje descontracturante (60 min)", 60, 40000, "Masajes"],
  ["Masaje deportivo", "Masaje deportivo (45 min)", 45, 40000, "Masajes"],
  ["Masaje relajante", "Masaje relajante (60 min)", 60, 40000, "Masajes"],
  ["Postural / cervical y lumbar", "Cervical y lumbar (45min)", 45, 35000, "Masajes"],
  ["Descarga muscular", "Descarga muscular (60 min)", 60, 40000, "Masajes"],
  ["Masaje para personas mayores", "Masaje para personas mayores (60 min)", 60, 40000, "Masajes"],
  ["orientacion", "No sé qué masaje elegir", null, null, "Consultas"],
  ["gift-card", "Voucher", 60, 40000, "Vouchers"]
];

async function applyApprovedCatalog({ port, key, localWorker = false }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !key) {
    throw new Error("Indicá un puerto local y configurá la clave de Agenda de la demo en el entorno.");
  }
  const base = `http://127.0.0.1:${port}/api/agenda`;
  async function request(path, payload) {
    const headers = { Authorization: `Bearer ${key}` };
    if (localWorker) headers["CF-Connecting-IP"] = "127.0.0.1";
    if (payload) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, { headers, redirect: "error", signal: AbortSignal.timeout(5000),
      ...(payload ? { method: "POST", body: JSON.stringify(payload) } : {}) });
    if (!response.ok) throw new Error(`El catálogo local respondió HTTP ${response.status} (${payload?.action ?? "lectura"}).`);
    return (await response.json()).services;
  }

  let entries = await request("/admin/catalog");
  const duo = entries.find(row => row.name.toLocaleLowerCase("es-AR") === "pack duo");
  if (duo && duo.service_type !== "pack") throw new Error("Ya existe Pack Duo con otro tipo de servicio.");
  for (const [id, name] of approved) {
    if (id && !entries.some(row => row.id === id)) throw new Error(`No se encontró el servicio local: ${name}.`);
    if (id && entries.some(row => row.id !== id && row.name.toLocaleLowerCase("es-AR") === name.toLocaleLowerCase("es-AR"))) {
      throw new Error(`Ya existe otra ficha local con el nombre ${name}.`);
    }
  }
  if (!duo) {
    entries = await request("/admin/catalog", { action: "create", name: "Pack Duo", service_type: "pack", category: "Packs",
      price: 69999, price_mode: "fixed", duration_minutes: 60, description_short: "", description_long: "", image_ref: "",
      sort_order: 10, active: false, archived: false, booking_mode: "appointment", show_in_booking: false, show_on_services: false });
  }
  for (const [index, [id, name, duration_minutes, price, category]] of approved.entries()) {
    const old = entries.find(row => id ? row.id === id : row.name.toLocaleLowerCase("es-AR") === "pack duo");
    const values = { name, category, price, duration_minutes, price_mode: price == null ? "quote" : "fixed",
      sort_order: (index + 1) * 10, active: true, archived: false, show_in_booking: true, show_on_services: category !== "Consultas",
      booking_mode: ["Vouchers", "Consultas"].includes(category) ? "inquiry" : old.booking_mode };
    if (Object.entries(values).some(([key, value]) => (typeof value === "boolean" ? Boolean(old[key]) : old[key]) !== value)) {
      entries = await request("/admin/catalog", { ...old, ...values, action: "update" });
    }
  }
  const publicEntries = await request("/catalog");
  const chosen = publicEntries.filter(row => approved.some(([id, name]) => id ? row.id === id : row.name === name));
  if (chosen.length !== approved.length || approved.some(([, name, duration, price, category], index) => {
    const row = chosen[index];
    return row.name !== name || row.duration_minutes !== duration || row.price !== price || row.category !== category || !row.show_in_booking;
  })) throw new Error("La turnera local no coincide con la lista aprobada.");
  return chosen.length;
}

if (require.main === module) {
  const port = Number(process.argv[2] ?? 5397);
  applyApprovedCatalog({ port, key: process.env.TOSILAB_AGENDA_KEY })
    .then(count => console.log(`${count} opciones verificadas en el catálogo público local (puerto ${port}).`))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { applyApprovedCatalog };
