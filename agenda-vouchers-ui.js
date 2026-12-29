import { money, parseMinor, voucherReportView } from "./agenda-finance-report-ui.js?v=3";
import { contact, templates, voucherArt } from "./agenda-voucher-art.mjs?v=2";

const path = "/vouchers";
const states = { issued: "Emitido", partially_used: "Parcialmente utilizado", used: "Utilizado", expired: "Vencido", cancelled: "Cancelado",
  paid: "Pagado", partial: "Pago parcial", pending: "Pendiente de pago", refunded: "Reembolsado" };
const verbs = { issue: "Emisión", payment: "Cobro", refund: "Reembolso", redeem: "Canje", reverse: "Reversión de canje", cancel: "Cancelación" };
const methods = { cash: "Efectivo", transfer: "Transferencia", mercado_pago: "Mercado Pago", other: "Otro" };
const reasons = { administrative_correction: "Corrección administrativa", honor_issued_terms: "Respetar las condiciones de emisión" };
const date = iso => iso?.split("-").reverse().join("/");
const dateChangeTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

export function mountVouchers({ request, run, element, openDialog, showStatus, pickClient, onIssued, newOperationId }) {
  const page = document.querySelector("#vouchers");
  const search = page.querySelector("[data-voucher-search]");
  const list = page.querySelector("[data-voucher-list]");
  const status = page.querySelector("[data-voucher-status]");
  const more = page.querySelector("[data-voucher-more]");
  const indicators = page.querySelector("[data-voucher-report]");
  const dialog = document.querySelector("#voucher-editor");
  const title = dialog.querySelector("h2");
  const content = dialog.querySelector("[data-voucher-content]");
  let settings, listing;
  let logoPromise;

  const button = (label, click, style = "") => {
    const control = element("button", label);
    control.type = "button";
    if (style) control.className = style;
    control.addEventListener("click", () => click(control));
    return control;
  };
  const internal = task => control => run(task, "", { control, quiet: true });
  function input(name, type, value = "") {
    const input = element("input");
    input.name = name;
    input.type = type;
    input.value = value;
    input.autocomplete = "off";
    return input;
  }
  function field(text, control) {
    const label = element("label", text);
    label.className = "wide";
    label.append(control);
    return label;
  }
  function selector(name, options, placeholder) {
    const select = element("select");
    select.name = name;
    if (placeholder) select.append(new Option(placeholder, ""));
    select.append(...options.map(([value, label]) => new Option(label, value)));
    return select;
  }
  function dateField(caption = "Fecha de la operación") {
    const control = input("day", "date", settings.today);
    control.required = true;
    control.max = settings.today;
    return field(caption, control);
  }
  function decimal(minor) {
    return minor == null ? "" : (BigInt(minor) / 100n) + "," + String(BigInt(minor) % 100n).padStart(2, "0");
  }
  function amountField(key, caption, minor, required = true) {
    const control = input(key, "text", decimal(minor));
    control.inputMode = "decimal";
    control.maxLength = 12;
    control.required = required;
    return field(caption, control);
  }
  function parsedAmount(form, field, value) {
    const minor = parseMinor(value);
    if (minor == null || minor <= 0 || minor > 99999999900) {
      showStatus("Ingresá un importe válido con hasta dos decimales.", "error");
      form.elements[field].focus();
      return null;
    }
    return minor;
  }
  function display(heading, ...nodes) {
    title.textContent = heading;
    content.replaceChildren(...nodes);
    if (dialog.open) (content.querySelector("form input:not([type=hidden]), form select") || title).focus();
  }
  async function launch(loader) {
    if (dialog.open) return false;
    if (await run(async () => {
      settings = await request("/finance?options=1");
      await loader();
    }, "", { quiet: true })) openDialog(dialog);
    return dialog.open;
  }
  function formFor(command, fields, build, saved, back) {
    const form = element("form");
    form.className = "catalog-editor";
    const controls = element("div");
    controls.className = "dialog-actions wide";
    const backButton = button(back ? "Volver" : "Cancelar", () => {
      if (dialog.querySelector("[data-pending]")) return;
      if (back) run(back, "", { quiet: true });
      else dialog.close();
    });
    const submit = element("button", command);
    submit.type = "submit";
    submit.className = "primary";
    controls.append(backButton, submit);
    form.append(...fields, controls);
    let id, signature;
    form.addEventListener("invalid", event => {
      if (event.target !== [...form.elements].find(field => field.willValidate && !field.validity.valid)) return;
      const label = event.target.labels?.[0]?.firstChild?.textContent.trim();
      showStatus(label ? `Revisá «${label}»: ${event.target.validationMessage}` : event.target.validationMessage, "error");
    }, true);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (submit.hasAttribute("data-pending")) return;
      const payload = build(Object.fromEntries(new FormData(form)), form);
      if (!payload) return;
      const snapshot = JSON.stringify(payload);
      if (id && signature !== snapshot) {
        showStatus("Hay un intento sin confirmar. Revisá el voucher antes de cambiar los datos o repetir la operación.", "error");
        return;
      }
      run(async () => {
        if (!id) { id = newOperationId(); signature = snapshot; }
        let result;
        try { result = await request(path, { id, ...payload }); }
        catch (error) {
          if (error.status >= 400 && error.status < 500) id = undefined;
          throw error;
        }
        await saved(result.voucher);
      }, "Operación guardada.", { control: submit });
    });
    return form;
  }
  const benefit = item => item.kind === "service" ? item.service_name : money(item.face_minor);
  const printable = item => item.payment_status === "paid" && ["issued", "partially_used"].includes(item.commercial_status);

  function relatedName(key, caption, preset, presetName = "") {
    const group = element("div");
    group.className = "wide";
    const text = input(key + "_name", "text", preset ? preset.first_name + " " + preset.last_name : presetName);
    text.required = true;
    text.maxLength = 120;
    const id = input(key + "_client_id", "hidden", preset?.id ?? "");
    const actions = element("div");
    actions.className = "client-association";
    const linked = element("span", preset ? "Ficha vinculada" : "");
    const clear = button("Quitar vínculo", () => { id.value = ""; linked.textContent = ""; clear.hidden = true; });
    clear.hidden = !preset;
    actions.append(button("Elegir ficha", () => pickClient({
      title: caption + ": elegir ficha",
      apply(item) { id.value = item.id; text.value = item.first_name + " " + item.last_name; linked.textContent = "Ficha vinculada"; clear.hidden = false;
        text.dispatchEvent(new Event("input", { bubbles: true })); }
    })), linked, clear);
    group.append(field(caption, text), id, actions);
    return group;
  }
  function graphicFields(design = {}) {
    const template = selector("graphic_template", templates);
    template.value = design.template ?? "night";
    const recipient = input("graphic_recipient", "text", design.recipient ?? "");
    recipient.maxLength = 120;
    recipient.placeholder = "Usar el nombre del beneficiario";
    const dedication = element("textarea");
    dedication.name = "graphic_dedication";
    dedication.maxLength = 240;
    dedication.rows = 3;
    dedication.value = design.dedication ?? "";
    const address = input("graphic_contact", "text", design.contact ?? contact);
    address.maxLength = 120;
    const notice = element("p", "El código, el servicio, la duración y las fechas oficiales se toman del voucher.");
    notice.className = "wide muted";
    const warning = element("p");
    warning.className = "wide";
    warning.setAttribute("role", "status");
    const preview = element("div");
    preview.className = "voucher-draft-preview wide";
    const values = data => ({ template: data.graphic_template, recipient: data.graphic_recipient.trim(), dedication: data.graphic_dedication.trim(), contact: data.graphic_contact.trim() });
    let overflow = false;
    return {
      fields: [notice, field("Diseño", template), field("Nombre impreso (opcional)", recipient), field("Dedicatoria (opcional)", dedication),
        field("Contacto impreso (opcional)", address), warning, preview],
      read(data) {
        if (overflow) { warning.focus(); return null; }
        return values(data);
      },
      mount(form, record) {
        warning.tabIndex = -1;
        const update = () => {
          const data = Object.fromEntries(new FormData(form));
          const graphic = voucherArt(record(data), values(data));
          if (overflow !== graphic.overflow) warning.textContent = graphic.overflow ? "Hay texto que no cabe en el diseño. Acortalo para poder guardar." : "";
          overflow = graphic.overflow;
          preview.replaceChildren(graphic.svg);
        };
        form.addEventListener("input", update);
        form.addEventListener("change", update);
        update();
        return update;
      }
    };
  }
  async function issue(preset, fromBooking) {
    const { services } = await request("/catalog");
    const choices = services.filter(item => item.active && !item.archived && item.booking_mode === "appointment");
    const kind = selector("kind", [["amount", "Por importe"], ["service", "Por servicio"]]);
    const service = selector("service_id", choices.map(item => [item.id, item.name]), "Elegí un servicio");
    const serviceField = field("Servicio", service);
    const expiry = input("expires_on", "date");
    const issueDate = input("day", "date");
    issueDate.max = settings.today;
    issueDate.setAttribute("aria-describedby", "voucher-issue-default");
    const issueDay = element("div");
    let updateGraphic;
    const issueHint = element("small", `Si la dejás vacía, se usa hoy (${date(settings.today)}).`);
    issueHint.id = "voucher-issue-default";
    issueDay.append(field("Fecha de emisión (opcional)", issueDate), issueHint);
    const effectiveIssueDay = () => issueDate.value || settings.today;
    const syncExpiry = () => { expiry.min = effectiveIssueDay(); };
    issueDate.addEventListener("input", syncExpiry);
    syncExpiry();
    const expiryField = element("div");
    expiryField.append(field("Fecha de vencimiento (opcional)", expiry),
      button("Vence el mismo día", () => {
        if (!issueDate.reportValidity()) return;
        expiry.value = effectiveIssueDay();
        updateGraphic?.();
        expiry.focus();
      }, "action-quiet"));
    const face = amountField("face_minor", "Importe del voucher (ARS)");
    function changeKind() {
      const isService = kind.value === "service";
      serviceField.hidden = service.disabled = !isService;
      service.required = isService;
    }
    function suggestPrice() {
      const item = choices.find(x => x.id === service.value);
      if (item?.price_mode === "fixed" && item.price > 0) face.firstElementChild.value = decimal(item.price * 100);
    }
    kind.addEventListener("change", changeKind);
    service.addEventListener("change", suggestPrice);
    changeKind();
    const graphic = graphicFields();
    const form = formFor("Emitir voucher",
      [field("Tipo", kind), relatedName("buyer", "Comprador", fromBooking?.buyer, fromBooking?.buyerName),
        relatedName("beneficiary", "Beneficiario", preset), serviceField, face, issueDay, expiryField, ...graphic.fields], (values, form) => {
        const minor = parsedAmount(form, "face_minor", values.face_minor);
        const design = graphic.read(values);
        if (minor === null || !design) return null;
        return { action: "issue", kind: values.kind, buyer_name: values.buyer_name, beneficiary_name: values.beneficiary_name,
          face_minor: minor, design, ...(values.day ? { day: values.day } : {}), ...(values.service_id ? { service_id: values.service_id } : {}),
          ...(values.expires_on ? { expires_on: values.expires_on } : {}),
          ...(values.buyer_client_id ? { buyer_client_id: values.buyer_client_id } : {}),
          ...(values.beneficiary_client_id ? { beneficiary_client_id: values.beneficiary_client_id } : {}) };
      }, async voucher => { await afterSave(voucher); await onIssued?.(); });
    updateGraphic = graphic.mount(form, data => {
      const selection = choices.find(item => data.service_id === item.id);
      return { kind: data.kind, beneficiary_name: data.beneficiary_name, issued_on: effectiveIssueDay(), expires_on: data.expires_on,
        service_name: selection?.name, service_duration_minutes: selection?.duration_minutes };
    });
    display("Nuevo voucher", form);
  }
  function editGraphic(voucher) {
    const graphic = graphicFields(voucher.design ?? {});
    const form = formFor("Guardar diseño", graphic.fields, values => {
      const design = graphic.read(values);
      return design && { action: "design", voucher_id: voucher.id, revision: voucher.design_revision, design };
    }, showVoucher, () => showVoucher(voucher));
    graphic.mount(form, () => voucher);
    display("Editar diseño del voucher", form);
  }
  function loadLogo() {
    logoPromise ??= fetch("/assets/tosilab-monograma.webp").then(response => {
      if (!response.ok) throw new Error("No se pudo cargar el logo.");
      return response.blob();
    }).then(blob => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    })).catch(error => { logoPromise = null; throw error; });
    return logoPromise;
  }
  async function downloadGraphic(voucher, type) {
    const { svg, overflow } = voucherArt(voucher, { ...voucher.design, logo: await loadLogo() });
    if (overflow) throw new Error("Acortá los textos del diseño antes de exportar.");
    const picture = new Image();
    picture.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await picture.decode();
    const canvas = element("canvas");
    const { width, height } = svg.viewBox.baseVal;
    canvas.width = width * 2;
    canvas.height = height * 2;
    canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    const file = await new Promise(resolve => canvas.toBlob(resolve, type === "jpg" ? "image/jpeg" : "image/png", 0.94));
    if (!file) throw new Error("No se pudo exportar el voucher.");
    const url = URL.createObjectURL(file);
    const link = element("a");
    link.href = url;
    link.download = `voucher-${voucher.code}.${type}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function printPreview(voucher) {
    const sheet = element("section");
    sheet.className = "voucher-print-sheet";
    const { svg, overflow } = voucherArt(voucher, voucher.design ?? {});
    sheet.append(svg);
    const actions = element("div");
    actions.className = "client-profile-actions";
    actions.append(button("Volver", () => showVoucher(voucher)), button("Editar diseño", () => editGraphic(voucher)));
    if (!overflow) actions.append(button("Descargar PNG", internal(() => downloadGraphic(voucher, "png"))),
      button("Descargar JPG", internal(() => downloadGraphic(voucher, "jpg"))), button("Imprimir o guardar PDF", () => {
      document.body.classList.add("printing-voucher");
      // Named pages are ignored inside a modal dialog, so the page is landscape only while printing.
      const page = element("style", "@page { size: A4 landscape; margin: 12mm; }");
      document.head.append(page);
      window.addEventListener("afterprint", () => page.remove(), { once: true });
      try { window.print(); }
      catch (error) { document.body.classList.remove("printing-voucher"); page.remove(); throw error; }
    }, "primary"));
    display("Vista previa para imprimir", sheet, ...(overflow ? [element("p", "Editá el diseño para que todo el texto quepa.")] : []), actions);
  }
  function showVoucher(voucher) {
    const facts = [
      element("p", `${states[voucher.commercial_status]} · ${states[voucher.payment_status]}`),
      element("p", `Comprador: ${voucher.buyer_name} · Beneficiario: ${voucher.beneficiary_name}`),
      element("p", voucherDates(voucher)),
      element("p", `${benefit(voucher)} · Pagado: ${money(voucher.paid_minor)} · Saldo de canje: ${money(voucher.remaining_minor)}`, "voucher-price")
    ];
    const actions = element("div");
    actions.className = "client-profile-actions";
    actions.append(button("Editar diseño", () => editGraphic(voucher)), button("Corregir fechas", () => editDates(voucher)));
    if (!["expired", "cancelled"].includes(voucher.commercial_status) && voucher.paid_minor < voucher.face_minor) {
      actions.append(button("Registrar cobro", () => changeVoucher("payment", voucher), "primary"));
    }
    if (printable(voucher)) actions.append(button("Vista imprimible", () => printPreview(voucher)));
    if (voucher.commercial_status !== "cancelled" && !voucher.spent_minor) actions.append(
      button("Cancelar voucher", () => changeVoucher("cancel", voucher), "action-danger"));
    const history = element("ul");
    const reversed = new Set(voucher.history.map(item => item.reverses_id).filter(Boolean));
    const refunds = new Map();
    for (const entry of voucher.history) if (entry.kind === "refund" && entry.parent_id) {
      refunds.set(entry.parent_id, (refunds.get(entry.parent_id) ?? 0) + entry.amount_minor);
    }
    for (const entry of voucher.history) {
      const item = element("li");
      const descriptors = [date(entry.day), verbs[entry.kind], entry.amount_minor != null ? money(entry.amount_minor) : null,
        entry.method && methods[entry.method], entry.reason && reasons[entry.reason]].filter(Boolean);
      item.append(element("p", descriptors.join(" · ")));
      if (entry.kind === "redeem" && !reversed.has(entry.id)) item.append(button("Revertir canje", () => changeVoucher("reverse", voucher, entry)));
      if (entry.kind === "payment" && !voucher.spent_minor && entry.amount_minor > (refunds.get(entry.id) ?? 0)) {
        item.append(button("Registrar reembolso", () => changeVoucher("refund", voucher, entry, entry.amount_minor - (refunds.get(entry.id) ?? 0))));
      }
      history.append(item);
    }
    const dateHistory = element("ul");
    const expiryText = value => date(value) ?? "Sin vencimiento";
    for (const change of voucher.date_changes ?? []) {
      const lines = [];
      if (change.previous_issued_on !== change.issued_on) lines.push(`Emisión: ${date(change.previous_issued_on)} → ${date(change.issued_on)}`);
      if (change.previous_expires_on !== change.expires_on) lines.push(`Vencimiento: ${expiryText(change.previous_expires_on)} → ${expiryText(change.expires_on)}`);
      dateHistory.append(element("li", [dateChangeTime.format(change.recorded_at), ...lines].join(" · ")));
    }
    display(voucher.code, ...facts, actions, element("h3", "Historial del voucher"), history,
      ...(dateHistory.children.length ? [element("h3", "Correcciones de fechas"), dateHistory] : []));
  }
  function editDates(voucher) {
    const issue = input("issued_on", "date", voucher.issued_on);
    issue.required = true;
    issue.max = settings.today;
    const expiry = input("expires_on", "date", voucher.expires_on ?? "");
    const sync = () => { expiry.min = issue.value; };
    issue.addEventListener("input", sync);
    sync();
    const form = formFor("Guardar fechas", [field("Fecha de emisión", issue), field("Vencimiento (opcional)", expiry),
      button("Quitar vencimiento", () => { expiry.value = ""; expiry.focus(); }, "action-quiet")],
    values => ({ action: "dates", voucher_id: voucher.id, revision: voucher.date_revision, issued_on: values.issued_on, expires_on: values.expires_on || null }),
    async saved => { await afterSave(saved); await onIssued?.(); }, () => showVoucher(voucher));
    display("Corregir fechas del voucher", element("p", "Las fechas se actualizan en la agenda y el diseño. El cambio queda en el historial; no modifica cobros ni canjes."), form);
  }
  async function afterSave(voucher) {
    showVoucher(voucher);
    if (!page.hidden) await load();
  }
  function changeVoucher(action, voucher, previous, refundable) {
    const fields = [dateField(action === "payment" ? "Fecha del cobro" : undefined)];
    const isMoney = ["payment", "refund"].includes(action);
    if (isMoney) {
      const method = selector("method", settings.methods.map(key => [key, methods[key]]), "Elegí un medio");
      method.required = true;
      fields.push(amountField("amount_minor", "Importe (ARS)", action === "payment" ? voucher.face_minor - voucher.paid_minor : refundable),
        field("Medio de pago", method));
    } else if (action === "cancel") {
      fields.push(field("Motivo", selector("reason", Object.entries(reasons))));
    }
    const affirmative = { payment: "Guardar cobro", refund: "Guardar reembolso", cancel: "Confirmar cancelación", reverse: "Confirmar reversión" };
    const heading = { payment: "Cobro del voucher", refund: "Reembolso del cobro", cancel: "Cancelar voucher", reverse: "Revertir canje" };
    const form = formFor(affirmative[action], fields, (values, form) => {
      const minor = isMoney ? parsedAmount(form, "amount_minor", values.amount_minor) : null;
      if (isMoney && minor === null) return null;
      return { action, day: values.day, voucher_id: voucher.id, ...(previous ? { parent_id: previous.id } : {}),
        ...(isMoney ? { amount_minor: minor, method: values.method } : { reason: values.reason ?? "administrative_correction" }) };
    }, afterSave, () => showVoucher(voucher));
    const explanation = action === "cancel" ? "La cancelación impide nuevos canjes y no devuelve dinero." : action === "reverse"
      ? "La reversión devuelve el crédito al voucher y corrige el saldo del turno, sin reembolsar dinero." : "";
    display(heading[action], ...(explanation ? [element("p", explanation)] : []), form);
  }
  async function redeemEditor(voucher, booking, back) {
    const { account, historical_minor } = await request("/finance?booking=" + encodeURIComponent(booking));
    const remaining = account?.remaining_minor ?? historical_minor;
    const fields = [dateField()];
    if (voucher.kind === "amount") fields.push(amountField("credit", "Importe a canjear (ARS)",
      remaining == null ? undefined : Math.min(remaining, voucher.remaining_minor)));
    if (voucher.commercial_status === "expired") fields.push(field("Excepción de vencimiento",
      selector("expired_reason", Object.entries(reasons), "Sin excepción")));
    if (voucher.commercial_status === "expired") fields.at(-1).firstElementChild.required = true;
    const form = formFor("Confirmar canje", fields, (values, form) => {
      const amount = voucher.kind === "amount" ? parsedAmount(form, "credit", values.credit) : null;
      if (voucher.kind === "amount" && amount === null) return null;
      return { action: "redeem", voucher_id: voucher.id, booking_id: booking, day: values.day,
        ...(amount == null ? {} : { amount_minor: amount }), ...(values.expired_reason ? { expired_reason: values.expired_reason } : {}) };
    }, afterSave, back);
    display("Canjear " + voucher.code, element("p", `${benefit(voucher)} · Saldo del turno: ${money(remaining)}`), form);
  }
  function codeLookup(booking) {
    const fields = element("form");
    fields.className = "catalog-editor";
    const code = input("code", "search");
    code.maxLength = 26;
    code.required = true;
    const lookup = element("button", "Buscar voucher");
    lookup.type = "submit";
    lookup.className = "primary";
    fields.append(field("Código del voucher", code), lookup);
    fields.addEventListener("submit", event => {
      event.preventDefault();
      run(async () => {
        const { voucher } = await request(path, { action: "lookup", code: code.value.trim() });
        if (voucher.payment_status !== "paid" || ["used", "cancelled"].includes(voucher.commercial_status)) {
          showStatus("Este voucher no tiene crédito disponible para aplicar.", "error");
          return;
        }
        await redeemEditor(voucher, booking, () => codeLookup(booking));
      }, "", { control: lookup, quiet: true });
    });
    display("Canjear voucher en el turno", fields);
  }
  function listItem(item, open) {
    const li = element("li");
    const text = element("p", `${item.beneficiary_name} · ${benefit(item)} · ${states[item.commercial_status]} · ${states[item.payment_status]}`);
    li.append(button(item.code, open, "action-quiet"), text, element("p", voucherDates(item)));
    return li;
  }
  function voucherDates(voucher) {
    return `Emitido: ${date(voucher.issued_on)} · Compra (primer cobro): ${date(voucher.first_payment_on) ?? "Sin registrar"} · Vence: ${date(voucher.expires_on) ?? "Sin vencimiento"}`;
  }
  async function forExpiry(day, after = null) {
    const { vouchers, next } = await request(path + "?" + new URLSearchParams({ expires: day, ...(after ? { after } : {}) }));
    const items = element("ul");
    items.className = "client-directory";
    items.append(...vouchers.map(voucher => listItem(voucher, internal(async () => {
      const { voucher: detail } = await request(path + "?id=" + encodeURIComponent(voucher.id));
      showVoucher(detail);
    }))));
    display("Vencimientos del " + date(day), vouchers.length ? items : element("p", "No hay vouchers con saldo para esta fecha."),
      ...(next ? [button("Página siguiente", internal(() => forExpiry(day, next)))] : []),
      ...(after ? [button("Volver al inicio", internal(() => forExpiry(day)))] : []),
      button("Cerrar", () => dialog.close()));
  }
  async function load(after = null) {
    if (!after) {
      const { report } = await request(path + "?report=1");
      indicators.replaceChildren(voucherReportView(report, true));
    }
    const value = search.elements.code.value.trim();
    if (!after && value) {
      const { voucher } = await request(path, { action: "lookup", code: value });
      list.replaceChildren(listItem(voucher, () => launch(() => showVoucher(voucher))));
      status.textContent = "1 voucher encontrado.";
      listing = null;
      more.hidden = true;
      return;
    }
    listing = await request(path + (after ? "?after=" + encodeURIComponent(after) : ""));
    if (!after) list.replaceChildren();
    list.append(...listing.vouchers.map(item => listItem(item, () => launch(async () => {
      const fresh = await request(path + "?id=" + encodeURIComponent(item.id));
      showVoucher(fresh.voucher);
    }))));
    more.hidden = !listing.next;
    status.textContent = list.children.length ? list.children.length + " vouchers." : "No hay vouchers emitidos.";
  }
  async function forClient(client, after = null) {
    const { vouchers, next } = await request(path + "?" + new URLSearchParams({ client, ...(after ? { after } : {}) }));
    const items = element("ul");
    items.className = "client-directory";
    items.append(...vouchers.map(voucher => listItem(voucher, internal(async () => {
      const detail = await request(path + "?id=" + encodeURIComponent(voucher.id));
      showVoucher(detail.voucher);
    }))));
    display("Vouchers de la ficha", vouchers.length ? items : element("p", "No hay vouchers vinculados a esta ficha."),
      ...(next ? [button("Página siguiente", internal(() => forClient(client, next)))] : []),
      ...(after ? [button("Volver al inicio", internal(() => forClient(client)))] : []));
  }
  search.addEventListener("submit", event => { event.preventDefault(); run(() => load(), "", { quiet: true }); });
  search.addEventListener("reset", event => {
    event.preventDefault();
    search.elements.code.value = "";
    run(() => load(), "", { quiet: true });
  });
  more.addEventListener("click", () => { if (listing?.next) run(() => load(listing.next), "", { quiet: true }); });
  window.addEventListener("beforeprint", () => {
    if (dialog.open && content.querySelector(".voucher-print-sheet")) document.body.classList.add("printing-voucher");
  });
  window.addEventListener("afterprint", () => document.body.classList.remove("printing-voucher"));
  dialog.addEventListener("close", () => { content.replaceChildren(); document.body.classList.remove("printing-voucher"); });
  return { load, issue: fromBooking => launch(() => issue(null, fromBooking)), booking: id => launch(() => codeLookup(id)), client: id => launch(() => forClient(id)),
    expiring: day => launch(() => forExpiry(day)),
    issueFor: client => launch(() => issue(client)), clear() {
      settings = listing = null;
      search.elements.code.value = "";
      status.textContent = "";
      list.replaceChildren();
      indicators.replaceChildren();
      content.replaceChildren();
      more.hidden = true;
      document.body.classList.remove("printing-voucher");
    } };
}
