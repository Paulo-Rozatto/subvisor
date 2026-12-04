const TOAST_ICONS = {
    success: "bi-check-circle-fill",
    error: "bi-exclamation-triangle-fill",
    warning: "bi-exclamation-circle-fill",
    info: "bi-info-circle-fill",
};

let hideTimer = null;

function ensureToastElement() {
    let el = document.querySelector("#app-toast");
    if (!el) {
        el = document.createElement("div");
        el.id = "app-toast";
        el.className = "app-toast hide";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        document.body.appendChild(el);
    }
    return el;
}

export function showToast(message, type = "info", durationMs = 3000) {
    if (!message) {
        return;
    }

    const el = ensureToastElement();
    const iconClass = TOAST_ICONS[type] || TOAST_ICONS.info;

    el.textContent = "";
    const icon = document.createElement("i");
    icon.className = `bi ${iconClass}`;
    icon.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.textContent = message;

    el.append(icon, text);
    el.className = `app-toast app-toast-${type}`;

    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
        el.classList.add("hide");
    }, durationMs);
}
