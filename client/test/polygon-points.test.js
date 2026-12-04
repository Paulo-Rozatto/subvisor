import { describe, it } from "node:test";
import {
    resamplePolygon,
    simplifyClosedPolygon,
} from "../src/polygon-points.js";
import assert from "node:assert/strict";

const SQUARE = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
];

describe("polygon-points: resamplePolygon", () => {
    it("mantem exatamente N vertices solicitados ao aumentar ou reduzir", () => {
        for (const target of [3, 4, 8, 12, 16, 32, 64]) {
            const resampled = resamplePolygon(SQUARE, target);
            assert.equal(resampled.length, target);
            assert.deepEqual(resampled[0], SQUARE[0]);
        }

        const dense = resamplePolygon(SQUARE, 40);
        const reduced = resamplePolygon(dense, 7);
        assert.equal(reduced.length, 7);
    });

    it("garante no minimo 3 vertices mesmo quando targetCount e menor que 3", () => {
        const resampled = resamplePolygon(SQUARE, 1);
        assert.equal(resampled.length, 3);
    });

    it("distribui pontos uniformemente ao longo do perimetro do quadrado", () => {
        const resampled = resamplePolygon(SQUARE, 8);
        assert.equal(resampled.length, 8);
        assert.deepEqual(resampled[0], { x: 0, y: 0 });
        assert.deepEqual(resampled[1], { x: 50, y: 0 });
        assert.deepEqual(resampled[2], { x: 100, y: 0 });
        assert.deepEqual(resampled[4], { x: 100, y: 100 });
        assert.deepEqual(resampled[6], { x: 0, y: 100 });
    });

    it("trata poligono degenerado com perimetro zero mantendo N vertices", () => {
        const zeroArea = [
            { x: 10, y: 20 },
            { x: 10, y: 20 },
            { x: 10, y: 20 },
        ];
        const resampled = resamplePolygon(zeroArea, 6);
        assert.equal(resampled.length, 6);
        for (const pt of resampled) {
            assert.deepEqual(pt, { x: 10, y: 20 });
        }
    });

    it("retorna copia segura quando ha menos de 3 pontos ou entrada invalida", () => {
        const twoPoints = [
            { x: 1, y: 2 },
            { x: 3, y: 4 },
        ];
        const result = resamplePolygon(twoPoints, 10);
        assert.deepEqual(result, twoPoints);
        assert.notEqual(result[0], twoPoints[0]);
        assert.deepEqual(resamplePolygon(null, 8), []);
    });
});

describe("polygon-points: simplifyClosedPolygon", () => {
    it("remove vertices colineares preservando os 4 cantos de um quadrado", () => {
        const denseSquare = resamplePolygon(SQUARE, 24);
        const simplified = simplifyClosedPolygon(denseSquare, 1.0);
        assert.equal(simplified.length, 4);
    });

    it("mantem sempre pelo menos 3 vertices mesmo com epsilon muito alto", () => {
        const dense = resamplePolygon(SQUARE, 30);
        for (const eps of [5, 25, 100, 10000]) {
            const simplified = simplifyClosedPolygon(dense, eps);
            assert.ok(
                simplified.length >= 3,
                `esperado >= 3 com eps=${eps}, obtido ${simplified.length}`
            );
        }
    });

    it("nao altera poligono quando epsilon e 0 ou quando ja tem 3 vertices", () => {
        const dense = resamplePolygon(SQUARE, 12);
        const same = simplifyClosedPolygon(dense, 0);
        assert.equal(same.length, 12);

        const triangle = [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
            { x: 25, y: 50 },
        ];
        const kept = simplifyClosedPolygon(triangle, 50);
        assert.equal(kept.length, 3);
    });
});
