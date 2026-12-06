const login = document.querySelector("[data-agenda-form]");
const catalogForms = document.querySelectorAll("[data-catalog-form]");
const list = document.querySelector("[data-agenda-list]");
const catalogLists = document.querySelectorAll("[data-catalog-list]");
const statusLine = document.querySelector("[data-agenda-status]");
const navigation = document.querySelector("nav");
const signOutButton = document.querySelector("[data-sign-out]");
const passwordInput = document.querySelector("#agenda-key");
const passwordToggle = document.querySelector("[data-password-toggle]");
passwordToggle.addEventListener("click", () => {
  const showPassword = passwordInput.type === "password";
  passwordInput.type = showPassword ? "text" : "password";
  passwordToggle.setAttribute("aria-label", showPassword ? "Ocultar contraseña" : "Mostrar contraseña");
  passwordToggle.setAttribute("title", showPassword ? "Ocultar contraseña" : "Mostrar contraseña");
  passwordToggle.setAttribute("aria-pressed", String(showPassword));
  passwordToggle.querySelector("[data-eye-open]").hidden = showPassword;
  passwordToggle.querySelector("[data-eye-closed]").hidden = !showPassword;
});
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
const weekdayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: "UTC" });
const dateFormat = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
const labels = { pending: "Pendiente", confirmed: "Confirmado", blocked: "Ocupado", free: "Libre", elapsed: "Pasado" };
let authorization = "";
let busy = false;
let week = currentMonday();

function asDate(day) {
  return new Date(day + "T00:00:00Z");
}

function shift(day, count) {
  return new Date(+asDate(day) + count * 86400000).toISOString().slice(0, 10);
}

function currentMonday() {
  const today = dayFormat.format(new Date());
  return shift(today, -((asDate(today).getUTCDay() + 6) % 7));
}

function element(tag, value) {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  return el;
}

async function request(path = "", change) {
  const headers = { Authorization: authorization };
  const options = { headers, cache: "no-store" };
  if (change) {
    headers["Content-Type"] = "application/json";
    options.method = "POST";
    options.body = JSON.stringify(change);
  }
  const response = await fetch("/api/agenda/admin" + path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

function locked() {
  authorization = "";
  login.hidden = false;
  login.reset();
  signOutButton.hidden = navigation.hidden = true;
  document.querySelector("#horarios").hidden = document.querySelector("#servicios").hidden = true;
  document.querySelector("[data-title]").textContent = "Agenda de masajes";
  list.replaceChildren();
  catalogLists.forEach(group => group.replaceChildren());
  catalogForms.forEach(form => form.reset());
}

async function run(task, success) {
  if (busy) return false;
  busy = true;
  statusLine.textContent = "Cargando…";
  try {
    await task();
    statusLine.textContent = success || "";
    return true;
  } catch (error) {
    if (error.status === 401) locked();
    statusLine.textContent = error.status === 401 ? "La clave no es correcta."
      : error.message === "duplicate" ? "Ya hay un servicio con ese nombre."
      : error.message === "catalog_full" ? "Llegaste al máximo de 100 opciones."
      : error.message === "price" ? "Ingresá un precio en pesos enteros o dejalo vacío."
      : error.status === 409 ? "El turno cambió. La agenda muestra su estado actual."
      : error.status === 429 ? "Realizaste varios intentos de acceso. Esperá unos minutos antes de volver a intentar."
      : "No se pudo guardar o cargar el cambio. Probá de nuevo.";
    return false;
  } finally {
    busy = false;
  }
}

function renderSlot(day, slot) {
  const row = element("div");
  row.className = "slot";
  row.dataset.state = slot.status;
  const label = element("label");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = !["free", "elapsed"].includes(slot.status);
  checkbox.disabled = ["pending", "confirmed", "elapsed"].includes(slot.status);
  checkbox.setAttribute("aria-label", `Horario ocupado: ${weekdayFormat.format(asDate(day))} ${dateFormat.format(asDate(day))}, ${slot.time}`);
  label.append(checkbox, element("strong", slot.time));
  row.append(label, element("span", labels[slot.status]));
  async function modify(action) {
    await run(async () => {
      try {
        await request("", { day, time: slot.time, id: slot.id, action });
      } catch (error) {
        if (error.status === 409) await loadWeek(day + slot.time);
        throw error;
      }
      await loadWeek(day + slot.time);
    }, "Agenda actualizada.");
  }
  checkbox.dataset.slot = day + slot.time;
  checkbox.addEventListener("change", () => {
    const checked = checkbox.checked;
    checkbox.checked = !checked;
    modify(checked ? "block" : "unblock");
  });
  if (["pending", "confirmed"].includes(slot.status)) {
    const controls = element("div");
    controls.className = "actions";
    for (const [action, title] of slot.status === "pending"
      ? [["confirm", "Confirmar"], ["release", "Liberar"]] : [["release", "Liberar"]]) {
      const button = element("button", title);
      button.type = "button";
      button.addEventListener("click", () => {
        if (action !== "release" || window.confirm("¿Liberar este turno?")) modify(action);
      });
      controls.append(button);
    }
    row.append(controls);
    if (slot.status === "pending") {
      const code = element("button", "Copiar código");
      code.type = "button";
      code.title = slot.id;
      code.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(slot.id);
          statusLine.textContent = "Código copiado.";
        } catch {
          statusLine.textContent = "Código de turno: " + slot.id;
        }
      });
      controls.append(code);
    }
  }
  return row;
}

async function loadWeek(focusSlot, jumpToUpcoming = false) {
  let { days } = await request("?week=" + encodeURIComponent(week));
  if (jumpToUpcoming && !days.some(day => (day.upcoming ?? day.available).length)) {
    const next = shift(week, 7);
    ({ days } = await request("?week=" + encodeURIComponent(next)));
    week = next;
  }
  const range = dateFormat.format(asDate(week)) + " al " + dateFormat.format(asDate(shift(week, 6)));
  document.querySelector("[data-week-label]").textContent = "Semana del " + range;
  list.replaceChildren(...days.map(({ day, rows, available, hours = available }) => {
    const column = element("section");
    column.className = "day";
    column.append(element("small", weekdayFormat.format(asDate(day))), element("h3", dateFormat.format(asDate(day))));
    const slots = [...rows, ...hours.filter(time => !rows.some(row => row.time === time))
      .map(time => ({ time, status: available.includes(time) ? "free" : "elapsed" }))];
    slots.sort((a, b) => a.time.localeCompare(b.time));
    column.append(...(slots.length ? slots.map(slot => renderSlot(day, slot)) : [element("p", "No hay horarios.")]));
    return column;
  }));
  if (focusSlot) Array.from(list.querySelectorAll("[data-slot]")).find(input => input.dataset.slot === focusSlot)?.focus();
}

function renderCatalog(services, focusId) {
  for (const group of catalogLists) {
    group.replaceChildren(...services.filter(item => item.kind === group.dataset.catalogList).map(service => {
      const row = element("div");
      row.className = "catalog-item";
      const label = element("label");
      const input = element("input");
      input.type = "checkbox";
      input.checked = Boolean(service.active);
      input.dataset.serviceId = service.id;
      label.append(input, element("span", service.name));
      input.addEventListener("change", async () => {
        const active = input.checked;
        input.checked = !active;
        await run(async () => {
          const result = await request("/catalog", { action: "setActive", id: service.id, active });
          renderCatalog(result.services, service.id);
        }, active ? "Opción visible en las turneras." : "Opción quitada de las turneras.");
      });
      const priceForm = element("form");
      priceForm.className = "price-form";
      const price = element("input");
      price.type = "number";
      price.min = "0";
      price.max = "999999999";
      price.step = "1";
      price.value = service.price ?? "";
      price.placeholder = "Sin precio";
      price.setAttribute("aria-label", "Precio en pesos: " + service.name);
      const save = element("button", "Guardar");
      save.type = "submit";
      save.setAttribute("aria-label", "Guardar precio: " + service.name);
      priceForm.append(price, save);
      priceForm.addEventListener("submit", event => {
        event.preventDefault();
        run(async () => {
          const result = await request("/catalog", { action: "setPrice", id: service.id, price: price.value === "" ? null : price.valueAsNumber });
          renderCatalog(result.services, service.id);
        }, "Precio actualizado en las turneras.");
      });
      row.append(label, element("small", service.active ? "Visible" : "Oculto"), priceForm);
      return row;
    }));
  }
  if (focusId) Array.from(document.querySelectorAll("[data-service-id]")).find(input => input.dataset.serviceId === focusId)?.focus();
}

async function showSection(hash) {
  const catalog = hash === "#servicios";
  if (catalog) renderCatalog((await request("/catalog")).services);
  else await loadWeek(undefined, !list.children.length);
  document.querySelector("#horarios").hidden = catalog;
  document.querySelector("#servicios").hidden = !catalog;
  document.querySelector("[data-title]").textContent = catalog ? "Servicios y packs" : "Agenda de masajes";
  for (const link of navigation.querySelectorAll("a")) {
    if (link.hash === (catalog ? "#servicios" : "#horarios")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

login.addEventListener("submit", event => {
  event.preventDefault();
  if (busy) return;
  authorization = "Bearer " + login.elements.key.value;
  run(async () => {
    await showSection(location.hash);
    login.reset();
    login.hidden = true;
    signOutButton.hidden = navigation.hidden = false;
    document.querySelector("[data-title]").focus();
  });
});

signOutButton.addEventListener("click", () => {
  if (busy) return;
  locked();
  statusLine.textContent = "";
  login.elements.key.focus();
});

navigation.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link) return;
  event.preventDefault();
  if (busy) return;
  run(async () => {
    await showSection(link.hash);
    history.replaceState(null, "", link.hash);
  });
});

document.querySelectorAll("[data-week]").forEach(button => button.addEventListener("click", () => {
  run(async () => {
    const old = week;
    const offset = Number(button.dataset.week);
    week = offset ? shift(week, offset * 7) : currentMonday();
    try {
      await loadWeek(undefined, !offset);
    } catch (error) {
      week = old;
      throw error;
    }
  });
}));

catalogForms.forEach(form => form.addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    const { name, price } = form.elements;
    const result = await request("/catalog", {
      action: "add", name: name.value, kind: form.dataset.catalogForm,
      price: price.value === "" ? null : price.valueAsNumber
    });
    renderCatalog(result.services);
    form.reset();
    name.focus();
  }, "Opción agregada a las turneras.");
}));
