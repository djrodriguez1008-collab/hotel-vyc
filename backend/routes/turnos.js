"use strict";

const express = require("express");
const mongoose = require("mongoose");
const Turno = require("../models/Turno");
const Venta = require("../models/Venta");
const Producto = require("../models/Producto");
const Reserva = require("../models/Reserva");
const verificarToken = require("../middleware/verificarToken");
const {
    obtenerHabitacion,
    verificarConflictoHabitaciones
} = require("../config/habitaciones");
const { enviarCorreo, generarHtmlFactura } = require("../utils/mailer");
const { calcularRangoFechas, generarExcelArqueo } = require("../utils/excelArqueo");
const { hoyColombiaStr, formatearFechaHoraColombia } = require("../utils/fechaColombia");

const router = express.Router();

const soloPersonal = (req, res, next) => {
    if (!req.usuario || !["propietario", "administrador", "recepcionista"].includes(req.usuario.rol)) {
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

        const ventas = await Venta.find({ turno: turno._id }).sort({ createdAt: -1 });

        return res.status(200).json({
            exito: true,
            turnoActivo: true,
            turno,
            ventas
        });
    } catch (error) {
        console.error("Error al consultar turno activo:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "Error al consultar el turno activo."
        });
    }
});

// 2. Abrir turno (ingreso de base de efectivo en caja)
router.post("/abrir", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { baseEfectivo } = req.body || {};
        const base = Number(baseEfectivo);

        if (baseEfectivo === undefined || baseEfectivo === "" || !Number.isFinite(base) || base < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes ingresar una base inicial de efectivo válida (mayor o igual a 0)."
            });
        }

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

        const nuevoTurno = await Turno.create({
            recepcionista: req.usuario.id,
            nombreRecepcionista: req.usuario.nombre,
            baseEfectivo: base,
            efectivoEsperadoEnCaja: base,
            totalEfectivoVentas: 0,
            totalNequiVentas: 0,
            totalVentasHabitaciones: 0,
            totalVentasProductos: 0,
            totalGeneral: 0,
            estado: "abierto"
        });

        return res.status(201).json({
            exito: true,
            mensaje: `Turno abierto con éxito. Base inicial en caja: $${base.toLocaleString("es-CO")}.`,
            turno: nuevoTurno
        });
    } catch (error) {
        console.error("Error al abrir turno:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "Error al abrir el turno."
        });
    }
});

// 3. Registrar venta durante el turno (CON VALIDACIÓN PREVIA Y ROLLBACK ATÓMICO)
router.post("/venta", verificarToken, soloPersonal, async (req, res) => {
    const descuentosAplicados = [];
    let reservaCreada = null;
    let ventaCreada = null;

    const revertirCambios = async () => {
        if (ventaCreada && ventaCreada._id) {
            await Venta.findByIdAndDelete(ventaCreada._id).catch((err) =>
                console.error("Error al revertir venta:", err.message)
            );
        }
        for (const d of descuentosAplicados) {
            await Producto.findByIdAndUpdate(d.productoId, {
                $inc: { stock: d.cantidad }
            }).catch((err) => console.error("Error al revertir stock:", err.message));
        }
        if (reservaCreada && reservaCreada._id) {
            await Reserva.findByIdAndDelete(reservaCreada._id).catch((err) =>
                console.error("Error al revertir reserva presencial:", err.message)
            );
        }
    };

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
        } = req.body || {};

        // 1. Validar turno abierto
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

        // 2. Validar tipo de venta y método de pago
        if (!["producto", "habitacion", "mixto"].includes(tipo)) {
            return res.status(400).json({
                exito: false,
                mensaje: "El tipo de venta debe ser 'producto', 'habitacion' o 'mixto'."
            });
        }

        const metodo = metodoPago ? String(metodoPago).toLowerCase().trim() : "efectivo";
        if (!["efectivo", "nequi", "tarjeta"].includes(metodo)) {
            return res.status(400).json({
                exito: false,
                mensaje: "El método de pago debe ser 'efectivo', 'nequi' o 'tarjeta'."
            });
        }

        // 3. PRE-VALIDAR PRODUCTOS COMPLETAMENTE ANTES DE MODIFICAR INVENTARIO
        const planProductos = [];
        const requiereProductos = tipo === "producto" || (tipo === "mixto" && Array.isArray(items) && items.length > 0);

        if (tipo === "producto" && (!Array.isArray(items) || items.length === 0)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes seleccionar al menos un producto para la venta."
            });
        }

        if (requiereProductos) {
            // Consolidar cantidades por productoId para evitar bypass con ítems duplicados
            const acumuladoPorProducto = new Map();

            for (const item of items) {
                if (!item || !mongoose.Types.ObjectId.isValid(item.productoId)) {
                    return res.status(400).json({
                        exito: false,
                        mensaje: "Uno de los productos seleccionados no tiene un identificador válido."
                    });
                }

                const cant = Number(item.cantidad);
                if (!Number.isInteger(cant) || cant < 1) {
                    return res.status(400).json({
                        exito: false,
                        mensaje: "La cantidad de cada producto debe ser un número entero mayor o igual a 1."
                    });
                }

                const key = String(item.productoId);
                acumuladoPorProducto.set(key, (acumuladoPorProducto.get(key) || 0) + cant);
            }

            for (const [prodId, cantTotal] of acumuladoPorProducto.entries()) {
                const prod = await Producto.findById(prodId).lean();
                if (!prod || !prod.activo) {
                    return res.status(400).json({
                        exito: false,
                        mensaje: `El producto seleccionado (${prodId}) no existe o está inactivo.`
                    });
                }

                if (!Number.isFinite(prod.precio) || prod.precio < 0) {
                    return res.status(400).json({
                        exito: false,
                        mensaje: `El producto "${prod.nombre}" tiene un precio inválido.`
                    });
                }

                if (prod.stock < cantTotal) {
                    return res.status(400).json({
                        exito: false,
                        mensaje: `Stock insuficiente para "${prod.nombre}". Disponibles: ${prod.stock}, solicitados: ${cantTotal}.`
                    });
                }

                planProductos.push({
                    productoId: prod._id,
                    nombre: prod.nombre,
                    cantidad: cantTotal,
                    precioUnitario: prod.precio,
                    subtotal: prod.precio * cantTotal
                });
            }
        }

        // 4. PRE-VALIDAR HABITACIÓN (EXISTENCIA, CAPACIDAD, TARIFA, NOCHES Y DISPONIBILIDAD)
        let planHabitacion = null;
        let detalleHabitacionSoloConsumo = null;

        if (tipo === "habitacion" || tipo === "mixto") {
            if (!habitacion || typeof habitacion !== "object") {
                return res.status(400).json({
                    exito: false,
                    mensaje: "Debes proporcionar los datos de la habitación."
                });
            }

            const numHab = Number(habitacion.numero);
            const configHab = obtenerHabitacion(numHab);
            if (!configHab) {
                return res.status(400).json({
                    exito: false,
                    mensaje: `La habitación #${habitacion.numero} no existe en el catálogo oficial del Hotel VYC.`
                });
            }

            if (!habitacion.huespedNombre || !String(habitacion.huespedNombre).trim()) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "Debes ingresar el nombre completo del huésped."
                });
            }

            const noches = Number(habitacion.noches === undefined ? 1 : habitacion.noches);
            if (!Number.isInteger(noches) || noches < 1 || noches > 365) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "El número de noches debe ser un número entero entre 1 y 365."
                });
            }

            const huespedes = Number(habitacion.huespedes === undefined ? 1 : habitacion.huespedes);
            if (!Number.isInteger(huespedes) || huespedes < 1) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "La cantidad de huéspedes debe ser un número entero mayor o igual a 1."
                });
            }

            if (huespedes > configHab.capacidad) {
                return res.status(400).json({
                    exito: false,
                    mensaje: `La habitación #${numHab} (${configHab.tipo}) admite máximo ${configHab.capacidad} huéspedes; ingresaste ${huespedes}.`
                });
            }

            const precioNoche = habitacion.precioNoche !== undefined && habitacion.precioNoche !== ""
                ? Number(habitacion.precioNoche)
                : configHab.precio;

            if (!Number.isFinite(precioNoche) || precioNoche <= 0) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "La tarifa por noche debe ser un valor numérico válido mayor a 0."
                });
            }

            const hoyStr = hoyColombiaStr();
            const fechaEntrada = new Date(`${hoyStr}T00:00:00.000Z`);
            const fechaSalida = new Date(fechaEntrada.getTime() + noches * 86400000);

            const conflictos = await verificarConflictoHabitaciones(
                Reserva,
                [numHab],
                fechaEntrada,
                fechaSalida
            );

            if (conflictos.length > 0) {
                return res.status(409).json({
                    exito: false,
                    codigo: "HABITACIONES_NO_DISPONIBLES",
                    mensaje: `La habitación #${numHab} ya aparece reservada u ocupada en esas fechas.`
                });
            }

            planHabitacion = {
                numHab,
                configHab,
                huespedNombre: String(habitacion.huespedNombre).trim(),
                documentoCliente: String(habitacion.documentoCliente || clienteDocumento || "").trim(),
                telefonoCliente: String(habitacion.telefono || clienteTelefono || "").trim(),
                correoCliente: String(habitacion.correo || clienteCorreo || "").trim(),
                noches,
                huespedes,
                precioNoche,
                subtotalHab: precioNoche * noches,
                fechaEntrada,
                fechaSalida
            };
        } else if (tipo === "producto" && habitacion && habitacion.numero !== undefined && habitacion.numero !== "") {
            const numHab = Number(habitacion.numero);
            if (!obtenerHabitacion(numHab)) {
                return res.status(400).json({
                    exito: false,
                    mensaje: `La habitación #${habitacion.numero} indicada para el cargo no existe en el Hotel VYC.`
                });
            }
            detalleHabitacionSoloConsumo = {
                numero: numHab,
                huespedNombre: habitacion.huespedNombre ? String(habitacion.huespedNombre).trim() : (clienteNombre || "Huésped"),
                documentoCliente: String(habitacion.documentoCliente || clienteDocumento || "").trim(),
                telefonoCliente: String(habitacion.telefono || clienteTelefono || "").trim(),
                correoCliente: String(habitacion.correo || clienteCorreo || "").trim(),
                noches: 0,
                precioNoche: 0
            };
        }

        // 5. APLICAR DESCUENTOS ATÓMICOS DE STOCK (SI UNO FALLA, SE REVIERTE TODO)
        const itemsProcesados = [];
        let totalProductos = 0;

        for (const p of planProductos) {
            const actualizado = await Producto.findOneAndUpdate(
                { _id: p.productoId, activo: true, stock: { $gte: p.cantidad } },
                { $inc: { stock: -p.cantidad } },
                { new: true }
            );

            if (!actualizado) {
                throw new Error(`Stock insuficiente o producto no disponible para "${p.nombre}". Operación revertida sin cambios.`);
            }

            descuentosAplicados.push({ productoId: p.productoId, cantidad: p.cantidad });
            totalProductos += p.subtotal;
            itemsProcesados.push({
                producto: p.productoId,
                nombre: p.nombre,
                cantidad: p.cantidad,
                precioUnitario: p.precioUnitario,
                subtotal: p.subtotal
            });
        }

        // 6. REGISTRAR RESERVA PRESENCIAL SI APLICA (VINCULADA 1 A 1 CON LA VENTA)
        let totalHabitacion = 0;
        let detalleHabitacion = detalleHabitacionSoloConsumo;

        if (planHabitacion) {
            const codigoPresencial = `VYC-REC-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

            reservaCreada = await Reserva.create({
                codigoReserva: codigoPresencial,
                habitacionNumero: planHabitacion.numHab,
                habitacionNumeros: [planHabitacion.numHab],
                cliente: {
                    nombre: planHabitacion.huespedNombre,
                    documento: planHabitacion.documentoCliente || "",
                    correo: planHabitacion.correoCliente
                        ? planHabitacion.correoCliente.toLowerCase()
                        : "recepcion@hotelvyc.com",
                    telefono: planHabitacion.telefonoCliente || "Mostrador"
                },
                fechaEntrada: planHabitacion.fechaEntrada,
                fechaSalida: planHabitacion.fechaSalida,
                cantidadHuespedes: planHabitacion.huespedes,
                cantidadAdultos: planHabitacion.huespedes,
                cantidadNinos: 0,
                precioPorNoche: planHabitacion.precioNoche,
                numeroNoches: planHabitacion.noches,
                precioTotal: planHabitacion.subtotalHab,
                metodoPago: metodo === "nequi" ? "nequi" : "hotel",
                estadoReserva: "confirmada",
                estadoPago: "pagado",
                observaciones: `Venta presencial en mostrador registrada por ${req.usuario.nombre}`
            });

            totalHabitacion = planHabitacion.subtotalHab;
            detalleHabitacion = {
                numero: planHabitacion.numHab,
                huespedNombre: planHabitacion.huespedNombre,
                documentoCliente: planHabitacion.documentoCliente,
                telefonoCliente: planHabitacion.telefonoCliente,
                correoCliente: planHabitacion.correoCliente,
                noches: planHabitacion.noches,
                precioNoche: planHabitacion.precioNoche
            };
        }

        const totalVenta = totalHabitacion + totalProductos;

        let finalClienteNombre = clienteNombre ? String(clienteNombre).trim() : "";
        if (!finalClienteNombre && detalleHabitacion?.huespedNombre) {
            finalClienteNombre = detalleHabitacion.huespedNombre;
        }
        if (!finalClienteNombre) finalClienteNombre = "Consumidor Final";

        const finalClienteDoc = clienteDocumento ? String(clienteDocumento).trim() : (detalleHabitacion?.documentoCliente || "");
        const finalClienteTel = clienteTelefono ? String(clienteTelefono).trim() : (detalleHabitacion?.telefonoCliente || "");
        const finalClienteCor = clienteCorreo ? String(clienteCorreo).trim() : (detalleHabitacion?.correoCliente || "");

        // 7. GUARDAR LA VENTA Y ACTUALIZAR CAJA DEL TURNO DE FORMA ATÓMICA ($inc)
        const nuevaVenta = await Venta.create({
            turno: turno._id,
            recepcionista: req.usuario.id,
            nombreRecepcionista: req.usuario.nombre,
            tipo,
            items: itemsProcesados,
            habitacion: detalleHabitacion,
            reserva: reservaCreada ? reservaCreada._id : null,
            codigoReserva: reservaCreada ? reservaCreada.codigoReserva : null,
            clienteNombre: finalClienteNombre,
            clienteDocumento: finalClienteDoc,
            clienteTelefono: finalClienteTel,
            clienteCorreo: finalClienteCor,
            metodoPago: metodo,
            total: totalVenta,
            observaciones: observaciones ? String(observaciones).trim() : ""
        });
        ventaCreada = nuevaVenta;

        const incTurno = {
            totalVentasProductos: totalProductos,
            totalVentasHabitaciones: totalHabitacion,
            totalGeneral: totalVenta
        };
        if (metodo === "efectivo") {
            incTurno.totalEfectivoVentas = totalVenta;
            incTurno.efectivoEsperadoEnCaja = totalVenta;
        } else {
            incTurno.totalNequiVentas = totalVenta;
        }

        const turnoActualizado = await Turno.findOneAndUpdate(
            { _id: turno._id, estado: "abierto" },
            { $inc: incTurno },
            { new: true }
        );

        if (!turnoActualizado) {
            throw new Error("El turno fue cerrado mientras se procesaba la venta. Operación revertida sin cambios.");
        }

        return res.status(201).json({
            exito: true,
            mensaje: `Venta registrada por $${totalVenta.toLocaleString("es-CO")} (${metodo}).`,
            venta: nuevaVenta,
            cajaActual: {
                baseEfectivo: turnoActualizado.baseEfectivo,
                totalEfectivo: turnoActualizado.totalEfectivoVentas,
                totalNequi: turnoActualizado.totalNequiVentas,
                efectivoEsperadoEnCaja: (turnoActualizado.baseEfectivo || 0) + (turnoActualizado.totalEfectivoVentas || 0)
            }
        });
    } catch (error) {
        await revertirCambios();
        console.error("Error al registrar venta (cambios revertidos):", error.message);
        return res.status(400).json({
            exito: false,
            mensaje: error.message || "Error interno al registrar la venta."
        });
    }
});

// 3.4. Actualizar NIT / Cédula o nombre del cliente en una venta / factura registrada
router.patch("/venta/:id/cliente", verificarToken, soloPersonal, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de venta inválido."
            });
        }

        const { clienteDocumento, clienteNombre } = req.body || {};
        const venta = await Venta.findById(req.params.id);
        if (!venta) {
            return res.status(404).json({
                exito: false,
                mensaje: "La factura o venta seleccionada no existe."
            });
        }

        // Control por rol: un recepcionista solo puede editar facturas de su propio turno abierto
        if (req.usuario.rol === "recepcionista") {
            const turnoVenta = await Turno.findById(venta.turno).lean();
            if (!turnoVenta || turnoVenta.estado !== "abierto") {
                return res.status(403).json({
                    exito: false,
                    mensaje: "Solo puedes editar datos de facturación en ventas de un turno abierto."
                });
            }
            if (String(turnoVenta.recepcionista) !== String(req.usuario.id)) {
                return res.status(403).json({
                    exito: false,
                    mensaje: "Solo puedes editar facturas registradas en tu propio turno."
                });
            }
        }

        const docLimpio = clienteDocumento !== undefined ? String(clienteDocumento || "").trim() : undefined;
        const nombreLimpio = (clienteNombre !== undefined && String(clienteNombre).trim())
            ? String(clienteNombre).trim()
            : undefined;

        if (docLimpio !== undefined) {
            venta.clienteDocumento = docLimpio;
            if (venta.habitacion) {
                venta.habitacion.documentoCliente = docLimpio;
            }
        }

        if (nombreLimpio !== undefined) {
            venta.clienteNombre = nombreLimpio;
            if (venta.habitacion) {
                venta.habitacion.huespedNombre = nombreLimpio;
            }
        }

        await venta.save();

        // Sincronizar también con la reserva vinculada (si aplica)
        if (venta.reserva && (docLimpio !== undefined || nombreLimpio !== undefined)) {
            const actualizacionReserva = {};
            if (docLimpio !== undefined) actualizacionReserva["cliente.documento"] = docLimpio;
            if (nombreLimpio !== undefined) actualizacionReserva["cliente.nombre"] = nombreLimpio;
            await Reserva.findByIdAndUpdate(venta.reserva, { $set: actualizacionReserva }).catch(() => {});
        }

        return res.status(200).json({
            exito: true,
            mensaje: "Datos de facturación (NIT / Cédula) actualizados correctamente.",
            venta
        });
    } catch (error) {
        console.error("Error al actualizar datos del cliente en venta:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible actualizar el NIT o Cédula en la factura."
        });
    }
});

// 3.5. Anular una venta específica del turno activo (1 a 1: solo afecta esa venta, su stock, su reserva y su caja)
router.delete("/venta/:id", verificarToken, soloPersonal, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de venta inválido."
            });
        }

        const venta = await Venta.findById(req.params.id);
        if (!venta) {
            return res.status(404).json({
                exito: false,
                mensaje: "La venta que intentas anular no existe o ya fue anulada."
            });
        }

        const turno = await Turno.findById(venta.turno);
        if (!turno || turno.estado !== "abierto") {
            return res.status(400).json({
                exito: false,
                mensaje: "Solo se pueden anular ventas pertenecientes a un turno que aún esté abierto."
            });
        }

        // Control por rol: un recepcionista solo puede anular ventas de su propio turno abierto
        if (
            req.usuario.rol === "recepcionista" &&
            String(turno.recepcionista) !== String(req.usuario.id)
        ) {
            return res.status(403).json({
                exito: false,
                mensaje: "Solo puedes anular ventas registradas en tu propio turno abierto."
            });
        }

        // Eliminar atómicamente primero para impedir doble anulación concurrente
        const ventaEliminada = await Venta.findOneAndDelete({
            _id: venta._id,
            turno: turno._id
        });

        if (!ventaEliminada) {
            return res.status(404).json({
                exito: false,
                mensaje: "Esta venta ya fue anulada previamente."
            });
        }

        // 1. Devolver exactamente el stock de los ítems de ESTA venta
        let subtotalProductos = 0;
        if (Array.isArray(ventaEliminada.items) && ventaEliminada.items.length > 0) {
            for (const item of ventaEliminada.items) {
                const cant = Number(item.cantidad) || 0;
                subtotalProductos += Number(item.subtotal) || 0;
                if (item.producto && cant > 0) {
                    await Producto.findByIdAndUpdate(item.producto, {
                        $inc: { stock: cant }
                    });
                }
            }
        }

        // 2. Liberar ÚNICAMENTE la reserva vinculada exactamente a esta venta
        if (ventaEliminada.reserva) {
            await Reserva.findByIdAndDelete(ventaEliminada.reserva);
        } else if (ventaEliminada.codigoReserva) {
            await Reserva.findOneAndDelete({ codigoReserva: ventaEliminada.codigoReserva });
        }

        // 3. Restar atómicamente los valores de ESTA venta en los acumuladores del turno
        const totalVenta = Number(ventaEliminada.total) || 0;
        const subtotalHabitacion = Math.max(0, totalVenta - subtotalProductos);

        const decTurno = {
            totalVentasProductos: -subtotalProductos,
            totalVentasHabitaciones: -subtotalHabitacion,
            totalGeneral: -totalVenta
        };
        if (ventaEliminada.metodoPago === "efectivo") {
            decTurno.totalEfectivoVentas = -totalVenta;
            decTurno.efectivoEsperadoEnCaja = -totalVenta;
        } else {
            decTurno.totalNequiVentas = -totalVenta;
        }

        let turnoActualizado = await Turno.findOneAndUpdate(
            { _id: turno._id, estado: "abierto" },
            { $inc: decTurno },
            { new: true }
        );

        // Blindaje contra valores negativos por redondeo o inconsistencia histórica
        if (turnoActualizado) {
            const ajustes = {};
            if (turnoActualizado.totalVentasProductos < 0) ajustes.totalVentasProductos = 0;
            if (turnoActualizado.totalVentasHabitaciones < 0) ajustes.totalVentasHabitaciones = 0;
            if (turnoActualizado.totalEfectivoVentas < 0) ajustes.totalEfectivoVentas = 0;
            if (turnoActualizado.totalNequiVentas < 0) ajustes.totalNequiVentas = 0;
            if (turnoActualizado.totalGeneral < 0) ajustes.totalGeneral = 0;
            const esperadoExacto = (turnoActualizado.baseEfectivo || 0) + Math.max(0, turnoActualizado.totalEfectivoVentas || 0);
            if (turnoActualizado.efectivoEsperadoEnCaja !== esperadoExacto) {
                ajustes.efectivoEsperadoEnCaja = esperadoExacto;
            }
            if (Object.keys(ajustes).length > 0) {
                turnoActualizado = await Turno.findByIdAndUpdate(turno._id, { $set: ajustes }, { new: true });
            }
        }

        const tFinal = turnoActualizado || turno;
        return res.status(200).json({
            exito: true,
            mensaje: `Venta por $${totalVenta.toLocaleString("es-CO")} anulada correctamente. Se actualizó la caja y se restituyó el inventario.`,
            cajaActual: {
                baseEfectivo: tFinal.baseEfectivo,
                totalEfectivo: tFinal.totalEfectivoVentas,
                totalNequi: tFinal.totalNequiVentas,
                efectivoEsperadoEnCaja: tFinal.efectivoEsperadoEnCaja,
                totalGeneral: tFinal.totalGeneral
            }
        });
    } catch (error) {
        console.error("Error al anular venta:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible anular la venta."
        });
    }
});

// 4. Cerrar turno con arqueo y cuadre de caja
router.post("/cerrar", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { efectivoEntregado, observaciones } = req.body || {};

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

        const contado = Number(efectivoEntregado);
        if (efectivoEntregado === undefined || efectivoEntregado === "" || !Number.isFinite(contado) || contado < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes ingresar el valor total de efectivo físico contado en caja."
            });
        }

        const esperado = turno.baseEfectivo + turno.totalEfectivoVentas;
        const diferencia = contado - esperado;

        turno.efectivoEsperadoEnCaja = esperado;
        turno.efectivoEntregado = contado;
        turno.diferenciaCaja = diferencia;
        turno.fechaCierre = new Date();
        turno.estado = "cerrado";
        if (observaciones) turno.observaciones = String(observaciones).trim();

        await turno.save();

        let diagnosticoCuadre = "Cuadre exacto de caja.";
        if (diferencia > 0) {
            diagnosticoCuadre = `Sobrante en caja de +$${diferencia.toLocaleString("es-CO")}.`;
        } else if (diferencia < 0) {
            diagnosticoCuadre = `Faltante en caja de -$${Math.abs(diferencia).toLocaleString("es-CO")}.`;
        }

        return res.status(200).json({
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
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al cerrar el turno."
        });
    }
});

// 3.4B. Enviar factura electrónica de una venta de recepción al correo del cliente
router.post("/venta/:id/enviar-factura", verificarToken, soloPersonal, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de venta inválido."
            });
        }

        const venta = await Venta.findById(req.params.id).lean();
        if (!venta) {
            return res.status(404).json({
                exito: false,
                mensaje: "La factura o venta seleccionada no existe."
            });
        }

        // Control por rol: un recepcionista solo puede enviar facturas de sus propios turnos
        if (req.usuario.rol === "recepcionista") {
            const turnoVenta = await Turno.findById(venta.turno).lean();
            if (!turnoVenta || String(turnoVenta.recepcionista) !== String(req.usuario.id)) {
                return res.status(403).json({
                    exito: false,
                    mensaje: "Solo puedes enviar por correo facturas correspondientes a tus propios turnos."
                });
            }
        }

        const h = venta.habitacion || {};
        const correoDestino = (req.body && req.body.correo ? String(req.body.correo).trim() : "")
            || venta.clienteCorreo
            || h.correoCliente
            || "";

        if (!correoDestino || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoDestino)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes ingresar un correo electrónico válido para enviar la factura."
            });
        }

        const facId = String(venta._id).slice(-6).toUpperCase();
        const numeroFactura = `FAC-VYC-${facId}`;
        const fechaStr = formatearFechaHoraColombia(venta.createdAt || Date.now());

        const filas = [];
        if ((venta.tipo === "habitacion" || venta.tipo === "mixto") && h.numero) {
            const nNoches = Number(h.noches) || 1;
            const pNoche = Number(h.precioNoche) || (venta.tipo === "habitacion" ? Math.round((Number(venta.total) || 0) / nNoches) : 0);
            filas.push({
                cantidad: nNoches,
                descripcion: `Alojamiento Habitación #${h.numero} (${nNoches} noche${nNoches > 1 ? "s" : ""})`,
                unitario: pNoche,
                subtotal: pNoche * nNoches
            });
        }
        if (Array.isArray(venta.items) && venta.items.length > 0) {
            for (const it of venta.items) {
                filas.push({
                    cantidad: it.cantidad,
                    descripcion: venta.tipo === "mixto" ? `Consumo: ${it.nombre}` : it.nombre,
                    unitario: it.precioUnitario || Math.round((it.subtotal || 0) / (it.cantidad || 1)),
                    subtotal: it.subtotal || 0
                });
            }
        }

        const clienteNombre = venta.clienteNombre || h.huespedNombre || "Consumidor Final";
        const clienteDoc = venta.clienteDocumento || h.documentoCliente || "No registra";
        const clienteTel = venta.clienteTelefono || h.telefonoCliente || "No registra";

        const html = generarHtmlFactura({
            numeroFactura,
            fecha: fechaStr,
            metodoPago: venta.metodoPago || "efectivo",
            atendidoPor: venta.nombreRecepcionista || "Recepción",
            cliente: {
                nombre: clienteNombre,
                documento: clienteDoc,
                telefono: clienteTel,
                correo: correoDestino
            },
            filas,
            total: Number(venta.total) || 0
        });

        const detalleTexto = filas
            .map(f => `- ${f.cantidad}x ${f.descripcion}: $${Number(f.subtotal).toLocaleString("es-CO")}`)
            .join("\n");

        const texto =
            `HOTEL VYC PASTO (NIT: 12960993-0)\n` +
            `Factura Electrónica N°: ${numeroFactura}\n` +
            `Fecha: ${fechaStr}\n` +
            `Cliente: ${clienteNombre}\n` +
            (clienteDoc && clienteDoc !== "No registra" ? `NIT / Cédula: ${clienteDoc}\n` : "") +
            `\nDetalle:\n${detalleTexto}\n\n` +
            `TOTAL PAGADO: $${Number(venta.total || 0).toLocaleString("es-CO")}\n` +
            `Método de pago: ${String(venta.metodoPago || "efectivo").toUpperCase()}\n\n` +
            `¡Gracias por su visita al Hotel VYC!`;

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
        console.error("Error al enviar factura de venta:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al enviar la factura por correo."
        });
    }
});

// 5. Historial de turnos y arqueos (propietario/admin ven todos, recepcionista ve solo los suyos)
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

        return res.status(200).json({
            exito: true,
            total: turnos.length,
            turnos
        });
    } catch (error) {
        console.error("Error al consultar historial de turnos:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "Error al consultar el historial de turnos."
        });
    }
});

// 6. Exportar Arqueo y Movimientos a Excel (.xlsx) — Diario, Semanal, Mensual o Personalizado (Propietario / Administrador)
router.get("/reporte-excel", verificarToken, soloPersonal, async (req, res) => {
    try {
        if (!["propietario", "administrador"].includes(req.usuario.rol)) {
            return res.status(403).json({
                exito: false,
                mensaje: "Solo el propietario o administrador puede descargar el reporte gerencial en Excel."
            });
        }

        const { periodo = "diario", desde, hasta } = req.query;
        const rango = calcularRangoFechas({ periodo, desde, hasta });

        const [ventas, turnos, reservas, productos] = await Promise.all([
            Venta.find({
                createdAt: { $gte: rango.inicio, $lte: rango.fin }
            }).sort({ createdAt: -1 }).lean(),
            Turno.find({
                $or: [
                    { fechaApertura: { $gte: rango.inicio, $lte: rango.fin } },
                    { fechaCierre: { $gte: rango.inicio, $lte: rango.fin } }
                ]
            }).sort({ fechaApertura: -1 }).lean(),
            Reserva.find({
                createdAt: { $gte: rango.inicio, $lte: rango.fin }
            }).sort({ createdAt: -1 }).lean(),
            Producto.find({ activo: true }).sort({ categoria: 1, nombre: 1 }).lean()
        ]);

        const { buffer, nombreArchivo } = await generarExcelArqueo({
            rango,
            ventas,
            turnos,
            reservas,
            productos,
            generadoPor: `${req.usuario.nombre} (${req.usuario.rol})`
        });

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${nombreArchivo}"`
        );
        return res.status(200).send(Buffer.from(buffer));
    } catch (error) {
        console.error("Error al generar reporte Excel de arqueo:", error.message);
        return res.status(400).json({
            exito: false,
            mensaje: error.message || "No fue posible generar el reporte de Excel."
        });
    }
});

module.exports = router;
