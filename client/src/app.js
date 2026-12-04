import * as hist from "./history.js";
import * as renderer from "./renderer.js";
import * as tools from "./tools.js";
import {
    MOUSE,
    closeActiveModal,
    event2canvas,
    getActiveModal,
} from "./utils.js";
import { saveAllImages, saveImage } from "./autosave.js";
import { emitStateChange } from "./events.js";
import { findPolygonAtPoint } from "./polygon-utils.js";
import { onPermissionGranted } from "./storage.js";
import { setCurrentClass } from "./handlers/classes-handler.js";
import { setUiPolyLength } from "./handlers/infos-handler.js";
import { showToast } from "./toast.js";

export const IMAGE_LIST = [];
const coordX = document.querySelector("#coord-x");
const coordY = document.querySelector("#coord-y");
const cursorCanvasPt = { x: 0, y: 0 };

export const focus = {
    _image: null,
    _polygon: null,
    _point: null,
    _multiFocus: [],

    set image(newImage) {
        if (this._polygon !== null) {
            this._polygon.focused = false;
            this._polygon.showPoints = false;
            this._polygon.outline = false;
        }
        this._image = newImage;
        this._polygon = null;
        this._point = null;
        this.clearMultiFocus();
        setUiPolyLength(0);
        emitStateChange("image");
    },

    get image() {
        return this._image;
    },

    set polygon(newPolygon) {
        if (this._polygon !== null) {
            this._polygon.focused = false;
            this._polygon.showPoints = false;
            this._polygon.outline = false;
        }

        if (newPolygon !== null) {
            newPolygon.focused = true;
        }

        this._polygon = newPolygon;
        this._point = null;
        this.clearMultiFocus();
        setUiPolyLength(this._polygon?.points.length || 0);
        emitStateChange("focus-polygon");
    },

    get polygon() {
        return this._polygon;
    },

    set point(newPoint) {
        if (this._point !== null) {
            this._point.focused = false;
        }

        if (newPoint !== null) {
            newPoint.focused = true;
            coordX.innerText = Math.round(newPoint.x);
            coordY.innerText = Math.round(newPoint.y);
        } else {
            coordX.innerText = "000";
            coordY.innerText = "000";
        }

        this._point = newPoint;
        this.clearMultiFocus();
    },

    get point() {
        return this._point;
    },

    get multiFocus() {
        return this._multiFocus;
    },

    addMultiFocus(point, continuous) {
        point.focused = true;

        if (!continuous) {
            this._multiFocus.push(point);
            return;
        }
        this.clearMultiFocus();
        this._multiFocus.push(point);

        const points = this._polygon.points;
        const startIdx = points.indexOf(this._point);
        const endIdx = points.indexOf(point);
        const distance = endIdx - startIdx;
        const dir =
            Math.abs(distance) > points.length * 0.5
                ? -Math.sign(distance)
                : Math.sign(distance);

        for (let i = startIdx + dir; i !== endIdx; i += dir) {
            if (i < 0) {
                i = points.length - 1;
            } else if (i >= points.length) {
                i = 0;
            }
            points[i].focused = true;
            this._multiFocus.push(points[i]);
        }
    },

    clearMultiFocus() {
        this._multiFocus.forEach((p) => (p.focused = false));
        this._multiFocus.length = 0;
    },
};

const hover = {
    _polygon: null,
    _point: null,

    set polygon(newPolygon) {
        if (this._polygon !== null) {
            this._polygon.hovered = false;
        }

        if (newPolygon !== null) {
            newPolygon.hovered = true;
        }

        this._polygon = newPolygon;
    },
    get polygon() {
        return this._polygon;
    },

    set point(newPoint) {
        if (this._point !== null) {
            this._point.hovered = false;
        }

        if (newPoint !== null) {
            newPoint.hovered = true;
        }

        this._point = newPoint;
    },

    get point() {
        return this._point;
    },
};

tools.init(focus, hover);

let flagMoveHist = true;

// MAIN FUNCTIONS
export function setImage(name, image) {
    tools.active.deactivate();

    image.name = name;
    focus.image = image;
    hover.point = null;
    hover.polygon = null;

    tools.active.activate();

    renderer.setImage(image);
    emitStateChange("image");
}

export function selectPolygon(polygon) {
    if (!focus.image || !polygon) {
        return;
    }

    if (polygon.hidden) {
        polygon.hidden = false;
    }

    focus.polygon = polygon;
    if (polygon.class?.name) {
        setCurrentClass(polygon.class.name);
    }
    tools.active.onFocus(polygon);
    renderer.focusCanvas();
    renderer.render();
}

export function changePolygonClass(polygon, newClass) {
    if (!focus.image || !polygon || !newClass || polygon.class === newClass) {
        return false;
    }

    hist.push(focus.image, polygon);
    polygon.class = newClass;
    focus.image.saved = false;

    if (focus.polygon === polygon) {
        setCurrentClass(newClass.name);
    }

    renderer.render();
    emitStateChange("polygon-class");
    showToast(`Classe alterada para "${newClass.name}".`, "success");
    return true;
}

export function deletePolygon(polygon) {
    if (!focus.image || !polygon) {
        return false;
    }

    const idx = focus.image.annotations.indexOf(polygon);
    if (idx === -1) {
        return false;
    }

    hist.push(focus.image, polygon);
    focus.image.annotations.splice(idx, 1);

    if (focus.polygon === polygon) {
        focus.polygon = null;
        tools.active.onFocus(null);
    }
    if (hover.polygon === polygon) {
        hover.polygon = null;
    }

    focus.image.saved = false;
    renderer.render();
    emitStateChange("polygon-delete");
    showToast("Polígono excluído (Ctrl+Z para desfazer).", "info");
    return true;
}

export function togglePolygonVisibility(polygon) {
    if (!focus.image || !polygon) {
        return false;
    }

    polygon.hidden = !polygon.hidden;
    if (polygon.hidden) {
        if (focus.polygon === polygon) {
            focus.polygon = null;
            tools.active.onFocus(null);
        }
        if (hover.polygon === polygon) {
            hover.polygon = null;
        }
    }

    renderer.render();
    emitStateChange("polygon-visibility");
    return true;
}

export function setAllPolygonsVisibility(hidden) {
    if (!focus.image) {
        return;
    }

    for (const ann of focus.image.annotations) {
        if (ann && !ann._helper && !ann.unfilled && ann.class?.name) {
            ann.hidden = hidden;
        }
    }

    if (hidden) {
        if (focus.polygon) {
            focus.polygon = null;
            tools.active.onFocus(null);
        }
        hover.polygon = null;
    }

    renderer.render();
    emitStateChange("polygon-visibility");
}

function syncFocusAfterHistory() {
    focus.point = null;
    hover.point = null;

    if (focus.polygon && !focus.image?.annotations.includes(focus.polygon)) {
        focus.polygon = null;
        tools.active.onFocus(null);
    } else if (focus.polygon) {
        setUiPolyLength(focus.polygon.points.length);
        if (focus.polygon.class?.name) {
            setCurrentClass(focus.polygon.class.name);
        }
        tools.active.onFocus(focus.polygon);
    }

    if (hover.polygon && !focus.image?.annotations.includes(hover.polygon)) {
        hover.polygon = null;
    }

    renderer.render();
    emitStateChange("history-sync");
}

function saveAnnotation(image) {
    if (image) {
        saveImage(image);
    }
}

function saveAllAnnotations() {
    saveAllImages(IMAGE_LIST);
}

// EVENT HANDLERS

function onMouseMove(e) {
    if (!focus.image) {
        return;
    }

    if (e.buttons === MOUSE.left && hover.point !== null) {
        if (flagMoveHist) {
            flagMoveHist = false;

            if (tools.isEditMode()) {
                hist.push(focus.image, focus.polygon);
                focus.image.saved = false;
            }
        }

        event2canvas(e, hover.point);
        coordX.innerText = Math.round(hover.point.x);
        coordY.innerText = Math.round(hover.point.y);
        renderer.render();
        return;
    }
    flagMoveHist = true;

    if (e.buttons === MOUSE.right) {
        renderer.pan(e.movementX, e.movementY);
        renderer.render();
        return;
    }

    const prevHoverPoint = hover.point;
    tools.active.onMove(e);

    if (hover.point !== null) {
        renderer.render();
        return;
    }

    event2canvas(e, cursorCanvasPt);
    const hitPolygon = findPolygonAtPoint(
        focus.image.annotations,
        cursorCanvasPt
    );

    if (hitPolygon !== hover.polygon || prevHoverPoint !== hover.point) {
        hover.polygon = hitPolygon;
        renderer.canvas.style.cursor = hitPolygon ? "pointer" : "default";
        renderer.render();
    }
}

function onClick(e) {
    if (e.buttons !== MOUSE.left) {
        return;
    }

    if (focus.point !== null && hover.point !== null) {
        if (e.ctrlKey) {
            focus.addMultiFocus(hover.point);
            hover.point = null;
            renderer.render();
            return;
        } else if (e.shiftKey) {
            focus.addMultiFocus(hover.point, true);
            hover.point = null;
            renderer.render();
            return;
        }
    }

    if (hover.polygon !== null && hover.polygon !== focus.polygon) {
        focus.polygon = hover.polygon;
        setCurrentClass(focus.polygon.class.name);
        tools.active.onFocus(focus.polygon);
    } else if (hover.point === null) {
        tools.active.onClick(e, focus.polygon);
    } else {
        focus.point = hover.point;
        hover.point = null;
    }
    renderer.render();
    return;
}

function onWheel(e) {
    renderer.wheelZoom(e);
    // after zooming, the points can move in or out under the cursor
    tools.active.onMove(e);
    renderer.render();
}

function isEditableElement(target) {
    if (!target) {
        return false;
    }
    const tag = target.tagName;
    return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target.isContentEditable)
    );
}

function onKeyDown(e) {
    const key = e.key.toLowerCase();
    const activeModal = getActiveModal();

    if (key === "escape") {
        if (activeModal) {
            e.preventDefault();
            closeActiveModal();
            return;
        }

        const classesSelect = document.querySelector("#classes-select");
        if (classesSelect && !classesSelect.classList.contains("hide")) {
            e.preventDefault();
            classesSelect.classList.add("hide");
            return;
        }
    }

    if (activeModal || isEditableElement(e.target)) {
        return;
    }

    if (e.shiftKey && e.ctrlKey && key === "s") {
        e.preventDefault();
        saveAllAnnotations();
        return;
    }

    if (e.ctrlKey) {
        switch (key) {
            case "s": {
                e.preventDefault();
                saveAnnotation(focus.image);
                return;
            }

            case "z": {
                e.preventDefault();
                if (hist.undo(focus.image)) {
                    syncFocusAfterHistory();
                }
                return;
            }

            case "y": {
                e.preventDefault();
                if (hist.redo(focus.image)) {
                    syncFocusAfterHistory();
                }
                return;
            }
        }
    }

    switch (key) {
        case "delete":
        case "backspace": {
            if (
                focus.image !== null &&
                focus.polygon !== null &&
                focus.point !== null
            ) {
                e.preventDefault();
                tools.active.onDelete(focus);
                renderer.render();
            }
            break;
        }

        case "escape": {
            focus.point = null;
            focus.polygon = null;
            tools.active.reset();
            renderer.render();
            break;
        }

        case "enter": {
            tools.active.onEnter();
            break;
        }

        case "arrowright":
        case "arrowleft": {
            tools.active.rotate(key === "arrowleft");
            break;
        }
    }
}

function onBeforeUnload(e) {
    for (const image of IMAGE_LIST) {
        if (!image.saved) {
            e.preventDefault();
            e.returnValue = "";
            break;
        }
    }
}

renderer.canvas.addEventListener("pointermove", onMouseMove);
renderer.canvas.addEventListener("wheel", onWheel);
renderer.canvas.addEventListener("pointerdown", onClick);
renderer.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("keydown", onKeyDown);

addEventListener("beforeunload", onBeforeUnload);
addEventListener("resize", renderer.reset);

// grava o que estiver pendente ao esconder a aba/janela e quando o usuario
// concede permissao de escrita depois de uma tentativa que falhou
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
        saveAllAnnotations();
    }
});
onPermissionGranted(saveAllAnnotations);

renderer.reset();
