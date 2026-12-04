import { ANNOTATIONS_DIR, clearStore, useLocalStore } from "../storage";
import { EXTENSION_REGEX, closeActiveModal } from "../utils";
import { IMAGE_LIST, setImage } from "../app";
import { resetTimer, setCurrentImage } from "./infos-handler";
import { select, selected } from "./dataset-load-handler";
import { ClassesHandler } from "./classes-handler";
import { parse as parseDefault } from "../parsers/default";
import { parse as parseFolhas } from "../parsers/folhas";
import { trackImage } from "../autosave";

const IMAGE_FILE_REGEX = /\.(jpe?g|png|webp)$/i;

const dropZone = document.querySelector(".drop-zone");
const modalUploadZone = document.querySelector("#modal-upload-zone");
const openLocalFilesBtn = document.querySelector("#open-local-files");
const openLocalFolderBtn = document.querySelector("#open-local-folder");
const localFileInput = document.querySelector("#local-file-input");
const localFolderInput = document.querySelector("#local-folder-input");
const datasetTitle = document.querySelector("#title");
const imageList = document.querySelector(".image-list");

const supportsFileSystemAccessAPI =
    "getAsFileSystemHandle" in DataTransferItem.prototype;

function read(file, readType) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = reject;
        reader[readType](file);
    });
}

async function loadImage(imageEntry, annotationEntry, element, store, dirName) {
    const image = IMAGE_LIST.find((img) => img.name === imageEntry.name);

    if (!image) {
        const src = await read(imageEntry, "readAsDataURL");

        let annotations;
        if (annotationEntry) {
            const annotationText = await read(annotationEntry, "readAsText");
            const parse = annotationText.includes("objects")
                ? parseDefault
                : parseFolhas;
            annotations = parse(annotationEntry.name, annotationText);
        } else {
            annotations = [];
        }

        const img = trackImage(
            {
                name: imageEntry.name,
                folder: annotationEntry?.folder,
                src,
                annotations,
                filePath: imageEntry.fullPath,
            },
            { store, dirName, element }
        );
        IMAGE_LIST.push(img);
        setImage(img.name, img);
        return;
    }

    setImage(image.name, image);
}

function mountLocalImages(images, annotations, store, dirName) {
    IMAGE_LIST.length = 0;

    const fragment = new DocumentFragment();
    images.sort((a, b) => a.name.localeCompare(b.name));

    for (const [index, image] of images.entries()) {
        const button = document.createElement("button");
        button.classList.add("btn");
        button.tabIndex = -1;
        button.innerText = image.name.replace(EXTENSION_REGEX, "");

        const xmlName = image.name.replace(EXTENSION_REGEX, ".xml");
        const annotation = annotations.find((ann) => ann.name === xmlName);

        button.onclick = () => {
            setCurrentImage(index + 1, images.length, image.name);
            loadImage(image, annotation, button, store, dirName);
            selected.classList.remove("selected");
            selected.classList.add("checked");
            button.classList.add("selected");
            select(button);
        };

        fragment.appendChild(button);
    }

    select(fragment.children[0]);
    selected.classList.add("selected");
    imageList.innerHTML = "";
    imageList.append(fragment);

    const xmlName = images[0].name.replace(EXTENSION_REGEX, ".xml");
    const annotation = annotations.find((ann) => ann.name === xmlName);

    datasetTitle.innerText = dirName;
    setCurrentImage(1, images.length, images[0].name);
    loadImage(images[0], annotation, selected, store, dirName);
    resetTimer();
    closeActiveModal();
}

export async function loadLocalDirectoryHandle(dirHandle) {
    const images = [];
    const annotations = [];
    const folders = [];

    for await (const [key, value] of dirHandle.entries()) {
        if (IMAGE_FILE_REGEX.test(key) && value.kind === "file") {
            images.push(await value.getFile());
        } else if (
            key.toLowerCase().endsWith(".xml") &&
            value.kind === "file"
        ) {
            const file = await value.getFile();
            file.folder = "";
            annotations.push(file);
        } else if (value.kind === "directory") {
            folders.push(value);
        }
    }

    if (images.length === 0) {
        alert("Nenhuma imagem (.jpg, .jpeg, .png, .webp) encontrada na pasta!");
        return;
    }

    for (const folder of folders) {
        if (folder !== null) {
            for await (const [key, value] of folder.entries()) {
                if (
                    key.toLowerCase().endsWith(".xml") &&
                    value.kind === "file"
                ) {
                    const file = await value.getFile();
                    file.folder = folder.name;
                    annotations.push(file);
                }
            }
        }
    }

    // prefere os XMLs da pasta de anotacoes (onde o autosave grava) quando ha
    // arquivos com o mesmo nome em outras pastas
    annotations.sort(
        (a, b) =>
            Number(b.folder === ANNOTATIONS_DIR) -
            Number(a.folder === ANNOTATIONS_DIR)
    );

    // anotacoes e classes passam a ser gravadas na propria pasta selecionada
    const store = useLocalStore(dirHandle);
    const dirName = dirHandle.name;
    const config = await store.readConfig();
    ClassesHandler.setClasses(config?.classes);
    ClassesHandler.current = "";

    mountLocalImages(images, annotations, store, dirName);
}

export async function loadLocalFiles(
    fileList,
    fallbackTitle = "Arquivos locais"
) {
    const allFiles = Array.from(fileList || []);
    const images = [];
    const annotations = [];
    let configFile = null;

    for (const file of allFiles) {
        if (IMAGE_FILE_REGEX.test(file.name)) {
            images.push(file);
        } else if (file.name.toLowerCase().endsWith(".xml")) {
            const rel = file.webkitRelativePath || "";
            file.folder = rel.includes(`/${ANNOTATIONS_DIR}/`)
                ? ANNOTATIONS_DIR
                : "";
            annotations.push(file);
        } else if (file.name.toLowerCase() === "config.json") {
            configFile = file;
        }
    }

    if (images.length === 0) {
        alert(
            "Nenhuma imagem válida selecionada. Selecione arquivos .jpg, .jpeg, .png ou .webp."
        );
        return;
    }

    annotations.sort(
        (a, b) =>
            Number(b.folder === ANNOTATIONS_DIR) -
            Number(a.folder === ANNOTATIONS_DIR)
    );

    clearStore();

    if (configFile) {
        try {
            const config = JSON.parse(await read(configFile, "readAsText"));
            ClassesHandler.setClasses(config?.classes);
            ClassesHandler.current = "";
        } catch (e) {
            console.warn("Nao foi possivel ler config.json selecionado", e);
        }
    }

    const firstRel = images[0].webkitRelativePath;
    const inferredDir = firstRel
        ? firstRel.split("/")[0]
        : images.length === 1
          ? images[0].name.replace(EXTENSION_REGEX, "")
          : fallbackTitle;

    mountLocalImages(images, annotations, null, inferredDir);
}

async function onDrop(e) {
    e.preventDefault();
    dropZone.classList.add("hide");
    modalUploadZone?.classList.remove("drag-over");

    if (supportsFileSystemAccessAPI && e.dataTransfer.items?.length) {
        const items = [...e.dataTransfer.items].filter(
            (item) => item.kind === "file"
        );

        const handles = await Promise.all(
            items.map((item) => item.getAsFileSystemHandle().catch(() => null))
        );

        const dirHandle = handles.find(
            (h) => h && (h.kind === "directory" || h.isDirectory)
        );

        if (dirHandle) {
            await loadLocalDirectoryHandle(dirHandle);
            return;
        }

        const droppedFiles = [];
        for (const handle of handles) {
            if (handle && handle.kind === "file") {
                droppedFiles.push(await handle.getFile());
            }
        }

        if (droppedFiles.length > 0) {
            await loadLocalFiles(droppedFiles);
            return;
        }
    }

    if (e.dataTransfer.files?.length) {
        await loadLocalFiles(e.dataTransfer.files);
    }
}

async function handlePickLocalFolder(e) {
    e.stopPropagation();
    if (typeof window.showDirectoryPicker === "function") {
        try {
            const dirHandle = await window.showDirectoryPicker();
            await loadLocalDirectoryHandle(dirHandle);
        } catch (err) {
            if (err?.name !== "AbortError") {
                console.error("ERRO: falha ao abrir pasta local", err);
            }
        }
        return;
    }

    localFolderInput.value = "";
    localFolderInput.click();
}

function handlePickLocalFiles(e) {
    e.stopPropagation();
    localFileInput.value = "";
    localFileInput.click();
}

openLocalFilesBtn?.addEventListener("click", handlePickLocalFiles);
openLocalFolderBtn?.addEventListener("click", handlePickLocalFolder);
modalUploadZone?.addEventListener("click", (e) => {
    if (e.target.closest("button")) {
        return;
    }
    handlePickLocalFiles(e);
});
modalUploadZone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    modalUploadZone.classList.add("drag-over");
});
modalUploadZone?.addEventListener("dragleave", () => {
    modalUploadZone.classList.remove("drag-over");
});

localFileInput?.addEventListener("change", () => {
    if (localFileInput.files?.length) {
        loadLocalFiles(localFileInput.files);
    }
});

localFolderInput?.addEventListener("change", () => {
    if (localFolderInput.files?.length) {
        loadLocalFiles(localFolderInput.files);
    }
});

addEventListener("drop", onDrop);
addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.remove("hide");
});
dropZone.addEventListener("dragleave", () => {
    dropZone.classList.add("hide");
});
