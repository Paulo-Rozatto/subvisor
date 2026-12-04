import * as hist from "../history.js";
import { IMAGE_LIST, focus } from "../app";
import { PermissionError, getStore, onPermissionGranted } from "../storage";
import { focusCanvas, render } from "../renderer";
import { emitStateChange } from "../events.js";
import { modalToggle } from "../utils";

const defaultClass = {
    name: "default",
    color: "#38cb0b",
    enumerate: false,
    fill: true,
    stroke: false,
};

// Lista de cores padrao
const COLORS = [
    "#e6194B",
    "#ffe119",
    "#4363d8",
    "#f58231",
    "#42d4f4",
    "#f032e6",
    "#fabed4",
    "#469990",
    "#dcbeff",
    "#9A6324",
    "#fffac8",
    "#800000",
    "#aaffc3",
    "#000075",
    "#a9a9a9",
];

let currentClass = defaultClass;
let classes = [defaultClass];
let editingClass = null;
let configDirty = false;

const classesWrapper = document.querySelector("#classes-wrapper");
const classesDisplay = document.querySelector("#classes-display");
const classesSelect = document.querySelector("#classes-select");
const classesOptions = document.querySelector("#classes-options");
const classesModal = document.querySelector("#new-class-modal");
const classesManageList = document.querySelector("#classes-manage-list");
const classFormTitle = document.querySelector("#class-form-title");
const saveClassButton = document.querySelector("#save-new-class");
const cancelEditButton = document.querySelector("#cancel-edit-class");
const closeClassesModalButton = document.querySelector("#close-classes-modal");
const openFromSelectButton = document.querySelector(
    "#open-manage-classes-from-select"
);

const classNameInput = document.querySelector("#input-class-name");
const classColorInput = document.querySelector("#input-class-color");
const pointLimitInput = document.querySelector("#input-point-limit");
const enumerateCheckbox = document.querySelector("#check-enumerate");

// grava as classes no dataset aberto (config.json), seja ele do servidor ou de
// uma pasta arrastada. Sem dataset aberto nao ha onde gravar.
async function persistClasses() {
    const store = getStore();

    if (!store) {
        return;
    }

    configDirty = true;

    try {
        await store.saveConfig({ classes });
        configDirty = false;
    } catch (e) {
        // sem permissao: o storage ja avisa e refaz o pedido depois
        if (!(e instanceof PermissionError)) {
            console.error("ERRO: falha ao salvar as classes", e);
        }
    }
}

onPermissionGranted(() => {
    if (configDirty) {
        persistClasses();
    }
});

function getDefaultClass() {
    return classes.find((c) => c.name === "default") || defaultClass;
}

function getNextAutoColor() {
    const usedColors = classes.map((c) => c.color.toLowerCase());
    let color = COLORS.find((c) => !usedColors.includes(c.toLowerCase()));

    if (!color) {
        color = COLORS.shift();
        COLORS.push(color);
    }

    return color;
}

function resetClassForm() {
    editingClass = null;
    classFormTitle.innerText = "Nova classe";
    saveClassButton.innerText = "Adicionar classe";
    cancelEditButton.classList.add("hide");
    classNameInput.disabled = false;
    classNameInput.value = "";
    classColorInput.value = getNextAutoColor();
    pointLimitInput.value = "";
    enumerateCheckbox.checked = false;
}

export function setCurrentClass(newClass) {
    if (newClass === "" || newClass === "default") {
        const def = getDefaultClass();
        classesDisplay.innerText = "default";
        currentClass = def;
        return;
    }

    const clss = classes.find((c) => c.name === newClass);
    if (!clss) {
        return;
    }

    currentClass = clss;
    classesDisplay.innerText = clss.name;
}

function applyClassSelection(className) {
    const previousName = currentClass?.name;
    setCurrentClass(className);

    if (currentClass && focus.polygon && focus.polygon.class !== currentClass) {
        if (focus.image) {
            hist.push(focus.image, focus.polygon);
            focus.image.saved = false;
        }
        focus.polygon.class = currentClass;
        emitStateChange("class-change");
        focusCanvas();
        render();
    } else if (previousName !== currentClass?.name) {
        emitStateChange("class-select");
        render();
    }
}

function swithClass() {
    if (classesOptions.value === currentClass?.name) {
        return;
    }

    applyClassSelection(classesOptions.value);
}

function selectClassOption(event) {
    classesSelect.classList.add("hide");
    classesOptions.value = event.target.innerText;
    swithClass();
}

function countUsageInCurrentImage(clss) {
    const annotations = focus.image?.annotations;
    if (!annotations) {
        return 0;
    }
    return annotations.filter(
        (poly) => poly.class === clss || poly.class?.name === clss.name
    ).length;
}

function countUsageAcrossImages(clss) {
    let total = 0;
    for (const img of IMAGE_LIST) {
        for (const poly of img.annotations || []) {
            if (poly.class === clss || poly.class?.name === clss.name) {
                total++;
            }
        }
    }
    return total;
}

function rebuildClassesDropdown() {
    classesOptions.textContent = "";

    const fragment = new DocumentFragment();

    const defaultEl = document.createElement("li");
    defaultEl.innerText = "default";
    defaultEl.onclick = selectClassOption;
    fragment.append(defaultEl);

    const sorted = [...classes].sort((a, b) => a.name.localeCompare(b.name));
    for (const clss of sorted) {
        if (clss.name === "default") {
            continue;
        }

        const element = document.createElement("li");
        element.innerText = clss.name;
        element.onclick = selectClassOption;
        fragment.append(element);
    }

    classesOptions.append(fragment);
}

function startEditingClass(clss) {
    editingClass = clss;
    classFormTitle.innerText = `Editando: ${clss.name}`;
    saveClassButton.innerText = "Salvar alterações";
    cancelEditButton.classList.remove("hide");

    classNameInput.value = clss.name;
    classNameInput.disabled = clss.name === "default";
    classColorInput.value = clss.color || "#38cb0b";
    pointLimitInput.value = clss.limit ? String(clss.limit) : "";
    enumerateCheckbox.checked = Boolean(clss.enumerate);

    if (!classNameInput.disabled) {
        classNameInput.focus();
    } else {
        pointLimitInput.focus();
    }
}

function deleteClass(clss) {
    if (clss.name === "default") {
        return;
    }

    const usageCount = countUsageAcrossImages(clss);
    const message =
        usageCount > 0
            ? `A classe "${clss.name}" está em uso em ${usageCount} polígono(s). ` +
              'Eles serão movidos para a classe "default". Deseja excluir?'
            : `Deseja excluir a classe "${clss.name}"?`;

    if (!confirm(message)) {
        return;
    }

    const def = getDefaultClass();

    for (const img of IMAGE_LIST) {
        let changed = false;
        for (const poly of img.annotations || []) {
            if (poly.class === clss || poly.class?.name === clss.name) {
                poly.class = def;
                changed = true;
            }
        }
        if (changed) {
            img.saved = false;
        }
    }

    classes = classes.filter((c) => c !== clss);

    if (currentClass === clss || currentClass?.name === clss.name) {
        setCurrentClass("default");
    }

    if (editingClass === clss) {
        resetClassForm();
    }

    rebuildClassesDropdown();
    renderManageClassesList();
    persistClasses();
    emitStateChange("classes-updated");
    render();
}

function renderManageClassesList() {
    classesManageList.textContent = "";

    const fragment = new DocumentFragment();
    const sorted = [
        getDefaultClass(),
        ...classes
            .filter((c) => c.name !== "default")
            .sort((a, b) => a.name.localeCompare(b.name)),
    ];

    for (const clss of sorted) {
        const isActive = currentClass?.name === clss.name;
        const count = countUsageInCurrentImage(clss);

        const li = document.createElement("li");
        if (isActive) {
            li.classList.add("active-class-row");
        }

        const info = document.createElement("div");
        info.classList.add("class-row-info");
        info.title = "Clique para selecionar esta classe";
        info.onclick = () => {
            applyClassSelection(clss.name);
            renderManageClassesList();
        };

        const swatch = document.createElement("span");
        swatch.classList.add("class-swatch");
        swatch.style.backgroundColor = clss.color;
        info.append(swatch);

        const nameEl = document.createElement("span");
        nameEl.classList.add("class-row-name");
        nameEl.innerText = clss.name;
        info.append(nameEl);

        if (isActive) {
            const activeBadge = document.createElement("span");
            activeBadge.classList.add("class-badge", "class-badge-active");
            activeBadge.innerText = "Ativa";
            info.append(activeBadge);
        }

        const limitBadge = document.createElement("span");
        limitBadge.classList.add("class-badge");
        limitBadge.innerText = clss.limit
            ? `Limite: ${clss.limit}`
            : "Sem limite";
        info.append(limitBadge);

        if (clss.enumerate) {
            const enumBadge = document.createElement("span");
            enumBadge.classList.add("class-badge");
            enumBadge.innerText = "Enumerada";
            info.append(enumBadge);
        }

        if (focus.image) {
            const countBadge = document.createElement("span");
            countBadge.classList.add("class-badge");
            countBadge.innerText = `${count} obj`;
            info.append(countBadge);
        }

        const actions = document.createElement("div");
        actions.classList.add("class-row-actions");

        const selectBtn = document.createElement("button");
        selectBtn.type = "button";
        selectBtn.classList.add("btn");
        selectBtn.title = "Selecionar classe";
        selectBtn.innerHTML = '<i class="bi bi-check2-circle"></i>';
        selectBtn.onclick = () => {
            applyClassSelection(clss.name);
            renderManageClassesList();
        };
        actions.append(selectBtn);

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.classList.add("btn");
        editBtn.title = "Editar classe";
        editBtn.innerHTML = '<i class="bi bi-pencil"></i>';
        editBtn.onclick = () => startEditingClass(clss);
        actions.append(editBtn);

        if (clss.name !== "default") {
            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.classList.add("btn", "btn-danger");
            deleteBtn.title = "Excluir classe";
            deleteBtn.innerHTML = '<i class="bi bi-trash"></i>';
            deleteBtn.onclick = () => deleteClass(clss);
            actions.append(deleteBtn);
        }

        li.append(info, actions);
        fragment.append(li);
    }

    classesManageList.append(fragment);
}

function openClassesModal() {
    classesSelect.classList.add("hide");
    classesOptions.value = currentClass?.name || "";
    resetClassForm();
    renderManageClassesList();
    modalToggle(classesModal);
}

function createNewClass(newClass) {
    classes.push(newClass);

    persistClasses();
    rebuildClassesDropdown();
}

function parseOptionalLimit(rawValue) {
    const trimmed = String(rawValue ?? "").trim();
    if (!trimmed) {
        return { valid: true, value: undefined };
    }

    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 3) {
        return { valid: false, value: undefined };
    }

    return { valid: true, value: parsed };
}

function saveNewClass(event) {
    event.preventDefault();
    const missing = [];

    for (const field of [classNameInput, classColorInput]) {
        if (!field.value.trim()) {
            missing.push(
                document.querySelector(`[for="${field.id}"]`).innerText
            );
        }
    }

    if (missing.length > 0) {
        alert("Os seguintes campos são obrigatórios: " + missing.join(", "));
        return;
    }

    const limitResult = parseOptionalLimit(pointLimitInput.value);
    if (!limitResult.valid) {
        alert(
            "O limite de bolinhas (pontos) deve ser um número maior ou igual a 3."
        );
        return;
    }

    const className = classNameInput.value.trim();

    if (editingClass) {
        const duplicate = classes.find(
            (c) => c !== editingClass && c.name === className
        );
        if (duplicate) {
            alert(`Já existe outra classe com o nome "${className}".`);
            return;
        }

        const oldName = editingClass.name;
        if (editingClass.name !== "default") {
            editingClass.name = className;
        }
        editingClass.color = classColorInput.value;
        editingClass.limit = limitResult.value;
        editingClass.enumerate = enumerateCheckbox.checked;
        editingClass.fill = true;
        editingClass.stroke = false;

        if (oldName !== editingClass.name) {
            for (const img of IMAGE_LIST) {
                const usesClass = (img.annotations || []).some(
                    (poly) =>
                        poly.class === editingClass ||
                        poly.class?.name === oldName
                );
                if (usesClass) {
                    img.saved = false;
                }
            }
        }

        if (currentClass === editingClass) {
            classesDisplay.innerText = editingClass.name;
        }

        rebuildClassesDropdown();
        persistClasses();
        resetClassForm();
        renderManageClassesList();
        emitStateChange("classes-updated");
        render();
        return;
    }

    const existingClass = classes.find((c) => c.name === className);
    if (existingClass) {
        alert(
            `A classe "${className}" já existe. Clique no ícone de editar (lápis) na lista para alterá-la.`
        );
        return;
    }

    createNewClass({
        name: className,
        color: classColorInput.value,
        limit: limitResult.value,
        enumerate: enumerateCheckbox.checked,
        fill: true,
        stroke: false,
    });

    applyClassSelection(className);
    resetClassForm();
    renderManageClassesList();
    emitStateChange("classes-updated");
}

function toggleClassesOptions() {
    classesSelect.classList.toggle("hide");
}

function closeClassesOptions(event) {
    if (
        event.target !== classesWrapper &&
        !classesWrapper.contains(event.target) &&
        event.target !== classesSelect &&
        !classesSelect.contains(event.target)
    ) {
        classesSelect.classList.add("hide");
    }
}

function filterClassesOptions(event) {
    const searchString = event.target.value.toLowerCase();

    for (const option of classesOptions.children) {
        if (option.innerText.toLowerCase().indexOf(searchString) === -1) {
            option.classList.add("hide");
        } else {
            option.classList.remove("hide");
        }
    }
}

function setClasses(newClasses) {
    classes = Array.isArray(newClasses) ? [...newClasses] : [];

    const idx = classes.findIndex((c) => c.name === "default");
    if (idx === -1) {
        classes.push(defaultClass);
    }

    rebuildClassesDropdown();
    emitStateChange("classes-updated");
}

function push(newClass) {
    classes.push(newClass);
    rebuildClassesDropdown();
    persistClasses();
    emitStateChange("classes-updated");
}

function updateLimit(className, limit) {
    const target = classes.find((c) => c.name === className);
    if (!target) {
        return false;
    }

    target.limit = limit || undefined;
    persistClasses();
    if (!classesModal.classList.contains("hide")) {
        renderManageClassesList();
    }
    emitStateChange("classes-updated");
    return true;
}

classesWrapper.addEventListener("click", toggleClassesOptions);
document
    .querySelector("#add-class-button")
    .addEventListener("click", openClassesModal);
openFromSelectButton.addEventListener("click", openClassesModal);
closeClassesModalButton.addEventListener("click", () =>
    modalToggle(classesModal)
);
cancelEditButton.addEventListener("click", resetClassForm);
saveClassButton.addEventListener("click", saveNewClass);
document
    .querySelector("#class-search-input")
    .addEventListener("keyup", filterClassesOptions);

document.addEventListener("pointerdown", closeClassesOptions);

rebuildClassesDropdown();

export const ClassesHandler = {
    setClasses,
    push,
    updateLimit,
    openModal: openClassesModal,

    get current() {
        return currentClass;
    },
    set current(newClass) {
        setCurrentClass(newClass);
    },

    get default() {
        return getDefaultClass();
    },

    get all() {
        return classes;
    },

    get list() {
        return Object.keys(classes);
    },

    get(className) {
        if (!className || !className.trim().length) {
            return getDefaultClass();
        }

        let annotationClass = classes.find((c) => c.name === className);

        if (!annotationClass) {
            annotationClass = {
                name: className.trim(),
                color: getNextAutoColor(),
                enumerate: enumerateCheckbox.checked,
                fill: true,
                stroke: false,
            };

            createNewClass(annotationClass);
        }

        return annotationClass;
    },
};
