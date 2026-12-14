"use strict";

// Zona horaria oficial de Colombia (UTC-5, sin horario de verano)
const OFFSET_COLOMBIA_MS = -5 * 60 * 60 * 1000;
const TIMEZONE_COLOMBIA = "America/Bogota";

function hoyColombiaStr(ahora = new Date()) {
    const col = new Date(ahora.getTime() + OFFSET_COLOMBIA_MS);
    const y = col.getUTCFullYear();
    const m = String(col.getUTCMonth() + 1).padStart(2, "0");
    const d = String(col.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function inicioHoyColombiaDate(ahora = new Date()) {
    return new Date(`${hoyColombiaStr(ahora)}T00:00:00.000Z`);
}

function formatearFechaHoraColombia(valor = new Date()) {
    const fecha = valor instanceof Date ? valor : new Date(valor || Date.now());
    if (Number.isNaN(fecha.getTime())) return "—";
    return fecha.toLocaleString("es-CO", {
        timeZone: TIMEZONE_COLOMBIA,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
}

module.exports = {
    OFFSET_COLOMBIA_MS,
    TIMEZONE_COLOMBIA,
    hoyColombiaStr,
    inicioHoyColombiaDate,
    formatearFechaHoraColombia
};
