import * as hist from "../history.js";
import {
    DEFAULT_MAX_POINTS,
    DEFAULT_MIN_POINTS,
    clampPointTarget,
    getEffectivePointLimit,
    parseOptionalPointLimit,
} from "../polygon-utils.js";
import { closeActiveModal, modalToggle } from "../utils.js";
import { emitStateChange, onStateChange } from "../events.js";
import { focusCanvas, render } from "../renderer.js";
import { resamplePolygon, simplifyClosedPolygon } from "../polygon-points.js";
import { ClassesHandler } from "./classes-handler.js";
import { SettingsHandler } from "./settings-handler.js";
import { focus } from "../app.js";
import { setUiPolyLength } from "./infos-handler.js";
import { showToast } from "../toast.js";

const modal = document.querySelector("#points-manager-modal");
const openHeaderBtn = document.querySelector("#points-manager-button");
const openFooterBtn = document.querySelector("#obj-length-button");
const closeBtn = document.querySelector("#close-points-modal");

const feedbackEl = document.querySelector("#points-feedback");
const statusSwatch = document.querySelector("#points-status-swatch");
const statusTitle = document.querySelector("#points-status-title");
const statusText = document.querySelector("#points-status-text");
const currentCountBadge = document.querySelector("#points-current-count-badge");
const limitBadge = document.querySelector("#points-limit-badge");
const limitWarning = document.querySelector("#points-limit-warning");

const resampleSection = document.querySelector("#points-resample-section");
const resampleDisabledReason = document.querySelector(
    "#points-resample-disabled-reason"
);
const resampleHint = document.querySelector("#points-resample-hint");
const deltaBadge = document.querySelector("#points-delta-badge");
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

const simplifySection = document.querySelector("#points-simplify-section");
const simplifyDisabledReason = document.querySelector(
    "#points-simplify-disabled-reason"
);
const simplifyBtnReason = document.querySelector("#points-simplify-btn-reason");
const simplifyRange = document.querySelector("#simplify-epsilon-range");
const simplifyEpsilonValue = document.querySelector("#simplify-epsilon-value");
const simplifyPreviewCount = document.querySelector("#simplify-preview-count");
const simplifyPreviewDelta = document.querySelector("#simplify-preview-delta");
const applySimplifyBtn = document.querySelector("#apply-simplify-points");

const currentClassNameEl = document.querySelector("#points-current-class-name");
const classLimitInput = document.querySelector("#points-class-limit-input");
const saveClassLimitBtn = document.querySelector("#save-class-limit-btn");
const clearClassLimitBtn = document.querySelector("#clear-class-limit-btn");
const globalLimitInput = document.querySelector("#points-global-limit-input");
const saveGlobalLimitBtn = document.querySelector("#save-global-limit-btn");
const clearGlobalLimitBtn = document.querySelector("#clear-global-limit-btn");

let feedbackTimer = null;

function showInlineFeedback(message, type = "success") {
    if (!feedbackEl) {
        return;
    }

    const icons = {
        success: "bi-check-circle-fill",
        error: "bi-exclamation-triangle-fill",
        warning: "bi-exclamation-circle-fill",
    };

    feedbackEl.textContent = "";
    const icon = document.createElement("i");
    icon.className = `bi ${icons[type] || "bi-info-circle-fill"}`;
    icon.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.textContent = message;

    feedbackEl.append(icon, text);
    feedbackEl.className = `modal-feedback is-${type}`;
    feedbackEl.setAttribute("role", type === "error" ? "alert" : "status");

    clearTimeout(feedbackTimer);
    if (type === "success") {
        feedbackTimer = setTimeout(() => {
            feedbackEl.classList.add("hide");
        }, 4000);
    }
}

function clearInlineFeedback() {
    clearTimeout(feedbackTimer);
    if (feedbackEl) {
        feedbackEl.classList.add("hide");
        feedbackEl.textContent = "";
    }
}

function getSelectedPolygon() {
    return focus.polygon && focus.polygon.points?.length >= DEFAULT_MIN_POINTS
        ? focus.polygon
        : null;
}

function getActiveClass() {
    return (
        focus.polygon?.class || ClassesHandler.current || ClassesHandler.default
    );
}

function clampTarget(value) {
    return clampPointTarget(value, DEFAULT_MIN_POINTS, DEFAULT_MAX_POINTS);
}

function highlightMatchingPreset(target) {
    presetButtons.forEach((btn) => {
        const isMatch = Number(btn.dataset.count) === target;
        btn.classList.toggle("btn-selected", isMatch);
        btn.setAttribute("aria-pressed", String(isMatch));
    });
}

function updateLimitWarning() {
    const target = clampTarget(targetInput.value);
    const effective = getEffectivePointLimit(
        getActiveClass(),
        SettingsHandler.defaultPointLimit
    );

    if (effective && target > effective.value) {
        limitWarning.textContent = `Atenção: ${target} excede o limite configurado (${effective.value} — ${effective.source}).`;
        limitWarning.classList.remove("hide");
    } else {
        limitWarning.classList.add("hide");
    }
}

function updateResampleDelta(target) {
    const poly = getSelectedPolygon();
    if (!poly) {
        deltaBadge.textContent = "";
        resampleHint.textContent = "";
        return;
    }

    const current = poly.points.length;
    const diff = target - current;
    if (diff === 0) {
        deltaBadge.textContent = `${current} → ${target} (uniformizar)`;
        resampleHint.textContent =
            "Mantém a mesma quantidade redistribuindo as bolinhas uniformemente.";
    } else if (diff > 0) {
        deltaBadge.textContent = `${current} → ${target} (+${diff})`;
        resampleHint.textContent = `Adiciona ${diff} bolinha(s) distribuídas no contorno.`;
    } else {
        deltaBadge.textContent = `${current} → ${target} (${diff})`;
        resampleHint.textContent = `Reduz ${Math.abs(diff)} bolinha(s) mantendo o formato geral.`;
    }
}

function setTargetCount(value) {
    const clamped = clampTarget(value);
    targetInput.value = String(clamped);
    targetRange.value = String(Math.min(clamped, Number(targetRange.max)));
    highlightMatchingPreset(clamped);
    updateResampleDelta(clamped);
    updateLimitWarning();
}

function updateSimplifyPreview() {
    const eps = parseFloat(simplifyRange.value) || 0.5;
    simplifyEpsilonValue.textContent = `${eps.toFixed(1)} px`;

    const poly = getSelectedPolygon();
    if (!poly) {
        simplifyPreviewCount.textContent = "-";
        simplifyPreviewDelta.textContent = "";
        simplifyBtnReason.classList.add("hide");
        applySimplifyBtn.disabled = true;
        return;
    }

    const current = poly.points.length;
    if (current <= DEFAULT_MIN_POINTS) {
        simplifyPreviewCount.textContent = `${current} bolinhas`;
        simplifyPreviewDelta.textContent = "";
        simplifyRange.disabled = true;
        applySimplifyBtn.disabled = true;
        simplifyDisabledReason.textContent =
            "O polígono já está no mínimo de 3 bolinhas.";
        simplifyDisabledReason.classList.remove("hide");
        simplifySection.classList.add("is-disabled");
        simplifyBtnReason.classList.add("hide");
        return;
    }

    simplifyRange.disabled = false;
    simplifyDisabledReason.classList.add("hide");
    simplifySection.classList.remove("is-disabled");

    const preview = simplifyClosedPolygon(poly.points, eps);
    const removed = current - preview.length;
    simplifyPreviewCount.textContent = `${preview.length} bolinhas`;

    if (removed > 0) {
        simplifyPreviewDelta.textContent = ` (-${removed})`;
        applySimplifyBtn.disabled = false;
        simplifyBtnReason.classList.add("hide");
    } else {
        simplifyPreviewDelta.textContent = " (sem redução)";
        applySimplifyBtn.disabled = true;
        simplifyBtnReason.textContent =
            "Aumente a tolerância para reduzir bolinhas.";
        simplifyBtnReason.classList.remove("hide");
    }
}

function setResampleControlsEnabled(enabled) {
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
        ...presetButtons,
    ];

    for (const el of controls) {
        el.disabled = !enabled;
    }
}

function refreshModalState() {
    const poly = getSelectedPolygon();
    const clss = getActiveClass();
    const effective = getEffectivePointLimit(
        clss,
        SettingsHandler.defaultPointLimit
    );

    currentClassNameEl.textContent = clss.name;
    classLimitInput.value = clss.limit ? String(clss.limit) : "";
    globalLimitInput.value = SettingsHandler.defaultPointLimit
        ? String(SettingsHandler.defaultPointLimit)
        : "";
    clearClassLimitBtn.disabled = !clss.limit;
    clearGlobalLimitBtn.disabled = !SettingsHandler.defaultPointLimit;

    limitBadge.textContent = effective
        ? `Limite efetivo: ${effective.value} (${effective.source})`
        : "Sem limite de bolinhas";

    if (poly) {
        const count = poly.points.length;
        statusSwatch.style.backgroundColor = poly.class.color || "#38cb0b";
        statusSwatch.classList.remove("hide");
        statusTitle.textContent = `Polígono selecionado · classe "${poly.class.name}"`;
        statusText.textContent =
            "Alterações aplicadas podem ser desfeitas com Ctrl+Z.";
        currentCountBadge.textContent = `${count} bolinhas`;
        currentCountBadge.classList.remove("hide");

        resampleSection.classList.remove("is-disabled");
        resampleDisabledReason.classList.add("hide");
        setResampleControlsEnabled(true);
        setTargetCount(count);
    } else if (focus.polygon) {
        const count = focus.polygon.points.length;
        statusSwatch.style.backgroundColor =
            focus.polygon.class?.color || "#38cb0b";
        statusSwatch.classList.remove("hide");
        statusTitle.textContent = `Rascunho em edição · classe "${focus.polygon.class?.name || "default"}"`;
        statusText.textContent = `Apenas ${count} bolinha(s). Adicione ao menos 3 bolinhas para habilitar o ajuste.`;
        currentCountBadge.textContent = `${count}/3 pts`;
        currentCountBadge.classList.remove("hide");

        const reason = `Adicione pelo menos 3 bolinhas ao polígono atual (${count}/3) para habilitar esta ação.`;
        resampleSection.classList.add("is-disabled");
        resampleDisabledReason.textContent = reason;
        resampleDisabledReason.classList.remove("hide");
        simplifySection.classList.add("is-disabled");
        simplifyDisabledReason.textContent = reason;
        simplifyDisabledReason.classList.remove("hide");

        setResampleControlsEnabled(false);
        simplifyRange.disabled = true;
        applySimplifyBtn.disabled = true;
        limitWarning.classList.add("hide");
        deltaBadge.textContent = "";
        resampleHint.textContent = "";
    } else {
        statusSwatch.classList.add("hide");
        statusTitle.textContent = "Nenhum polígono selecionado";
        statusText.textContent =
            "Selecione um polígono no canvas ou no painel lateral para ajustar ou simplificar suas bolinhas.";
        currentCountBadge.classList.add("hide");

        const reason =
            "Selecione um polígono no canvas ou no painel lateral para habilitar esta ação.";
        resampleSection.classList.add("is-disabled");
        resampleDisabledReason.textContent = reason;
        resampleDisabledReason.classList.remove("hide");
        simplifySection.classList.add("is-disabled");
        simplifyDisabledReason.textContent = reason;
        simplifyDisabledReason.classList.remove("hide");

        setResampleControlsEnabled(false);
        simplifyRange.disabled = true;
        applySimplifyBtn.disabled = true;
        limitWarning.classList.add("hide");
        deltaBadge.textContent = "";
        resampleHint.textContent = "";
    }

    updateSimplifyPreview();
}

function applyNewPoints(newPoints, successMessage) {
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
    render();
    emitStateChange("polygon-points");
    refreshModalState();
    showInlineFeedback(successMessage, "success");
    showToast(successMessage, "success", 2400);
}

function handleApplyResample() {
    const poly = getSelectedPolygon();
    if (!poly) {
        showInlineFeedback(
            "Selecione um polígono com 3+ bolinhas antes de aplicar.",
            "error"
        );
        return;
    }

    const target = clampTarget(targetInput.value);
    const resampled = resamplePolygon(poly.points, target);
    applyNewPoints(
        resampled,
        `Polígono ajustado para ${resampled.length} bolinhas (Ctrl+Z desfaz).`
    );
}

function handleApplySimplify() {
    const poly = getSelectedPolygon();
    if (!poly) {
        showInlineFeedback(
            "Selecione um polígono com 3+ bolinhas antes de simplificar.",
            "error"
        );
        return;
    }

    const before = poly.points.length;
    const eps = parseFloat(simplifyRange.value) || 0.5;
    const simplified = simplifyClosedPolygon(poly.points, eps);
    if (simplified.length >= before) {
        showInlineFeedback(
            "Nenhuma bolinha removida nesta tolerância. Aumente o valor e tente novamente.",
            "warning"
        );
        return;
    }

    applyNewPoints(
        simplified,
        `Contorno simplificado de ${before} para ${simplified.length} bolinhas (Ctrl+Z desfaz).`
    );
}

function handleSaveClassLimit(overrideValue = null) {
    const raw = overrideValue !== null ? overrideValue : classLimitInput.value;
    const result = parseOptionalPointLimit(raw, DEFAULT_MIN_POINTS);
    if (!result.valid) {
        showInlineFeedback(
            "Informe um limite inteiro maior ou igual a 3 para a classe (ou deixe vazio para sem limite).",
            "error"
        );
        classLimitInput.focus();
        return;
    }

    const clss = getActiveClass();
    ClassesHandler.updateLimit(clss.name, result.value);
    refreshModalState();
    const msg = result.value
        ? `Limite da classe "${clss.name}" definido para ${result.value} bolinhas.`
        : `Limite da classe "${clss.name}" removido.`;
    showInlineFeedback(msg, "success");
}

function handleSaveGlobalLimit(overrideValue = null) {
    const raw = overrideValue !== null ? overrideValue : globalLimitInput.value;
    const result = parseOptionalPointLimit(raw, DEFAULT_MIN_POINTS);
    if (!result.valid) {
        showInlineFeedback(
            "Informe um limite global inteiro maior ou igual a 3 (ou deixe vazio para sem limite).",
            "error"
        );
        globalLimitInput.focus();
        return;
    }

    SettingsHandler.setDefaultPointLimit(result.value);
    refreshModalState();
    const msg = result.value
        ? `Limite global padrão definido para ${result.value} bolinhas.`
        : "Limite global padrão removido.";
    showInlineFeedback(msg, "success");
}

function getFocusableElements(container) {
    return Array.from(
        container.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
        )
    ).filter(
        (el) => !el.classList.contains("hide") && el.offsetParent !== null
    );
}

function handleModalKeyDown(e) {
    if (modal.classList.contains("hide")) {
        return;
    }

    if (e.key === "Tab") {
        const focusables = getFocusableElements(modal);
        if (focusables.length === 0) {
            return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }
}

function openModal() {
    clearInlineFeedback();
    refreshModalState();
    modalToggle(modal);

    if (!modal.classList.contains("hide")) {
        requestAnimationFrame(() => {
            if (!targetInput.disabled) {
                targetInput.focus();
                targetInput.select();
            } else {
                closeBtn.focus();
            }
        });
    }
}

function closeModal() {
    closeActiveModal();
    focusCanvas();
}

openHeaderBtn.addEventListener("click", openModal);
openFooterBtn.addEventListener("click", openModal);
closeBtn.addEventListener("click", closeModal);
modal.addEventListener("keydown", handleModalKeyDown);

targetInput.addEventListener("input", () => setTargetCount(targetInput.value));
targetInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !applyCountBtn.disabled) {
        e.preventDefault();
        handleApplyResample();
    }
});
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

saveClassLimitBtn.addEventListener("click", () => handleSaveClassLimit());
clearClassLimitBtn.addEventListener("click", () => handleSaveClassLimit(""));
classLimitInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        handleSaveClassLimit();
    }
});

saveGlobalLimitBtn.addEventListener("click", () => handleSaveGlobalLimit());
clearGlobalLimitBtn.addEventListener("click", () => handleSaveGlobalLimit(""));
globalLimitInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        handleSaveGlobalLimit();
    }
});

onStateChange(() => {
    if (!modal.classList.contains("hide")) {
        refreshModalState();
    }
});
