import * as API from "../api-consumer.js";
import * as defaultParser from "../parsers/default.js";

import { EXTENSION_REGEX, closeActiveModal, modalToggle } from "../utils.js";
import { IMAGE_LIST, setImage } from "../app.js";
import { getStore, useServerStore } from "../storage.js";
import { resetTimer, setCurrentImage } from "./infos-handler.js";
import { ClassesHandler } from "./classes-handler.js";
import { trackImage } from "../autosave.js";

const IMAGE_FILE_REGEX = /\.(jpe?g|png|webp)$/i;

const datasetsButton = document.querySelector("#datasets-list-button");
const datasetsModal = document.querySelector("#datasets-modal");
const closeDatasetsModalBtn = document.querySelector("#close-datasets-modal");
const datasetsList = document.querySelector("#datasets-list");
const datasetsFeedback = document.querySelector("#datasets-feedback");
const datasetsPick = document.querySelector("#datasets-pick");
const openFolder = document.querySelector("#open-folder");
const imageList = document.querySelector(".image-list");
const currentPathEl = document.querySelector("#current-path");

function showDatasetsFeedback(message, type = "warning") {
    if (!datasetsFeedback) {
        return;
    }
    if (!message) {
        datasetsFeedback.classList.add("hide");
        datasetsFeedback.textContent = "";
        return;
    }
    datasetsFeedback.textContent = "";
    const icon = document.createElement("i");
    icon.className =
        type === "error"
            ? "bi bi-exclamation-triangle-fill"
            : "bi bi-info-circle-fill";
    icon.setAttribute("aria-hidden", "true");

    const text = document.createElement("span");
    text.textContent = message;

    datasetsFeedback.append(icon, text);
    datasetsFeedback.className = `modal-feedback is-${type}`;
}

let currentPath = "/";
export let selected;

export const select = (el) => (selected = el);

function getParent(path) {
    if (path !== "/") {
        path = path.split("/");
        path.splice(-2, 1);
        path = path.join("/");
        return path;
    }

    return null;
}

async function loadBackendImage(path, imageName, element) {
    let image = IMAGE_LIST.find((img) => img.name === imageName);

    // capturados antes dos awaits: o usuario pode trocar de dataset durante o carregamento
    const store = getStore();
    const dirName = document.querySelector("#title").innerText;

    if (!image) {
        if (!(path || imageName)) {
            console.error(`ERRO: faltando caminho o nome da imagem`, {
                path,
                imageName,
            });
            return;
        }

        image = await defaultParser.fetchParse(path, imageName);

        if (!image) {
            console.error(`Can't load image ${path}`);
            return;
        }

        image = trackImage(image, { store, dirName, element });

        IMAGE_LIST.push(image);
    }

    setImage(imageName, image);
}

async function pickDataset(preferredImageName = null) {
    const path = currentPath || "/";
    let datasetInfo;

    try {
        datasetInfo = await API.fetchDatasetInfo(path);
    } catch (e) {
        console.error("ERRO: falha ao carregar dataset", e);
        showDatasetsFeedback(
            "Não foi possível carregar os arquivos desta pasta. Verifique o servidor ou use 'Abrir arquivo(s)'.",
            "error"
        );
        return;
    }

    const imageNames = datasetInfo?.imageList || [];
    if (imageNames.length === 0) {
        showDatasetsFeedback(
            'Nenhuma imagem (.jpg, .jpeg, .png, .webp) encontrada nesta pasta. Use "Abrir arquivo(s)" acima ou copie imagens para ~/subvisor/datasets.',
            "warning"
        );
        return;
    }

    showDatasetsFeedback("");

    let configs = {};
    if (datasetInfo.configString) {
        configs = JSON.parse(datasetInfo.configString);
    }
    const classes = configs.classes || [];

    // define onde anotacoes e classes serao gravadas a partir de agora
    useServerStore(path);

    ClassesHandler.setClasses(classes);
    ClassesHandler.current = "";

    const dirName =
        path
            .split("/")
            .filter((part) => part.length > 0)
            .pop() || "datasets";
    document.querySelector("#title").innerText = dirName;

    IMAGE_LIST.length = 0;

    const fragment = new DocumentFragment();
    for (const [index, imageName] of imageNames.entries()) {
        const button = document.createElement("button");
        button.classList.add("btn");
        button.tabIndex = -1;
        button.innerText = imageName.replace(EXTENSION_REGEX, "");

        button.onclick = () => {
            setCurrentImage(index + 1, imageNames.length, imageName);
            loadBackendImage(path, imageName, button);
            selected.classList.remove("selected");
            selected.classList.add("checked");
            button.classList.add("selected");
            selected = button;
        };

        fragment.appendChild(button);
    }

    const targetIdx = preferredImageName
        ? Math.max(0, imageNames.indexOf(preferredImageName))
        : 0;

    selected = fragment.children[targetIdx];
    selected.classList.add("selected");

    setCurrentImage(targetIdx + 1, imageNames.length, imageNames[targetIdx]);
    loadBackendImage(path, imageNames[targetIdx], fragment.children[targetIdx]);
    closeActiveModal();
    resetTimer();

    imageList.innerHTML = "";
    imageList.append(fragment);
}

async function enterDir(event) {
    const path = event.target.getAttribute("path") || event.target.innerText;

    let parentPath;
    if (event.target.innerText === "..") {
        currentPath = path;
        parentPath = getParent(path);
    } else {
        parentPath = currentPath;
        currentPath += path + "/";
    }

    const dirsInfo = await API.fetchPath(currentPath);

    if (!dirsInfo) {
        return;
    }

    datasetsList.innerHTML = "";

    appendToDirList(dirsInfo, parentPath);

    currentPathEl.innerText = currentPath;
}

function appendToDirList(dirsInfo, parent) {
    const fragment = new DocumentFragment();
    const { directories = [], files = [] } = dirsInfo || {};

    if (parent) {
        const element = document.createElement("li");
        element.innerText = "..";
        element.classList.add("dir");
        element.setAttribute("path", parent);
        element.onclick = enterDir;
        fragment.append(element);
    }

    directories.forEach((dir) => {
        const element = document.createElement("li");
        element.innerText = dir;
        element.classList.add("dir");
        element.onclick = enterDir;
        fragment.append(element);
    });

    let hasImages = false;
    files.forEach((file) => {
        const element = document.createElement("li");
        element.innerText = file;
        if (IMAGE_FILE_REGEX.test(file)) {
            hasImages = true;
            element.classList.add("img-file");
            element.title = "Clique para abrir esta imagem";
            element.onclick = () => pickDataset(file);
        }
        fragment.append(element);
    });

    if (datasetsPick) {
        datasetsPick.disabled = !hasImages;
        datasetsPick.title = hasImages
            ? "Abrir todas as imagens desta pasta"
            : 'Nenhuma imagem nesta pasta. Use "Abrir arquivo(s)" ou copie imagens para ~/subvisor/datasets.';
    }

    if (directories.length === 0 && files.length === 0) {
        const emptyEl = document.createElement("li");
        emptyEl.classList.add("empty-state");

        const icon = document.createElement("i");
        icon.className = "bi bi-folder2-open";
        icon.setAttribute("aria-hidden", "true");

        const title = document.createElement("strong");
        title.textContent = parent
            ? "Esta subpasta está vazia"
            : "Pasta de datasets vazia";

        const hint = document.createElement("small");
        hint.innerHTML = parent
            ? 'Clique em <strong>"Abrir arquivo(s)"</strong> acima, volte para <code>..</code> ou copie imagens (.jpg, .png, .webp) para <code>~/subvisor/datasets</code>.'
            : 'Use <strong>"Abrir arquivo(s)"</strong> ou <strong>"Abrir pasta local"</strong> acima, arraste imagens para a janela ou copie imagens para <code>~/subvisor/datasets</code>.';

        emptyEl.append(icon, title, hint);
        fragment.append(emptyEl);
    }

    datasetsList.append(fragment);
}

async function showDatasets() {
    datasetsList.innerHTML = "";
    showDatasetsFeedback("");
    currentPathEl.innerText = currentPath || "/";
    if (datasetsPick) {
        datasetsPick.disabled = true;
    }
    modalToggle(datasetsModal);

    try {
        const dirs = currentPath
            ? await API.fetchPath(currentPath)
            : await API.fetchDatasetList();

        if (!dirs) {
            return;
        }

        const parentPath = getParent(currentPath);
        datasetsList.innerHTML = "";
        appendToDirList(dirs, parentPath);
    } catch (e) {
        console.error("ERRO: falha ao listar datasets do servidor", e);
        const errEl = document.createElement("li");
        errEl.classList.add("empty-state");
        const icon = document.createElement("i");
        icon.className = "bi bi-wifi-off";
        icon.setAttribute("aria-hidden", "true");
        const title = document.createElement("strong");
        title.textContent = "Não foi possível listar ~/subvisor/datasets";
        const hint = document.createElement("small");
        hint.innerHTML =
            'Você ainda pode clicar em <strong>"Abrir arquivo(s)"</strong> acima ou copiar imagens para <code>~/subvisor/datasets</code> com o servidor em execução.';
        errEl.append(icon, title, hint);
        datasetsList.append(errEl);
    }
}

function openLocalFolder() {
    API.requestOpenFolder(currentPath);
}

datasetsButton.addEventListener("click", showDatasets);
closeDatasetsModalBtn?.addEventListener("click", closeActiveModal);
datasetsPick.addEventListener("click", () => pickDataset());
openFolder.addEventListener("click", openLocalFolder);
