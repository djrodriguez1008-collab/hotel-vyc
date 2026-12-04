"use strict";

/**
 * Suite de Pruebas Funcionales Automatizadas — Hotel VYC
 * Verifica de extremo a extremo todas las acciones de mejora requeridas por el SENA:
 *  1. Conexión activa con MongoDB (/api/health)
 *  2. Reservas sin traslape, incluyendo bloqueo al reactivar una reserva cancelada
 *  3. Validaciones de habitaciones, capacidad máxima, tarifas y cantidades
 *  4. Ventas con rollback atómico ante fallos (sin alterar stock, caja ni reservas)
 *  5. Anulación de venta aislada 1 a 1 (restituye stock, caja y libera únicamente su reserva)
 *  6. Controles de seguridad por roles, recuperación de contraseña y formulario de contacto
 *
 * Todos los registros temporales de prueba se limpian al finalizar para preservar los datos reales.
 */

const assert = require("assert");
const path = require("path");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const Usuario = require("../models/Usuario");
const Reserva = require("../models/Reserva");
const Producto = require("../models/Producto");
const Turno = require("../models/Turno");
const Venta = require("../models/Venta");
const MensajeContacto = require("../models/MensajeContacto");

const BASE_URL = process.env.TEST_BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/hotel_vyc";

const resultados = [];
const idsLimpiar = {
    usuarios: [],
    reservas: [],
    productos: [],
    turnos: [],
    ventas: [],
    contactos: []
};

async function api(ruta, { method = "GET", body = null, token = null } = {}) {
    const headers = { Accept: "application/json" };
    if (body !== null) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${BASE_URL}${ruta}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
}

async function prueba(nombre, fn) {
    const inicio = Date.now();
    try {
        const detalle = await fn();
        const ms = Date.now() - inicio;
        resultados.push({ nombre, estado: "APROBADA", ms, detalle: detalle || "OK" });
        console.log(`  [PASS] ${nombre} (${ms} ms)${detalle ? " -> " + detalle : ""}`);
    } catch (error) {
        const ms = Date.now() - inicio;
        resultados.push({ nombre, estado: "FALLIDA", ms, detalle: error.message });
        console.error(`  [FAIL] ${nombre} (${ms} ms) -> ${error.message}`);
        throw error;
    }
}

async function ejecutarPruebas() {
    console.log("===============================================================");
    console.log("  HOTEL VYC - SUITE DE PRUEBAS FUNCIONALES AUTOMATIZADAS");
    console.log("===============================================================\n");

    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });

    const sufijo = Date.now().toString(36);
    let tokenAdmin = null;
    let tokenRecep = null;
    let prodA = null;
    let prodB = null;
    let turnoId = null;

    // Fechas futuras aisladas para no chocar con reservas reales
    const fEntrada = "2028-06-10";
    const fSalida = "2028-06-12";

    try {
        // Preparar usuarios temporales (propietario y recepcionista)
        const passHash = await bcrypt.hash("ClavePrueba123!", 10);
        const uAdmin = await Usuario.create({
            nombre: "Test Propietario SENA",
            usuario: `test_prop_${sufijo}`,
            correo: `test_prop_${sufijo}@hotelvyc.test`,
            password: passHash,
            rol: "propietario",
            activo: true
        });
        const uRecep = await Usuario.create({
            nombre: "Test Recepcionista SENA",
            usuario: `test_recep_${sufijo}`,
            correo: `test_recep_${sufijo}@hotelvyc.test`,
            password: passHash,
            rol: "recepcionista",
            activo: true
        });
        idsLimpiar.usuarios.push(uAdmin._id, uRecep._id);

        // 1. Conexión con MongoDB y catálogo de habitaciones
        await prueba("1. Conexión al servidor y MongoDB (/api/health y /api/habitaciones)", async () => {
            const h = await api("/api/health");
            assert.strictEqual(h.status, 200);
            assert.strictEqual(h.data.estado, "online");
            assert.strictEqual(h.data.baseDeDatos, "conectado");

            const habs = await api("/api/habitaciones");
            assert.strictEqual(habs.status, 200);
            assert.strictEqual(habs.data.total, 30);
            return `MongoDB=${h.data.baseDeDatos}, habitaciones=${habs.data.total}`;
        });

        // 2. Autenticación JWT para ambos roles
        await prueba("2. Inicio de sesión JWT (propietario y recepcionista)", async () => {
            const r1 = await api("/api/auth/login", {
                method: "POST",
                body: { usuario: uAdmin.usuario, password: "ClavePrueba123!" }
            });
            assert.strictEqual(r1.status, 200);
            assert.ok(r1.data.token);
            tokenAdmin = r1.data.token;

            const r2 = await api("/api/auth/login", {
                method: "POST",
                body: { usuario: uRecep.usuario, password: "ClavePrueba123!" }
            });
            assert.strictEqual(r2.status, 200);
            assert.ok(r2.data.token);
            tokenRecep = r2.data.token;
            return "Tokens JWT emitidos correctamente";
        });

        // 3. Reservas: creación, bloqueo por doble reserva y bloqueo al reactivar cancelada
        await prueba("3. Gestión de reservas: crear, bloquear doble reserva y bloquear reactivación conflictiva", async () => {
            // 3a. Crear Reserva A en habitación 408
            const resA = await api("/api/reservas", {
                method: "POST",
                body: {
                    habitacionNumeros: [408],
                    cliente: { nombre: "Cliente A Prueba", correo: "clientea@test.com", telefono: "3001112233" },
                    fechaEntrada: fEntrada,
                    fechaSalida: fSalida,
                    cantidadAdultos: 2,
                    cantidadNinos: 0,
                    metodoPago: "hotel"
                }
            });
            assert.strictEqual(resA.status, 201, resA.data.mensaje);
            const idA = resA.data.reserva._id;
            idsLimpiar.reservas.push(idA);

            // 3b. Intentar doble reserva en 408 mismas fechas -> debe devolver 409
            const resDup = await api("/api/reservas", {
                method: "POST",
                body: {
                    habitacionNumeros: [408],
                    cliente: { nombre: "Cliente Duplicado", correo: "dup@test.com", telefono: "3004445566" },
                    fechaEntrada: fEntrada,
                    fechaSalida: fSalida,
                    cantidadAdultos: 1,
                    cantidadNinos: 0,
                    metodoPago: "hotel"
                }
            });
            assert.strictEqual(resDup.status, 409, "Debía rechazar la reserva duplicada con 409");

            // 3c. Cancelar Reserva A
            const cancA = await api(`/api/reservas/${idA}/estado`, {
                method: "PATCH",
                token: tokenAdmin,
                body: { estadoReserva: "cancelada" }
            });
            assert.strictEqual(cancA.status, 200);

            // 3d. Crear Reserva B en 408 (ahora disponible)
            const resB = await api("/api/reservas", {
                method: "POST",
                body: {
                    habitacionNumeros: [408],
                    cliente: { nombre: "Cliente B Prueba", correo: "clienteb@test.com", telefono: "3007778899" },
                    fechaEntrada: fEntrada,
                    fechaSalida: fSalida,
                    cantidadAdultos: 2,
                    cantidadNinos: 0,
                    metodoPago: "hotel"
                }
            });
            assert.strictEqual(resB.status, 201, resB.data.mensaje);
            idsLimpiar.reservas.push(resB.data.reserva._id);

            // 3e. Intentar REACTIVAR Reserva A (cancelada -> confirmada) mientras B ocupa 408 -> DEBE BLOQUEARSE (409)
            const reactivar = await api(`/api/reservas/${idA}/estado`, {
                method: "PATCH",
                token: tokenAdmin,
                body: { estadoReserva: "confirmada" }
            });
            assert.strictEqual(reactivar.status, 409, "Debía bloquear la reactivación de una reserva cancelada en conflicto con 409");
            assert.strictEqual(reactivar.data.codigo, "HABITACIONES_NO_DISPONIBLES");

            return "Doble reserva (409) y reactivación de cancelada en conflicto (409) bloqueadas";
        });

        // 4. Validaciones estrictas de habitaciones, capacidad, tarifas y cantidades
        await prueba("4. Validaciones estrictas (habitación inexistente, capacidad, tarifas y cantidades)", async () => {
            // Habitación inexistente en reservas
            const habBad = await api("/api/reservas", {
                method: "POST",
                body: {
                    habitacionNumeros: [999],
                    cliente: { nombre: "Test", correo: "t@t.com", telefono: "3000000000" },
                    fechaEntrada: fEntrada,
                    fechaSalida: fSalida,
                    cantidadAdultos: 1,
                    cantidadNinos: 0,
                    metodoPago: "hotel"
                }
            });
            assert.strictEqual(habBad.status, 400);

            // Exceso de capacidad (3 personas en sencilla de 2)
            const capBad = await api("/api/reservas", {
                method: "POST",
                body: {
                    habitacionNumeros: [407],
                    cliente: { nombre: "Test", correo: "t@t.com", telefono: "3000000000" },
                    fechaEntrada: fEntrada,
                    fechaSalida: fSalida,
                    cantidadAdultos: 3,
                    cantidadNinos: 0,
                    metodoPago: "hotel"
                }
            });
            assert.strictEqual(capBad.status, 400);

            // Abrir turno para probar validaciones en ventas
            const abrir = await api("/api/turnos/abrir", {
                method: "POST",
                token: tokenRecep,
                body: { baseEfectivo: 50000 }
            });
            assert.strictEqual(abrir.status, 201, abrir.data.mensaje);
            turnoId = abrir.data.turno._id;
            idsLimpiar.turnos.push(turnoId);

            // Venta con habitación inexistente #999
            const vHabBad = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "habitacion",
                    metodoPago: "efectivo",
                    habitacion: { numero: 999, huespedNombre: "Inválido", noches: 1, huespedes: 1, precioNoche: 40000 }
                }
            });
            assert.strictEqual(vHabBad.status, 400);

            // Venta excediendo capacidad (5 huéspedes en hab 407 sencilla de 2)
            const vCapBad = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "habitacion",
                    metodoPago: "efectivo",
                    habitacion: { numero: 407, huespedNombre: "Exceso", noches: 1, huespedes: 5, precioNoche: 40000 }
                }
            });
            assert.strictEqual(vCapBad.status, 400);

            // Venta con tarifa negativa
            const vTarifaBad = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "habitacion",
                    metodoPago: "efectivo",
                    habitacion: { numero: 407, huespedNombre: "Negativo", noches: 1, huespedes: 1, precioNoche: -10000 }
                }
            });
            assert.strictEqual(vTarifaBad.status, 400);

            return "Habitación #999, exceso capacidad y tarifa negativa rechazadas (400)";
        });

        // 5. Ventas e inventario: rollback atómico cuando una venta falla
        await prueba("5. Ventas e inventario: venta fallida NO modifica existencias ni caja", async () => {
            prodA = await Producto.create({ nombre: `Agua Test ${sufijo}`, categoria: "bebidas", precio: 3000, stock: 10, activo: true });
            prodB = await Producto.create({ nombre: `Snack Test ${sufijo}`, categoria: "snacks", precio: 5000, stock: 2, activo: true });
            idsLimpiar.productos.push(prodA._id, prodB._id);

            // Intentar venta donde prodA tiene stock suficiente (3 de 10), pero prodB falla (pide 5 habiendo 2)
            const vFail = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "producto",
                    metodoPago: "efectivo",
                    items: [
                        { productoId: prodA._id, cantidad: 3 },
                        { productoId: prodB._id, cantidad: 5 }
                    ]
                }
            });
            assert.strictEqual(vFail.status, 400);

            // También rechazar cantidad negativa (-2)
            const vNeg = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "producto",
                    metodoPago: "efectivo",
                    items: [{ productoId: prodA._id, cantidad: -2 }]
                }
            });
            assert.strictEqual(vNeg.status, 400);

            // Verificar que el stock de prodA sigue en 10, prodB en 2 y la caja en base 50.000
            const pA = await Producto.findById(prodA._id);
            const pB = await Producto.findById(prodB._id);
            const t = await Turno.findById(turnoId);
            assert.strictEqual(pA.stock, 10, `Stock de prodA alterado indebidamente: ${pA.stock}`);
            assert.strictEqual(pB.stock, 2, `Stock de prodB alterado indebidamente: ${pB.stock}`);
            assert.strictEqual(t.totalGeneral, 0);
            assert.strictEqual(t.efectivoEsperadoEnCaja, 50000);

            return "Stock intacto (10 y 2) y caja intacta ($50.000) tras ventas rechazadas";
        });

        // 6. Anulación de venta aislada 1 a 1 (2 ventas, anular solo 1)
        await prueba("6. Anulación aislada de venta (restituye inventario, caja y solo su reserva)", async () => {
            // Venta 1: Mixta (Habitación 406 x 1 noche $40.000 + 2 prodA $6.000 = $46.000 efectivo)
            const v1 = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "mixto",
                    metodoPago: "efectivo",
                    habitacion: { numero: 406, huespedNombre: "Huésped Venta 1", noches: 1, huespedes: 2, precioNoche: 40000 },
                    items: [{ productoId: prodA._id, cantidad: 2 }]
                }
            });
            assert.strictEqual(v1.status, 201, v1.data.mensaje);
            const venta1Id = v1.data.venta._id;
            const reserva1Id = v1.data.venta.reserva;
            assert.ok(reserva1Id, "Venta 1 debe enlazar directamente el ObjectId de su Reserva");
            idsLimpiar.ventas.push(venta1Id);
            idsLimpiar.reservas.push(reserva1Id);

            // Venta 2: Productos (1 prodB $5.000 nequi)
            const v2 = await api("/api/turnos/venta", {
                method: "POST",
                token: tokenRecep,
                body: {
                    tipo: "producto",
                    metodoPago: "nequi",
                    items: [{ productoId: prodB._id, cantidad: 1 }]
                }
            });
            assert.strictEqual(v2.status, 201, v2.data.mensaje);
            const venta2Id = v2.data.venta._id;
            idsLimpiar.ventas.push(venta2Id);

            // Verificar estado intermedio: prodA=8, prodB=1, cajaEfectivo=96000, nequi=5000
            assert.strictEqual((await Producto.findById(prodA._id)).stock, 8);
            assert.strictEqual((await Producto.findById(prodB._id)).stock, 1);

            // Anular ÚNICAMENTE Venta 1
            const del1 = await api(`/api/turnos/venta/${venta1Id}`, {
                method: "DELETE",
                token: tokenRecep
            });
            assert.strictEqual(del1.status, 200, del1.data.mensaje);

            // Intentar anular de nuevo la misma Venta 1 -> debe devolver 404 (no duplicar reembolso)
            const delDup = await api(`/api/turnos/venta/${venta1Id}`, {
                method: "DELETE",
                token: tokenRecep
            });
            assert.strictEqual(delDup.status, 404);

            // Verificar que prodA volvió a 10, prodB sigue en 1 (Venta 2 intacta), reserva1 eliminada y caja exacta
            const pA = await Producto.findById(prodA._id);
            const pB = await Producto.findById(prodB._id);
            const r1 = await Reserva.findById(reserva1Id);
            const v2Db = await Venta.findById(venta2Id);
            const t = await Turno.findById(turnoId);

            assert.strictEqual(pA.stock, 10, "Stock prodA debía restituirse a 10");
            assert.strictEqual(pB.stock, 1, "Stock prodB de Venta 2 debía permanecer en 1");
            assert.strictEqual(r1, null, "La reserva asociada a Venta 1 debía eliminarse");
            assert.ok(v2Db, "Venta 2 no debía verse afectada");
            assert.strictEqual(t.totalEfectivoVentas, 0);
            assert.strictEqual(t.efectivoEsperadoEnCaja, 50000);
            assert.strictEqual(t.totalNequiVentas, 5000);
            assert.strictEqual(t.totalGeneral, 5000);

            // Cerrar turno con arqueo exacto
            const cerrar = await api("/api/turnos/cerrar", {
                method: "POST",
                token: tokenRecep,
                body: { efectivoEntregado: 50000, observaciones: "Cierre prueba funcional" }
            });
            assert.strictEqual(cerrar.status, 200);
            assert.strictEqual(cerrar.data.resumenCuadre.diferencia, 0);

            return "Venta 1 anulada (stock 10, reserva liberada, caja $50.000); Venta 2 intacta ($5.000 Nequi)";
        });

        // 7. Seguridad por roles, recuperación de contraseña y contacto
        await prueba("7. Seguridad por roles, recuperación de contraseña y formulario de contacto", async () => {
            // Recepcionista NO puede crear productos ni ajustar stock manualmente ni listar usuarios
            const forb1 = await api("/api/inventario", {
                method: "POST",
                token: tokenRecep,
                body: { nombre: "No autorizado", categoria: "otros", precio: 1000, stock: 5 }
            });
            assert.strictEqual(forb1.status, 403);

            const forb2 = await api(`/api/inventario/${prodA._id}/stock`, {
                method: "PATCH",
                token: tokenRecep,
                body: { cantidad: 5 }
            });
            assert.strictEqual(forb2.status, 403);

            const forb3 = await api("/api/usuarios", { token: tokenRecep });
            assert.strictEqual(forb3.status, 403);

            // Flujo completo de recuperación y restablecimiento de contraseña
            const rec = await api("/api/auth/recuperar-password", {
                method: "POST",
                body: { correo: uRecep.correo }
            });
            assert.strictEqual(rec.status, 200);

            const uConToken = await Usuario.findById(uRecep._id).select("+tokenRecuperacion");
            assert.ok(uConToken.tokenRecuperacion);

            const rest = await api("/api/auth/restablecer-password", {
                method: "POST",
                body: { token: uConToken.tokenRecuperacion, nuevaPassword: "NuevaClave456!" }
            });
            assert.strictEqual(rest.status, 200);

            const loginNuevo = await api("/api/auth/login", {
                method: "POST",
                body: { usuario: uRecep.usuario, password: "NuevaClave456!" }
            });
            assert.strictEqual(loginNuevo.status, 200);

            // Formulario de contacto real guardado en MongoDB
            const cont = await api("/api/contacto", {
                method: "POST",
                body: {
                    nombre: "Visitante Prueba",
                    email: "visitante@test.com",
                    telefono: "3105556677",
                    motivo: "Consulta",
                    mensaje: "Quisiera confirmar disponibilidad para el fin de semana."
                }
            });
            assert.strictEqual(cont.status, 201);
            idsLimpiar.contactos.push(cont.data.contacto.id);

            return "Permisos 403 verificados, contraseña restablecida y contacto guardado en MongoDB";
        });

        console.log("\n===============================================================");
        console.log(`  RESULTADO FINAL: ${resultados.length}/${resultados.length} PRUEBAS APROBADAS`);
        console.log("===============================================================");
    } finally {
        // Limpieza garantizada de todos los registros temporales de prueba
        await Venta.deleteMany({ _id: { $in: idsLimpiar.ventas } }).catch(() => {});
        await Turno.deleteMany({ _id: { $in: idsLimpiar.turnos } }).catch(() => {});
        await Reserva.deleteMany({ _id: { $in: idsLimpiar.reservas } }).catch(() => {});
        await Producto.deleteMany({ _id: { $in: idsLimpiar.productos } }).catch(() => {});
        await MensajeContacto.deleteMany({ _id: { $in: idsLimpiar.contactos } }).catch(() => {});
        await Usuario.deleteMany({ _id: { $in: idsLimpiar.usuarios } }).catch(() => {});
        await mongoose.disconnect().catch(() => {});
    }
}

ejecutarPruebas().catch((err) => {
    console.error("\nSuite de pruebas fallida:", err.message);
    process.exit(1);
});
