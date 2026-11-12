
"use strict";

const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Reserva = require("../models/Reserva");
const Pago = require("../models/Pago");

// Habitaciones configuradas para el Hotel VYC.
function obtenerDatosHabitacion(numero) {
  const n = Number(numero);

  const habitacionesDobles = [101, 201, 301, 401];
  const habitacionesSencillas = [
    102, 103, 104, 105, 106,
    202, 203, 204, 205, 206, 207, 208,
    302, 303, 304, 305, 306, 307, 308,
    402, 403, 404, 405, 406, 407, 408
  ];

  if (habitacionesDobles.includes(n)) {
    return { numero: n, capacidad: 4, precio: 80000 };
  }

  if (habitacionesSencillas.includes(n)) {
    return { numero: n, capacidad: 2, precio: 40000 };
  }

  return null;
}

function generarCodigoReserva() {
  return `VYC-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function generarIdPago() {
  return `PAGO-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
}

function fechaValida(valor) {
  if (!valor) return null;

  const fecha = new Date(`${String(valor).slice(0, 10)}T00:00:00`);

  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

// Ruta para comprobar que el servicio está funcionando.
router.get("/", (req, res) => {
  res.status(200).json({
    ok: true,
    mensaje: "Ruta de pagos funcionando correctamente",
    hotel: "HOTEL VYC"
  });
});

// Crear una reserva y registrar su solicitud de pago.
router.post("/crear-pago", async (req, res) => {
  let reservaCreada = null;

  try {
    const {
      nombre,
      correo,
      telefono,
      metodoPago,
      monto,
      reserva
    } = req.body || {};

    if (!nombre || !String(nombre).trim()) {
      return res.status(400).json({
        ok: false,
        mensaje: "El nombre del cliente es obligatorio."
      });
    }

    if (
      !correo ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(correo).trim())
    ) {
      return res.status(400).json({
        ok: false,
        mensaje: "Ingresa un correo electrónico válido."
      });
    }

    if (!telefono || !String(telefono).trim()) {
      return res.status(400).json({
        ok: false,
        mensaje: "El teléfono es obligatorio."
      });
    }

    const metodosPermitidos = ["nequi", "pse", "hotel"];

    if (!metodosPermitidos.includes(metodoPago)) {
      return res.status(400).json({
        ok: false,
        mensaje: "Selecciona Nequi, PSE o pago en el hotel."
      });
    }

    if (!reserva || typeof reserva !== "object") {
      return res.status(400).json({
        ok: false,
        mensaje: "Faltan los datos de la reserva."
      });
    }

    const numeroHabitacion = Number(
      reserva.habitacionNumero ?? reserva.habitacion
    );

    const habitacion = obtenerDatosHabitacion(numeroHabitacion);

    if (!habitacion) {
      return res.status(400).json({
        ok: false,
        mensaje: "Selecciona un número de habitación válido."
      });
    }

    const fechaEntrada = fechaValida(
      reserva.fechaEntrada ?? reserva.entrada
    );

    const fechaSalida = fechaValida(
      reserva.fechaSalida ?? reserva.salida
    );

    if (
      !fechaEntrada ||
      !fechaSalida ||
      fechaSalida <= fechaEntrada
    ) {
      return res.status(400).json({
        ok: false,
        mensaje: "Las fechas de entrada y salida no son válidas."
      });
    }

    const cantidadHuespedes = Number(
      reserva.cantidadHuespedes ?? reserva.huespedes
    );

    if (
      !Number.isInteger(cantidadHuespedes) ||
      cantidadHuespedes < 1 ||
      cantidadHuespedes > habitacion.capacidad
    ) {
      return res.status(400).json({
        ok: false,
        mensaje: `Esta habitación admite máximo ${habitacion.capacidad} huéspedes.`
      });
    }

    const numeroNoches = Math.round(
      (fechaSalida.getTime() - fechaEntrada.getTime()) /
      (1000 * 60 * 60 * 24)
    );

    const precioTotal = habitacion.precio * numeroNoches;

    if (
      monto !== undefined &&
      monto !== null &&
      monto !== "" &&
      Number(monto) !== precioTotal
    ) {
      return res.status(400).json({
        ok: false,
        mensaje: "El monto no coincide con el precio total de la estadía.",
        precioPorNoche: habitacion.precio,
        numeroNoches,
        precioTotal
      });
    }

    // Evitar reservar una habitación que ya esté ocupada
    // durante alguna parte de las fechas solicitadas.
    const reservaExistente = await Reserva.findOne({
      habitacionNumero: habitacion.numero,
      estadoReserva: { $ne: "cancelada" },
      fechaEntrada: { $lt: fechaSalida },
      fechaSalida: { $gt: fechaEntrada }
    });

    if (reservaExistente) {
      return res.status(409).json({
        ok: false,
        mensaje: "La habitación no está disponible para esas fechas."
      });
    }

    // Crear la reserva en MongoDB.
    reservaCreada = await Reserva.create({
      codigoReserva: generarCodigoReserva(),
      habitacionNumero: habitacion.numero,
      cliente: {
        nombre: String(nombre).trim(),
        correo: String(correo).trim(),
        telefono: String(telefono).trim()
      },
      fechaEntrada,
      fechaSalida,
      cantidadHuespedes,
      precioPorNoche: habitacion.precio,
      numeroNoches,
      precioTotal,
      estadoReserva: "pendiente",
      estadoPago: "pendiente"
    });

    // Registrar el pago vinculado al documento de reserva.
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
      // Evitar dejar una reserva sin su registro de pago.
      await Reserva.deleteOne({ _id: reservaCreada._id });
      reservaCreada = null;
      throw errorPago;
    }

    const mensaje = metodoPago === "hotel"
      ? "Reserva registrada. El pago queda pendiente para realizarse en el hotel."
      : `Solicitud de pago por ${metodoPago.toUpperCase()} registrada. Falta integrar una pasarela real para completar el pago.`;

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
      detalle: process.env.NODE_ENV === "development"
        ? error.message
        : undefined
    });
  }
});

module.exports = router;
