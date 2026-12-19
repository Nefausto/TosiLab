import { mountFollowups } from "./agenda-followups-ui.js?v=1";

export function mountClients({ request, run, element, confirmAction, openDialog, historyPrice, stateBadge, attributionButton, financeButton, voucherButton,
  packsEnabled, newOperationId, refreshAgenda }) {
  const view = document.querySelector("#clientes");
  const filters = view.querySelector("[data-client-filters]");
  const directory = view.querySelector("[data-client-list]");
  const directoryStatus = view.querySelector("[data-client-list-status]");
  const more = view.querySelector("[data-client-more]");
  const profile = view.querySelector("[data-client-profile]");
  const editor = document.querySelector("#client-editor");
  const form = editor.querySelector("[data-client-editor]");
  const picker = document.querySelector("#client-picker");
  const pickerForm = picker.querySelector("[data-client-picker-form]");
  const pickerResults = picker.querySelector("[data-client-picker-results]");
  const pickerMore = picker.querySelector("[data-client-picker-more]");
  const unlink = picker.querySelector("[data-client-unlink]");
  let editTarget, chooseTarget, directoryPage, pickerPage;
  const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
  const cents = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
  const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });
  const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
  const name = client => [client.first_name, client.last_name].join(" ");
  const summary = row => row ? `${row.day.split("-").reverse().join("/")} · ${row.time}` : "Sin registro";
  const pickerStatus = picker.querySelector("[data-dialog-status]");
  const followups = mountFollowups({ request, run, element, confirmAction, openDialog });
  function button(label, handler, className = "") {
    const control = element("button", label);
    control.type = "button";
    control.className = className;
    control.addEventListener("click", () => handler(control));
    return control;
  }
  function row(client, action) {
    const item = element("li");
    item.append(button(name(client) + (client.merged_into ? " · Fusionada" : client.archived_at !== null ? " · Archivada" : "")
      + (client.phone ? " · " + client.phone : "") + (client.email ? " · " + client.email : "")
      + " · " + client.id.slice(0, 8), control => action(client, control), "action-quiet"));
    return item;
  }
  async function list(filters, after, target, status, onPick, excludedId) {
    const payload = { action: "search", ...filters, ...(after ? { after } : {}) };
    const result = await request("/clients", payload);
    const entries = result.clients.filter(entry => entry.id !== excludedId);
    if (!after) target.replaceChildren();
    target.append(...entries.map(client => row(client, onPick)));
    status.textContent = target.children.length ? `${target.children.length} fichas encontradas.` : "No se encontraron fichas.";
    return { filters, after: result.next };
  }
  async function load(after = null) {
    const applied = after ? directoryPage.filters : Object.fromEntries(new FormData(filters));
    directoryPage = await list(applied, after, directory, directoryStatus, (client, control) =>
      run(() => openProfile(client.id), "", { control, quiet: true }));
    more.hidden = !directoryPage.after;
  }
  function edit(client = null) {
    if (editor.open) return;
    editTarget = client;
    editor.querySelector("h2").textContent = client ? "Editar ficha" : "Nueva ficha";
    form.reset();
    if (client) {
      for (const key of ["first_name", "last_name", "phone", "email"]) form.elements[key].value = client[key] ?? "";
      form.elements.communication_consent.checked = client.communication_consent_at != null;
    }
    openDialog(editor);
  }
  function clearPicker() {
    chooseTarget = null;
    pickerPage = null;
    pickerForm.reset();
    pickerResults.replaceChildren();
    pickerMore.hidden = unlink.hidden = true;
    pickerStatus.textContent = "";
  }
  function pick({ title, apply, unlinkAllowed = false, excludedId, verify, success }) {
    if (picker.open) return;
    clearPicker();
    chooseTarget = { apply, excludedId, verify, success };
    picker.querySelector("h2").textContent = title;
    unlink.hidden = !unlinkAllowed;
    openDialog(picker);
    run(() => loadPicker(), "", { quiet: true });
  }
  async function selectClient(client, control) {
    const selection = chooseTarget;
    if (!selection || (selection.verify && !await selection.verify(client)) || chooseTarget !== selection) return;
    await run(async () => {
      await selection.apply(client);
      if (picker.open) picker.close();
    }, selection.success || "", { control });
  }
  async function loadPicker(after = null) {
    const selection = chooseTarget;
    if (!selection) return;
    const applied = after ? pickerPage.filters : { q: pickerForm.elements.q.value };
    pickerPage = await list(applied, after, pickerResults, pickerStatus, selectClient, selection.excludedId);
    pickerMore.hidden = !pickerPage.after;
  }
  function showHistory(holder, rows, refreshFinance) {
    const tbody = holder.querySelector("tbody");
    for (const item of rows) {
      const tr = element("tr");
      tr.append(element("td", summary(item)), element("td", item.client_name || "Sin nombre registrado"),
        element("td", (item.service_name_snapshot || "Sin servicio registrado") + " · " +
          (item.modality?.name_snapshot || "Sin especificar")),
        element("td", item.service_duration_snapshot == null ? "Sin dato" : item.service_duration_snapshot + " min"),
        element("td", historyPrice(item)));
      const state = element("td");
      state.append(stateBadge(item.status, "history-state"));
      const actions = element("td");
      const details = financeButton("Ver pagos", "booking", item.id, item.status, refreshFinance);
      details.setAttribute("aria-label", "Ver pagos: " + summary(item));
      actions.append(details);
      tr.append(state, actions);
      tbody.append(tr);
    }
  }
  function financeSection(data) {
    const section = element("section");
    section.className = "client-finance-summary";
    section.setAttribute("aria-label", "Pagos y saldos de la ficha");
    section.append(element("h3", "Pagos y saldos"));
    const grid = element("dl");
    grid.className = "panel-metrics";
    const show = amount => Number.isSafeInteger(amount) ? cents.format(amount / 100) : "Sin registro";
    const net = data.paid_minor == null || data.refunded_minor == null ? null : data.paid_minor - data.refunded_minor;
    for (const [label, minor] of [
      ["Cobros de turnos", data.paid_minor], ["Devoluciones", data.refunded_minor],
      ["Cobros netos", net], ["Crédito aplicado por vouchers", data.voucher_minor],
      ["Saldo pendiente registrado", data.pending_minor], ["Importes a revisar", data.review_minor],
      ["Otros ingresos asociados", data.other_income_minor]
    ]) {
      const cell = element("div");
      cell.className = "week-metric";
      cell.append(element("dt", label), element("dd", show(minor)));
      grid.append(cell);
    }
    section.append(grid, element("p", `Importe acordado en ${data.accounted} de ${data.bookings} turnos vinculados conservados.` +
      (data.review_count ? ` ${data.review_count} turnos cerrados con importe a revisar; no se cuentan como saldo pendiente.` : "")));
    return section;
  }
  function frequencySection(id, initial) {
    const section = element("details");
    section.className = "client-followups";
    section.append(element("summary", "Frecuencia de visitas"));
    const form = element("form");
    form.className = "catalog-editor";
    for (const [key, label] of [["from", "Desde"], ["to", "Hasta"]]) {
      const field = element("label", label);
      const input = element("input");
      input.type = "date";
      input.name = key;
      input.required = true;
      field.append(input);
      form.append(field);
    }
    const actions = element("div");
    actions.className = "client-profile-actions wide";
    const apply = element("button", "Aplicar período");
    apply.type = "submit";
    const reset = button("Todo el historial", () => {
      form.reset();
      render(initial);
    });
    actions.append(apply, reset);
    form.append(actions);
    const result = element("p");
    result.setAttribute("role", "status");
    function render(current) {
      const interval = value => value == null ? "Sin intervalo" : number.format(value) + " días";
      const range = current.from ? current.from.split("-").reverse().join("/") + " al " + current.to.split("-").reverse().join("/") : "Historial conservado";
      result.textContent = `${range} · Sesiones completadas: ${current.completed} · Promedio: ${interval(current.mean)} · Mediana: ${interval(current.median)}`;
    }
    form.addEventListener("submit", event => {
      event.preventDefault();
      const { from, to } = Object.fromEntries(new FormData(form));
      if (from > to) {
        result.textContent = "La fecha Desde no puede ser posterior a Hasta.";
        return;
      }
      const query = new URLSearchParams({ id, frequency: "1", from, to });
      void run(async () => {
        const { frequency } = await request("/clients?" + query);
        if (section.isConnected) render(frequency);
      }, "", { control: apply, quiet: true });
    });
    render(initial);
    section.append(form, result);
    return section;
  }
  /** Muestra Packs del cliente sin consultar el backend hasta que se abre la sección. */
  function packSection(client) {
    const section = element("details");
    section.dataset.clientPacks = "";
    section.className = "statistics-section";
    const list = element("ul");
    const detail = element("div");
    const create = element("form");
    create.dataset.packCreate = "";
    create.className = "catalog-editor";
    create.hidden = true;
    const status = element("p");
    status.setAttribute("role", "status");
    let initialized = false, cursor, selectedId;
    const names = new Map();
    const errors = { pack_slot_occupied: "Ese cupo ya está ocupado. Actualizá el saldo.",
      unavailable: "El horario ya no está disponible. Elegí otro.", request_conflict: "El envío anterior cambió. Revisá los datos.",
      service_unavailable: "El servicio no se puede programar en esta vista previa.", client_conflict: "La ficha ya no está activa." };

    /** Conserva el identificador si se reintenta el mismo formulario. */
    function operation() {
      let previous, id;
      return async data => {
        const key = JSON.stringify(data);
        if (key !== previous) { previous = key; id = newOperationId(); }
        try { return await request("/packs", { ...data, request_id: id }); }
        catch (error) {
          status.textContent = errors[error.message] || "No se pudo completar la acción. Podés reintentar.";
          throw error;
        }
      };
    }

    /** Agrega una etiqueta asociada a un control del formulario. */
    function field(form, title, tag, attributes) {
      const label = element("label", title);
      const input = element(tag);
      for (const [key, value] of Object.entries(attributes)) input.setAttribute(key, value);
      label.append(input);
      form.append(label);
      return input;
    }

    /** Lee y dibuja los cupos de un pack, sin duplicar el horario de Agenda. */
    async function showPack(id) {
      const { pack } = await request("/packs?id=" + encodeURIComponent(id));
      selectedId = id;
      const balance = pack.balance;
      const summary = element("p", `${balance.free} libres · ${balance.scheduled} programados · ${balance.consumed} consumidos`);
      summary.dataset.packBalance = "";
      summary.setAttribute("role", "status");
      const states = { free: "Libre", scheduled: "Programado", completed: "Completado", absent: "Ausencia", cancelled_consumed: "Cancelado sin devolución" };
      const slots = element("ul");
      for (const slot of pack.slots) {
        const when = slot.day && slot.time ? ` · ${slot.day} ${slot.time}` : slot.status !== "free" ? " · Sin fecha en el historial" : "";
        slots.append(element("li", `Cupo ${slot.number} · ${states[slot.status] || slot.status}${when}`));
      }
      const reference = element("p", "Ref. " + pack.id);
      reference.dataset.packReference = "";
      detail.replaceChildren(element("h4", names.get(pack.service_id) || pack.service_id), reference,
        element("p", "Importe acordado del pack: " + cents.format(pack.total_cents / 100)), summary, slots);
      if (client.archived_at !== null || !balance.free) return;
      const schedule = element("form");
      schedule.className = "catalog-editor";
      schedule.dataset.packSchedule = "";
      const number = field(schedule, "Cupo libre", "select", { name: "number", required: "" });
      for (const slot of pack.slots.filter(item => item.status === "free")) number.add(new Option(`Cupo ${slot.number}`, slot.number));
      const day = field(schedule, "Fecha de la sesión", "input", { name: "day", type: "date", required: "" });
      const time = field(schedule, "Hora de la sesión", "input", { name: "time", type: "time", step: "300", required: "" });
      const submit = element("button", "Agendar sesión");
      submit.type = "submit";
      schedule.append(submit);
      const send = operation();
      schedule.addEventListener("submit", event => {
        event.preventDefault();
        return run(async () => {
          status.textContent = "";
          await send({ action: "schedule", pack_id: id, number: Number(number.value), day: day.value, time: time.value });
          await refreshAgenda();
          await loadList();
          await showPack(id);
        }, "Sesión de pack agendada.", { control: submit });
      });
      detail.append(schedule);
    }

    /** Carga el listado acotado del cliente y conserva su cursor. */
    async function loadList(after = null) {
      const { packs, next } = await request("/packs?client_id=" + encodeURIComponent(client.id) + (after ? "&after=" + encodeURIComponent(after) : ""));
      if (!after) list.replaceChildren();
      for (const pack of packs) {
        const item = element("li");
        item.append(button(`Ver pack · ${names.get(pack.service_id) || pack.service_id} · ${pack.quantity} cupos · Ref. ${pack.id}`, control =>
          run(() => showPack(pack.id), "", { control, quiet: true }), "action-quiet"));
        list.append(item);
      }
      if (!list.children.length) list.append(element("li", "No hay packs asignados."));
      cursor = next;
      morePacks.hidden = !cursor;
    }

    const morePacks = button("Ver más packs", control => run(() => loadList(cursor), "", { control, quiet: true }));
    morePacks.hidden = true;
    const refresh = button("Actualizar packs", control => run(async () => {
      await loadList();
      if (selectedId) await showPack(selectedId);
    }, "Packs actualizados.", { control }));
    refresh.hidden = true;
    section.append(element("summary", "Packs"), status, create, list, morePacks, refresh, detail);
    section.addEventListener("toggle", () => {
      if (!section.open || initialized) return;
      run(async () => {
        const { services } = await request("/catalog");
        for (const item of services) names.set(item.id, item.name);
        await loadList();
        if (client.archived_at === null) {
          const packServices = services.filter(item => item.service_type === "pack" && item.active && !item.archived &&
            item.booking_mode === "appointment" && Number.isInteger(item.duration_minutes));
          if (packServices.length) {
            const service = field(create, "Servicio del pack", "select", { name: "service", required: "" });
            for (const item of packServices) service.add(new Option(item.name, item.id));
            const quantity = field(create, "Cantidad de cupos", "input", { name: "quantity", type: "number", min: "2", max: "8", step: "1", required: "" });
            const total = field(create, "Importe total acordado en pesos", "input", { name: "total", type: "number", min: "0", max: "9999999.99", step: "0.01", required: "" });
            const submit = element("button", "Asignar pack");
            submit.type = "submit";
            create.append(submit);
            let send = operation();
            create.addEventListener("submit", event => {
              event.preventDefault();
              run(async () => {
                status.textContent = "";
                const result = await send({ action: "create", client_id: client.id, service_id: service.value,
                  quantity: quantity.valueAsNumber, total_cents: Math.round(total.valueAsNumber * 100) });
                await loadList();
                await showPack(result.id);
                send = operation();
                create.reset();
              }, "Pack asignado.", { control: submit });
            });
            create.hidden = false;
          } else status.textContent = "No hay servicios de pack programables.";
        }
        initialized = true;
        refresh.hidden = false;
      }, "", { quiet: true });
    });
    return section;
  }

  async function openProfile(id) {
    const path = "/clients?" + new URLSearchParams({ id, profile: "1" });
    const data = await request(path);
    const { client, counts } = data;
    const heading = element("h2", name(client));
    heading.tabIndex = -1;
    profile.replaceChildren(heading);
    let financial = data.finance ? financeSection(data.finance) : null;
    async function refreshFinance() {
      if (view.hidden || !financial?.isConnected) return;
      const current = financial;
      const result = await request(path);
      if (!current.isConnected || view.hidden || !result.finance) return;
      const next = financeSection(result.finance);
      current.replaceWith(next);
      financial = next;
    }
    const contacts = element("p", [client.phone, client.email].filter(Boolean).join(" · ") || "Sin datos de contacto");
    const status = client.merged_into ? "Fusionada" : client.archived_at !== null ? "Archivada" : "Activa";
    profile.append(element("p", `${status} · Alta: ${date.format(client.created_at)} · ${client.communication_consent_at == null ? "Sin consentimiento de comunicación" : "Con consentimiento de comunicación"}`), contacts);
    const actions = element("div");
    actions.className = "client-profile-actions";
    if (client.merged_into) actions.append(button("Ver ficha de destino", () => run(() => openProfile(client.merged_into), "", { quiet: true })));
    else {
      if (client.archived_at === null) {
        actions.append(button("Editar ficha", () => edit(client)));
        actions.append(button("Archivar ficha", async control => {
          if (!await confirmAction("Archivar ficha", name(client) + " ya no podrá seleccionarse para nuevos turnos. Se conserva su historial.", "Archivar ficha")) return;
          await run(async () => {
            await request("/clients", { action: "archive", id, revision: client.revision });
            await load();
            await openProfile(id);
          }, "Ficha archivada.", { control });
        }, "action-danger"));
      }
      actions.append(button("Fusionar ficha", () => pick({
        title: "Elegir ficha de destino", excludedId: id, success: "Fichas fusionadas.",
        verify: target => confirmAction("Confirmar fusión",
          `La ficha ${name(client)} se archivará y sus turnos quedarán vinculados a ${name(target)}. No se copia el consentimiento. No se puede deshacer desde el panel.`, "Fusionar fichas"),
        async apply(target) {
          await request("/clients", { action: "merge", id, revision: client.revision, target_id: target.id, target_revision: target.revision });
          await load();
          await openProfile(target.id);
        }
      })));
    }
    actions.append(attributionButton("Origen del cliente", "client", id));
    if (!client.archived_at) actions.append(financeButton("Registrar otro ingreso", "income", id, undefined, refreshFinance));
    actions.append(voucherButton("Vouchers de la ficha", "client", id));
    if (!client.archived_at) actions.append(voucherButton("Emitir voucher para esta ficha", "issueFor", client));
    profile.append(actions);
    if (packsEnabled && !client.merged_into) profile.append(packSection(client));
    profile.append(followups.section(client));
    if (data.possible_duplicates.length) {
      const suggestions = element("ul");
      for (const candidate of data.possible_duplicates) {
        const item = element("li");
        const reasons = [["same_name", "nombre"], ["same_phone", "teléfono"], ["same_email", "correo"]]
          .filter(([key]) => candidate[key]).map(([, label]) => label);
        item.append(button(`${name(candidate)} · ${reasons.join(", ")}`, control =>
          run(() => openProfile(candidate.id), "", { control, quiet: true }), "action-quiet"));
        suggestions.append(item);
      }
      profile.append(element("h3", "Posibles duplicados"), suggestions);
    }
    const metrics = element("dl");
    metrics.className = "panel-metrics";
    for (const [label, value] of [
      ["Reservas registradas", counts.total], ["Completadas", counts.completed], ["Canceladas", counts.cancelled], ["Ausencias", counts.no_show],
      ["Primera sesión", summary(data.first_session)], ["Última sesión", summary(data.last_session)], ["Próximo turno", summary(data.next_appointment)],
      ["Valor histórico (no cobrado)", counts.known_price_count ? money.format(counts.known_historical_value) : "Sin dato"]
    ]) {
      const metric = element("div");
      metric.className = "week-metric";
      metric.append(element("dt", label), element("dd", String(value)));
      metrics.append(metric);
    }
    profile.append(metrics, element("p", `Precio histórico disponible en ${counts.known_price_count} de ${counts.completed} sesiones completadas.`));
    if (financial) profile.append(financial);
    profile.append(frequencySection(id, data.frequency));
    if (data.services.length) {
      const services = element("ul");
      services.append(...data.services.map(service =>
        element("li", `${service.service_name_snapshot || "Servicio sin nombre guardado"} · ${service.total}`)));
      profile.append(element("h3", "Servicios utilizados"), services);
    }
    profile.append(element("h3", "Historial individual"));
    if (!data.history.length) profile.append(element("p", "No hay turnos vinculados."));
    else {
      const scroll = element("div");
      scroll.className = "history-scroll";
      scroll.tabIndex = 0;
      scroll.setAttribute("role", "region");
      scroll.setAttribute("aria-label", "Historial individual de turnos");
      const table = element("table");
      table.className = "history-table";
      const head = element("thead");
      const tr = element("tr");
      for (const title of ["Fecha y hora", "Nombre registrado", "Servicio", "Duración", "Precio histórico", "Estado", "Finanzas"]) {
        const th = element("th", title);
        th.scope = "col";
        tr.append(th);
      }
      head.append(tr);
      table.append(head, element("tbody"));
      scroll.append(table);
      showHistory(table, data.history, refreshFinance);
      profile.append(scroll);
      let page = data.next;
      const next = button("Ver más turnos", control => run(async () => {
        const result = await request(path + "&after=" + encodeURIComponent(page));
        showHistory(table, result.history, refreshFinance);
        page = result.next;
        next.hidden = !page;
        if (!page) scroll.focus();
      }, "", { control, quiet: true }));
      next.hidden = !page;
      profile.append(next);
    }
    profile.hidden = false;
    if (!picker.open && !editor.open) heading.focus();
  }
  filters.addEventListener("submit", event => {
    event.preventDefault();
    run(() => load());
  });
  more.addEventListener("click", () => { if (directoryPage?.after) run(() => load(directoryPage.after)); });
  pickerForm.addEventListener("submit", event => { event.preventDefault(); run(() => loadPicker(), "", { quiet: true }); });
  pickerMore.addEventListener("click", () => { if (pickerPage?.after) run(() => loadPicker(pickerPage.after), "", { quiet: true }); });
  unlink.addEventListener("click", () => selectClient(null, unlink));
  picker.addEventListener("close", clearPicker);
  editor.addEventListener("close", () => { form.reset(); editTarget = null; });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const target = editTarget;
    const { first_name, last_name, phone, email } = Object.fromEntries(new FormData(form));
    run(async () => {
      const { client } = await request("/clients", { action: target ? "update" : "create",
        ...(target ? { id: target.id, revision: target.revision } : {}), first_name, last_name, phone, email,
        communication_consent: form.elements.communication_consent.checked });
      editor.close();
      await load();
      await openProfile(client.id);
    }, "Ficha guardada.");
  });
  return { load, pick, edit, openProfile, clear() {
    followups.clear();
    filters.reset();
    directory.replaceChildren();
    directoryStatus.textContent = "";
    profile.replaceChildren();
    profile.hidden = more.hidden = true;
    directoryPage = null;
    clearPicker();
    form.reset();
    editTarget = null;
  } };
}
