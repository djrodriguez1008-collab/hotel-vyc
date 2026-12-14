"use strict";

const express = require("express");
const router = express.Router();

const Reserva = require("../models/Reserva");
const Pago = require("../models/Pago");
const {
    obtenerHabitacion,
    verificarConflictoHabitaciones
} = require("../config/habitaciones");
const { inicioHoyColombiaDate } = require("../utils/fechaColombia");

function generarCodigoReserva() {
    return `VYC-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function generarIdPago() {
    return `PAGO-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
}

function fechaValida(valor) {
    if (!valor || typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor.slice(0, 10))) {
        return null;
    }
    const iso = valor.slice(0, 10);
    const fecha = new Date(`${iso}T00:00:00.000Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === iso ? fecha : null;
}

router.get("/", (req, res) => {
    res.status(200).json({
        ok: true,
        mensaje: "Ruta de pagos funcionando correctamente",
        hotel: "HOTEL VYC"
    });
});

// Crear una reserva y registrar su solicitud de pago con validaciones unificadas
router.post("/crear-pago", async (req, res) => {
    let reservaCreada = null;

    try {
        const { nombre, correo, telefono, metodoPago, monto, reserva } = req.body || {};

        if (!nombre || !String(nombre).trim()) {
            return res.status(400).json({ ok: false, mensaje: "El nombre del cliente es obligatorio." });
        }

        if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(correo).trim())) {
            return res.status(400).json({ ok: false, mensaje: "Ingresa un correo electrónico válido." });
        }

        if (!telefono || !String(telefono).trim()) {
            return res.status(400).json({ ok: false, mensaje: "El teléfono es obligatorio." });
        }

        if (!["nequi", "pse", "hotel"].includes(metodoPago)) {
            return res.status(400).json({ ok: false, mensaje: "Selecciona Nequi, PSE o pago en el hotel." });
        }

        if (!reserva || typeof reserva !== "object") {
            return res.status(400).json({ ok: false, mensaje: "Faltan los datos de la reserva." });
        }

        const numeroHabitacion = Number(reserva.habitacionNumero ?? reserva.habitacion);
        const habitacion = obtenerHabitacion(numeroHabitacion);

        if (!habitacion) {
            return res.status(400).json({ ok: false, mensaje: "Selecciona un número de habitación válido del Hotel VYC." });
        }

        const fechaEntrada = fechaValida(reserva.fechaEntrada ?? reserva.entrada);
        const fechaSalida = fechaValida(reserva.fechaSalida ?? reserva.salida);

        if (!fechaEntrada || !fechaSalida || fechaSalida <= fechaEntrada) {
            return res.status(400).json({ ok: false, mensaje: "Las fechas de entrada y salida no son válidas." });
        }

        const hoy = inicioHoyColombiaDate();
        if (fechaEntrada < hoy) {
            return res.status(400).json({ ok: false, mensaje: "La fecha de entrada no puede estar en el pasado." });
        }

        const cantidadHuespedes = Number(reserva.cantidadHuespedes ?? reserva.huespedes);
        if (!Number.isInteger(cantidadHuespedes) || cantidadHuespedes < 1 || cantidadHuespedes > habitacion.capacidad) {
            return res.status(400).json({
                ok: false,
                mensaje: `Esta habitación admite máximo ${habitacion.capacidad} huéspedes.`
            });
        }

        const numeroNoches = Math.round((fechaSalida.getTime() - fechaEntrada.getTime()) / 86400000);
        const precioTotal = habitacion.precio * numeroNoches;

        if (monto !== undefined && monto !== null && monto !== "" && Number(monto) !== precioTotal) {
            return res.status(400).json({
                ok: false,
                mensaje: "El monto no coincide con el precio total de la estadía.",
                precioPorNoche: habitacion.precio,
                numeroNoches,
                precioTotal
            });
        }

        // Validación unificada de disponibilidad (revisa habitacionNumero y habitacionNumeros)
        const conflictos = await verificarConflictoHabitaciones(
            Reserva,
            [habitacion.numero],
            fechaEntrada,
            fechaSalida
        );

        if (conflictos.length > 0) {
            return res.status(409).json({
                ok: false,
                codigo: "HABITACIONES_NO_DISPONIBLES",
                mensaje: "La habitación no está disponible para esas fechas."
            });
        }

        reservaCreada = await Reserva.create({
            codigoReserva: generarCodigoReserva(),
            habitacionNumero: habitacion.numero,
            habitacionNumeros: [habitacion.numero],
            cliente: {
                nombre: String(nombre).trim(),
                correo: String(correo).trim().toLowerCase(),
                telefono: String(telefono).trim()
            },
            fechaEntrada,
            fechaSalida,
            cantidadHuespedes,
            cantidadAdultos: cantidadHuespedes,
            cantidadNinos: 0,
            precioPorNoche: habitacion.precio,
            numeroNoches,
            precioTotal,
            metodoPago: metodoPago === "nequi" ? "nequi" : "hotel",
            estadoReserva: "pendiente",
            estadoPago: "pendiente"
        });

        let pagoCreado;
        try {
            pagoCreado = await Pago.create({
                idPago: generarIdPago(),
                reserva: reservaCreada._id,
                metodoPago,
                monto: precioTotal,
                moneda: "COP",
                estado: "pendiente",
                proveedor: metodoPago === "hotel" ? null : metodoPago
            });
        } catch (errorPago) {
            await Reserva.deleteOne({ _id: reservaCreada._id });
            reservaCreada = null;
            throw errorPago;
        }

        const mensaje = metodoPago === "hotel"
            ? "Reserva registrada. El pago queda pendiente para realizarse en el hotel."
            : `Solicitud de pago por ${metodoPago.toUpperCase()} registrada.`;

        return res.status(201).json({
            ok: true,
            mensaje,
            idReserva: reservaCreada.codigoReserva,
            idPago: pagoCreado.idPago,
            estadoReserva: reservaCreada.estadoReserva,
            estadoPago: pagoCreado.estado,
            metodoPago,
            moneda: "COP",
            precioPorNoche: habitacion.precio,
            numeroNoches,
            monto: precioTotal,
            reserva: {
                _id: reservaCreada._id,
                codigoReserva: reservaCreada.codigoReserva,
                habitacionNumero: reservaCreada.habitacionNumero,
                habitacionNumeros: reservaCreada.habitacionNumeros,
                fechaEntrada: reservaCreada.fechaEntrada,
                fechaSalida: reservaCreada.fechaSalida,
                cantidadHuespedes: reservaCreada.cantidadHuespedes,
                precioTotal: reservaCreada.precioTotal
            }
        });
    } catch (error) {
        console.error("Error al registrar reserva y pago:", error);
        return res.status(500).json({
            ok: false,
            mensaje: "No fue posible registrar la reserva y el pago.",
            detalle: process.env.NODE_ENV === "development" ? error.message : undefined
        });
    }
});

module.exports = router;
