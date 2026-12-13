(() => {
  const get = id => document.getElementById(id);
  const search = get("exercise-query");
  const limbFilter = get("exercise-limb");
  const regionFilter = get("exercise-region");
  const list = get("library-items");
  const count = get("library-count");
  const pager = get("library-paging");
  const previous = get("library-prev");
  const next = get("library-next");
  const filters = [...document.querySelectorAll("[data-filter]")];
  const anatomy = new Map([
    ["upper", ["Miembro superior", ["Hombro", "Codo y antebrazo", "Codo", "Antebrazo", "Mu\u00f1eca y mano", "Mu\u00f1eca", "Mano"]]],
    ["lower", ["Miembro inferior", ["Cadera", "Rodilla", "Tobillo y pie", "Tobillo", "Pie"]]],
    ["trunk", ["Tronco y columna", ["Cervical", "Tor\u00e1cica", "Lumbar"]]],
    ["general", ["General y equilibrio", ["Equilibrio", "Funcional"]]]
  ]);
  const regionLimb = new Map([...anatomy].flatMap(([limb, [, regions]]) => regions.map(region => [region, limb])));
  const families = new Map([
    ["Codo y antebrazo", ["Codo", "Antebrazo"]],
    ["Mu\u00f1eca y mano", ["Mu\u00f1eca", "Mano"]],
    ["Tobillo y pie", ["Tobillo", "Pie"]]
  ]);
  const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es").trim();
  const entries = (window.tosiExerciseIndex || []).map(entry => {
    const limb = regionLimb.get(entry.region) || entry.limb;
    const searchText = normalize([entry.id, entry.name, entry.region, anatomy.get(limb)?.[0],
      entry.parent, entry.description, ...entry.tags].join(" "));
    return { entry, limb, searchText };
  });
  const size = 20;
  let page = 0;
  let category = "";

  function fillRegions() {
    const selected = regionFilter.value;
    regionFilter.replaceChildren(new Option("Todas las regiones", ""));
    for (const [id, [label, regions]] of anatomy) {
      if (limbFilter.value && limbFilter.value !== id) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      group.append(...regions.map(region => new Option(region, region)));
      regionFilter.append(group);
    }
    regionFilter.value = !limbFilter.value || regionLimb.get(selected) === limbFilter.value ? selected : "";
  }

  function render() {
    const terms = normalize(search.value).split(/[+\s]+/u).filter(Boolean);
    const region = regionFilter.value;
    const matches = entries.filter(({ entry, limb, searchText }) =>
      (!limbFilter.value || limbFilter.value === limb) &&
      (!region || region === entry.region || families.get(region)?.includes(entry.region) || families.get(entry.region)?.includes(region)) &&
      (!category || entry.filters.includes(category)) && terms.every(term => searchText.includes(term)));
    const pages = Math.max(1, Math.ceil(matches.length / size));
    page = Math.min(page, pages - 1);
    count.textContent = entries.length ? matches.length + " de " + entries.length + " entradas"
      : "No se pudo cargar el cat\u00e1logo. Recarg\u00e1 la p\u00e1gina.";
    pager.hidden = pages === 1;
    previous.disabled = page === 0;
    next.disabled = page >= pages - 1;
    get("library-page").textContent = "P\u00e1gina " + (page + 1) + " de " + pages;
    list.replaceChildren();
    for (const { entry, limb } of matches.slice(page * size, (page + 1) * size)) {
      const card = get("library-template").content.firstElementChild.cloneNode(true);
      card.querySelector("h2").textContent = entry.name;
      card.querySelector(".muted").textContent = [entry.id, anatomy.get(limb)?.[0], entry.region, entry.status,
        entry.parent && "Base: " + entry.parent].filter(Boolean).join(" \u00b7 ");
      const details = card.querySelector("details");
      details.hidden = !entry.description;
      details.querySelector("p").textContent = entry.description || "";
      list.append(card);
    }
    if (entries.length && !matches.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No hay ejercicios que coincidan.";
      list.append(empty);
    }
  }

  const reset = () => { page = 0; render(); };
  search.addEventListener("input", reset);
  limbFilter.addEventListener("change", () => { fillRegions(); reset(); });
  regionFilter.addEventListener("change", reset);
  previous.addEventListener("click", () => { page--; render(); if (previous.disabled) next.focus(); });
  next.addEventListener("click", () => { page++; render(); if (next.disabled) previous.focus(); });
  for (const filter of filters) {
    filter.addEventListener("click", () => {
      category = filter.dataset.filter;
      for (const button of filters) button.setAttribute("aria-pressed", String(button === filter));
      reset();
    });
  }
  limbFilter.replaceChildren(new Option("Todos los miembros", ""), ...[...anatomy].map(([id, [label]]) => new Option(label, id)));
  fillRegions();
  render();
})();
