function distance(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointToSegmentDistance(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;

    if (lenSq === 0) {
        return distance(p, a);
    }

    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));

    const projX = a.x + t * dx;
    const projY = a.y + t * dy;
    return Math.hypot(p.x - projX, p.y - projY);
}

function rdpOpenChain(points, epsilon) {
    if (points.length <= 2) {
        return points.map((p) => ({ x: p.x, y: p.y }));
    }

    const first = points[0];
    const last = points[points.length - 1];
    let maxDist = -1;
    let maxIdx = 0;

    for (let i = 1; i < points.length - 1; i++) {
        const d = pointToSegmentDistance(points[i], first, last);
        if (d > maxDist) {
            maxDist = d;
            maxIdx = i;
        }
    }

    if (maxDist > epsilon) {
        const left = rdpOpenChain(points.slice(0, maxIdx + 1), epsilon);
        const right = rdpOpenChain(points.slice(maxIdx), epsilon);
        return [...left.slice(0, -1), ...right];
    }

    return [
        { x: first.x, y: first.y },
        { x: last.x, y: last.y },
    ];
}

/**
 * Reamostra um poligono fechado para exatamente `targetCount` vertices
 * distribuidos uniformemente ao longo do perimetro, preservando o primeiro vertice.
 */
export function resamplePolygon(points, targetCount) {
    if (!Array.isArray(points) || points.length < 3) {
        return Array.isArray(points)
            ? points.map((p) => ({ x: p.x, y: p.y }))
            : [];
    }

    const count = Math.max(3, Math.round(targetCount));
    const n = points.length;
    const edgeLengths = new Array(n);
    let perimeter = 0;

    for (let i = 0; i < n; i++) {
        const len = distance(points[i], points[(i + 1) % n]);
        edgeLengths[i] = len;
        perimeter += len;
    }

    if (perimeter === 0) {
        return Array.from({ length: count }, () => ({
            x: points[0].x,
            y: points[0].y,
        }));
    }

    const step = perimeter / count;
    const result = [];
    let edgeIdx = 0;
    let edgeStartDist = 0;

    for (let k = 0; k < count; k++) {
        const targetDist = k * step;

        while (
            edgeIdx < n - 1 &&
            edgeStartDist + edgeLengths[edgeIdx] < targetDist
        ) {
            edgeStartDist += edgeLengths[edgeIdx];
            edgeIdx++;
        }

        const p1 = points[edgeIdx];
        const p2 = points[(edgeIdx + 1) % n];
        const segLen = edgeLengths[edgeIdx];
        const ratio =
            segLen > 0
                ? Math.max(
                      0,
                      Math.min(1, (targetDist - edgeStartDist) / segLen)
                  )
                : 0;

        result.push({
            x: p1.x + (p2.x - p1.x) * ratio,
            y: p1.y + (p2.y - p1.y) * ratio,
        });
    }

    return result;
}

/**
 * Simplifica um poligono fechado usando Ramer-Douglas-Peucker mantendo no minimo 3 vertices.
 */
export function simplifyClosedPolygon(points, epsilon) {
    if (!Array.isArray(points) || points.length <= 3) {
        return Array.isArray(points)
            ? points.map((p) => ({ x: p.x, y: p.y }))
            : [];
    }

    const tol = Math.max(0, Number(epsilon) || 0);
    if (tol === 0) {
        return points.map((p) => ({ x: p.x, y: p.y }));
    }

    // Divide o contorno fechado nos dois pontos mais distantes a partir de P0
    let splitIdx = 1;
    let maxDist = -1;
    for (let i = 1; i < points.length; i++) {
        const d = distance(points[0], points[i]);
        if (d > maxDist) {
            maxDist = d;
            splitIdx = i;
        }
    }

    const chainA = points.slice(0, splitIdx + 1);
    const chainB = [...points.slice(splitIdx), points[0]];

    const simpA = rdpOpenChain(chainA, tol);
    const simpB = rdpOpenChain(chainB, tol);

    const combined = [...simpA.slice(0, -1), ...simpB.slice(0, -1)];

    if (combined.length < 3) {
        return resamplePolygon(points, 3);
    }

    return combined;
}
