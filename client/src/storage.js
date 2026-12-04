import * as API from "./api-consumer.js";

// Um "store" sabe gravar as anotações (XML) e as classes (config.json) do
// dataset aberto. Existem dois tipos:
//  - server: dataset aberto pelo botao "Arquivos" (gravacao via backend)
//  - local:  pasta arrastada para a janela (gravacao direta via File System
//            Access API, exige permissao de escrita do usuario)

export const ANNOTATIONS_DIR = "annotations";
const CONFIG_FILE = "config.json";
const WRITE_MODE = { mode: "readwrite" };

let current = null;

const grantedListeners = [];
const requests = new Map(); // handle -> Promise (pedido de permissao em andamento)
const waiting = new Set(); // handles aguardando um gesto do usuario para pedir permissao
const deniedNotified = new WeakSet();

export class PermissionError extends Error {
    constructor(handle, reason) {
        super(`Sem permissao de escrita em '${handle.name}' (${reason})`);
        this.name = "PermissionError";
        this.reason = reason;
    }
}

// callback chamado quando o usuario concede permissao de escrita depois de uma
// tentativa de gravacao que falhou por falta dela
export function onPermissionGranted(callback) {
    grantedListeners.push(callback);
}

// executa as tarefas em sequencia, evitando gravacoes concorrentes no mesmo arquivo
function createQueue() {
    let tail = Promise.resolve();

    return (task) => {
        const result = tail.then(task);
        tail = result.catch(() => {});
        return result;
    };
}

function requestPermission(handle) {
    if (!requests.has(handle)) {
        const request = handle
            .requestPermission(WRITE_MODE)
            .finally(() => requests.delete(handle));
        requests.set(handle, request);
    }
    return requests.get(handle);
}

function notifyDenied(handle) {
    if (deniedNotified.has(handle)) {
        return;
    }
    deniedNotified.add(handle);

    alert(
        `Sem permissão para gravar na pasta '${handle.name}'.\n` +
            "As alterações não serão salvas automaticamente. " +
            "Use o botão de exportar para guardar seu trabalho."
    );
}

function retryOnNextGesture(handle) {
    if (waiting.has(handle)) {
        return;
    }
    waiting.add(handle);

    const events = ["pointerdown", "keydown"];
    const retry = async () => {
        events.forEach((name) => removeEventListener(name, retry, true));
        waiting.delete(handle);

        try {
            const state = await requestPermission(handle);
            if (state === "granted") {
                grantedListeners.forEach((callback) => callback(handle));
            } else {
                notifyDenied(handle);
            }
        } catch {
            retryOnNextGesture(handle);
        }
    };

    events.forEach((name) => addEventListener(name, retry, true));
}

async function ensureWritable(handle) {
    if (typeof handle.queryPermission !== "function") {
        return;
    }

    if ((await handle.queryPermission(WRITE_MODE)) === "granted") {
        return;
    }

    let state;
    try {
        state = await requestPermission(handle);
    } catch {
        // o navegador so mostra o pedido de permissao durante um gesto do
        // usuario (clique ou tecla): tenta de novo no proximo gesto
        retryOnNextGesture(handle);
        throw new PermissionError(handle, "aguardando gesto do usuario");
    }

    if (state === "granted") {
        return;
    }

    notifyDenied(handle);
    throw new PermissionError(handle, "negada");
}

async function writeFile(dirHandle, name, text) {
    const fileHandle = await dirHandle.getFileHandle(name, { create: true });
    const writable = await fileHandle.createWritable();

    try {
        await writable.write(text);
        await writable.close();
    } catch (e) {
        await writable.abort().catch(() => {});
        throw e;
    }
}

function createServerStore(path) {
    const enqueue = createQueue();

    return {
        kind: "server",
        saveXml: (xmlName, xml) =>
            API.saveXml(path, ANNOTATIONS_DIR, xmlName, xml),
        saveConfig: (config) => enqueue(() => API.saveConfig(path, config)),
        readConfig: async () => null,
    };
}

function createLocalStore(dirHandle) {
    const enqueue = createQueue();

    return {
        kind: "local",
        name: dirHandle.name,

        async saveXml(xmlName, xml) {
            await ensureWritable(dirHandle);
            const dir = await dirHandle.getDirectoryHandle(ANNOTATIONS_DIR, {
                create: true,
            });
            await writeFile(dir, xmlName, xml);
        },

        saveConfig(config) {
            return enqueue(async () => {
                await ensureWritable(dirHandle);
                await writeFile(dirHandle, CONFIG_FILE, JSON.stringify(config));
            });
        },

        async readConfig() {
            try {
                const fileHandle = await dirHandle.getFileHandle(CONFIG_FILE);
                const file = await fileHandle.getFile();
                return JSON.parse(await file.text());
            } catch (e) {
                if (e.name !== "NotFoundError") {
                    console.warn(`Nao foi possivel ler ${CONFIG_FILE}`, e);
                }
                return null;
            }
        },
    };
}

export function getStore() {
    return current;
}

export function useServerStore(path) {
    current = createServerStore(path);
    return current;
}

export function useLocalStore(dirHandle) {
    current = createLocalStore(dirHandle);
    return current;
}

export function clearStore() {
    current = null;
}
