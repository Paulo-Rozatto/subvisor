import {
    changePolygonClass,
    deletePolygon,
    focus,
    selectPolygon,
    setAllPolygonsVisibility,
    togglePolygonVisibility,
} from "../app.js";
import {
    filterPolygons,
    getRealPolygons,
    sortPolygons,
} from "../polygon-utils.js";
import { ClassesHandler } from "./classes-handler.js";
import { onStateChange } from "../events.js";

const polygonsListEl = document.querySelector("#polygons-list");
const polygonsCountEl = document.querySelector("#polygons-count");
const filterClassSelect = document.querySelector("#polygons-filter-class");
const sortSelect = document.querySelector("#polygons-sort");
const toggleAllBtn = document.querySelector("#polygons-toggle-all-visibility");
const imagesCountEl = document.querySelector("#images-count");
const imageListEl = document.querySelector(".image-list");

const state = {
    className: "all",
    sortBy: "index",
};

function getSortedClasses() {
    const all = ClassesHandler.all || [];
    const def = all.find((c) => c.name === "default") || ClassesHandler.default;
    const others = all
        .filter((c) => c.name !== "default")
        .sort((a, b) => a.name.localeCompare(b.name, "pt"));
    return [def, ...others];
}

function updateClassFilterOptions(entries) {
    if (!filterClassSelect) {
        return;
    }

    const usedNames = new Set(
        entries.map((entry) => entry.polygon.class?.name).filter(Boolean)
    );
    const allClasses = getSortedClasses();
    const classNames = allClasses.map((c) => c.name);
    for (const used of usedNames) {
        if (!classNames.includes(used)) {
            classNames.push(used);
        }
    }

    if (state.className !== "all" && !classNames.includes(state.className)) {
        state.className = "all";
    }

    filterClassSelect.textContent = "";

    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = "Todas as classes";
    filterClassSelect.append(allOption);

    for (const name of classNames) {
        const count = entries.filter(
            (entry) => entry.polygon.class?.name === name
        ).length;
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = count > 0 ? `${name} (${count})` : name;
        filterClassSelect.append(opt);
    }

    filterClassSelect.value = state.className;
}

function updateToggleAllButton(entries) {
    if (!toggleAllBtn) {
        return;
    }

    if (entries.length === 0) {
        toggleAllBtn.disabled = true;
        toggleAllBtn.title = "Nenhum polígono nesta imagem";
        toggleAllBtn.setAttribute("aria-label", "Ocultar todos os polígonos");
        toggleAllBtn.innerHTML = '<i class="bi bi-eye"></i>';
        return;
    }

    const anyVisible = entries.some((entry) => !entry.polygon.hidden);
    toggleAllBtn.disabled = false;
    toggleAllBtn.dataset.nextHidden = anyVisible ? "true" : "false";
    toggleAllBtn.title = anyVisible
        ? "Ocultar todos os polígonos"
        : "Mostrar todos os polígonos";
    toggleAllBtn.setAttribute("aria-label", toggleAllBtn.title);
    toggleAllBtn.innerHTML = anyVisible
        ? '<i class="bi bi-eye"></i>'
        : '<i class="bi bi-eye-slash"></i>';
}

function updateImagesCount() {
    if (!imagesCountEl || !imageListEl) {
        return;
    }
    imagesCountEl.textContent = String(imageListEl.children.length);
}

function buildPolygonItem(entry, sortedClasses) {
    const { polygon, index } = entry;
    const isSelected = focus.polygon === polygon;
    const isHidden = Boolean(polygon.hidden);
    const pointCount = polygon.points?.length || 0;
    const className = polygon.class?.name || "default";
    const classColor = polygon.class?.color || "#38cb0b";
    const displayId = `#${index + 1}`;

    const li = document.createElement("li");
    li.className = "polygon-row";
    if (isSelected) {
        li.classList.add("active-polygon-row");
    }
    if (isHidden) {
        li.classList.add("polygon-hidden");
    }

    const selectBtn = document.createElement("button");
    selectBtn.type = "button";
    selectBtn.className = "polygon-row-select";
    selectBtn.title = isHidden
        ? `Mostrar e selecionar polígono ${displayId} (${className})`
        : `Selecionar polígono ${displayId} no canvas`;
    selectBtn.setAttribute(
        "aria-label",
        `Selecionar polígono ${displayId}, classe ${className}, ${pointCount} bolinhas`
    );
    selectBtn.setAttribute("aria-pressed", String(isSelected));
    selectBtn.onclick = () => selectPolygon(polygon);

    const swatch = document.createElement("span");
    swatch.className = "class-swatch";
    swatch.style.backgroundColor = classColor;
    swatch.setAttribute("aria-hidden", "true");

    const titleWrap = document.createElement("span");
    titleWrap.className = "polygon-row-title";

    const indexEl = document.createElement("span");
    indexEl.className = "polygon-row-index";
    indexEl.textContent = displayId;

    const nameEl = document.createElement("span");
    nameEl.className = "polygon-row-name";
    nameEl.textContent = className;

    titleWrap.append(indexEl, nameEl);

    const ptsBadge = document.createElement("span");
    ptsBadge.className = "polygon-points-badge";
    if (pointCount < 3) {
        ptsBadge.classList.add("is-draft");
        ptsBadge.textContent = `${pointCount} pts`;
        ptsBadge.title = "Rascunho (mínimo de 3 bolinhas)";
    } else {
        ptsBadge.textContent = `${pointCount} pts`;
        ptsBadge.title = `${pointCount} bolinhas`;
    }

    selectBtn.append(swatch, titleWrap, ptsBadge);

    const actions = document.createElement("div");
    actions.className = "polygon-row-actions";

    const classSelect = document.createElement("select");
    classSelect.className = "polygon-class-select";
    classSelect.title = `Trocar classe do polígono ${displayId}`;
    classSelect.setAttribute(
        "aria-label",
        `Trocar classe do polígono ${displayId}`
    );

    let hasCurrentClass = false;
    for (const clss of sortedClasses) {
        const option = document.createElement("option");
        option.value = clss.name;
        option.textContent = clss.name;
        if (clss.name === className) {
            hasCurrentClass = true;
        }
        classSelect.append(option);
    }
    if (!hasCurrentClass) {
        const option = document.createElement("option");
        option.value = className;
        option.textContent = className;
        classSelect.append(option);
    }
    classSelect.value = className;
    classSelect.onchange = (e) => {
        const targetClass = ClassesHandler.get(e.target.value);
        changePolygonClass(polygon, targetClass);
    };

    const visibilityBtn = document.createElement("button");
    visibilityBtn.type = "button";
    visibilityBtn.className = "btn side-icon-btn";
    visibilityBtn.title = isHidden
        ? `Mostrar polígono ${displayId}`
        : `Ocultar polígono ${displayId}`;
    visibilityBtn.setAttribute("aria-label", visibilityBtn.title);
    visibilityBtn.setAttribute("aria-pressed", String(isHidden));
    visibilityBtn.innerHTML = isHidden
        ? '<i class="bi bi-eye-slash"></i>'
        : '<i class="bi bi-eye"></i>';
    visibilityBtn.onclick = () => togglePolygonVisibility(polygon);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn side-icon-btn btn-danger";
    deleteBtn.title = `Excluir polígono ${displayId}`;
    deleteBtn.setAttribute("aria-label", `Excluir polígono ${displayId}`);
    deleteBtn.innerHTML = '<i class="bi bi-trash"></i>';
    deleteBtn.onclick = () => deletePolygon(polygon);

    actions.append(classSelect, visibilityBtn, deleteBtn);

    li.append(selectBtn, actions);
    return li;
}

export function renderPolygonsPanel(reason = "update") {
    if (!polygonsListEl) {
        return;
    }

    if (reason === "image") {
        state.className = "all";
    }

    updateImagesCount();

    const entries = focus.image ? getRealPolygons(focus.image.annotations) : [];

    if (polygonsCountEl) {
        polygonsCountEl.textContent = String(entries.length);
    }

    updateClassFilterOptions(entries);
    updateToggleAllButton(entries);

    polygonsListEl.textContent = "";

    if (!focus.image) {
        const empty = document.createElement("li");
        empty.className = "polygons-empty-state";
        empty.textContent =
            "Nenhuma imagem aberta. Use Arquivos ou arraste imagens para começar.";
        polygonsListEl.append(empty);
        return;
    }

    if (entries.length === 0) {
        const empty = document.createElement("li");
        empty.className = "polygons-empty-state";
        empty.textContent =
            "Nenhum polígono nesta imagem. Clique no canvas para criar um novo.";
        polygonsListEl.append(empty);
        return;
    }

    const filtered = filterPolygons(entries, {
        className: state.className,
    });
    const sorted = sortPolygons(filtered, state.sortBy);

    if (sorted.length === 0) {
        const empty = document.createElement("li");
        empty.className = "polygons-empty-state";
        empty.textContent = "Nenhum polígono para o filtro selecionado.";
        polygonsListEl.append(empty);
        return;
    }

    const sortedClasses = getSortedClasses();
    const fragment = new DocumentFragment();

    for (const entry of sorted) {
        fragment.append(buildPolygonItem(entry, sortedClasses));
    }

    polygonsListEl.append(fragment);

    if (reason === "focus-polygon") {
        const activeRow = polygonsListEl.querySelector(".active-polygon-row");
        activeRow?.scrollIntoView({ block: "nearest" });
    }
}

filterClassSelect?.addEventListener("change", (e) => {
    state.className = e.target.value;
    renderPolygonsPanel("filter");
});

sortSelect?.addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderPolygonsPanel("sort");
});

toggleAllBtn?.addEventListener("click", () => {
    const nextHidden = toggleAllBtn.dataset.nextHidden === "true";
    setAllPolygonsVisibility(nextHidden);
});

if (imageListEl && typeof MutationObserver === "function") {
    const observer = new MutationObserver(updateImagesCount);
    observer.observe(imageListEl, { childList: true });
}

onStateChange(renderPolygonsPanel);
renderPolygonsPanel("init");
