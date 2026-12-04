import { EXTENSION_REGEX } from "./utils.js";
import { PermissionError } from "./storage.js";
import { stringify } from "./parsers/default.js";

// Tempo sem novas edicoes antes de gravar automaticamente
const AUTOSAVE_DELAY = 1500;

// enquanto o usuario arrasta um ponto nao gravamos (evita salvar estado parcial)
let pointerDown = false;
addEventListener("pointerdown", () => (pointerDown = true), true);
addEventListener("pointerup", () => (pointerDown = false), true);
addEventListener("pointercancel", () => (pointerDown = false), true);
addEventListener("blur", () => (pointerDown = false));

export async function saveImage(image) {
    if (image.saved || !image.store) {
        return;
    }

    clearTimeout(image._timer);

    if (image._saving) {
        image._resave = true;
        return;
    }
    image._saving = true;

    // se o usuario editar durante a gravacao, a imagem continua "nao salva"
    const revision = image._rev;

    try {
        const xmlName = image.name.replace(EXTENSION_REGEX, ".xml");
        const xml = stringify(image.dirName, image.name, image.annotations);

        await image.store.saveXml(xmlName, xml);

        if (image._rev === revision) {
            image.saved = true;
        }
    } catch (e) {
        // sem permissao: o storage ja avisa/refaz o pedido; a imagem segue "nao salva"
        if (!(e instanceof PermissionError)) {
            console.error(`ERRO: falha ao salvar ${image.name}`, e);
        }
    } finally {
        image._saving = false;

        if (image._resave) {
            image._resave = false;
            saveImage(image);
        }
    }
}

function schedule(image) {
    clearTimeout(image._timer);
    image._timer = setTimeout(() => {
        if (pointerDown) {
            schedule(image);
            return;
        }
        saveImage(image);
    }, AUTOSAVE_DELAY);
}

// Adiciona controle de "salvo / nao salvo" na imagem. Toda vez que `saved` vira
// false (edicao) a gravacao automatica e agendada.
export function trackImage(image, { store, dirName, element }) {
    const label = element?.innerText;

    return {
        ...image,
        store,
        dirName,
        _saved: true,
        _rev: 0,
        _timer: null,
        _saving: false,
        _resave: false,

        get saved() {
            return this._saved;
        },
        set saved(value) {
            this._saved = value;

            if (element) {
                element.innerText = value ? label : "*" + label;
            }

            if (!value) {
                this._rev++;
                schedule(this);
            }
        },
    };
}

export function saveAllImages(images) {
    for (const image of images) {
        saveImage(image);
    }
}
