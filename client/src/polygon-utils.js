/**
 * Funcoes puras para manipulacao, hit-test, filtragem, ordenacao e validacao
 * de limites de poligonos (sem dependencia de DOM/Canvas).
 */

export const DEFAULT_MIN_POINTS = 3;
export const DEFAULT_MAX_POINTS = 500;

export function isRealPolygon(annotation) {
    return Boolean(
        annotation &&
        !annotation._helper &&
        !annotation.unfilled &&
        Array.isArray(annotation.points) &&
        typeof annotation.class?.name === "string"
    );
}

export function getRealPolygons(annotations) {
    if (!Array.isArray(annotations)) {
        return [];
    }

    const entries = [];
    for (const annotation of annotations) {
        if (isRealPolygon(annotation)) {
            entries.push({
                polygon: annotation,
                index: entries.length,
            });
        }
    }
    return entries;
}

/**
 * Teste ponto-em-poligono (ray casting) em coordenadas da imagem.
 */
export function isPointInPolygon(point, vertices) {
    if (
        !point ||
        typeof point.x !== "number" ||
        typeof point.y !== "number" ||
        !Array.isArray(vertices) ||
        vertices.length < DEFAULT_MIN_POINTS
    ) {
        return false;
    }

    let inside = false;
    const n = vertices.length;

    for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = vertices[i].x;
        const yi = vertices[i].y;
        const xj = vertices[j].x;
        const yj = vertices[j].y;

        const crossesY = yi > point.y !== yj > point.y;
        if (crossesY) {
            const intersectX = ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
            if (point.x < intersectX) {
                inside = !inside;
            }
        }
    }

    return inside;
}

/**
 * Retorna o poligono mais acima (ultimo da lista) que contem o ponto informado,
 * ignorando helpers temporarios, poligonos ocultos e com menos de 3 pontos.
 */
export function findPolygonAtPoint(annotations, point) {
    if (!Array.isArray(annotations) || !point) {
        return null;
    }

    for (let i = annotations.length - 1; i >= 0; i--) {
        const ann = annotations[i];
        if (!isRealPolygon(ann) || ann.hidden) {
            continue;
        }
        if (isPointInPolygon(point, ann.points)) {
            return ann;
        }
    }

    return null;
}

/**
 * Retorna o indice do vertice atingido dentro da tolerancia em pixels de tela,
 * usando distancia L1 escalada pelo zoom atual.
 */
export function findVertexAtPoint(points, point, zoom = 1, thresholdPx = 15) {
    if (!Array.isArray(points) || !point || zoom <= 0) {
        return -1;
    }

    for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const dist =
            (Math.abs(point.x - pt.x) + Math.abs(point.y - pt.y)) * zoom;
        if (dist < thresholdPx) {
            return i;
        }
    }

    return -1;
}

/**
 * Filtra entradas `{ polygon, index }` por classe, visibilidade e termo de busca.
 */
export function filterPolygons(entries, filters = {}) {
    if (!Array.isArray(entries)) {
        return [];
    }

    const className = filters.className || "all";
    const visibility = filters.visibility || "all";
    const query = String(filters.query || "")
        .trim()
        .toLowerCase();

    return entries.filter((entry) => {
        const poly = entry?.polygon;
        if (!poly) {
            return false;
        }

        const polyClassName = poly.class?.name || "";
        if (className !== "all" && polyClassName !== className) {
            return false;
        }

        const isHidden = Boolean(poly.hidden);
        if (visibility === "visible" && isHidden) {
            return false;
        }
        if (visibility === "hidden" && !isHidden) {
            return false;
        }

        if (query) {
            const displayNumber = `#${entry.index + 1}`;
            const matchesClass = polyClassName.toLowerCase().includes(query);
            const matchesIndex =
                displayNumber.includes(query) ||
                String(entry.index + 1) === query;
            const matchesPoints = String(poly.points?.length || 0) === query;
            if (!matchesClass && !matchesIndex && !matchesPoints) {
                return false;
            }
        }

        return true;
    });
}

/**
 * Ordena entradas `{ polygon, index }` sem mutar o array original.
 */
export function sortPolygons(entries, sortBy = "index") {
    if (!Array.isArray(entries)) {
        return [];
    }

    const copy = [...entries];

    switch (sortBy) {
        case "index-desc":
            return copy.sort((a, b) => b.index - a.index);

        case "class-asc":
            return copy.sort((a, b) => {
                const nameA = a.polygon.class?.name || "";
                const nameB = b.polygon.class?.name || "";
                const cmp = nameA.localeCompare(nameB, "pt");
                return cmp !== 0 ? cmp : a.index - b.index;
            });

        case "points-desc":
            return copy.sort((a, b) => {
                const diff =
                    (b.polygon.points?.length || 0) -
                    (a.polygon.points?.length || 0);
                return diff !== 0 ? diff : a.index - b.index;
            });

        case "points-asc":
            return copy.sort((a, b) => {
                const diff =
                    (a.polygon.points?.length || 0) -
                    (b.polygon.points?.length || 0);
                return diff !== 0 ? diff : a.index - b.index;
            });

        case "index":
        default:
            return copy.sort((a, b) => a.index - b.index);
    }
}

export function clampPointTarget(
    value,
    minPoints = DEFAULT_MIN_POINTS,
    maxPoints = DEFAULT_MAX_POINTS
) {
    const num = Number.parseInt(String(value), 10);
    if (Number.isNaN(num)) {
        return minPoints;
    }
    return Math.max(minPoints, Math.min(maxPoints, num));
}

export function parseOptionalPointLimit(
    rawValue,
    minPoints = DEFAULT_MIN_POINTS
) {
    const trimmed = String(rawValue ?? "").trim();
    if (!trimmed) {
        return { valid: true, value: undefined };
    }
    if (!/^\d+$/.test(trimmed)) {
        return { valid: false, value: undefined };
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < minPoints) {
        return { valid: false, value: undefined };
    }
    return { valid: true, value: parsed };
}

export function getEffectivePointLimit(clss, globalLimit) {
    if (clss?.limit && clss.limit >= DEFAULT_MIN_POINTS) {
        return { value: clss.limit, source: `classe "${clss.name}"` };
    }
    if (globalLimit && globalLimit >= DEFAULT_MIN_POINTS) {
        return { value: globalLimit, source: "limite global" };
    }
    return null;
}
