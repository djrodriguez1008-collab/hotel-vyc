const express = require("express");
const router = express.Router();
const Reserva = require("../models/Reserva");
const verificarToken = require("../middleware/verificarToken");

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

// =====================================================
// 1. HABITACIONES DEL HOTEL VYC
// =====================================================

const habitaciones = {
    101: { tipo: "doble", capacidad: 4, precio: 80000 },
    102: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    103: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    104: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    105: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    106: { tipo: "sencilla", capacidad: 2, precio: 40000 },

    201: { tipo: "doble", capacidad: 4, precio: 80000 },
    202: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    203: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    204: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    205: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    206: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    207: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    208: { tipo: "sencilla", capacidad: 2, precio: 40000 },

    301: { tipo: "doble", capacidad: 4, precio: 80000 },
    302: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    303: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    304: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    305: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    306: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    307: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    308: { tipo: "sencilla", capacidad: 2, precio: 40000 },

    401: { tipo: "doble", capacidad: 4, precio: 80000 },
    402: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    403: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    404: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    405: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    406: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    407: { tipo: "sencilla", capacidad: 2, precio: 40000 },
    408: { tipo: "sencilla", capacidad: 2, precio: 40000 }
};


// =====================================================
// 2. FUNCIONES AUXILIARES
// =====================================================

function fechaValida(valor) {
    if (
        typeof valor !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(valor)
    ) {
        return false;
    }

    const fecha = new Date(`${valor}T00:00:00.000Z`);

    return (
        !Number.isNaN(fecha.getTime()) &&
        fecha.toISOString().slice(0, 10) === valor
    );
}


function obtenerHabitacionesReserva(reserva) {
    const numeros = Array.isArray(reserva.habitacionNumeros)
        ? reserva.habitacionNumeros.map(Number)
        : [];

    // Compatibilidad con reservas antiguas de una habitación.
    if (
        reserva.habitacionNumero !== undefined &&
        reserva.habitacionNumero !== null
    ) {
        numeros.push(Number(reserva.habitacionNumero));
    }

    return [...new Set(numeros)];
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
// 3. CONSULTAR RESERVAS
// GET /api/reservas
// =====================================================

router.get("/", verificarToken, soloPersonal, async (req, res) => {
    try {
        const reservas = await Reserva.find()
            .sort({ createdAt: -1 })
            .lean();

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
// 4. CONSULTAR DISPONIBILIDAD
// GET /api/reservas/disponibilidad
// =====================================================

router.get("/disponibilidad", async (req, res) => {
    try {
        const { fechaEntrada, fechaSalida } = req.query;

        if (
            !fechaValida(fechaEntrada) ||
            !fechaValida(fechaSalida)
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Selecciona fechas válidas."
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

        // Buscar reservas activas que se crucen con las fechas solicitadas.
        const reservasExistentes = await Reserva.find({
            estadoReserva: {
                $in: ["pendiente", "confirmada"]
            },
            fechaEntrada: { $lt: salida },
            fechaSalida: { $gt: entrada }
        }).lean();

        const ocupadas = new Set();

        for (const reserva of reservasExistentes) {
            for (const numero of obtenerHabitacionesReserva(reserva)) {
                ocupadas.add(numero);
            }
        }

        const disponibles = Object.entries(habitaciones)
            .filter(([numero]) => !ocupadas.has(Number(numero)))
            .map(([numero, datos]) => ({
                numero: Number(numero),
                tipo: datos.tipo,
                capacidad: datos.capacidad,
                precio: datos.precio
            }));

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
// 5. REGISTRAR UNA RESERVA
// POST /api/reservas
// =====================================================

router.post("/", async (req, res) => {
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
        } = req.body;

        // ---------------------------------------------
        // A. VALIDAR LOS DATOS DEL CLIENTE
        // ---------------------------------------------

        if (
            !cliente ||
            typeof cliente.nombre !== "string" ||
            !cliente.nombre.trim() ||
            typeof cliente.correo !== "string" ||
            !cliente.correo.trim() ||
            typeof cliente.telefono !== "string" ||
            !cliente.telefono.trim()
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

        // ---------------------------------------------
        // B. VALIDAR FECHAS
        // ---------------------------------------------

        if (
            !fechaValida(fechaEntrada) ||
            !fechaValida(fechaSalida)
        ) {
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

        const hoy = new Date();
        hoy.setUTCHours(0, 0, 0, 0);

        if (entrada < hoy) {
            return res.status(400).json({
                exito: false,
                mensaje: "La fecha de entrada no puede estar en el pasado."
            });
        }

        const numeroNoches = Math.round(
            (salida - entrada) / (1000 * 60 * 60 * 24)
        );

        // ---------------------------------------------
        // C. OBTENER Y VALIDAR LAS HABITACIONES
        // ---------------------------------------------

        let numeros = Array.isArray(habitacionNumeros)
            ? habitacionNumeros.map(Number)
            : [];

        // Compatibilidad con el formulario de una habitación.
        if (
            numeros.length === 0 &&
            habitacionNumero !== undefined
        ) {
            numeros = [Number(habitacionNumero)];
        }

        if (
            numeros.length === 0 ||
            numeros.some(numero =>
                !Number.isInteger(numero) ||
                !habitaciones[numero]
            ) ||
            new Set(numeros).size !== numeros.length
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Selecciona una o varias habitaciones válidas, sin repetir."
            });
        }

        // ---------------------------------------------
        // D. VALIDAR ADULTOS, NIÑOS Y CAPACIDAD
        // ---------------------------------------------

        const adultos = Number(cantidadAdultos);
        const ninos = Number(cantidadNinos);

        if (
            cantidadAdultos === undefined ||
            cantidadNinos === undefined ||
            !Number.isInteger(adultos) ||
            adultos < 1 ||
            !Number.isInteger(ninos) ||
            ninos < 0
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "Indica una cantidad válida de adultos y niños."
            });
        }

        const huespedes = adultos + ninos;

        if (
            cantidadHuespedes !== undefined &&
            Number(cantidadHuespedes) !== huespedes
        ) {
            return res.status(400).json({
                exito: false,
                mensaje: "El total de huéspedes no coincide con adultos y niños."
            });
        }

        const capacidadTotal = numeros.reduce(
            (total, numero) =>
                total + habitaciones[numero].capacidad,
            0
        );

        if (huespedes > capacidadTotal) {
            return res.status(400).json({
                exito: false,
                mensaje:
                    `Has seleccionado habitaciones para ${capacidadTotal} personas, ` +
                    `pero registraste ${huespedes} huéspedes.`
            });
        }

        // ---------------------------------------------
        // E. VALIDAR EL MÉTODO DE PAGO
        // ---------------------------------------------

        if (!["nequi", "hotel"].includes(metodoPago)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Selecciona Nequi o pago presencial en el hotel."
            });
        }

        // ---------------------------------------------
        // F. VERIFICAR DISPONIBILIDAD REAL
        // ---------------------------------------------

        const reservasExistentes = await Reserva.find({
            estadoReserva: {
                $in: ["pendiente", "confirmada"]
            },
            fechaEntrada: { $lt: salida },
            fechaSalida: { $gt: entrada }
        }).lean();

        const habitacionesOcupadas = new Set();

        for (const reserva of reservasExistentes) {
            for (const numero of obtenerHabitacionesReserva(reserva)) {
                habitacionesOcupadas.add(numero);
            }
        }

        const coincidencias = numeros.filter(
            numero => habitacionesOcupadas.has(numero)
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

        // ---------------------------------------------
        // G. CALCULAR PRECIOS
        // ---------------------------------------------

        const precioPorNoche = numeros.reduce(
            (total, numero) =>
                total + habitaciones[numero].precio,
            0
        );

        const precioTotal = precioPorNoche * numeroNoches;

        // ---------------------------------------------
        // H. PREPARAR Y GUARDAR LA RESERVA
        // ---------------------------------------------

        const nuevaReserva = new Reserva({
            codigoReserva: generarCodigoReserva(),

            habitacionNumero:
                numeros.length === 1 ? numeros[0] : undefined,

            habitacionNumeros: numeros,

            cliente: {
                nombre: cliente.nombre.trim(),
                correo,
                telefono: cliente.telefono.trim()
            },

            fechaEntrada: entrada,
            fechaSalida: salida,

            cantidadAdultos: adultos,
            cantidadNinos: ninos,
            cantidadHuespedes: huespedes,

            metodoPago,

            observaciones:
                typeof observaciones === "string"
                    ? observaciones.trim()
                    : "",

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

// =====================================================
// ADMINISTRACIÓN: ACTUALIZAR ESTADO DEL PAGO
// PATCH /api/reservas/:id/pago
// =====================================================

router.patch("/:id/pago", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { estadoPago } = req.body;

        const estadosPermitidos = [
            "pendiente",
            "pagado",
            "fallido",
            "reembolsado"
        ];

        if (!estadosPermitidos.includes(estadoPago)) {
            return res.status(400).json({
                mensaje: "El estado del pago no es válido."
            });
        }

        const reserva = await Reserva.findById(req.params.id);

        if (!reserva) {
            return res.status(404).json({
                mensaje: "No se encontró la reserva."
            });
        }

        // No registrar un pago como realizado si la reserva
        // ya está cancelada.
        if (
            reserva.estadoReserva === "cancelada" &&
            estadoPago === "pagado"
        ) {
            return res.status(400).json({
                mensaje:
                    "La reserva está cancelada. Revisa el caso antes de registrar el pago."
            });
        }

        reserva.estadoPago = estadoPago;

        await reserva.save();

        return res.status(200).json({
            mensaje: "Estado del pago actualizado correctamente.",
            reserva
        });

    } catch (error) {
        console.error("Error al actualizar el pago:", error);

        return res.status(500).json({
            mensaje: "Error al actualizar el estado del pago."
        });
    }
});


// =====================================================
// ADMINISTRACIÓN: ACTUALIZAR ESTADO DE LA RESERVA
// PATCH /api/reservas/:id/estado
// =====================================================

router.patch("/:id/estado", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { estadoReserva } = req.body;

        const estadosPermitidos = [
            "pendiente",
            "confirmada",
            "cancelada",
            "completada"
        ];

        if (!estadosPermitidos.includes(estadoReserva)) {
            return res.status(400).json({
                mensaje: "El estado de la reserva no es válido."
            });
        }

        const reserva = await Reserva.findById(req.params.id);

        if (!reserva) {
            return res.status(404).json({
                mensaje: "No se encontró la reserva."
            });
        }

        // Exigir que el pago esté verificado antes de confirmar
        // una reserva pagada mediante Nequi.
        if (
            estadoReserva === "confirmada" &&
            reserva.metodoPago === "nequi" &&
            reserva.estadoPago !== "pagado"
        ) {
            return res.status(400).json({
                mensaje:
                    "Verifica primero la transferencia de Nequi antes de confirmar esta reserva."
            });
        }

        reserva.estadoReserva = estadoReserva;

        await reserva.save();

        return res.status(200).json({
            mensaje: "Estado de la reserva actualizado correctamente.",
            reserva
        });

    } catch (error) {
        console.error("Error al actualizar la reserva:", error);

        return res.status(500).json({
            mensaje: "Error al actualizar el estado de la reserva."
        });
    }
});

// =====================================================
// ADMINISTRACIÓN: ACTUALIZAR ESTADO GENERAL DE LA RESERVA
// PATCH /api/reservas/:id
// =====================================================

router.patch("/:id", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { estadoReserva, estadoPago } = req.body;

        if (!estadoReserva && !estadoPago) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes indicar el nuevo estado de la reserva o del pago."
            });
        }

        const reserva = await Reserva.findById(req.params.id);

        if (!reserva) {
            return res.status(404).json({
                exito: false,
                mensaje: "No se encontró la reserva."
            });
        }

        if (estadoReserva) {
            const estadosPermitidos = [
                "pendiente",
                "confirmada",
                "cancelada",
                "completada"
            ];

            if (!estadosPermitidos.includes(estadoReserva)) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "El estado de la reserva no es válido."
                });
            }

            if (
                estadoReserva === "confirmada" &&
                reserva.metodoPago === "nequi" &&
                (estadoPago ? estadoPago !== "pagado" : reserva.estadoPago !== "pagado")
            ) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "Verifica primero la transferencia de Nequi antes de confirmar esta reserva."
                });
            }

            reserva.estadoReserva = estadoReserva;
        }

        if (estadoPago) {
            const estadosPermitidos = [
                "pendiente",
                "pagado",
                "fallido",
                "reembolsado"
            ];

            if (!estadosPermitidos.includes(estadoPago)) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "El estado del pago no es válido."
                });
            }

            if (reserva.estadoReserva === "cancelada" && estadoPago === "pagado") {
                return res.status(400).json({
                    exito: false,
                    mensaje: "La reserva está cancelada. Revisa el caso antes de registrar el pago."
                });
            }

            reserva.estadoPago = estadoPago;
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
});

module.exports = router;