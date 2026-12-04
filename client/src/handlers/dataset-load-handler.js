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
const datasetsPick = document.querySelector("#datasets-pick");
const openFolder = document.querySelector("#open-folder");
const imageList = document.querySelector(".image-list");
const currentPathEl = document.querySelector("#current-path");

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
        alert("Não foi possível carregar os arquivos desta pasta.");
        return;
    }

    const imageNames = datasetInfo?.imageList || [];
    if (imageNames.length === 0) {
        alert(
            "Nenhuma imagem (.jpg, .jpeg, .png, .webp) encontrada nesta pasta. " +
                'Use "Abrir arquivo(s)", "Abrir pasta local" ou arraste arquivos para cá.'
        );
        return;
    }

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

    files.forEach((file) => {
        const element = document.createElement("li");
        element.innerText = file;
        if (IMAGE_FILE_REGEX.test(file)) {
            element.classList.add("img-file");
            element.title = "Clique para abrir esta imagem";
            element.onclick = () => pickDataset(file);
        }
        fragment.append(element);
    });

    if (!parent && directories.length === 0 && files.length === 0) {
        const emptyEl = document.createElement("li");
        emptyEl.classList.add("empty-state");
        emptyEl.innerText =
            "Nenhuma pasta ou imagem em ~/subvisor/datasets. Use os botões acima ou arraste arquivos/pastas para abrir.";
        fragment.append(emptyEl);
    }

    datasetsList.append(fragment);
}

async function showDatasets() {
    datasetsList.innerHTML = "";
    currentPathEl.innerText = currentPath || "/";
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
        errEl.innerText =
            "Não foi possível listar ~/subvisor/datasets. Você ainda pode abrir arquivos ou pastas locais acima.";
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
