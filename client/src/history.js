import { emitStateChange } from "./events.js";
import { isRealPolygon } from "./polygon-utils.js";
import { render } from "./renderer.js";

const MAX_STACK_SIZE = 20;

const imageStacks = new WeakMap();

function getStacks(image) {
    if (!image) {
        return null;
    }
    let stacks = imageStacks.get(image);
    if (!stacks) {
        stacks = { undo: [], redo: [] };
        imageStacks.set(image, stacks);
    }
    return stacks;
}

function clonePoints(points) {
    return (points || []).map((p) => ({ x: p.x, y: p.y }));
}

function captureSnapshot(image) {
    return (image.annotations || [])
        .filter((ann) => isRealPolygon(ann))
        .map((ann) => ({
            ref: ann,
            class: ann.class,
            points: clonePoints(ann.points),
            hidden: Boolean(ann.hidden),
        }));
}

function restoreSnapshot(image, snapshot) {
    const helpers = (image.annotations || []).filter(
        (ann) => !isRealPolygon(ann)
    );

    const restored = snapshot.map((item) => {
        item.ref.class = item.class;
        item.ref.points = clonePoints(item.points);
        item.ref.hidden = item.hidden;
        item.ref.dirty = true;
        return item.ref;
    });

    image.annotations.length = 0;
    image.annotations.push(...restored, ...helpers);
}

function pushToStack(stack, entry) {
    stack.push(entry);
    if (stack.length > MAX_STACK_SIZE) {
        stack.shift();
    }
}

export function push(image, polygon = null) {
    if (!image) {
        return;
    }

    const stacks = getStacks(image);
    pushToStack(stacks.undo, {
        image,
        polygon,
        snapshot: captureSnapshot(image),
    });
    stacks.redo.length = 0;
}

export function undo(focusedImage) {
    const stacks = getStacks(focusedImage);
    if (!stacks || stacks.undo.length === 0) {
        return false;
    }

    const entry = stacks.undo.pop();
    pushToStack(stacks.redo, {
        image: focusedImage,
        polygon: entry.polygon,
        snapshot: captureSnapshot(focusedImage),
    });

    // com o autosave o arquivo em disco pode ja conter o estado anterior ao
    // desfazer, entao a imagem volta a ficar "nao salva" para regravar
    focusedImage.saved = false;
    restoreSnapshot(focusedImage, entry.snapshot);

    render();
    emitStateChange("undo");
    return true;
}

export function redo(focusedImage) {
    const stacks = getStacks(focusedImage);
    if (!stacks || stacks.redo.length === 0) {
        return false;
    }

    const entry = stacks.redo.pop();
    pushToStack(stacks.undo, {
        image: focusedImage,
        polygon: entry.polygon,
        snapshot: captureSnapshot(focusedImage),
    });

    focusedImage.saved = false;
    restoreSnapshot(focusedImage, entry.snapshot);

    render();
    emitStateChange("redo");
    return true;
}

export function canUndo(image) {
    const stacks = getStacks(image);
    return Boolean(stacks && stacks.undo.length > 0);
}

export function canRedo(image) {
    const stacks = getStacks(image);
    return Boolean(stacks && stacks.redo.length > 0);
}
