const types = {
  post_session: "Mensaje posterior a la sesi\u00f3n", check_in: "Consultar c\u00f3mo est\u00e1",
  voucher_pending: "Recordar voucher pendiente", upcoming: "Recordar pr\u00f3ximo turno",
  unanswered: "Revisar consulta sin respuesta", authorized_contact: "Contactar con consentimiento",
  manual: "Seguimiento manual"
};
const states = { pending: "Pendiente", postponed: "Postergada", completed: "Completada", cancelled: "Cancelada" };
const messages = {
  confirmation: "Confirmaci\u00f3n de turno", reminder: "Recordatorio", thanks: "Agradecimiento",
  check_in: "Seguimiento posterior", voucher_ready: "Voucher disponible", voucher_expiry: "Vencimiento de voucher",
  rebook: "Invitaci\u00f3n a reservar"
};
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short" });
const localTimestamp = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" });
const displayDay = day => day.split("-").reverse().join("/");

export function mountFollowups({ request, run, element, confirmAction, openDialog }) {
  const dialog = document.querySelector("#followup-dialog");
  const title = dialog.querySelector("h2");
  const taskForm = dialog.querySelector("[data-followup-task]");
  const messageForm = dialog.querySelector("[data-followup-message]");
  const preview = dialog.querySelector("[data-followup-preview]");
  const draftText = preview.querySelector("textarea");
  const destination = preview.querySelector("[data-followup-destination]");
  const templateBody = dialog.querySelector("[data-followup-template-body]");
  const messageAction = dialog.querySelector("[data-followup-message-action]");
  const status = dialog.querySelector("[data-dialog-status]");
  let editor;

  function button(label, handler, className = "") {
    const control = element("button", label);
    control.type = "button";
    control.className = className;
    control.addEventListener("click", () => handler(control));
    return control;
  }
  function options(select, labels) {
    select.replaceChildren(...Object.entries(labels).map(([value, label]) => {
      const option = element("option", label);
      option.value = value;
      return option;
    }));
  }
  options(taskForm.elements.kind, types);
  options(messageForm.elements.kind, messages);

  function clearDraft() {
    draftText.value = "";
    destination.textContent = "";
    preview.hidden = true;
  }
  function clear() {
    editor = null;
    taskForm.reset();
    messageForm.reset();
    clearDraft();
    status.textContent = "";
  }
  dialog.addEventListener("close", clear);
  preview.append(button("Copiar borrador", async () => {
    if (!draftText.value || preview.hidden) return;
    try {
      await navigator.clipboard.writeText(draftText.value);
      if (!preview.hidden) status.textContent = "Borrador copiado. No se envi\u00f3 ning\u00fan mensaje.";
    } catch {
      if (preview.hidden) return;
      draftText.focus();
      draftText.select();
      status.textContent = "No se pudo copiar autom\u00e1ticamente. Pod\u00e9s copiar el texto seleccionado.";
    }
  }));
  function editTask(client, refresh, row = null, transition = null) {
    taskForm.reset();
    editor = { client, row, transition, refresh };
    taskForm.hidden = false;
    messageForm.hidden = true;
    title.textContent = transition === "pending" ? "Reprogramar tarea" : row ? "Postergar tarea" : "Nueva tarea";
    taskForm.elements.kind.disabled = Boolean(row);
    taskForm.elements.kind.value = row?.kind ?? "manual";
    const today = localDay.format(new Date());
    taskForm.elements.due_on.min = today;
    taskForm.elements.due_on.value = row?.due_on >= today ? row.due_on : today;
    openDialog(dialog);
  }
  taskForm.addEventListener("submit", event => {
    event.preventDefault();
    const current = editor;
    if (!current) return;
    const due_on = taskForm.elements.due_on.value;
    const payload = current.row
      ? { action: "resolve", id: current.row.id, revision: current.row.revision, status: current.transition, due_on }
      : { action: "create", client_id: current.client.id, kind: taskForm.elements.kind.value, due_on };
    void run(async () => {
      await submit(payload);
      dialog.close();
      await current.refresh();
    }, "Tarea guardada.");
  });
  function editMessage(client, mode, templates, refresh) {
    editor = { client, mode, templates, refresh };
    taskForm.hidden = true;
    messageForm.hidden = false;
    templateBody.hidden = mode !== "template";
    messageForm.elements.body.disabled = mode !== "template";
    clearDraft();
    title.textContent = mode === "template" ? "Plantillas de WhatsApp" : "Preparar mensaje";
    messageAction.textContent = mode === "template" ? "Guardar plantilla" : "Preparar borrador";
    messageForm.elements.kind.value = mode === "template" ? "confirmation" : "thanks";
    changeKind();
    openDialog(dialog);
    if (dialog.open) messageForm.elements.kind.focus();
  }
  function changeKind() {
    clearDraft();
    if (!editor?.mode) return;
    status.textContent = editor.mode === "template"
      ? "Us\u00e1 {{nombre}} para personalizar. No incluyas datos de clientes ni informaci\u00f3n cl\u00ednica." : "";
    const template = editor.templates.find(row => row.kind === messageForm.elements.kind.value);
    messageForm.elements.body.value = editor.mode === "template" ? template?.body ?? "" : "";
  }
  messageForm.elements.kind.addEventListener("change", changeKind);
  async function submit(payload) {
    try {
      return await request("/followups", payload);
    } catch (error) {
      status.textContent = error.message === "contact_consent_required" ? "La ficha no tiene consentimiento vigente."
        : error.status === 409 ? "El registro cambi\u00f3. Cerr\u00e1 y actualiz\u00e1 antes de volver a guardar."
        : error.status === 400 ? (payload.action === "save_template" ? "Revis\u00e1 la plantilla. Solo se admite el marcador {{nombre}}." : "Revis\u00e1 los datos del seguimiento.")
        : "No se pudo completar la operaci\u00f3n. Volv\u00e9 a intentar.";
      throw error;
    }
  }
  messageForm.addEventListener("submit", event => {
    event.preventDefault();
    const current = editor;
    if (!current?.mode) return;
    const kind = messageForm.elements.kind.value;
    if (current.mode === "template") {
      const revision = current.templates.find(row => row.kind === kind)?.revision;
      void run(async () => {
        await submit({ action: "save_template", kind, revision, body: messageForm.elements.body.value });
        dialog.close();
        await current.refresh();
      }, "Plantilla guardada.");
      return;
    }
    clearDraft();
    void run(async () => {
      const result = await submit({ action: "draft", kind, client_id: current.client.id });
      if (editor !== current || !dialog.open || messageForm.elements.kind.value !== kind) return;
      draftText.value = result.message;
      destination.textContent = result.destination
        ? "Tel\u00e9fono de la ficha: +" + result.destination : "La ficha no tiene tel\u00e9fono en formato internacional.";
      preview.hidden = false;
      status.textContent = "Borrador listo para revisar. No se envi\u00f3 ning\u00fan mensaje.";
      draftText.focus();
    }, "", { quiet: true, control: messageAction });
  });

  function section(client) {
    const details = element("details");
    details.className = "client-followups";
    details.append(element("summary", "Seguimiento y mensajes"));
    const active = client.archived_at === null && !client.merged_into;
    let next, templates = [], loaded = false;
    const selection = element("select");
    options(selection, { "": "Todos", ...states });
    const filter = element("label", "Estado ");
    filter.append(selection);
    const entries = element("ul");
    const count = element("p");
    count.setAttribute("role", "status");
    const actions = element("div");
    actions.className = "client-profile-actions";
    const more = button("Ver m\u00e1s tareas", control => run(() => load(next), "", { control, quiet: true }));
    const reload = button("Actualizar", control => run(() => load(), "", { control, quiet: true }));
    actions.append(filter, reload);
    const openCreate = button("Nueva tarea", () => editTask(client, load), "primary");
    const openTemplates = button("Editar plantillas", () => editMessage(client, "template", templates, load));
    const openDraft = button("Preparar mensaje", () => editMessage(client, "draft", templates, load));
    if (active) {
      actions.append(openCreate);
      if (client.communication_consent_at !== null) actions.append(openDraft);
      else details.append(element("p", "Sin consentimiento registrado para preparar mensajes."));
    }
    actions.append(openTemplates);
    details.append(actions, count, entries, more);
    more.hidden = true;
    openTemplates.disabled = openDraft.disabled = true;
    async function load(after = null) {
      const query = new URLSearchParams({ client: client.id, state: selection.value });
      if (after) query.set("after", after);
      const result = await request("/followups?" + query);
      if (!details.isConnected) return;
      loaded = true;
      next = result.next;
      templates = result.templates;
      if (!after) entries.replaceChildren();
      for (const row of result.tasks) entries.append(task(row));
      count.textContent = entries.children.length ? entries.children.length + " tareas mostradas." : "No hay tareas con ese estado.";
      more.hidden = !next;
      openTemplates.disabled = openDraft.disabled = false;
    }
    function task(row) {
      const item = element("li");
      const label = element("strong", types[row.kind]);
      const description = element("span", states[row.status] + " \u00b7 " + displayDay(row.due_on)
        + (row.resolved_at == null ? "" : " \u00b7 Resuelta: " + localTimestamp.format(row.resolved_at)));
      item.append(label, description);
      if (row.resolved_at != null) return item;
      const buttons = element("div");
      buttons.className = "client-profile-actions";
      async function resolve(value, control) {
        if (value === "cancelled" && !await confirmAction("Cancelar tarea",
          `Se cancelar\u00e1 la tarea de ${types[row.kind].toLowerCase()} del ${displayDay(row.due_on)}. No cambia ning\u00fan turno.`, "Cancelar tarea")) return;
        await run(async () => {
          await request("/followups", { action: "resolve", id: row.id, revision: row.revision, status: value });
          await load();
          reload.focus();
        }, "Tarea actualizada.", { control });
      }
      buttons.append(button("Completar", control => resolve("completed", control)),
        button(row.status === "postponed" ? "Reprogramar" : "Postergar",
          () => editTask(client, load, row, row.status === "postponed" ? "pending" : "postponed")),
        button("Cancelar tarea", control => resolve("cancelled", control), "action-danger"));
      item.append(buttons);
      return item;
    }
    details.addEventListener("toggle", () => {
      if (details.open && details.isConnected && !loaded) void run(() => load(), "", { quiet: true });
    });
    selection.addEventListener("change", () => { void run(() => load(), "", { quiet: true, control: selection }); });
    return details;
  }
  return { section, clear };
}
