const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Reserva = require("../models/Reserva");
const verificarToken = require("../middleware/verificarToken");
const { crearRateLimiter } = require("../middleware/rateLimit");
const { enviarCorreo, generarHtmlFactura } = require("../utils/mailer");

const limitarReservasPublicas = crearRateLimiter({
    ventanaMs: 15 * 60 * 1000,
    maxSolicitudes: 20,
    mensaje: "Has realizado demasiadas solicitudes de reserva en poco tiempo. Espera unos minutos e intenta nuevamente."
});
const { inicioHoyColombiaDate, formatearFechaHoraColombia } = require("../utils/fechaColombia");
const {
    HABITACIONES,
    obtenerHabitacion,
    obtenerHabitacionesReserva,
    verificarConflictoHabitaciones
} = require("../config/habitaciones");

// Middleware: solo personal autorizado puede gestionar reservas
const soloPersonal = (req, res, next) => {
    const rolesPermitidos = ["propietario", "administrador", "recepcionista"];
    if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
        return res.status(403).json({
            exito: false,
            mensaje: "No tienes permisos para acceder a la gestión de reservas."
        });
    }
    next();
};

function fechaValida(valor) {
    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        return false;
    }
    const fecha = new Date(`${valor}T00:00:00.000Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

function generarCodigoReserva() {
    return (
        "VYC-" +
        Date.now().toString(36).toUpperCase() +
        "-" +
        Math.random().toString(36).slice(2, 7).toUpperCase()
    );
}

// =====================================================
// 1. CONSULTAR RESERVAS (GET /api/reservas)
// =====================================================
router.get("/", verificarToken, soloPersonal, async (req, res) => {
    try {
        const reservas = await Reserva.find().sort({ createdAt: -1 }).lean();
        return res.status(200).json({
            exito: true,
            mensaje: "Reservas consultadas correctamente.",
            total: reservas.length,
            reservas
        });
    } catch (error) {
        console.error("Error al consultar reservas:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible consultar las reservas."
        });
    }
});

// =====================================================
// 2. CONSULTAR DISPONIBILIDAD (GET /api/reservas/disponibilidad)
// =====================================================
router.get("/disponibilidad", async (req, res) => {
    try {
        const { fechaEntrada, fechaSalida } = req.query;

        if (!fechaValida(fechaEntrada) || !fechaValida(fechaSalida)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Selecciona fechas válidas (AAAA-MM-DD)."
            });
        }

        const entrada = new Date(`${fechaEntrada}T00:00:00.000Z`);
        const salida = new Date(`${fechaSalida}T00:00:00.000Z`);

        if (salida <= entrada) {
            return res.status(400).json({
                exito: false,
                mensaje: "La salida debe ser posterior a la entrada."
            });
        }

        const reservasExistentes = await Reserva.find({
            estadoReserva: { $in: ["pendiente", "confirmada"] },
            fechaEntrada: { $lt: salida },
            fechaSalida: { $gt: entrada }
        }).lean();

        const ocupadas = new Set();
        for (const reserva of reservasExistentes) {
            for (const numero of obtenerHabitacionesReserva(reserva)) {
                ocupadas.add(numero);
            }
        }

        const disponibles = Object.values(HABITACIONES).filter(
            (hab) => !ocupadas.has(hab.numero)
        );

        return res.status(200).json({
            exito: true,
            fechaEntrada,
            fechaSalida,
            habitacionesDisponibles: disponibles
        });
    } catch (error) {
        console.error("Error al consultar disponibilidad:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible consultar la disponibilidad."
        });
    }
});

// =====================================================
// 3. REGISTRAR UNA RESERVA (POST /api/reservas)
// =====================================================
router.post("/", limitarReservasPublicas, async (req, res) => {
    try {
        const {
            habitacionNumero,
            habitacionNumeros,
            cliente,
            fechaEntrada,
            fechaSalida,
            cantidadAdultos,
            cantidadNinos,
            cantidadHuespedes,
            metodoPago,
            observaciones
        } = req.body || {};

        if (
            !cliente ||
            typeof cliente.nombre !== "string" || !cliente.nombre.trim() ||
            typeof cliente.correo !== "string" || !cliente.correo.trim() ||
            typeof cliente.telefono !== "string" || !cliente.telefono.trim()
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Completa el nombre, correo y teléfono del cliente."
            });
        }

        const correo = cliente.correo.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Ingresa un correo electrónico válido."
            });
        }

        if (!fechaValida(fechaEntrada) || !fechaValida(fechaSalida)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Las fechas deben tener el formato AAAA-MM-DD."
            });
        }

        const entrada = new Date(`${fechaEntrada}T00:00:00.000Z`);
        const salida = new Date(`${fechaSalida}T00:00:00.000Z`);

        if (salida <= entrada) {
            return res.status(400).json({
                exito: false,
                mensaje: "La fecha de salida debe ser posterior a la entrada."
            });
        }

        const hoy = inicioHoyColombiaDate();
        if (entrada < hoy) {
            return res.status(400).json({
                exito: false,
                mensaje: "La fecha de entrada no puede estar en el pasado."
            });
        }

        const numeroNoches = Math.round((salida - entrada) / 86400000);

        let numeros = Array.isArray(habitacionNumeros)
            ? habitacionNumeros.map(Number)
            : [];

        if (numeros.length === 0 && habitacionNumero !== undefined) {
            numeros = [Number(habitacionNumero)];
        }

        if (
            numeros.length === 0 ||
            numeros.some((n) => !obtenerHabitacion(n)) ||
            new Set(numeros).size !== numeros.length
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Selecciona una o varias habitaciones válidas del hotel, sin repetir."
            });
        }

        const adultos = Number(cantidadAdultos);
        const ninos = cantidadNinos === undefined ? 0 : Number(cantidadNinos);

        if (
            cantidadAdultos === undefined ||
            !Number.isInteger(adultos) || adultos < 1 ||
            !Number.isInteger(ninos) || ninos < 0
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Indica una cantidad válida de adultos y niños."
            });
        }

        const huespedes = adultos + ninos;
        if (cantidadHuespedes !== undefined && Number(cantidadHuespedes) !== huespedes) {
            return res.status(400).json({
                exito: false,
                mensaje: "El total de huéspedes no coincide con adultos y niños."
            });
        }

        const capacidadTotal = numeros.reduce(
            (total, n) => total + obtenerHabitacion(n).capacidad,
            0
        );

        if (huespedes > capacidadTotal) {
            return res.status(400).json({
                exito: false,
                mensaje: `Has seleccionado habitaciones para ${capacidadTotal} personas, pero registraste ${huespedes} huéspedes.`
            });
        }

        if (!["nequi", "hotel"].includes(metodoPago)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Selecciona Nequi o pago presencial en el hotel."
            });
        }

        // Verificar disponibilidad real contra reservas activas
        const coincidencias = await verificarConflictoHabitaciones(
            Reserva,
            numeros,
            entrada,
            salida
        );

        if (coincidencias.length > 0) {
            return res.status(409).json({
                exito: false,
                codigo: "HABITACIONES_NO_DISPONIBLES",
                mensaje:
                    "Estas habitaciones ya están reservadas para las fechas elegidas: " +
                    coincidencias.join(", ") +
                    ". Selecciona otras habitaciones o cambia las fechas.",
                habitacionesOcupadas: coincidencias
            });
        }

        const precioPorNoche = numeros.reduce(
            (total, n) => total + obtenerHabitacion(n).precio,
            0
        );
        const precioTotal = precioPorNoche * numeroNoches;

        const nuevaReserva = new Reserva({
            codigoReserva: generarCodigoReserva(),
            habitacionNumero: numeros.length === 1 ? numeros[0] : undefined,
            habitacionNumeros: numeros,
            cliente: {
                nombre: cliente.nombre.trim(),
                documento: typeof cliente.documento === "string" ? cliente.documento.trim() : "",
                correo,
                telefono: cliente.telefono.trim()
            },
            fechaEntrada: entrada,
            fechaSalida: salida,
            cantidadAdultos: adultos,
            cantidadNinos: ninos,
            cantidadHuespedes: huespedes,
            metodoPago,
            observaciones: typeof observaciones === "string" ? observaciones.trim() : "",
            precioPorNoche,
            numeroNoches,
            precioTotal,
            estadoReserva: "pendiente",
            estadoPago: "pendiente"
        });

        await nuevaReserva.save();

        return res.status(201).json({
            exito: true,
            mensaje: "La solicitud de reserva se registró correctamente.",
            reserva: {
                _id: nuevaReserva._id,
                codigoReserva: nuevaReserva.codigoReserva,
                habitacionNumeros: nuevaReserva.habitacionNumeros,
                cliente: nuevaReserva.cliente,
                fechaEntrada: nuevaReserva.fechaEntrada,
                fechaSalida: nuevaReserva.fechaSalida,
                cantidadAdultos: nuevaReserva.cantidadAdultos,
                cantidadNinos: nuevaReserva.cantidadNinos,
                cantidadHuespedes: nuevaReserva.cantidadHuespedes,
                metodoPago: nuevaReserva.metodoPago,
                precioPorNoche: nuevaReserva.precioPorNoche,
                numeroNoches: nuevaReserva.numeroNoches,
                precioTotal: nuevaReserva.precioTotal,
                estadoReserva: nuevaReserva.estadoReserva,
                estadoPago: nuevaReserva.estadoPago
            }
        });
    } catch (error) {
        console.error("Error al registrar reserva:", error);
        if (error.code === 11000) {
            return res.status(409).json({
                exito: false,
                mensaje: "Se presentó un código de reserva duplicado. Intenta nuevamente."
            });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({
                exito: false,
                mensaje: "Los datos de la reserva no cumplen las validaciones.",
                detalle: error.message
            });
        }
        return res.status(500).json({
            exito: false,
            mensaje: "Ocurrió un error interno al registrar la reserva."
        });
    }
});

// Helper compartido para actualizar estado de reserva/pago validando conflictos al reactivar
async function actualizarReservaHelper(req, res, { soloPago = false, soloEstado = false } = {}) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de reserva inválido."
            });
        }

        const estadoReserva = soloPago ? undefined : req.body.estadoReserva;
        const estadoPago = soloEstado ? undefined : req.body.estadoPago;
        const clienteDocumento = (!soloPago && !soloEstado) ? req.body.clienteDocumento : undefined;
        const clienteNombre = (!soloPago && !soloEstado) ? req.body.clienteNombre : undefined;

        if (!estadoReserva && !estadoPago && clienteDocumento === undefined && clienteNombre === undefined) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes indicar el nuevo estado o los datos del cliente a actualizar."
            });
        }

        const estadosReservaValidos = ["pendiente", "confirmada", "cancelada", "completada"];
        const estadosPagoValidos = ["pendiente", "pagado", "fallido", "reembolsado"];

        if (estadoReserva && !estadosReservaValidos.includes(estadoReserva)) {
            return res.status(400).json({
                exito: false,
                mensaje: "El estado de la reserva no es válido."
            });
        }

        if (estadoPago && !estadosPagoValidos.includes(estadoPago)) {
            return res.status(400).json({
                exito: false,
                mensaje: "El estado del pago no es válido."
            });
        }

        const reserva = await Reserva.findById(req.params.id);
        if (!reserva) {
            return res.status(404).json({
                exito: false,
                mensaje: "No se encontró la reserva."
            });
        }

        const estadoReservaFinal = estadoReserva || reserva.estadoReserva;
        const estadoPagoFinal = estadoPago || reserva.estadoPago;

        // Validar disponibilidad cuando se cambia el estado a uno activo ("pendiente" o "confirmada")
        if ((estadoReserva || estadoPago) && ["pendiente", "confirmada"].includes(estadoReservaFinal)) {
            const habitacionesDeReserva = obtenerHabitacionesReserva(reserva);
            const coincidencias = await verificarConflictoHabitaciones(
                Reserva,
                habitacionesDeReserva,
                reserva.fechaEntrada,
                reserva.fechaSalida,
                reserva._id
            );

            if (coincidencias.length > 0) {
                return res.status(409).json({
                    exito: false,
                    codigo: "HABITACIONES_NO_DISPONIBLES",
                    mensaje:
                        `No es posible activar o confirmar esta reserva porque la(s) habitación(es) ` +
                        `${coincidencias.join(", ")} ya tienen otra reserva activa para esas fechas.`,
                    habitacionesOcupadas: coincidencias
                });
            }
        }

        if (
            estadoReservaFinal === "confirmada" &&
            reserva.metodoPago === "nequi" &&
            estadoPagoFinal !== "pagado"
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Verifica primero la transferencia de Nequi antes de confirmar esta reserva."
            });
        }

        if (estadoReservaFinal === "cancelada" && estadoPago === "pagado") {
            return res.status(400).json({
                exito: false,
                mensaje: "La reserva está cancelada. Revisa el caso antes de registrar el pago."
            });
        }

        if (estadoReserva) reserva.estadoReserva = estadoReserva;
        if (estadoPago) reserva.estadoPago = estadoPago;
        if (clienteDocumento !== undefined) {
            if (!reserva.cliente) reserva.cliente = {};
            reserva.cliente.documento = String(clienteDocumento || "").trim();
        }
        if (clienteNombre !== undefined && String(clienteNombre).trim()) {
            if (!reserva.cliente) reserva.cliente = {};
            reserva.cliente.nombre = String(clienteNombre).trim();
        }

        await reserva.save();

        return res.status(200).json({
            exito: true,
            mensaje: "Reserva actualizada correctamente.",
            reserva
        });
    } catch (error) {
        console.error("Error al actualizar la reserva:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al actualizar la reserva."
        });
    }
}

router.patch("/:id/pago", verificarToken, soloPersonal, (req, res) =>
    actualizarReservaHelper(req, res, { soloPago: true })
);

router.patch("/:id/estado", verificarToken, soloPersonal, (req, res) =>
    actualizarReservaHelper(req, res, { soloEstado: true })
);

router.patch("/:id", verificarToken, soloPersonal, (req, res) =>
    actualizarReservaHelper(req, res)
);

// Enviar factura electrónica de reserva al correo del cliente
router.post("/:id/enviar-factura", verificarToken, soloPersonal, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de reserva inválido."
            });
        }

        const reserva = await Reserva.findById(req.params.id).lean();
        if (!reserva) {
            return res.status(404).json({
                exito: false,
                mensaje: "No se encontró la reserva."
            });
        }

        const correoDestino = (req.body && req.body.correo ? String(req.body.correo).trim() : "")
            || (reserva.cliente && reserva.cliente.correo ? String(reserva.cliente.correo).trim() : "");

        if (!correoDestino || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoDestino)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes indicar un correo electrónico válido para enviar la factura."
            });
        }

        const codReserva = reserva.codigoReserva || String(reserva._id).slice(-6).toUpperCase();
        const numeroFactura = `FAC-${codReserva}`;
        const fechaStr = formatearFechaHoraColombia(reserva.createdAt || Date.now());

        const noches = Number(reserva.numeroNoches) || 1;
        const habs = obtenerHabitacionesReserva(reserva);
        const habTexto = habs.length ? habs.map(n => `#${n}`).join(", ") : "Sin asignar";
        const unitario = noches > 0 ? Math.round((Number(reserva.precioTotal) || 0) / noches) : (Number(reserva.precioPorNoche) || 0);

        const fEnt = reserva.fechaEntrada ? new Date(reserva.fechaEntrada).toISOString().slice(0, 10) : "";
        const fSal = reserva.fechaSalida ? new Date(reserva.fechaSalida).toISOString().slice(0, 10) : "";

        const filas = [
            {
                cantidad: noches,
                descripcion: `Alojamiento Hab. ${habTexto} (${noches} noche${noches > 1 ? "s" : ""}) · ${fEnt} al ${fSal}`,
                unitario,
                subtotal: Number(reserva.precioTotal) || 0
            }
        ];

        const html = generarHtmlFactura({
            numeroFactura,
            fecha: fechaStr,
            metodoPago: reserva.metodoPago || "hotel",
            estadoReserva: String(reserva.estadoReserva || "confirmada").toUpperCase(),
            estadoPago: String(reserva.estadoPago || "pendiente").toUpperCase(),
            cliente: {
                nombre: reserva.cliente?.nombre || "Consumidor Final",
                documento: reserva.cliente?.documento || "No registra",
                telefono: reserva.cliente?.telefono || "No registra",
                correo: correoDestino
            },
            filas,
            total: Number(reserva.precioTotal) || 0
        });

        const texto =
            `HOTEL VYC PASTO (NIT: 12960993-0)\n` +
            `Factura / Comprobante N°: ${numeroFactura}\n` +
            `Cliente: ${reserva.cliente?.nombre || "Consumidor Final"}\n` +
            (reserva.cliente?.documento ? `NIT / Cédula: ${reserva.cliente.documento}\n` : "") +
            `Habitación(es): ${habTexto} (${noches} noche(s): ${fEnt} al ${fSal})\n` +
            `Total Liquidado: $${Number(reserva.precioTotal || 0).toLocaleString("es-CO")}\n` +
            `Estado Pago: ${String(reserva.estadoPago || "pendiente").toUpperCase()}\n\n` +
            `¡Gracias por hospedarse en Hotel VYC!`;

        const resultado = await enviarCorreo({
            para: correoDestino,
            asunto: `Factura Electrónica ${numeroFactura} - Hotel VYC Pasto`,
            texto,
            html
        });

        if (!resultado.enviado) {
            return res.status(200).json({
                exito: false,
                enviado: false,
                smtpNoConfigurado: resultado.motivo === "SMTP_NO_CONFIGURADO",
                mensaje: resultado.mensaje
            });
        }

        return res.status(200).json({
            exito: true,
            enviado: true,
            mensaje: `Factura electrónica ${numeroFactura} enviada correctamente a ${correoDestino}.`
        });
    } catch (error) {
        console.error("Error al enviar factura de reserva:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al enviar la factura por correo."
        });
    }
});

module.exports = router;
