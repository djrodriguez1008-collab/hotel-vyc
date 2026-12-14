"use strict";

const ExcelJS = require("exceljs");

// Desfase horario oficial de Colombia (UTC-5, sin horario de verano)
const OFFSET_COLOMBIA_MS = -5 * 60 * 60 * 1000;

function fechaColombiaParts(date = new Date()) {
    const col = new Date(date.getTime() + OFFSET_COLOMBIA_MS);
    return {
        year: col.getUTCFullYear(),
        month: col.getUTCMonth(), // 0-11
        day: col.getUTCDate()
    };
}

function inicioDiaColombiaUTC(year, month, day) {
    // 00:00:00.000 hora Colombia = 05:00:00.000 UTC
    return new Date(Date.UTC(year, month, day, 5, 0, 0, 0));
}

function finDiaColombiaUTC(year, month, day) {
    // 23:59:59.999 hora Colombia = día siguiente 04:59:59.999 UTC
    return new Date(Date.UTC(year, month, day + 1, 4, 59, 59, 999));
}

function formatearFechaHoraColombia(valor) {
    if (!valor) return "—";
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("es-CO", {
        timeZone: "America/Bogota",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatearFechaCorta(valor) {
    if (!valor) return "—";
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toISOString().slice(0, 10);
}

function calcularRangoFechas({ periodo = "diario", desde, hasta }) {
    const p = String(periodo || "diario").toLowerCase().trim();
    const hoy = fechaColombiaParts(new Date());

    if (p === "personalizado" && desde && hasta) {
        const m1 = String(desde).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const m2 = String(hasta).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m1 || !m2) {
            throw new Error("Las fechas personalizadas deben tener formato AAAA-MM-DD.");
        }
        const inicio = inicioDiaColombiaUTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
        const fin = finDiaColombiaUTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
        if (fin < inicio) {
            throw new Error("La fecha 'Hasta' debe ser igual o posterior a la fecha 'Desde'.");
        }
        return {
            periodo: "personalizado",
            etiqueta: `Personalizado (${desde} al ${hasta})`,
            nombreArchivo: `Arqueo_Hotel_VYC_${desde}_a_${hasta}.xlsx`,
            inicio,
            fin
        };
    }

    if (p === "semanal") {
        // Últimos 7 días (incluyendo hoy)
        const inicio = inicioDiaColombiaUTC(hoy.year, hoy.month, hoy.day - 6);
        const fin = finDiaColombiaUTC(hoy.year, hoy.month, hoy.day);
        const d1 = new Date(inicio.getTime() + OFFSET_COLOMBIA_MS).toISOString().slice(0, 10);
        const d2 = new Date(fin.getTime() + OFFSET_COLOMBIA_MS).toISOString().slice(0, 10);
        return {
            periodo: "semanal",
            etiqueta: `Semanal (${d1} al ${d2})`,
            nombreArchivo: `Arqueo_Semanal_Hotel_VYC_${d2}.xlsx`,
            inicio,
            fin
        };
    }

    if (p === "mensual") {
        // Mes calendario actual (del día 1 a hoy)
        const inicio = inicioDiaColombiaUTC(hoy.year, hoy.month, 1);
        const fin = finDiaColombiaUTC(hoy.year, hoy.month, hoy.day);
        const mesStr = `${hoy.year}-${String(hoy.month + 1).padStart(2, "0")}`;
        return {
            periodo: "mensual",
            etiqueta: `Mensual (${mesStr})`,
            nombreArchivo: `Arqueo_Mensual_Hotel_VYC_${mesStr}.xlsx`,
            inicio,
            fin
        };
    }

    // Por defecto: Diario (Hoy en hora Colombia)
    const inicio = inicioDiaColombiaUTC(hoy.year, hoy.month, hoy.day);
    const fin = finDiaColombiaUTC(hoy.year, hoy.month, hoy.day);
    const hoyStr = `${hoy.year}-${String(hoy.month + 1).padStart(2, "0")}-${String(hoy.day).padStart(2, "0")}`;
    return {
        periodo: "diario",
        etiqueta: `Diario (${hoyStr})`,
        nombreArchivo: `Arqueo_Diario_Hotel_VYC_${hoyStr}.xlsx`,
        inicio,
        fin
    };
}

function estilizarEncabezadoTabla(row) {
    row.height = 24;
    row.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFE7B91B" }, size: 11, name: "Calibri" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111111" } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = {
            top: { style: "thin", color: { argb: "FF333333" } },
            bottom: { style: "medium", color: { argb: "FFE7B91B" } },
            left: { style: "thin", color: { argb: "FF333333" } },
            right: { style: "thin", color: { argb: "FF333333" } }
        };
    });
}

function estilizarFilaTotal(row, columnasMoneda = []) {
    row.height = 23;
    row.eachCell((cell, colNumber) => {
        cell.font = { bold: true, size: 11, color: { argb: "FF111111" }, name: "Calibri" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
        cell.border = {
            top: { style: "medium", color: { argb: "FF111111" } },
            bottom: { style: "double", color: { argb: "FF111111" } },
            left: { style: "thin", color: { argb: "FFD1D5DB" } },
            right: { style: "thin", color: { argb: "FFD1D5DB" } }
        };
        if (columnasMoneda.includes(colNumber)) {
            cell.numFmt = '"$"#,##0';
            cell.alignment = { horizontal: "right", vertical: "middle" };
        }
    });
}

function bordesSuaves(row, columnasMoneda = []) {
    row.eachCell((cell, colNumber) => {
        cell.font = { size: 10.5, name: "Calibri" };
        cell.border = {
            top: { style: "thin", color: { argb: "FFE5E7EB" } },
            bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
            left: { style: "thin", color: { argb: "FFE5E7EB" } },
            right: { style: "thin", color: { argb: "FFE5E7EB" } }
        };
        cell.alignment = cell.alignment || { vertical: "middle", wrapText: true };
        if (columnasMoneda.includes(colNumber)) {
            cell.numFmt = '"$"#,##0';
            cell.alignment = { horizontal: "right", vertical: "middle" };
        }
    });
}

async function generarExcelArqueo({ rango, ventas, turnos, reservas, productos, generadoPor }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Hotel VYC Pasto";
    wb.created = new Date();

    const FORMATO_COP = '"$"#,##0';

    // Calcular totales consolidados de ventas
    let totalEfectivo = 0;
    let totalNequi = 0;
    let totalTarjeta = 0;
    let totalIngresosHabitaciones = 0;
    let totalIngresosTienda = 0;

    for (const v of ventas) {
        const monto = Number(v.total) || 0;
        const m = String(v.metodoPago || "efectivo").toLowerCase();
        if (m === "efectivo") totalEfectivo += monto;
        else if (m === "nequi") totalNequi += monto;
        else totalTarjeta += monto;

        const subProds = (v.items || []).reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0);
        if (v.tipo === "producto") {
            totalIngresosTienda += monto;
        } else if (v.tipo === "habitacion") {
            totalIngresosHabitaciones += monto;
        } else {
            totalIngresosTienda += subProds;
            totalIngresosHabitaciones += Math.max(0, monto - subProds);
        }
    }
    const granTotalVentas = totalEfectivo + totalNequi + totalTarjeta;

    // Totales de turnos (separando cerrados vs abiertos para que Esperado - Entregado = Diferencia cuadre exacto)
    const listaTurnosCerrados = turnos.filter(t => t.estado === "cerrado");
    const turnosCerrados = listaTurnosCerrados.length;
    const turnosAbiertos = turnos.filter(t => t.estado === "abierto").length;
    const totalBaseTurnos = turnos.reduce((acc, t) => acc + (Number(t.baseEfectivo) || 0), 0);
    const totalEsperadoCerrados = listaTurnosCerrados.reduce((acc, t) => acc + ((Number(t.baseEfectivo) || 0) + (Number(t.totalEfectivoVentas) || 0)), 0);
    const totalEntregadoTurnos = listaTurnosCerrados.reduce((acc, t) => acc + (t.efectivoEntregado !== null && t.efectivoEntregado !== undefined ? Number(t.efectivoEntregado) : 0), 0);
    const totalDiferenciaTurnos = listaTurnosCerrados.reduce((acc, t) => acc + (Number(t.diferenciaCaja) || 0), 0);

    // Totales de reservas e inventario
    const totalReservasPagadas = reservas
        .filter(r => r.estadoPago === "pagado" && r.estadoReserva !== "cancelada")
        .reduce((acc, r) => acc + (Number(r.precioTotal) || 0), 0);
    const totalUnidadesInv = productos.reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
    const valorTotalInv = productos.reduce((acc, p) => acc + ((Number(p.stock) || 0) * (Number(p.precio) || 0)), 0);

    // =========================================================================
    // HOJA 1: RESUMEN ARQUEO
    // =========================================================================
    const wsResumen = wb.addWorksheet("Resumen Arqueo", { views: [{ showGridLines: true }] });
    wsResumen.columns = [
        { width: 38 },
        { width: 24 },
        { width: 38 }
    ];

    wsResumen.mergeCells("A1:C1");
    wsResumen.getCell("A1").value = "HOTEL VYC PASTO — ARQUEO DE CAJA Y MOVIMIENTOS";
    wsResumen.getCell("A1").font = { bold: true, size: 15, color: { argb: "FFE7B91B" }, name: "Calibri" };
    wsResumen.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111111" } };
    wsResumen.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
    wsResumen.getRow(1).height = 32;

    wsResumen.mergeCells("A2:C2");
    wsResumen.getCell("A2").value = "NIT: 12960993-0 · Cl. 10 #14-89, Frente al Parque de San Miguel · Pasto, Nariño";
    wsResumen.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF374151" } };
    wsResumen.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };
    wsResumen.getRow(2).height = 20;

    wsResumen.addRow(["Período del Reporte:", rango.etiqueta, `Generado por: ${generadoPor || "Gerencia"}`]);
    wsResumen.addRow(["Fecha y Hora de Generación:", formatearFechaHoraColombia(new Date()), `Total Movimientos: ${ventas.length} ventas · ${turnos.length} turnos`]);
    wsResumen.getRow(3).font = { bold: true, size: 10.5 };
    wsResumen.getRow(4).font = { size: 10.5 };
    wsResumen.addRow([]);

    // Bloque 1: Recaudo por método de pago
    const h1 = wsResumen.addRow(["RESUMEN DE RECAUDO POR MÉTODO DE PAGO", "MONTO ($ COP)", "OBSERVACIÓN"]);
    estilizarEncabezadoTabla(h1);

    const filasMetodo = [
        ["Ventas en Efectivo", totalEfectivo, "Dinero físico ingresado a caja"],
        ["Ventas por Nequi / Transferencia", totalNequi, "Pagos digitales recibidos"],
        ["Ventas con Tarjeta (Datáfono)", totalTarjeta, "Pagos electrónicos por datáfono"]
    ];
    for (const f of filasMetodo) {
        const r = wsResumen.addRow(f);
        bordesSuaves(r, [2]);
    }
    const rTotMetodo = wsResumen.addRow(["GRAN TOTAL RECAUDADO EN VENTAS", granTotalVentas, `${ventas.length} operación(es) registrada(s)`]);
    estilizarFilaTotal(rTotMetodo, [2]);
    wsResumen.addRow([]);

    // Bloque 2: Ingresos por línea de negocio
    const h2 = wsResumen.addRow(["INGRESOS POR CONCEPTO / LÍNEA", "MONTO ($ COP)", "PARTICIPACIÓN"]);
    estilizarEncabezadoTabla(h2);

    const pctHab = granTotalVentas > 0 ? `${Math.round((totalIngresosHabitaciones / granTotalVentas) * 100)}%` : "0%";
    const pctTie = granTotalVentas > 0 ? `${Math.round((totalIngresosTienda / granTotalVentas) * 100)}%` : "0%";
    const rHab = wsResumen.addRow(["Alojamiento / Habitaciones (Recepción)", totalIngresosHabitaciones, pctHab]);
    bordesSuaves(rHab, [2]);
    const rTie = wsResumen.addRow(["Tienda / Inventario (Bebidas, Snacks, Aseo)", totalIngresosTienda, pctTie]);
    bordesSuaves(rTie, [2]);
    const rTotLin = wsResumen.addRow(["TOTAL INGRESOS OPERATIVOS", totalIngresosHabitaciones + totalIngresosTienda, "100%"]);
    estilizarFilaTotal(rTotLin, [2]);
    wsResumen.addRow([]);

    // Bloque 3: Arqueo de Turnos de Caja
    const h3 = wsResumen.addRow(["CONSOLIDADO DE TURNOS Y CUADRE DE CAJA", "VALOR", "DETALLE"]);
    estilizarEncabezadoTabla(h3);

    const rT1 = wsResumen.addRow(["Turnos en el período", turnos.length, `${turnosCerrados} cerrado(s) · ${turnosAbiertos} abierto(s)`]);
    bordesSuaves(rT1);
    rT1.getCell(2).numFmt = "#,##0";
    rT1.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    const rT2 = wsResumen.addRow(["Suma de Bases Iniciales", totalBaseTurnos, "Fondo entregado al abrir turnos"]);
    bordesSuaves(rT2, [2]);
    const rT3 = wsResumen.addRow(["Efectivo Esperado (Turnos cerrados)", totalEsperadoCerrados, turnosAbiertos > 0 ? `Solo cerrados (${turnosAbiertos} turno(s) aún en curso)` : "Bases + efectivo de turnos cerrados"]);
    bordesSuaves(rT3, [2]);
    const rT4 = wsResumen.addRow(["Efectivo Físico Entregado (Turnos cerrados)", totalEntregadoTurnos, "Dinero contado al cierre de turnos"]);
    bordesSuaves(rT4, [2]);
    const diagGlobal = totalDiferenciaTurnos === 0
        ? "Cuadre Exacto ($0)"
        : (totalDiferenciaTurnos > 0 ? "Sobrante acumulado" : "Faltante acumulado");
    const rT5 = wsResumen.addRow(["Diferencia Neta de Arqueo (Turnos cerrados)", totalDiferenciaTurnos, diagGlobal]);
    estilizarFilaTotal(rT5, [2]);
    wsResumen.addRow([]);

    // Bloque 4: Reservas e Inventario
    const h4 = wsResumen.addRow(["RESERVAS DEL PERÍODO E INVENTARIO ACTUAL", "VALOR", "DETALLE"]);
    estilizarEncabezadoTabla(h4);

    const rR1 = wsResumen.addRow(["Reservas registradas en el período", reservas.length, `Pagadas: $${totalReservasPagadas.toLocaleString("es-CO")}`]);
    bordesSuaves(rR1);
    rR1.getCell(2).numFmt = "#,##0";
    rR1.getCell(2).alignment = { horizontal: "right", vertical: "middle" };
    const rI1 = wsResumen.addRow(["Valorización actual del Inventario", valorTotalInv, `${productos.length} productos · ${totalUnidadesInv} unidades en stock`]);
    bordesSuaves(rI1, [2]);

    // =========================================================================
    // HOJA 2: MOVIMIENTOS (VENTAS DETALLADAS)
    // =========================================================================
    const wsVentas = wb.addWorksheet("Movimientos Ventas");
    wsVentas.columns = [
        { header: "Fecha y Hora", key: "fecha", width: 20 },
        { header: "Factura N°", key: "factura", width: 16 },
        { header: "Recepcionista", key: "recepcionista", width: 22 },
        { header: "Tipo", key: "tipo", width: 18 },
        { header: "Cliente / Huésped", key: "cliente", width: 24 },
        { header: "NIT / Cédula", key: "documento", width: 16 },
        { header: "Habitación", key: "habitacion", width: 12 },
        { header: "Detalle de Productos / Estancia", key: "detalle", width: 42 },
        { header: "Método Pago", key: "metodo", width: 14 },
        { header: "Total ($ COP)", key: "total", width: 16 }
    ];
    estilizarEncabezadoTabla(wsVentas.getRow(1));

    for (const v of ventas) {
        const h = v.habitacion || {};
        const facId = v._id ? String(v._id).slice(-6).toUpperCase() : "0000";
        const tipoTexto = v.tipo === "mixto"
            ? "Factura Unificada"
            : (v.tipo === "habitacion" ? "Habitación" : "Tienda / Producto");

        const partesDetalle = [];
        if ((v.tipo === "habitacion" || v.tipo === "mixto") && h.numero) {
            partesDetalle.push(`Alojamiento Hab #${h.numero} (${h.noches || 1} noche(s))`);
        }
        if (Array.isArray(v.items) && v.items.length > 0) {
            partesDetalle.push(v.items.map(i => `${i.cantidad}x ${i.nombre}`).join(", "));
        }

        const fila = wsVentas.addRow({
            fecha: formatearFechaHoraColombia(v.createdAt),
            factura: `FAC-VYC-${facId}`,
            recepcionista: v.nombreRecepcionista || "Recepción",
            tipo: tipoTexto,
            cliente: v.clienteNombre || h.huespedNombre || "Consumidor Final",
            documento: v.clienteDocumento || h.documentoCliente || "No registra",
            habitacion: h.numero ? `#${h.numero}` : "—",
            detalle: partesDetalle.join(" + ") || "—",
            metodo: String(v.metodoPago || "efectivo").toUpperCase(),
            total: Number(v.total) || 0
        });
        bordesSuaves(fila, [10]);
    }

    const filaTotVentas = wsVentas.addRow({
        fecha: "TOTAL PERÍODO",
        factura: `${ventas.length} ventas`,
        recepcionista: "",
        tipo: "",
        cliente: "",
        documento: "",
        habitacion: "",
        detalle: `Efectivo: $${totalEfectivo.toLocaleString("es-CO")} | Nequi: $${totalNequi.toLocaleString("es-CO")} | Tarjeta: $${totalTarjeta.toLocaleString("es-CO")}`,
        metodo: "TOTAL:",
        total: granTotalVentas
    });
    estilizarFilaTotal(filaTotVentas, [10]);

    // =========================================================================
    // HOJA 3: TURNOS Y ARQUEOS DE CAJA
    // =========================================================================
    const wsTurnos = wb.addWorksheet("Turnos y Arqueos");
    wsTurnos.columns = [
        { header: "Recepcionista", key: "recep", width: 24 },
        { header: "Fecha Apertura", key: "apertura", width: 20 },
        { header: "Fecha Cierre", key: "cierre", width: 20 },
        { header: "Estado", key: "estado", width: 12 },
        { header: "Base Inicial", key: "base", width: 15 },
        { header: "Ventas Efectivo", key: "efectivo", width: 16 },
        { header: "Ventas Nequi/Tarj", key: "nequi", width: 18 },
        { header: "Total Ventas", key: "totalVentas", width: 16 },
        { header: "Esperado Gaveta", key: "esperado", width: 17 },
        { header: "Entregado Físico", key: "entregado", width: 17 },
        { header: "Diferencia", key: "diferencia", width: 15 },
        { header: "Diagnóstico", key: "diagnostico", width: 18 },
        { header: "Observaciones", key: "obs", width: 30 }
    ];
    estilizarEncabezadoTabla(wsTurnos.getRow(1));

    for (const t of turnos) {
        const base = Number(t.baseEfectivo) || 0;
        const ef = Number(t.totalEfectivoVentas) || 0;
        const neq = Number(t.totalNequiVentas) || 0;
        const esp = base + ef;
        const ent = t.efectivoEntregado !== null && t.efectivoEntregado !== undefined ? Number(t.efectivoEntregado) : null;
        const diff = t.estado === "cerrado" ? (Number(t.diferenciaCaja) || 0) : 0;

        let diag = "En curso";
        if (t.estado === "cerrado") {
            if (diff === 0) diag = "Cuadre Exacto";
            else if (diff > 0) diag = "Sobrante";
            else diag = "Faltante";
        }

        const fila = wsTurnos.addRow({
            recep: t.nombreRecepcionista || "Recepcionista",
            apertura: formatearFechaHoraColombia(t.fechaApertura),
            cierre: t.fechaCierre ? formatearFechaHoraColombia(t.fechaCierre) : "En curso",
            estado: String(t.estado || "abierto").toUpperCase(),
            base,
            efectivo: ef,
            nequi: neq,
            totalVentas: ef + neq,
            esperado: esp,
            entregado: ent !== null ? ent : "—",
            diferencia: t.estado === "cerrado" ? diff : "—",
            diagnostico: diag,
            obs: t.observaciones || ""
        });
        bordesSuaves(fila, ent !== null ? [5, 6, 7, 8, 9, 10, 11] : [5, 6, 7, 8, 9]);
    }

    const sumEfTurnos = turnos.reduce((a, t) => a + (Number(t.totalEfectivoVentas) || 0), 0);
    const sumNeqTurnos = turnos.reduce((a, t) => a + (Number(t.totalNequiVentas) || 0), 0);
    const filaTotTurnos = wsTurnos.addRow({
        recep: `TOTAL (${turnos.length} turnos)`,
        apertura: "",
        cierre: "",
        estado: "",
        base: totalBaseTurnos,
        efectivo: sumEfTurnos,
        nequi: sumNeqTurnos,
        totalVentas: sumEfTurnos + sumNeqTurnos,
        esperado: totalBaseTurnos + sumEfTurnos,
        entregado: totalEntregadoTurnos,
        diferencia: totalDiferenciaTurnos,
        diagnostico: diagGlobal,
        obs: ""
    });
    estilizarFilaTotal(filaTotTurnos, [5, 6, 7, 8, 9, 10, 11]);

    // =========================================================================
    // HOJA 4: RESERVAS E INVENTARIO ACTUAL
    // =========================================================================
    const wsResInv = wb.addWorksheet("Reservas e Inventario");
    wsResInv.columns = [
        { width: 22 },
        { width: 26 },
        { width: 16 },
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 15 },
        { width: 16 }
    ];

    wsResInv.mergeCells("A1:H1");
    wsResInv.getCell("A1").value = `RESERVAS REGISTRADAS EN EL PERÍODO (${rango.etiqueta})`;
    wsResInv.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFE7B91B" } };
    wsResInv.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111111" } };
    wsResInv.getRow(1).height = 24;

    const hr = wsResInv.addRow(["Código Reserva", "Cliente", "NIT / Cédula", "Habitación(es)", "Entrada", "Salida", "Estado / Pago", "Total ($ COP)"]);
    estilizarEncabezadoTabla(hr);

    let sumRes = 0;
    for (const r of reservas) {
        const habs = Array.isArray(r.habitacionNumeros) && r.habitacionNumeros.length
            ? r.habitacionNumeros.join(", ")
            : (r.habitacionNumero || "—");
        const tot = Number(r.precioTotal) || 0;
        if (r.estadoReserva !== "cancelada") sumRes += tot;

        const row = wsResInv.addRow([
            r.codigoReserva || "—",
            r.cliente?.nombre || "Sin nombre",
            r.cliente?.documento || "No registra",
            String(habs),
            formatearFechaCorta(r.fechaEntrada),
            formatearFechaCorta(r.fechaSalida),
            `${String(r.estadoReserva || "").toUpperCase()} / ${String(r.estadoPago || "").toUpperCase()}`,
            tot
        ]);
        bordesSuaves(row, [8]);
    }
    const rowTotRes = wsResInv.addRow(["TOTAL RESERVAS ACTIVAS", `${reservas.length} registradas`, "", "", "", "", "", sumRes]);
    estilizarFilaTotal(rowTotRes, [8]);

    wsResInv.addRow([]);
    const startInvRow = wsResInv.lastRow.number + 1;
    wsResInv.mergeCells(`A${startInvRow}:H${startInvRow}`);
    wsResInv.getCell(`A${startInvRow}`).value = "EXISTENCIAS ACTUALES DE INVENTARIO (FOTOGRAFÍA AL CORTE)";
    wsResInv.getCell(`A${startInvRow}`).font = { bold: true, size: 12, color: { argb: "FFE7B91B" } };
    wsResInv.getCell(`A${startInvRow}`).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF111111" } };
    wsResInv.getRow(startInvRow).height = 24;

    const hi = wsResInv.addRow(["Producto", "Categoría", "Precio Unitario", "Stock Actual", "Estado Stock", "", "", "Valor Total ($ COP)"]);
    estilizarEncabezadoTabla(hi);

    for (const p of productos) {
        const stock = Number(p.stock) || 0;
        const precio = Number(p.precio) || 0;
        const row = wsResInv.addRow([
            p.nombre || "—",
            String(p.categoria || "otros").toUpperCase(),
            precio,
            stock,
            stock <= 5 ? "STOCK BAJO" : "OK",
            "",
            "",
            stock * precio
        ]);
        bordesSuaves(row, [3, 8]);
    }
    const rowTotInv = wsResInv.addRow(["TOTAL INVENTARIO", `${productos.length} productos`, "", totalUnidadesInv, "unidades", "", "", valorTotalInv]);
    estilizarFilaTotal(rowTotInv, [8]);

    const buffer = await wb.xlsx.writeBuffer();
    return { buffer, nombreArchivo: rango.nombreArchivo };
}

module.exports = {
    calcularRangoFechas,
    generarExcelArqueo
};
