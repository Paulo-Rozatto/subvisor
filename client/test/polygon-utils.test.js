import {
    clampPointTarget,
    filterPolygons,
    findPolygonAtPoint,
    findVertexAtPoint,
    getEffectivePointLimit,
    getRealPolygons,
    isPointInPolygon,
    isRealPolygon,
    parseOptionalPointLimit,
    sortPolygons,
} from "../src/polygon-utils.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const rect = (x, y, w, h) => [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
];

describe("polygon-utils: hit-test e identificacao", () => {
    it("identifica apenas poligonos reais ignorando helpers de IA", () => {
        const real = { class: { name: "folha" }, points: rect(0, 0, 10, 10) };
        const fgHelper = {
            _helper: true,
            unfilled: true,
            class: { color: "#0f0" },
            points: [{ x: 1, y: 1 }],
        };
        const boxHelper = {
            _helper: true,
            class: { color: "#00f" },
            points: rect(0, 0, 5, 5),
        };

        assert.equal(isRealPolygon(real), true);
        assert.equal(isRealPolygon(fgHelper), false);
        assert.equal(isRealPolygon(boxHelper), false);
        assert.equal(isRealPolygon(null), false);

        const entries = getRealPolygons([real, fgHelper, boxHelper]);
        assert.equal(entries.length, 1);
        assert.equal(entries[0].polygon, real);
        assert.equal(entries[0].index, 0);
    });

    it("testa ponto dentro e fora de poligono convexo e concavo", () => {
        const square = rect(10, 10, 100, 100);
        assert.equal(isPointInPolygon({ x: 50, y: 50 }, square), true);
        assert.equal(isPointInPolygon({ x: 5, y: 50 }, square), false);
        assert.equal(isPointInPolygon({ x: 200, y: 200 }, square), false);

        // Poligono em forma de L (concavo)
        const lShape = [
            { x: 0, y: 0 },
            { x: 40, y: 0 },
            { x: 40, y: 60 },
            { x: 100, y: 60 },
            { x: 100, y: 100 },
            { x: 0, y: 100 },
        ];
        assert.equal(isPointInPolygon({ x: 20, y: 80 }, lShape), true);
        assert.equal(isPointInPolygon({ x: 80, y: 80 }, lShape), true);
        assert.equal(isPointInPolygon({ x: 80, y: 20 }, lShape), false);
        assert.equal(
            isPointInPolygon({ x: 10, y: 10 }, [{ x: 0, y: 0 }]),
            false
        );
    });

    it("findPolygonAtPoint prioriza o poligono superior e ignora ocultos e helpers", () => {
        const bottom = {
            class: { name: "fundo" },
            points: rect(0, 0, 100, 100),
        };
        const top = {
            class: { name: "folha" },
            points: rect(20, 20, 60, 60),
        };
        const hiddenTop = {
            class: { name: "oculta" },
            points: rect(20, 20, 60, 60),
            hidden: true,
        };
        const helper = {
            _helper: true,
            class: { color: "#00f" },
            points: rect(0, 0, 100, 100),
        };

        const annotations = [bottom, top, hiddenTop, helper];
        assert.equal(findPolygonAtPoint(annotations, { x: 50, y: 50 }), top);
        assert.equal(findPolygonAtPoint(annotations, { x: 5, y: 5 }), bottom);
        assert.equal(findPolygonAtPoint(annotations, { x: 150, y: 50 }), null);
    });

    it("findVertexAtPoint respeita tolerancia escalada pelo zoom", () => {
        const pts = [
            { x: 10, y: 10 },
            { x: 100, y: 100 },
        ];
        assert.equal(findVertexAtPoint(pts, { x: 15, y: 15 }, 1, 15), 0);
        assert.equal(findVertexAtPoint(pts, { x: 15, y: 15 }, 2, 15), -1);
        assert.equal(findVertexAtPoint(pts, { x: 102, y: 98 }, 2, 15), 1);
        assert.equal(findVertexAtPoint(pts, { x: 50, y: 50 }, 1, 15), -1);
    });
});

describe("polygon-utils: filtros e ordenacao", () => {
    const p1 = {
        class: { name: "folha" },
        points: rect(0, 0, 10, 10),
        hidden: false,
    };
    const p2 = {
        class: { name: "caule" },
        points: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 5, y: 15 },
            { x: 0, y: 10 },
            { x: -2, y: 5 },
        ],
        hidden: true,
    };
    const p3 = {
        class: { name: "default" },
        points: [
            { x: 0, y: 0 },
            { x: 5, y: 0 },
            { x: 2, y: 5 },
        ],
        hidden: false,
    };
    const entries = getRealPolygons([p1, p2, p3]);

    it("filtra por classe, visibilidade e busca textual", () => {
        assert.equal(filterPolygons(entries, { className: "all" }).length, 3);
        assert.deepEqual(
            filterPolygons(entries, { className: "folha" }).map((e) => e.index),
            [0]
        );
        assert.deepEqual(
            filterPolygons(entries, { visibility: "visible" }).map(
                (e) => e.index
            ),
            [0, 2]
        );
        assert.deepEqual(
            filterPolygons(entries, { visibility: "hidden" }).map(
                (e) => e.index
            ),
            [1]
        );
        assert.deepEqual(
            filterPolygons(entries, { query: "#2" }).map((e) => e.index),
            [1]
        );
        assert.deepEqual(
            filterPolygons(entries, { query: "def" }).map((e) => e.index),
            [2]
        );
    });

    it("ordena por indice, classe e quantidade de bolinhas sem mutar entrada", () => {
        const snapshot = entries.map((e) => e.index);

        assert.deepEqual(
            sortPolygons(entries, "class-asc").map((e) => e.polygon.class.name),
            ["caule", "default", "folha"]
        );
        assert.deepEqual(
            sortPolygons(entries, "points-desc").map(
                (e) => e.polygon.points.length
            ),
            [6, 4, 3]
        );
        assert.deepEqual(
            sortPolygons(entries, "points-asc").map(
                (e) => e.polygon.points.length
            ),
            [3, 4, 6]
        );
        assert.deepEqual(
            sortPolygons(entries, "index-desc").map((e) => e.index),
            [2, 1, 0]
        );
        assert.deepEqual(
            entries.map((e) => e.index),
            snapshot
        );
    });
});

describe("polygon-utils: validacao e limites de bolinhas", () => {
    it("clampPointTarget respeita minimo e maximo", () => {
        assert.equal(clampPointTarget(1), 3);
        assert.equal(clampPointTarget(999), 500);
        assert.equal(clampPointTarget("24"), 24);
        assert.equal(clampPointTarget("abc"), 3);
    });

    it("parseOptionalPointLimit valida vazio, inteiro >= 3 e rejeita invalidos", () => {
        assert.deepEqual(parseOptionalPointLimit(""), {
            valid: true,
            value: undefined,
        });
        assert.deepEqual(parseOptionalPointLimit("16"), {
            valid: true,
            value: 16,
        });
        assert.equal(parseOptionalPointLimit("2").valid, false);
        assert.equal(parseOptionalPointLimit("-5").valid, false);
        assert.equal(parseOptionalPointLimit("12.5").valid, false);
        assert.equal(parseOptionalPointLimit("abc").valid, false);
    });

    it("getEffectivePointLimit prioriza limite da classe sobre limite global", () => {
        assert.deepEqual(
            getEffectivePointLimit({ name: "folha", limit: 12 }, 20),
            { value: 12, source: 'classe "folha"' }
        );
        assert.deepEqual(getEffectivePointLimit({ name: "folha" }, 20), {
            value: 20,
            source: "limite global",
        });
        assert.equal(
            getEffectivePointLimit({ name: "folha" }, undefined),
            null
        );
    });
});
