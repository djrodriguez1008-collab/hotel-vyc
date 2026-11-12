const express = require("express");
const Turno = require("../models/Turno");
const Venta = require("../models/Venta");
const Producto = require("../models/Producto");
const Reserva = require("../models/Reserva");
const verificarToken = require("../middleware/verificarToken");

const router = express.Router();

const soloPersonal = (req, res, next) => {
    if (!["propietario", "administrador", "recepcionista"].includes(req.usuario.rol)) {
        return res.status(403).json({
            exito: false,
            mensaje: "Acceso no autorizado para gestionar turnos y caja."
        });
    }
    next();
};

// 1. Consultar el turno activo del recepcionista actual
router.get("/activo", verificarToken, soloPersonal, async (req, res) => {
    try {
        const turno = await Turno.findOne({
            recepcionista: req.usuario.id,
            estado: "abierto"
        }).sort({ fechaApertura: -1 });

        if (!turno) {
            return res.status(200).json({
                exito: true,
                turnoActivo: false,
                mensaje: "No tienes ningún turno abierto en este momento."
            });
        }

        // Consultar ventas registradas durante este turno
        const ventas = await Venta.find({ turno: turno._id }).sort({ createdAt: -1 });

        res.status(200).json({
            exito: true,
            turnoActivo: true,
            turno,
            ventas
        });
    } catch (error) {
        console.error("Error al consultar turno activo:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error al consultar el turno activo."
        });
    }
});

// 2. Abrir turno (ingreso de base de efectivo en caja)
router.post("/abrir", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { baseEfectivo } = req.body;

        if (baseEfectivo === undefined || isNaN(Number(baseEfectivo)) || Number(baseEfectivo) < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes ingresar una base inicial de efectivo válida (mayor o igual a 0)."
            });
        }

        // Verificar si ya tiene un turno abierto
        const turnoExistente = await Turno.findOne({
            recepcionista: req.usuario.id,
            estado: "abierto"
        });

        if (turnoExistente) {
            return res.status(400).json({
                exito: false,
                mensaje: "Ya tienes un turno abierto actualmente. Debes cerrarlo antes de iniciar otro."
            });
        }

        const base = Number(baseEfectivo);

        const nuevoTurno = await Turno.create({
            recepcionista: req.usuario.id,
            nombreRecepcionista: req.usuario.nombre,
            baseEfectivo: base,
            efectivoEsperadoEnCaja: base,
            totalEfectivoVentas: 0,
            totalNequiVentas: 0,
            totalGeneral: 0,
            estado: "abierto"
        });

        res.status(201).json({
            exito: true,
            mensaje: `Turno abierto con éxito. Base inicial en caja: $${base.toLocaleString("es-CO")}.`,
            turno: nuevoTurno
        });
    } catch (error) {
        console.error("Error al abrir turno:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error al abrir el turno."
        });
    }
});

// 3. Registrar venta durante el turno (productos del inventario o habitación presencial)
router.post("/venta", verificarToken, soloPersonal, async (req, res) => {
    try {
        const {
            tipo,
            items,
            habitacion,
            metodoPago,
            observaciones,
            clienteNombre,
            clienteDocumento,
            clienteTelefono,
            clienteCorreo
        } = req.body;

        // 1. Validar que tenga un turno abierto
        const turno = await Turno.findOne({
            recepcionista: req.usuario.id,
            estado: "abierto"
        });

        if (!turno) {
            return res.status(400).json({
                exito: false,
                mensaje: "No puedes registrar ventas sin un turno abierto. Por favor abre tu turno primero con la base de caja."
            });
        }

        const metodo = metodoPago ? metodoPago.toLowerCase().trim() : "efectivo";
        if (!["efectivo", "nequi", "tarjeta"].includes(metodo)) {
            return res.status(400).json({
                exito: false,
                mensaje: "El método de pago debe ser 'efectivo', 'nequi' o 'tarjeta'."
            });
        }

        let totalVenta = 0;
        let itemsProcesados = [];
        let detalleHabitacion = null;

        // Caso A: Venta de productos del inventario (aguas, gaseosas, mecatos, preservativos, etc.)
        if (tipo === "producto") {
            if (!Array.isArray(items) || items.length === 0) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "Debes seleccionar al menos un producto para la venta."
                });
            }

            for (const item of items) {
                const prod = await Producto.findById(item.productoId);
                if (!prod || !prod.activo) {
                    return res.status(404).json({
                        exito: false,
                        mensaje: `El producto con ID ${item.productoId} no está disponible.`
                    });
                }

                const cant = Number(item.cantidad) || 1;
                if (prod.stock < cant) {
                    return res.status(400).json({
                        exito: false,
                        mensaje: `Stock insuficiente para "${prod.nombre}". Disponibles: ${prod.stock}, solicitados: ${cant}.`
                    });
                }

                const subtotal = prod.precio * cant;
                totalVenta += subtotal;

                // Descontar del inventario
                prod.stock -= cant;
                await prod.save();

                itemsProcesados.push({
                    producto: prod._id,
                    nombre: prod.nombre,
                    cantidad: cant,
                    precioUnitario: prod.precio,
                    subtotal
                });
            }

            turno.totalVentasProductos += totalVenta;

        // Caso B: Venta presencial de habitación
        } else if (tipo === "habitacion") {
            if (!habitacion || !habitacion.numero || !habitacion.huespedNombre || !habitacion.precioNoche) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "Debes completar el número de habitación, nombre del huésped y tarifa por noche."
                });
            }

            const numHab = Number(habitacion.numero);
            const noches = Number(habitacion.noches) || 1;
            const precioNoche = Number(habitacion.precioNoche);
            totalVenta = precioNoche * noches;

            // Calcular fechas de estancia (desde hoy por el número de noches indicadas)
            const hoyStr = new Date().toISOString().slice(0, 10);
            const fechaEntrada = new Date(`${hoyStr}T00:00:00.000Z`);
            const fechaSalida = new Date(fechaEntrada.getTime() + noches * 86400000);

            // Verificar si la habitación ya está ocupada/reservada en esas fechas
            const conflictoReserva = await Reserva.findOne({
                estadoReserva: { $in: ["pendiente", "confirmada"] },
                $or: [
                    { habitacionNumero: numHab },
                    { habitacionNumeros: numHab }
                ],
                fechaEntrada: { $lt: fechaSalida },
                fechaSalida: { $gt: fechaEntrada }
            });

            if (conflictoReserva) {
                return res.status(409).json({
                    exito: false,
                    mensaje: `La habitación #${numHab} ya aparece reservada u ocupada en esas fechas (Reserva ${conflictoReserva.codigoReserva}).`
                });
            }

            // Registrar automáticamente la estancia en el sistema general de Reservas para bloquear disponibilidad web
            const codigoPresencial = `VYC-REC-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
            await Reserva.create({
                codigoReserva: codigoPresencial,
                habitacionNumero: numHab,
                habitacionNumeros: [numHab],
                cliente: {
                    nombre: habitacion.huespedNombre.trim(),
                    correo: habitacion.correo ? habitacion.correo.trim().toLowerCase() : "recepcion@hotelvyc.com",
                    telefono: habitacion.telefono ? habitacion.telefono.trim() : "Mostrador"
                },
                fechaEntrada,
                fechaSalida,
                cantidadHuespedes: Number(habitacion.huespedes) || 1,
                cantidadAdultos: Number(habitacion.huespedes) || 1,
                cantidadNinos: 0,
                precioPorNoche: precioNoche,
                numeroNoches: noches,
                precioTotal: totalVenta,
                metodoPago: metodo === "nequi" ? "nequi" : "hotel",
                estadoReserva: "confirmada",
                estadoPago: "pagado",
                observaciones: `Venta presencial en mostrador registrada por ${req.usuario.nombre}`
            });

            detalleHabitacion = {
                numero: numHab,
                huespedNombre: habitacion.huespedNombre.trim(),
                documentoCliente: (habitacion.documentoCliente || clienteDocumento || "").trim(),
                telefonoCliente: (habitacion.telefono || clienteTelefono || "").trim(),
                correoCliente: (habitacion.correo || clienteCorreo || "").trim(),
                noches,
                precioNoche
            };

            turno.totalVentasHabitaciones += totalVenta;

        } else {
            return res.status(400).json({
                exito: false,
                mensaje: "El tipo de venta debe ser 'producto' o 'habitacion'."
            });
        }

        // Determinar datos del cliente
        let finalClienteNombre = clienteNombre ? clienteNombre.trim() : "";
        if (!finalClienteNombre && habitacion && habitacion.huespedNombre) {
            finalClienteNombre = habitacion.huespedNombre.trim();
        }
        if (!finalClienteNombre) finalClienteNombre = "Consumidor Final";

        const finalClienteDoc = clienteDocumento ? clienteDocumento.trim() : (habitacion?.documentoCliente || "");
        const finalClienteTel = clienteTelefono ? clienteTelefono.trim() : (habitacion?.telefono || "");
        const finalClienteCor = clienteCorreo ? clienteCorreo.trim() : (habitacion?.correo || "");

        // Crear registro de la venta
        const nuevaVenta = await Venta.create({
            turno: turno._id,
            recepcionista: req.usuario.id,
            nombreRecepcionista: req.usuario.nombre,
            tipo,
            items: itemsProcesados,
            habitacion: detalleHabitacion,
            clienteNombre: finalClienteNombre,
            clienteDocumento: finalClienteDoc,
            clienteTelefono: finalClienteTel,
            clienteCorreo: finalClienteCor,
            metodoPago: metodo,
            total: totalVenta,
            observaciones: observaciones ? observaciones.trim() : ""
        });

        // Actualizar acumuladores del turno
        if (metodo === "efectivo") {
            turno.totalEfectivoVentas += totalVenta;
            turno.efectivoEsperadoEnCaja = turno.baseEfectivo + turno.totalEfectivoVentas;
        } else if (metodo === "nequi" || metodo === "tarjeta") {
            turno.totalNequiVentas += totalVenta;
        }

        turno.totalGeneral += totalVenta;
        await turno.save();

        res.status(201).json({
            exito: true,
            mensaje: `Venta registrada por $${totalVenta.toLocaleString("es-CO")} (${metodo}).`,
            venta: nuevaVenta,
            cajaActual: {
                baseEfectivo: turno.baseEfectivo,
                totalEfectivo: turno.totalEfectivoVentas,
                totalNequi: turno.totalNequiVentas,
                efectivoEsperadoEnCaja: turno.efectivoEsperadoEnCaja
            }
        });

    } catch (error) {
        console.error("Error al registrar venta:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error interno al registrar la venta."
        });
    }
});

// 4. Cerrar turno con arqueo y cuadre de caja
router.post("/cerrar", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { efectivoEntregado, observaciones } = req.body;

        const turno = await Turno.findOne({
            recepcionista: req.usuario.id,
            estado: "abierto"
        });

        if (!turno) {
            return res.status(400).json({
                exito: false,
                mensaje: "No tienes ningún turno abierto para cerrar."
            });
        }

        if (efectivoEntregado === undefined || isNaN(Number(efectivoEntregado)) || Number(efectivoEntregado) < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes ingresar el valor total de efectivo físico contado en caja."
            });
        }

        const contado = Number(efectivoEntregado);
        const esperado = turno.baseEfectivo + turno.totalEfectivoVentas;
        const diferencia = contado - esperado;

        turno.efectivoEsperadoEnCaja = esperado;
        turno.efectivoEntregado = contado;
        turno.diferenciaCaja = diferencia;
        turno.fechaCierre = new Date();
        turno.estado = "cerrado";
        if (observaciones) turno.observaciones = observaciones.trim();

        await turno.save();

        let diagnosticoCuadre = "Cuadre exacto de caja.";
        if (diferencia > 0) {
            diagnosticoCuadre = `Sobrante en caja de +$${diferencia.toLocaleString("es-CO")}.`;
        } else if (diferencia < 0) {
            diagnosticoCuadre = `Faltante en caja de -$${Math.abs(diferencia).toLocaleString("es-CO")}.`;
        }

        res.status(200).json({
            exito: true,
            mensaje: `Turno cerrado con éxito. ${diagnosticoCuadre}`,
            resumenCuadre: {
                recepcionista: turno.nombreRecepcionista,
                fechaApertura: turno.fechaApertura,
                fechaCierre: turno.fechaCierre,
                baseInicial: turno.baseEfectivo,
                ventasEfectivo: turno.totalEfectivoVentas,
                ventasNequi: turno.totalNequiVentas,
                totalRecaudado: turno.totalGeneral,
                efectivoEsperado: esperado,
                efectivoEntregado: contado,
                diferencia,
                diagnosticoCuadre
            }
        });

    } catch (error) {
        console.error("Error al cerrar turno:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error interno al cerrar el turno."
        });
    }
});

// 5. Historial de turnos y arqueos (propietario ve todos, recepcionista ve los suyos)
router.get("/historial", verificarToken, soloPersonal, async (req, res) => {
    try {
        const filtro = {};
        if (req.usuario.rol === "recepcionista") {
            filtro.recepcionista = req.usuario.id;
        }

        const turnos = await Turno.find(filtro)
            .sort({ fechaApertura: -1 })
            .limit(50)
            .lean();

        res.status(200).json({
            exito: true,
            total: turnos.length,
            turnos
        });
    } catch (error) {
        console.error("Error al consultar historial de turnos:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error al consultar el historial de turnos."
        });
    }
});

module.exports = router;

