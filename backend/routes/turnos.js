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
        let totalProductos = 0;
        let totalHabitacion = 0;
        let itemsProcesados = [];
        let detalleHabitacion = null;

        // Función auxiliar para procesar y descontar stock de productos
        const procesarProductos = async (listaItems) => {
            let subtotalTotal = 0;
            const procesados = [];

            for (const item of listaItems) {
                const prod = await Producto.findById(item.productoId);
                if (!prod || !prod.activo) {
                    throw new Error(`El producto seleccionado "${item.nombre || item.productoId}" no está disponible.`);
                }

                const cant = Number(item.cantidad) || 1;
                if (prod.stock < cant) {
                    throw new Error(`Stock insuficiente para "${prod.nombre}". Disponibles: ${prod.stock}, solicitados: ${cant}.`);
                }

                const subtotal = prod.precio * cant;
                subtotalTotal += subtotal;

                // Descontar del inventario
                prod.stock -= cant;
                await prod.save();

                procesados.push({
                    producto: prod._id,
                    nombre: prod.nombre,
                    cantidad: cant,
                    precioUnitario: prod.precio,
                    subtotal
                });
            }

            return { subtotalTotal, procesados };
        };

        // Función auxiliar para registrar la estancia de la habitación
        const procesarHabitacion = async (habData) => {
            if (!habData || !habData.numero || !habData.huespedNombre || !habData.precioNoche) {
                throw new Error("Debes completar el número de habitación, nombre del huésped y tarifa por noche.");
            }

            const numHab = Number(habData.numero);
            const noches = Number(habData.noches) || 1;
            const precioNoche = Number(habData.precioNoche);
            const subtotalHab = precioNoche * noches;

            // Calcular fechas de estancia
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
                throw new Error(`La habitación #${numHab} ya aparece reservada u ocupada en esas fechas (Reserva ${conflictoReserva.codigoReserva}).`);
            }

            // Registrar automáticamente la estancia en Reservas para bloquear disponibilidad
            const codigoPresencial = `VYC-REC-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
            await Reserva.create({
                codigoReserva: codigoPresencial,
                habitacionNumero: numHab,
                habitacionNumeros: [numHab],
                cliente: {
                    nombre: habData.huespedNombre.trim(),
                    correo: habData.correo ? habData.correo.trim().toLowerCase() : "recepcion@hotelvyc.com",
                    telefono: habData.telefono ? habData.telefono.trim() : "Mostrador"
                },
                fechaEntrada,
                fechaSalida,
                cantidadHuespedes: Number(habData.huespedes) || 1,
                cantidadAdultos: Number(habData.huespedes) || 1,
                cantidadNinos: 0,
                precioPorNoche: precioNoche,
                numeroNoches: noches,
                precioTotal: subtotalHab,
                metodoPago: metodo === "nequi" ? "nequi" : "hotel",
                estadoReserva: "confirmada",
                estadoPago: "pagado",
                observaciones: `Venta presencial en mostrador registrada por ${req.usuario.nombre}`
            });

            return {
                subtotalHab,
                detalle: {
                    numero: numHab,
                    huespedNombre: habData.huespedNombre.trim(),
                    documentoCliente: (habData.documentoCliente || clienteDocumento || "").trim(),
                    telefonoCliente: (habData.telefono || clienteTelefono || "").trim(),
                    correoCliente: (habData.correo || clienteCorreo || "").trim(),
                    noches,
                    precioNoche
                }
            };
        };

        // Caso A: Venta individual de productos del inventario (al paso / mostrador o cargado a hab)
        if (tipo === "producto") {
            if (!Array.isArray(items) || items.length === 0) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "Debes seleccionar al menos un producto para la venta."
                });
            }

            const resProds = await procesarProductos(items);
            totalProductos = resProds.subtotalTotal;
            itemsProcesados = resProds.procesados;
            totalVenta = totalProductos;

            if (habitacion && habitacion.numero) {
                detalleHabitacion = {
                    numero: Number(habitacion.numero),
                    huespedNombre: habitacion.huespedNombre ? habitacion.huespedNombre.trim() : (clienteNombre || "Huésped"),
                    documentoCliente: (habitacion.documentoCliente || clienteDocumento || "").trim(),
                    telefonoCliente: (habitacion.telefono || clienteTelefono || "").trim(),
                    correoCliente: (habitacion.correo || clienteCorreo || "").trim(),
                    noches: 0,
                    precioNoche: 0
                };
            }

            turno.totalVentasProductos += totalProductos;

        // Caso B: Venta presencial de habitación sola (sin consumos)
        } else if (tipo === "habitacion") {
            const resHab = await procesarHabitacion(habitacion);
            totalHabitacion = resHab.subtotalHab;
            detalleHabitacion = resHab.detalle;
            totalVenta = totalHabitacion;

            turno.totalVentasHabitaciones += totalHabitacion;

        // Caso C: FACTURA UNIFICADA (Habitación + Consumos de productos en la misma factura)
        } else if (tipo === "mixto") {
            // 1. Procesar habitación
            const resHab = await procesarHabitacion(habitacion);
            totalHabitacion = resHab.subtotalHab;
            detalleHabitacion = resHab.detalle;

            // 2. Procesar productos
            if (Array.isArray(items) && items.length > 0) {
                const resProds = await procesarProductos(items);
                totalProductos = resProds.subtotalTotal;
                itemsProcesados = resProds.procesados;
            }

            totalVenta = totalHabitacion + totalProductos;

            turno.totalVentasHabitaciones += totalHabitacion;
            turno.totalVentasProductos += totalProductos;

        } else {
            return res.status(400).json({
                exito: false,
                mensaje: "El tipo de venta debe ser 'producto', 'habitacion' o 'mixto'."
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
        res.status(400).json({
            exito: false,
            mensaje: error.message || "Error interno al registrar la venta."
        });
    }
});

// 3.5. Anular una venta registrada en el turno activo (revierte caja, devuelve stock y libera habitación)
router.delete("/venta/:id", verificarToken, soloPersonal, async (req, res) => {
    try {
        const venta = await Venta.findById(req.params.id);
        if (!venta) {
            return res.status(404).json({
                exito: false,
                mensaje: "La venta que intentas anular no existe."
            });
        }

        const turno = await Turno.findById(venta.turno);
        if (!turno || turno.estado !== "abierto") {
            return res.status(400).json({
                exito: false,
                mensaje: "Solo se pueden anular ventas pertenecientes a un turno que aún esté abierto."
            });
        }

        // 1. Devolver stock al inventario si la venta tenía productos
        let subtotalProductos = 0;
        if (Array.isArray(venta.items) && venta.items.length > 0) {
            for (const item of venta.items) {
                const cant = Number(item.cantidad) || 0;
                subtotalProductos += Number(item.subtotal) || 0;
                if (item.producto && cant > 0) {
                    await Producto.findByIdAndUpdate(item.producto, {
                        $inc: { stock: cant }
                    });
                }
            }
        }

        // 2. Liberar reserva presencial si la venta incluía habitación
        if ((venta.tipo === "habitacion" || venta.tipo === "mixto") && venta.habitacion && venta.habitacion.numero) {
            const numHab = Number(venta.habitacion.numero);
            const reservaAsociada = await Reserva.findOne({
                codigoReserva: /^VYC-REC-/,
                estadoReserva: "confirmada",
                $or: [
                    { habitacionNumero: numHab },
                    { habitacionNumeros: numHab }
                ]
            }).sort({ createdAt: -1 });

            if (reservaAsociada) {
                await Reserva.findByIdAndDelete(reservaAsociada._id);
            }
        }

        // 3. Restar valores de los acumuladores del turno activo
        const totalVenta = Number(venta.total) || 0;
        const subtotalHabitacion = Math.max(0, totalVenta - subtotalProductos);

        turno.totalVentasProductos = Math.max(0, (turno.totalVentasProductos || 0) - subtotalProductos);
        turno.totalVentasHabitaciones = Math.max(0, (turno.totalVentasHabitaciones || 0) - subtotalHabitacion);

        if (venta.metodoPago === "efectivo") {
            turno.totalEfectivoVentas = Math.max(0, (turno.totalEfectivoVentas || 0) - totalVenta);
            turno.efectivoEsperadoEnCaja = (turno.baseEfectivo || 0) + turno.totalEfectivoVentas;
        } else {
            turno.totalNequiVentas = Math.max(0, (turno.totalNequiVentas || 0) - totalVenta);
        }

        turno.totalGeneral = Math.max(0, (turno.totalGeneral || 0) - totalVenta);
        await turno.save();

        // 4. Eliminar el registro de la venta anulada
        await Venta.findByIdAndDelete(venta._id);

        res.status(200).json({
            exito: true,
            mensaje: `Venta por $${totalVenta.toLocaleString("es-CO")} anulada correctamente. Se descontó de caja y se restauró el inventario.`
        });
    } catch (error) {
        console.error("Error al anular venta:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "No fue posible anular la venta."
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

