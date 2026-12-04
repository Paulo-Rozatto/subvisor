const listeners = new Set();

export function onStateChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function emitStateChange(reason = "update") {
    for (const listener of listeners) {
        try {
            listener(reason);
        } catch (err) {
            console.error("Erro em listener de estado:", err);
        }
    }
}
