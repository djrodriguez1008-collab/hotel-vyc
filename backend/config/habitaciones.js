"use strict";

// Catálogo oficial centralizado de las 30 habitaciones del Hotel VYC (Pasto, Nariño)
const HABITACIONES = Object.freeze({
    101: { numero: 101, tipo: "doble", capacidad: 4, precio: 80000 },
    102: { numero: 102, tipo: "sencilla", capacidad: 2, precio: 40000 },
    103: { numero: 103, tipo: "sencilla", capacidad: 2, precio: 40000 },
    104: { numero: 104, tipo: "sencilla", capacidad: 2, precio: 40000 },
    105: { numero: 105, tipo: "sencilla", capacidad: 2, precio: 40000 },
    106: { numero: 106, tipo: "sencilla", capacidad: 2, precio: 40000 },

    201: { numero: 201, tipo: "doble", capacidad: 4, precio: 80000 },
    202: { numero: 202, tipo: "sencilla", capacidad: 2, precio: 40000 },
    203: { numero: 203, tipo: "sencilla", capacidad: 2, precio: 40000 },
    204: { numero: 204, tipo: "sencilla", capacidad: 2, precio: 40000 },
    205: { numero: 205, tipo: "sencilla", capacidad: 2, precio: 40000 },
    206: { numero: 206, tipo: "sencilla", capacidad: 2, precio: 40000 },
    207: { numero: 207, tipo: "sencilla", capacidad: 2, precio: 40000 },
    208: { numero: 208, tipo: "sencilla", capacidad: 2, precio: 40000 },

    301: { numero: 301, tipo: "doble", capacidad: 4, precio: 80000 },
    302: { numero: 302, tipo: "sencilla", capacidad: 2, precio: 40000 },
    303: { numero: 303, tipo: "sencilla", capacidad: 2, precio: 40000 },
    304: { numero: 304, tipo: "sencilla", capacidad: 2, precio: 40000 },
    305: { numero: 305, tipo: "sencilla", capacidad: 2, precio: 40000 },
    306: { numero: 306, tipo: "sencilla", capacidad: 2, precio: 40000 },
    307: { numero: 307, tipo: "sencilla", capacidad: 2, precio: 40000 },
    308: { numero: 308, tipo: "sencilla", capacidad: 2, precio: 40000 },

    401: { numero: 401, tipo: "doble", capacidad: 4, precio: 80000 },
    402: { numero: 402, tipo: "sencilla", capacidad: 2, precio: 40000 },
    403: { numero: 403, tipo: "sencilla", capacidad: 2, precio: 40000 },
    404: { numero: 404, tipo: "sencilla", capacidad: 2, precio: 40000 },
    405: { numero: 405, tipo: "sencilla", capacidad: 2, precio: 40000 },
    406: { numero: 406, tipo: "sencilla", capacidad: 2, precio: 40000 },
    407: { numero: 407, tipo: "sencilla", capacidad: 2, precio: 40000 },
    408: { numero: 408, tipo: "sencilla", capacidad: 2, precio: 40000 }
});

function obtenerHabitacion(numero) {
    const n = Number(numero);
    if (!Number.isInteger(n)) return null;
    return HABITACIONES[n] || null;
}

function existeHabitacion(numero) {
    return obtenerHabitacion(numero) !== null;
}

function listarHabitaciones() {
    return Object.values(HABITACIONES);
}

function obtenerHabitacionesReserva(reserva) {
    const numeros = Array.isArray(reserva?.habitacionNumeros)
        ? reserva.habitacionNumeros.map(Number).filter(Number.isInteger)
        : [];

    if (reserva?.habitacionNumero !== undefined && reserva?.habitacionNumero !== null) {
        const n = Number(reserva.habitacionNumero);
        if (Number.isInteger(n)) numeros.push(n);
    }

    return [...new Set(numeros)];
}

/**
 * Verifica si alguna de las habitaciones solicitadas tiene una reserva activa
 * ("pendiente" o "confirmada") que se cruce con el rango [fechaEntrada, fechaSalida).
 * Opcionalmente excluye el _id de la reserva que se está editando/reactivando.
 */
async function verificarConflictoHabitaciones(
    ReservaModel,
    numeros,
    fechaEntrada,
    fechaSalida,
    excluirReservaId = null
) {
    const filtro = {
        estadoReserva: { $in: ["pendiente", "confirmada"] },
        fechaEntrada: { $lt: fechaSalida },
        fechaSalida: { $gt: fechaEntrada }
    };

    if (excluirReservaId) {
        filtro._id = { $ne: excluirReservaId };
    }

    const reservasExistentes = await ReservaModel.find(filtro).lean();
    const ocupadas = new Set();

    for (const r of reservasExistentes) {
        for (const num of obtenerHabitacionesReserva(r)) {
            ocupadas.add(num);
        }
    }

    return numeros.filter((num) => ocupadas.has(Number(num)));
}

module.exports = {
    HABITACIONES,
    obtenerHabitacion,
    existeHabitacion,
    listarHabitaciones,
    obtenerHabitacionesReserva,
    verificarConflictoHabitaciones
};
