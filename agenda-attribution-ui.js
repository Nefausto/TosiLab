const path = "/attribution";
const labels = { discovery: "Cómo conoció TosiLab", booking_channel: "Canal de reserva", campaign: "Campaña" };
const evidence = { declared: "Declarada por el cliente", operator: "Registro administrativo", web_turnera: "Turnera web", technical_utm: "Coincidencia UTM" };
const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const utmKeys = ["utm_source", "utm_medium", "utm_campaign"];

export function mountAttribution({ request, run, element, openDialog, confirmAction }) {
  const campaignDialog = document.querySelector("#campaign-editor");
  const campaignForm = campaignDialog.querySelector("form");
  const attrDialog = document.querySelector("#attribution-editor");
  const attrForm = attrDialog.querySelector("form");
  const history = attrDialog.querySelector("[data-attribution-history]");
  const list = document.querySelector("[data-campaign-list]");
  const status = document.querySelector("[data-campaign-status]");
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
  function openCampaign(campaign = null) {
    if (!config || campaignDialog.open) return;
    selectedCampaign = campaign;
    campaignForm.reset();
    campaignDialog.querySelector("h2").textContent = campaign ? "Editar campaña" : "Nueva campaña";
    setChannels(campaignForm.elements.channel, "Elegí un canal");
    for (const key of ["name", "channel", ...utmKeys]) campaignForm.elements[key].value = campaign?.[key] ?? "";
    for (const key of utmKeys) campaignForm.elements[key].readOnly = Boolean(campaign);
    openDialog(campaignDialog);
  }
  async function load() {
    config = await request(path);
    list.replaceChildren();
    status.textContent = config.campaigns.length ? "" : "No hay campañas registradas.";
    for (const campaign of config.campaigns) {
      const item = element("li");
      item.append(element("strong", campaign.name), element("p", config.channels[campaign.channel] + " · " + (campaign.archived_at ? "Archivada" : "Activa")));
      const query = element("p");
      query.className = "campaign-tags";
      utmKeys.forEach((key, index) => {
        if (index) query.append(element("wbr"));
        query.append(element("code", (index ? "&" : "?") + new URLSearchParams([[key, campaign[key]]]).toString()));
      });
      item.append(query);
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
    const fields = Object.fromEntries(new FormData(campaignForm));
    run(async () => {
      await request(path, { action: previous ? "campaign_update" : "campaign_create",
        ...(previous ? { id: previous.id, revision: previous.revision } : {}), ...fields });
      campaignDialog.close();
      await load();
    }, "Campaña guardada.");
  });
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
