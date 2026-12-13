const path = "/attribution";
const labels = { discovery: "Cómo conoció TosiLab", booking_channel: "Canal de reserva", campaign: "Campaña" };
const evidence = { declared: "Declarada por el cliente", operator: "Registro administrativo", web_turnera: "Turnera web", technical_utm: "Coincidencia UTM" };
const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const utmKeys = ["utm_source", "utm_medium", "utm_campaign"];
const media = { organic: "organic", paid: "paid", messaging: "messaging", referral: "referral", custom: "custom" };
const destinations = { home: "/", massages: "/masajes", links: "/enlaces" };
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const tagPattern = /^[a-z][a-z0-9_-]{0,47}$/;
const cleanTag = value => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/g, "");
const campaignTag = name => {
  const raw = cleanTag(name);
  return /^[0-9]/.test(raw) ? ("campana-" + raw).slice(0, 48).replace(/-$/g, "") : raw;
};

export function mountAttribution({ request, run, element, openDialog, confirmAction }) {
  const campaignDialog = document.querySelector("#campaign-editor");
  const campaignForm = campaignDialog.querySelector("form");
  const attrDialog = document.querySelector("#attribution-editor");
  const attrForm = attrDialog.querySelector("form");
  const history = attrDialog.querySelector("[data-attribution-history]");
  const list = document.querySelector("[data-campaign-list]");
  const status = document.querySelector("[data-campaign-status]");
  const preview = campaignForm.querySelector("[data-campaign-link]");
  const linkStatus = campaignForm.querySelector("[data-campaign-link-status]");
  const copy = campaignForm.querySelector("[data-copy-campaign]");
  const qrAction = campaignForm.querySelector("[data-qr-campaign]");
  const canvas = campaignForm.querySelector("[data-campaign-qr]");
  const advanced = campaignForm.querySelector("[data-campaign-advanced]");
  const useAutomatic = campaignForm.querySelector("[data-auto-utm]");
  const overrides = new Set();
  let config, selectedCampaign, target, source;

  function button(text, action, className = "") {
    const control = element("button", text);
    control.type = "button";
    control.className = className;
    control.addEventListener("click", () => action(control));
    return control;
  }
  function setChannels(select, empty) {
    select.replaceChildren(new Option(empty, ""), ...Object.entries(config.channels).map(([key, name]) => new Option(name, key)));
  }
  function refreshCampaignLink() {
    const controls = campaignForm.elements;
    if (!selectedCampaign) {
      const automatic = [controls.channel.value, media[controls.diffusion.value] || "", campaignTag(controls.name.value)];
      utmKeys.forEach((key, i) => { if (!overrides.has(key)) controls[key].value = automatic[i]; });
    }
    const tags = utmKeys.map(key => controls[key].value);
    const url = new URL(destinations[controls.destination.value] || destinations.home, location.origin);
    tags.forEach((value, i) => url.searchParams.set(utmKeys[i], value));
    const next = tags.every(tag => tagPattern.test(tag)) ? url.href : "";
    if (next !== preview.value) {
      canvas.hidden = true;
      linkStatus.textContent = "";
    }
    preview.value = next;
    // A previously unregistered URL cannot yet attribute a reservation.
    copy.disabled = qrAction.disabled = !selectedCampaign || !next ||
      (controls.destination.value !== (selectedCampaign.destination || "home"));
  }

  async function copyCampaignLink() {
    if (copy.disabled) return;
    try {
      await navigator.clipboard.writeText(preview.value);
      linkStatus.textContent = "Enlace copiado.";
    } catch {
      preview.focus();
      preview.select();
      linkStatus.textContent = "Enlace seleccionado para copiar.";
    }
  }
  async function generateQR() {
    if (qrAction.disabled) return;
    const url = preview.value;
    try {
      const { default: factory } = await import("/assets/qrcode-generator-2.0.4.mjs");
      if (!campaignDialog.open || preview.value !== url || qrAction.disabled) return;
      const qr = factory(0, "M");
      qr.addData(url);
      qr.make();
      const nodes = qr.getModuleCount();
      const cell = 6;
      canvas.width = canvas.height = (nodes + 8) * cell;
      const context = canvas.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#081724";
      for (let x = 0; x < nodes; x++) for (let y = 0; y < nodes; y++) {
        if (qr.isDark(y, x)) context.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
      }
      canvas.hidden = false;
      linkStatus.textContent = "QR generado.";
    } catch {
      linkStatus.textContent = "No se pudo generar el QR.";
    }
  }
  function openCampaign(campaign = null) {
    if (!config || campaignDialog.open) return;
    selectedCampaign = campaign;
    campaignForm.reset();
    overrides.clear();
    advanced.open = false;
    canvas.hidden = true;
    linkStatus.textContent = "";
    campaignDialog.querySelector("h2").textContent = campaign ? "Editar campaña" : "Nueva campaña";
    setChannels(campaignForm.elements.channel, "Elegí un canal");
    for (const key of ["name", "channel", ...utmKeys]) campaignForm.elements[key].value = campaign?.[key] ?? "";
    for (const key of utmKeys) campaignForm.elements[key].readOnly = Boolean(campaign);
    const controls = campaignForm.elements;
    controls.diffusion.value = campaign ? campaign.diffusion || "" : "organic";
    controls.destination.value = campaign?.destination || "home";
    controls.budget.value = campaign?.budget_minor == null ? "" : campaign.budget_minor / 100;
    controls.ad_spend.value = campaign?.ad_spend_minor == null ? "" : campaign.ad_spend_minor / 100;
    useAutomatic.hidden = Boolean(campaign);
    campaignForm.querySelector("[data-campaign-utm-note]").textContent = campaign
      ? "Las etiquetas guardadas se conservan para no romper enlaces ya compartidos."
      : "Modificá las etiquetas solo si necesitás un identificador distinto.";
    refreshCampaignLink();
    linkStatus.textContent = "Guardá la campaña antes de copiar el enlace o generar el QR.";
    openDialog(campaignDialog);
  }
  async function load() {
    config = await request(path);
    list.replaceChildren();
    status.textContent = config.campaigns.length ? "" : "No hay campañas registradas.";
    for (const campaign of config.campaigns) {
      const item = element("li");
      item.append(element("strong", campaign.name), element("p", config.channels[campaign.channel] + " · " + (campaign.archived_at ? "Archivada" : "Activa")));
      if (campaign.budget_minor != null || campaign.ad_spend_minor != null) item.append(element("p",
        `Presupuesto: ${campaign.budget_minor == null ? "Sin registrar" : pesos.format(campaign.budget_minor / 100)} · Gasto manual: ${campaign.ad_spend_minor == null ? "Sin registrar" : pesos.format(campaign.ad_spend_minor / 100)}`));
      const results = element("div");
      results.hidden = true;
      const resultButton = button("Ver resultados", async control => {
        if (!results.hidden) {
          results.hidden = true;
          control.textContent = "Ver resultados";
          control.setAttribute("aria-expanded", "false");
          return;
        }
        if (await run(async () => {
          const { results: data } = await request(path + "?campaign_results=" + encodeURIComponent(campaign.id));
          const facts = element("dl");
          facts.className = "campaign-results";
          for (const [caption, value] of [
            ["Visitas medidas en local", data.visits ?? "Sin medición"],
            ["Solicitudes web registradas", data.requests],
            ["Reservas confirmadas vigentes", data.confirmed],
            ["Sesiones realizadas", data.completed],
            ["Cobros netos registrados", data.cash_minor == null ? "Sin registro" : pesos.format(data.cash_minor / 100)]
          ]) {
            const entry = element("div");
            entry.append(element("dt", caption), element("dd", String(value)));
            facts.append(entry);
          }
          results.replaceChildren(facts);
          results.hidden = false;
        }, "", { control, quiet: true })) {
          control.textContent = "Ocultar resultados";
          control.setAttribute("aria-expanded", "true");
        }
      });
      resultButton.setAttribute("aria-expanded", "false");
      item.append(resultButton, results);
      if (!campaign.archived_at) {
        const actions = element("div");
        actions.className = "client-profile-actions";
        actions.append(button("Editar campaña", () => openCampaign(campaign)), button("Archivar campaña", async control => {
          if (!await confirmAction("Archivar campaña", campaign.name + " dejará de atribuir nuevas reservas. Las anteriores se conservan.", "Archivar campaña")) return;
          await run(async () => {
            await request(path, { action: "campaign_archive", id: campaign.id, revision: campaign.revision });
            await load();
          }, "Campaña archivada.", { control });
        }, "action-danger"));
        item.append(actions);
      }
      list.append(item);
    }
  }
  function labelRow(row) {
    if (!row) return "Sin registro";
    return row.campaign_name ?? (row.channel ? config.channels[row.channel] : "Sin registro");
  }
  function renderSourceForm() {
    const key = attrForm.elements.dimension.value;
    const current = source.current[key];
    const campaign = key === "campaign";
    const channelField = attrForm.elements.channel;
    const campaignField = attrForm.elements.campaign_id;
    channelField.closest("label").hidden = channelField.disabled = campaign;
    campaignField.closest("label").hidden = campaignField.disabled = !campaign;
    channelField.value = current?.channel ?? "";
    const configured = config.campaigns.filter(item => !item.archived_at || item.id === current?.campaign_id);
    campaignField.replaceChildren(new Option("Sin campaña", ""), ...configured.map(item => {
      const choice = new Option(item.name + (item.archived_at ? " (archivada)" : ""), item.id);
      choice.disabled = Boolean(item.archived_at);
      return choice;
    }));
    campaignField.value = current?.campaign_id ?? "";
    attrForm.elements.evidence.value = current?.evidence === "declared" || (!current && key === "discovery") ? "declared" : "operator";
    const revisions = source.history.filter(row => row.dimension === key);
    history.replaceChildren(...(revisions.length ? revisions.map(row =>
      element("li", [labelRow(row), evidence[row.evidence], date.format(row.recorded_at)].join(" · ")))
      : [element("li", "Sin registro")]));
  }
  async function editSource(nextTarget) {
    if (attrDialog.open) return;
    if (!await run(async () => {
      [config, source] = await Promise.all([request(path), request(path + "?" + new URLSearchParams(nextTarget))]);
    }, "", { quiet: true })) return;
    target = nextTarget;
    const keys = nextTarget.type === "client" ? ["discovery"] : ["booking_channel", "campaign"];
    attrDialog.querySelector("h2").textContent = nextTarget.type === "client" ? "Origen del cliente" : "Atribución del turno";
    attrForm.elements.dimension.replaceChildren(...keys.map(key => new Option(labels[key], key)));
    setChannels(attrForm.elements.channel, "Sin registro");
    renderSourceForm();
    openDialog(attrDialog);
  }
  campaignForm.addEventListener("submit", event => {
    event.preventDefault();
    const previous = selectedCampaign;
    refreshCampaignLink();
    const fields = Object.fromEntries(new FormData(campaignForm));
    if (!preview.value) {
      advanced.open = true;
      linkStatus.textContent = "Revisá las tres etiquetas de la campaña.";
      campaignForm.elements[utmKeys.find(key => !tagPattern.test(fields[key])) || "utm_campaign"].focus();
      return;
    }
    const minor = key => fields[key] === "" ? null : Number(fields[key]) * 100;
    const { name, channel, destination, diffusion, utm_source, utm_medium, utm_campaign } = fields;
    run(async () => {
      const { campaign } = await request(path, { action: previous ? "campaign_update" : "campaign_create",
        ...(previous ? { id: previous.id, revision: previous.revision } : {}),
        name, channel, destination, diffusion: diffusion || null, utm_source, utm_medium, utm_campaign,
        budget_minor: minor("budget"), ad_spend_minor: minor("ad_spend") });
      selectedCampaign = campaign;
      for (const key of utmKeys) campaignForm.elements[key].readOnly = true;
      useAutomatic.hidden = true;
      campaignForm.querySelector("[data-campaign-utm-note]").textContent = "Las etiquetas guardadas se conservan para no romper enlaces ya compartidos.";
      campaignDialog.querySelector("h2").textContent = "Editar campaña";
      refreshCampaignLink();
      linkStatus.textContent = "Campaña guardada. Ya podés copiar el enlace o generar el QR.";
      await load();
    }, "Campaña guardada.");
  });
  campaignForm.addEventListener("input", event => {
    if (utmKeys.includes(event.target.name)) overrides.add(event.target.name);
    refreshCampaignLink();
  });
  campaignForm.addEventListener("change", refreshCampaignLink);
  useAutomatic.addEventListener("click", () => { overrides.clear(); refreshCampaignLink(); });
  copy.addEventListener("click", copyCampaignLink);
  qrAction.addEventListener("click", generateQR);
  attrForm.elements.dimension.addEventListener("change", renderSourceForm);
  attrForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!target) return;
    const dimension = attrForm.elements.dimension.value;
    const revision = source.current[dimension]?.revision ?? 0;
    const value = dimension === "campaign" ? { campaign_id: attrForm.elements.campaign_id.value || null }
      : { channel: attrForm.elements.channel.value || null };
    run(async () => {
      source = await request(path, { action: "record", ...target, dimension, revision, ...value, evidence: attrForm.elements.evidence.value });
      renderSourceForm();
    }, "Revisión guardada.");
  });
  function clearAttribution() {
    attrForm.reset();
    for (const key of ["dimension", "channel", "campaign_id"]) attrForm.elements[key].replaceChildren();
    history.replaceChildren();
    target = source = null;
  }
  attrDialog.addEventListener("close", clearAttribution);
  campaignDialog.addEventListener("close", () => { selectedCampaign = null; campaignForm.reset(); });
  return { load, editSource, openCampaign, clear() {
    config = selectedCampaign = null;
    list.replaceChildren();
    status.textContent = "";
    campaignForm.reset();
    campaignForm.elements.channel.replaceChildren();
    clearAttribution();
  } };
}
