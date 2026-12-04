import * as hist from "../history.js";
import { focusCanvas, render } from "../renderer";
import { resamplePolygon, simplifyClosedPolygon } from "../polygon-points.js";
import { ClassesHandler } from "./classes-handler.js";
import { SettingsHandler } from "./settings-handler.js";
import { focus } from "../app.js";
import { modalToggle } from "../utils.js";
import { setUiPolyLength } from "./infos-handler.js";

const MIN_POINTS = 3;
const MAX_POINTS = 500;

const modal = document.querySelector("#points-manager-modal");
const openHeaderBtn = document.querySelector("#points-manager-button");
const openFooterBtn = document.querySelector("#obj-length-button");
const closeBtn = document.querySelector("#close-points-modal");

const statusText = document.querySelector("#points-status-text");
const limitBadge = document.querySelector("#points-limit-badge");
const limitWarning = document.querySelector("#points-limit-warning");

const targetInput = document.querySelector("#points-target-input");
const targetRange = document.querySelector("#points-target-range");
const dec5Btn = document.querySelector("#points-dec-5");
const dec1Btn = document.querySelector("#points-dec-1");
const inc1Btn = document.querySelector("#points-inc-1");
const inc5Btn = document.querySelector("#points-inc-5");
const halfBtn = document.querySelector("#points-half-btn");
const doubleBtn = document.querySelector("#points-double-btn");
const presetButtons = document.querySelectorAll(".points-preset-btn");
const applyCountBtn = document.querySelector("#apply-points-count");

const simplifyRange = document.querySelector("#simplify-epsilon-range");
const simplifyEpsilonValue = document.querySelector("#simplify-epsilon-value");
const simplifyPreviewCount = document.querySelector("#simplify-preview-count");
const applySimplifyBtn = document.querySelector("#apply-simplify-points");

const currentClassNameEl = document.querySelector("#points-current-class-name");
const classLimitInput = document.querySelector("#points-class-limit-input");
const saveClassLimitBtn = document.querySelector("#save-class-limit-btn");
const globalLimitInput = document.querySelector("#points-global-limit-input");
const saveGlobalLimitBtn = document.querySelector("#save-global-limit-btn");

function getSelectedPolygon() {
    return focus.polygon && focus.polygon.points?.length >= MIN_POINTS
        ? focus.polygon
        : null;
}

function getActiveClass() {
    return (
        focus.polygon?.class || ClassesHandler.current || ClassesHandler.default
    );
}

function getEffectiveLimit(clss) {
    if (clss?.limit) {
        return { value: clss.limit, source: `classe "${clss.name}"` };
    }
    if (SettingsHandler.defaultPointLimit) {
        return {
            value: SettingsHandler.defaultPointLimit,
            source: "limite global",
        };
    }
    return null;
}

function clampTarget(value) {
    const num = parseInt(value, 10);
    if (Number.isNaN(num)) {
        return MIN_POINTS;
    }
    return Math.max(MIN_POINTS, Math.min(MAX_POINTS, num));
}

function updateLimitWarning() {
    const target = clampTarget(targetInput.value);
    const effective = getEffectiveLimit(getActiveClass());

    if (effective && target > effective.value) {
        limitWarning.textContent = `Atenção: ${target} excede o limite configurado (${effective.value} — ${effective.source}).`;
        limitWarning.classList.remove("hide");
    } else {
        limitWarning.classList.add("hide");
    }
}

function setTargetCount(value) {
    const clamped = clampTarget(value);
    targetInput.value = String(clamped);
    targetRange.value = String(Math.min(clamped, Number(targetRange.max)));
    updateLimitWarning();
}

function updateSimplifyPreview() {
    const eps = parseFloat(simplifyRange.value) || 0.5;
    simplifyEpsilonValue.textContent = `${eps.toFixed(1)} px`;

    const poly = getSelectedPolygon();
    if (!poly) {
        simplifyPreviewCount.textContent = "-";
        return;
    }

    const preview = simplifyClosedPolygon(poly.points, eps);
    simplifyPreviewCount.textContent = String(preview.length);
}

function setPolygonControlsEnabled(enabled) {
    const controls = [
        targetInput,
        targetRange,
        dec5Btn,
        dec1Btn,
        inc1Btn,
        inc5Btn,
        halfBtn,
        doubleBtn,
        applyCountBtn,
        simplifyRange,
        applySimplifyBtn,
        ...presetButtons,
    ];

    for (const el of controls) {
        el.disabled = !enabled;
    }
}

function refreshModalState() {
    const poly = getSelectedPolygon();
    const clss = getActiveClass();
    const effective = getEffectiveLimit(clss);

    currentClassNameEl.textContent = clss.name;
    classLimitInput.value = clss.limit ? String(clss.limit) : "";
    globalLimitInput.value = SettingsHandler.defaultPointLimit
        ? String(SettingsHandler.defaultPointLimit)
        : "";

    limitBadge.textContent = effective
        ? `Limite efetivo: ${effective.value} (${effective.source})`
        : "Sem limite de bolinhas";

    if (poly) {
        const count = poly.points.length;
        statusText.textContent = `Polígono selecionado · Classe: ${poly.class.name} · ${count} bolinhas`;
        setPolygonControlsEnabled(true);
        setTargetCount(count);
    } else if (focus.polygon) {
        statusText.textContent = `Polígono com apenas ${focus.polygon.points.length} ponto(s). Adicione ao menos 3 bolinhas para ajustar.`;
        setPolygonControlsEnabled(false);
        limitWarning.classList.add("hide");
    } else {
        statusText.textContent =
            "Nenhum polígono selecionado. Clique em um polígono no canvas para ajustar suas bolinhas.";
        setPolygonControlsEnabled(false);
        limitWarning.classList.add("hide");
    }

    updateSimplifyPreview();
}

function applyNewPoints(newPoints) {
    const poly = getSelectedPolygon();
    if (!poly || !focus.image) {
        return;
    }

    hist.push(focus.image, poly);
    poly.points = newPoints;
    poly.dirty = true;
    focus.point = null;
    focus.image.saved = false;

    setUiPolyLength(poly.points.length);
    focusCanvas();
    render();
    refreshModalState();
}

function handleApplyResample() {
    const poly = getSelectedPolygon();
    if (!poly) {
        return;
    }

    const target = clampTarget(targetInput.value);
    const resampled = resamplePolygon(poly.points, target);
    applyNewPoints(resampled);
}

function handleApplySimplify() {
    const poly = getSelectedPolygon();
    if (!poly) {
        return;
    }

    const eps = parseFloat(simplifyRange.value) || 0.5;
    const simplified = simplifyClosedPolygon(poly.points, eps);
    applyNewPoints(simplified);
}

function parseOptionalLimit(rawValue) {
    const trimmed = String(rawValue ?? "").trim();
    if (!trimmed) {
        return { valid: true, value: undefined };
    }
    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < MIN_POINTS) {
        return { valid: false, value: undefined };
    }
    return { valid: true, value: parsed };
}

function handleSaveClassLimit() {
    const result = parseOptionalLimit(classLimitInput.value);
    if (!result.valid) {
        alert("Informe um limite maior ou igual a 3 (ou deixe vazio para sem limite).");
        return;
    }

    const clss = getActiveClass();
    ClassesHandler.updateLimit(clss.name, result.value);
    refreshModalState();
}

function handleSaveGlobalLimit() {
    const result = parseOptionalLimit(globalLimitInput.value);
    if (!result.valid) {
        alert("Informe um limite global maior ou igual a 3 (ou deixe vazio para sem limite).");
        return;
    }

    SettingsHandler.setDefaultPointLimit(result.value);
    refreshModalState();
}

function openModal() {
    refreshModalState();
    modalToggle(modal);
}

openHeaderBtn.addEventListener("click", openModal);
openFooterBtn.addEventListener("click", openModal);
closeBtn.addEventListener("click", () => modalToggle(modal));

targetInput.addEventListener("input", () => setTargetCount(targetInput.value));
targetRange.addEventListener("input", () => setTargetCount(targetRange.value));

dec5Btn.addEventListener("click", () =>
    setTargetCount(clampTarget(targetInput.value) - 5)
);
dec1Btn.addEventListener("click", () =>
    setTargetCount(clampTarget(targetInput.value) - 1)
);
inc1Btn.addEventListener("click", () =>
    setTargetCount(clampTarget(targetInput.value) + 1)
);
inc5Btn.addEventListener("click", () =>
    setTargetCount(clampTarget(targetInput.value) + 5)
);
halfBtn.addEventListener("click", () =>
    setTargetCount(Math.round(clampTarget(targetInput.value) / 2))
);
doubleBtn.addEventListener("click", () =>
    setTargetCount(clampTarget(targetInput.value) * 2)
);

presetButtons.forEach((btn) => {
    btn.addEventListener("click", () => setTargetCount(btn.dataset.count));
});

applyCountBtn.addEventListener("click", handleApplyResample);
simplifyRange.addEventListener("input", updateSimplifyPreview);
applySimplifyBtn.addEventListener("click", handleApplySimplify);
saveClassLimitBtn.addEventListener("click", handleSaveClassLimit);
saveGlobalLimitBtn.addEventListener("click", handleSaveGlobalLimit);
