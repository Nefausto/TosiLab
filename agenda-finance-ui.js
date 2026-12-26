import { financeReportView, money, parseMinor } from "./agenda-finance-report-ui.js?v=4";

const path = "/finance";
const names = {
  charge: "Registrar importe acordado", payment: "Registrar pago completo", partial_payment: "Registrar pago parcial",
  deposit: "Registrar seña", balance_payment: "Registrar pago de saldo", discount: "Registrar descuento",
  refund: "Registrar reembolso", other_income: "Registrar otro ingreso", expense: "Registrar gasto",
  expense_payment: "Registrar pago del gasto", expense_refund: "Registrar reintegro del gasto", expense_void: "Anular importe impago",
  cash: "Efectivo", transfer: "Transferencia", mercado_pago: "Mercado Pago", other: "Otro",
  rental: "Alquiler", session_commission: "Comisión por sesión", referral_commission: "Comisión por derivación",
  advertising: "Publicidad / Marketing", supplies: "Insumos", oils_creams: "Aceites y cremas", laundry: "Lavado de toallas",
  cleaning: "Limpieza", equipment: "Equipamiento", maintenance: "Mantenimiento", transport: "Transporte",
  digital_services: "Dominio y servicios digitales", training: "Capacitación", fixed: "Fijo", variable: "Variable",
  extraordinary: "Extraordinario", recurring: "Recurrente", monthly_rental: "Alquiler mensual", per_session: "Alquiler por sesión",
  fixed_commission: "Comisión fija", percentage_commission: "Comisión porcentual", referral_fixed: "Derivación fija",
  referral_percentage: "Derivación porcentual", custom_fixed: "Acuerdo puntual fijo"
};
const incoming = new Set(["payment", "partial_payment", "deposit", "balance_payment", "other_income"]);
const withMethod = new Set([...incoming, "refund", "expense_payment", "expense_refund"]);
const movementNames = {
  charge: "Importe acordado", payment: "Pago completo", partial_payment: "Pago parcial", deposit: "Seña",
  balance_payment: "Pago de saldo", discount: "Descuento", refund: "Reembolso", other_income: "Otro ingreso",
  expense: "Gasto", expense_payment: "Pago de gasto", expense_refund: "Reintegro de gasto", expense_void: "Anulación de saldo impago",
  voucher_sale: "Cobro de voucher", voucher_refund: "Reembolso de voucher", voucher_redeem: "Crédito por voucher",
  voucher_reverse: "Reversión de crédito", voucher_adjustment: "Ajuste por voucher de servicio",
  voucher_adjustment_reverse: "Reversión de ajuste de voucher"
};
const canCharge = new Set(["pending", "confirmed", "completed"]);
const formatDay = day => day.split("-").reverse().join("/");
const changeFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
const decimal = minor => (BigInt(minor) / 100n).toString() + "," + (BigInt(minor) % 100n).toString().padStart(2, "0");

export function mountFinance({ request, run, element, openDialog, confirmAction, showStatus, newOperationId }) {
  const view = document.querySelector("#finanzas");
  const filters = view.querySelector("[data-finance-period]");
  const metrics = view.querySelector("[data-finance-metrics]");
  const list = view.querySelector("[data-finance-movements]");
  const agreementList = view.querySelector("[data-finance-agreements]");
  const report = view.querySelector("[data-finance-report]");
  const dialog = document.querySelector("#finance-editor");
  const title = dialog.querySelector("h2");
  const content = dialog.querySelector("[data-finance-content]");
  let config, agreementConfig;

  const label = key => names[key] ?? key;
  function button(text, handler, className = "") {
    const control = element("button", text);
    control.type = "button";
    control.className = className;
    control.addEventListener("click", () => handler(control));
    return control;
  }
  function field(caption, input) {
    const wrapper = element("label", caption);
    wrapper.className = "wide";
    wrapper.append(input);
    return wrapper;
  }
  function input(name, type, value = "") {
    const control = element("input");
    control.name = name;
    control.type = type;
    control.value = value;
    control.autocomplete = "off";
    return control;
  }
  function select(name, entries, first = "Elegí una opción") {
    const control = element("select");
    control.name = name;
    control.append(new Option(first, ""), ...entries.map(entry => Array.isArray(entry) ? new Option(entry[1], entry[0]) : new Option(label(entry), entry)));
    return control;
  }
  async function loadConfig() {
    config = await request(path + "?options=1");
  }
  function dateField() {
    const control = input("day", "date", config.today);
    control.max = config.today;
    control.required = true;
    return field("Fecha", control);
  }
  function amountField(inputName, caption, minor) {
    const control = input(inputName, "text", minor == null ? "" : decimal(minor));
    control.inputMode = "decimal";
    control.placeholder = "0,00";
    control.maxLength = 12;
    control.required = true;
    return field(caption, control);
  }
  function display(titleText, ...items) {
    title.textContent = titleText;
    content.replaceChildren(...items);
    if (dialog.open) title.focus();
  }
  function formFor(caption, fields, back, payload, onSaved) {
    const form = element("form");
    form.className = "catalog-editor";
    const controls = element("div");
    controls.className = "dialog-actions wide";
    const cancel = button(back ? "Volver" : "Cancelar", () => {
      if (dialog.querySelector("[data-pending]")) return;
      if (back) run(back, "", { quiet: true });
      else dialog.close();
    });
    const save = element("button", caption);
    save.type = "submit";
    save.className = "primary";
    controls.append(cancel, save);
    form.append(...fields, controls);
    let signature, retryId;
    form.addEventListener("submit", event => {
      event.preventDefault();
      const data = payload(Object.fromEntries(new FormData(form)), form);
      if (!data) return;
      const next = JSON.stringify(data);
      if (retryId && signature !== next) {
        showStatus("Hubo un intento previo. Revisá el estado antes de cambiar los datos de esta operación.", "error");
        return;
      }
      run(async () => {
        if (!retryId) { retryId = newOperationId(); signature = next; }
        let result;
        try {
          result = await request(path, { id: retryId, ...data });
        } catch (error) {
          if (error.status >= 400 && error.status < 500) retryId = undefined;
          throw error;
        }
        await onSaved(result);
      }, "Operación registrada.", { control: save });
    });
    return form;
  }
  function setAmount(form, fieldName, text, max = 99999999900) {
    const result = parseMinor(text);
    if (result == null || result <= 0 || result > max) {
      showStatus(fieldName === "rate" ? "Ingresá un porcentaje válido hasta 100,00." : "Ingresá un importe válido con hasta dos decimales.", "error");
      form.elements[fieldName].focus();
      return null;
    }
    return result;
  }
  async function start(loader) {
    if (dialog.open) return;
    if (await run(async () => { await loadConfig(); await loader(); }, "", { quiet: true })) openDialog(dialog);
  }
  async function movementEditor(kind, { booking, bookingStatus, client, parent, preferred, back } = {}) {
    const fields = [dateField(), amountField("amount", "Importe (ARS)", preferred)];
    const method = withMethod.has(kind);
    if (method) {
      const picker = select("method", config.methods);
      picker.required = true;
      fields.push(field("Medio de pago", picker));
    }
    if (kind === "expense") {
      const category = select("category", config.categories);
      const expenseClass = select("expense_class", config.expense_classes);
      category.required = expenseClass.required = true;
      const { campaigns } = await request("/attribution");
      const campaign = select("campaign_id", campaigns.map(item => [item.id, item.name]), "Sin campaña");
      const campaignField = field("Campaña", campaign);
      const sync = () => { campaignField.hidden = campaign.disabled = category.value !== "advertising"; };
      category.addEventListener("change", sync);
      sync();
      fields.push(field("Categoría", category), field("Tipo de gasto", expenseClass), campaignField);
    }
    const ref = input("reference", "text");
    ref.maxLength = 40;
    ref.pattern = "[a-zA-Z][a-zA-Z0-9_\\-]{0,39}";
    fields.push(field("Código de referencia (opcional)", ref));
    const form = formFor("Guardar movimiento", fields, back, (values, form) => {
      const amount = setAmount(form, "amount", values.amount);
      if (amount === null) return null;
      return { action: "record", kind, day: values.day, amount_minor: amount,
        ...(booking ? { booking_id: booking } : {}), ...(method ? { method: values.method } : {}),
        ...(parent ? { parent_id: parent } : {}), ...(client ? { client_id: client } : {}),
        ...(kind === "expense" ? { category: values.category, expense_class: values.expense_class,
          ...(values.campaign_id ? { campaign_id: values.campaign_id } : {}) } : {}),
        ...(values.reference ? { reference: values.reference } : {}) };
    }, async () => {
      if (back) await back();
      else if (booking) await showBooking(booking, bookingStatus);
      else dialog.close();
      if (!view.hidden) await load();
    });
    display(label(kind), form);
  }
  function correctionEditor(move, back) {
    const fields = [dateField(), amountField("amount", "Importe (ARS)", move.amount_minor)];
    fields[0].querySelector("input").value = move.day;
    const method = withMethod.has(move.kind);
    if (method) {
      const picker = select("method", config.methods);
      picker.required = true;
      picker.value = move.method;
      fields.push(field("Medio de pago", picker));
    }
    const ref = input("reference", "text", move.reference ?? "");
    ref.maxLength = 40;
    ref.pattern = "[a-zA-Z][a-zA-Z0-9_\\-]{0,39}";
    fields.push(field("Código de referencia (opcional)", ref));
    const form = formFor("Guardar corrección", fields, back, (values, form) => {
      const amount = setAmount(form, "amount", values.amount);
      if (amount === null) return null;
      return { action: "movement_edit", movement_id: move.id, revision: move.revision, day: values.day, amount_minor: amount,
        ...(method ? { method: values.method } : {}), ...(values.reference ? { reference: values.reference } : {}) };
    }, () => refresh(back));
    display("Editar: " + (movementNames[move.kind] ?? label(move.kind)), form);
  }
  async function refresh(back) {
    if (back) await back();
    else if (dialog.open) dialog.close();
    if (!view.hidden) await load();
  }
  /** Los movimientos de vouchers se corrigen desde Vouchers, porque cambian su saldo. */
  function corrections(move, back, afterDelete = back) {
    if (move.voucher_id) return [];
    const caption = movementNames[move.kind] ?? label(move.kind);
    let operation;
    return [
      button("Editar", back ? inside(() => correctionEditor(move, back)) : () => start(() => correctionEditor(move))),
      button("Borrar", async control => {
        if (!await confirmAction("Borrar movimiento", `${caption} · ${formatDay(move.day)} · ${money(move.amount_minor)}. Deja de contar en caja y saldos. Queda registrado en Correcciones.`, "Borrar")) return;
        operation ??= newOperationId();
        await run(async () => {
          await request(path, { action: "movement_delete", id: operation, movement_id: move.id, revision: move.revision });
          await refresh(afterDelete);
        }, "Movimiento borrado.", { control });
      }, "action-danger")
    ];
  }
  async function showChanges() {
    const { changes } = await request(path + "?changes=1");
    const describe = move => [formatDay(move.day), money(move.amount_minor), move.method && label(move.method), move.reference].filter(Boolean).join(" · ");
    const rows = element("ul");
    rows.append(...changes.map(item => element("li", `${changeFormat.format(new Date(item.changed_at))} · ${movementNames[item.previous.kind] ?? item.previous.kind}: ${describe(item.previous)} → ${item.next ? describe(item.next) : "Borrado"}`)));
    display("Correcciones de movimientos", changes.length ? rows : element("p", "No hay movimientos corregidos."));
  }
  function movementTable(rows, actions = () => []) {
    if (!rows.length) return element("p", "No hay movimientos para mostrar.");
    const scroll = element("div");
    scroll.className = "history-scroll finance-movements";
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Movimientos registrados");
    const table = element("table");
    table.className = "history-table";
    const header = table.createTHead().insertRow();
    for (const name of ["Fecha", "Movimiento", "Importe", "Estado o medio", "Acciones"]) {
      const th = element("th", name);
      th.scope = "col";
      header.append(th);
    }
    const body = table.createTBody();
    let offset = 0;
    const render = () => {
      body.replaceChildren();
      for (const move of rows.slice(offset, offset + 40)) {
        const tr = body.insertRow();
        const details = [movementNames[move.kind] ?? label(move.kind), move.category && label(move.category), move.reference].filter(Boolean).join(" · ");
        const state = move.kind === "expense" ? "Registrado" : move.method ? label(move.method) : "Sin efecto de caja";
        tr.append(element("td", formatDay(move.day)), element("td", details), element("td", money(move.amount_minor)), element("td", state));
        tr.insertCell().append(...actions(move));
      }
    };
    scroll.append(table);
    const container = element("div");
    const hint = element("p", "Deslizá la tabla para ver todas las columnas.");
    hint.className = "history-scroll-hint";
    container.append(hint);
    container.append(scroll);
    if (rows.length > 40) {
      const pager = element("div");
      pager.className = "client-profile-actions finance-view-content";
      const progress = element("span");
      progress.setAttribute("role", "status");
      const page = delta => {
        offset += delta;
        update();
        render();
        if (document.activeElement.disabled) scroll.focus();
      };
      const previous = button("Anterior", () => page(-40));
      const next = button("Siguiente", () => page(40));
      function update() {
        previous.disabled = offset === 0;
        next.disabled = offset + 40 >= rows.length;
        progress.textContent = `${offset + 1}–${Math.min(offset + 40, rows.length)} de ${rows.length}`;
      }
      pager.append(previous, progress, next);
      container.append(pager);
      update();
    }
    render();
    return container;
  }
  function inside(task) {
    return () => run(task, "", { quiet: true });
  }
  async function showBooking(id, status) {
    const result = await request(path + "?booking=" + encodeURIComponent(id));
    const account = result.account;
    const back = () => showBooking(id, status);
    const actions = element("div");
    actions.className = "client-profile-actions";
    const historical = result.historical_minor;
    const remaining = account?.remaining_minor ?? historical;
    const summary = element("p", `Precio histórico: ${money(historical)} · Importe acordado: ${money(account?.amount_minor)} · Crédito por voucher: ${money(account?.voucher_minor)} · Saldo registrado: ${money(account?.remaining_minor)}`);
    const register = (kind, preferred) => button(label(kind), inside(() => movementEditor(kind, { booking: id, bookingStatus: status, preferred, back })));
    if (!account && canCharge.has(status)) actions.append(register("charge", historical));
    if (remaining > 0 && canCharge.has(status)) {
      actions.append(register(account ? "balance_payment" : "payment", remaining));
      if (remaining > 1) actions.append(register("partial_payment"), register("deposit"));
      actions.append(register("discount"));
    }
    if (status === "completed") actions.append(button("Aplicar acuerdo", inside(() => applyEditor(null, id, back))));
    actions.append(register("expense"));
    const movements = movementTable(result.movements, row => [...(incoming.has(row.kind) ? [
      button("Reembolsar", inside(() => movementEditor("refund", { parent: row.id, back })))
    ] : []), ...corrections(row, back)]);
    display("Finanzas del turno", summary, actions, element("h3", "Movimientos del turno"), movements);
  }
  async function showExpense(id) {
    const result = await request(path + "?expense=" + encodeURIComponent(id));
    const back = () => showExpense(id);
    const actions = element("div");
    actions.className = "client-profile-actions";
    if (result.remaining_minor > 0) for (const kind of ["expense_payment", "expense_void"]) actions.append(
      button(label(kind), inside(() => movementEditor(kind, { parent: id, preferred: result.remaining_minor, back }))));
    actions.append(...corrections(result.expense, back, () => dialog.close()));
    const facts = [label(result.expense.category), "Registrado: " + money(result.expense.amount_minor),
      "Saldo por pagar: " + money(result.remaining_minor)];
    if (result.agreement) facts.push(result.agreement.name + " · revisión " + result.agreement.revision);
    display("Detalle del gasto", element("p", facts.join(" · ")), actions, movementTable(result.movements, row => [...(row.kind === "expense_payment"
      ? [button("Registrar reintegro", inside(() => movementEditor("expense_refund", { parent: row.id, back })))] : []), ...corrections(row, back)]));
  }
  async function applyEditor(chosen, booking, back) {
    const { agreements } = await request(path + "?agreements=1");
    const options = agreements.filter(item => !item.archived_at && (booking ? item.kind !== "monthly_rental" : ["monthly_rental", "custom_fixed"].includes(item.kind)));
    if (!options.length) { display("Aplicar acuerdo", element("p", "No hay acuerdos vigentes para este registro.")); return; }
    const choice = select("agreement", options.map(item => [item.id, item.name]), "Elegí un acuerdo");
    choice.required = true;
    if (chosen) choice.value = chosen.id;
    const details = element("p");
    function showTerms() {
      const selected = options.find(item => item.id === choice.value);
      details.textContent = selected ? label(selected.kind) + " · " + (selected.rate_bps == null ? money(selected.amount_minor) : decimal(selected.rate_bps) + " %") : "";
    }
    choice.addEventListener("change", showTerms);
    showTerms();
    const form = formFor("Registrar obligación", [field("Acuerdo", choice), dateField(), details], back, values => {
      const selected = options.find(item => item.id === values.agreement);
      return selected ? { action: "agreement_apply", agreement_id: selected.id, revision: selected.revision, day: values.day,
        ...(booking ? { booking_id: booking } : {}) } : null;
    }, async () => {
      if (back) await back();
      else dialog.close();
      if (!view.hidden) await load();
    });
    display("Aplicar acuerdo como gasto impago", form);
  }
  function agreementEditor(existing = null) {
    const name = input("name", "text", existing?.name);
    name.maxLength = 80;
    name.required = true;
    const kind = select("kind", agreementConfig.kinds);
    kind.value = existing?.kind ?? "";
    kind.required = true;
    const fixed = amountField("amount", "Importe fijo (ARS)", existing?.amount_minor);
    const rate = amountField("rate", "Porcentaje", existing?.rate_bps);
    function toggle() {
      const pct = kind.value.endsWith("_percentage") || kind.value === "percentage_commission";
      fixed.hidden = fixed.firstElementChild.disabled = pct;
      rate.hidden = rate.firstElementChild.disabled = !pct;
    }
    kind.addEventListener("change", toggle);
    toggle();
    const form = formFor("Guardar acuerdo", [field("Nombre", name), field("Tipo de acuerdo", kind), fixed, rate], null, (values, form) => {
      const percent = values.rate !== undefined;
      const minor = setAmount(form, percent ? "rate" : "amount", percent ? values.rate : values.amount, percent ? 10000 : undefined);
      if (minor === null) return null;
      return { action: existing ? "agreement_update" : "agreement_create", ...(existing ? { id: existing.id, revision: existing.revision } : {}),
        name: values.name, kind: values.kind, ...(percent ? { rate_bps: minor } : { amount_minor: minor }) };
    }, async () => {
      dialog.close();
      await load();
    });
    display(existing ? "Editar acuerdo" : "Nuevo acuerdo", form);
  }
  async function showAgreement(id) {
    const { agreement, versions } = await request(path + "?agreements=" + encodeURIComponent(id));
    const revisions = element("ul");
    revisions.append(...versions.map(item => element("li", `Rev. ${item.revision} · ${item.name} · ${label(item.kind)} · ${item.rate_bps == null ? money(item.amount_minor) : decimal(item.rate_bps) + " %"}`)));
    display(agreement.name, element("h3", "Revisiones del acuerdo"), revisions);
  }
  function drawAgreements() {
    const rows = element("ul");
    rows.className = "client-directory";
    for (const item of agreementConfig.agreements) {
      const li = element("li");
      li.append(element("strong", item.name), element("p", `${label(item.kind)} · ${item.rate_bps == null ? money(item.amount_minor) : decimal(item.rate_bps) + " %"} · ${item.archived_at ? "Archivado" : "Vigente"}`));
      const actions = element("div");
      actions.className = "client-profile-actions";
      actions.append(button("Revisiones", () => start(() => showAgreement(item.id))));
      if (!item.archived_at) {
        actions.append(button("Editar acuerdo", () => start(() => agreementEditor(item))),
          button("Archivar acuerdo", async control => {
            if (!await confirmAction("Archivar acuerdo", item.name + " no podrá aplicarse de nuevo. Los gastos existentes no cambian.", "Archivar acuerdo")) return;
            await run(async () => { await request(path, { action: "agreement_archive", id: item.id, revision: item.revision }); await load(); },
              "Acuerdo archivado.", { control });
          }, "action-danger"));
        if (["monthly_rental", "custom_fixed"].includes(item.kind)) actions.append(button("Aplicar acuerdo", () => start(() => applyEditor(item))));
      }
      li.append(actions);
      rows.append(li);
    }
    agreementList.replaceChildren(agreementConfig.agreements.length ? rows : element("p", "No hay acuerdos registrados."));
  }
  async function load() {
    const criteria = new FormData(filters);
    const query = new URLSearchParams([...criteria].filter(([, value]) => value));
    const [data, agreements] = await Promise.all([request(path + "?" + query), request(path + "?agreements=1")]);
    agreementConfig = agreements;
    filters.elements.from.value = data.from;
    filters.elements.to.value = data.to;
    const totals = data.totals;
    const entries = [["Cobros netos", totals.received_minor - totals.refunded_minor],
      ["Gastos registrados netos", totals.registered_expenses_minor - totals.voided_expenses_minor],
      ["Gastos pagados netos", totals.paid_expenses_minor - totals.expense_refunds_minor], ["Resultado de caja", totals.cash_minor]];
    metrics.replaceChildren(...entries.map(([title, value]) => {
      const item = element("div");
      item.className = "week-metric";
      item.append(element("dt", title), element("dd", money(value)));
      return item;
    }));
    list.replaceChildren(movementTable(data.movements, row => [...(row.kind === "expense"
      ? [button("Ver gasto", () => start(() => showExpense(row.id)))]
      : row.kind === "other_income" ? [button("Reembolsar", () => start(() => movementEditor("refund", { parent: row.id })))] : []), ...corrections(row)]));
    drawAgreements();
    report.replaceChildren(financeReportView(data.report));
  }
  view.querySelector("[data-finance-expense]").addEventListener("click", () => start(() => movementEditor("expense")));
  view.querySelector("[data-finance-income]").addEventListener("click", () => start(() => movementEditor("other_income")));
  view.querySelector("[data-finance-agreement]").addEventListener("click", () => start(() => agreementEditor()));
  view.querySelector("[data-finance-changes]").addEventListener("click", () => start(showChanges));
  filters.addEventListener("submit", event => { event.preventDefault(); run(load); });
  dialog.addEventListener("close", () => content.replaceChildren());
  return { load, booking: (id, status) => start(() => showBooking(id, status)),
    income: id => start(() => movementEditor("other_income", { client: id })), clear() {
      config = agreementConfig = null;
      filters.reset();
      metrics.replaceChildren();
      list.replaceChildren();
      agreementList.replaceChildren();
      report.replaceChildren();
      content.replaceChildren();
    } };
}
