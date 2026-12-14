"use strict";

const crypto = require("crypto");

const MINUTOS_CODIGO_OTP = 15;
const MINUTOS_ENLACE_RECUPERACION = 60;
const MAX_INTENTOS_CODIGO = 5;

function hashValorRecuperacion(valor) {
    return crypto
        .createHash("sha256")
        .update(String(valor || "").trim())
        .digest("hex");
}

function generarCodigo6Digitos() {
    return String(crypto.randomInt(100000, 1000000));
}

function formatearCodigoVisual(codigo) {
    const limpio = String(codigo || "").replace(/\D/g, "");
    if (limpio.length === 6) {
        return `${limpio.slice(0, 3)} ${limpio.slice(3)}`;
    }
    return limpio;
}

function enmascararCorreo(correo) {
    const limpio = String(correo || "").trim().toLowerCase();
    const partes = limpio.split("@");
    if (partes.length !== 2) return limpio;
    const [local, dominio] = partes;
    if (local.length <= 2) {
        return `${local[0] || "*"}***@${dominio}`;
    }
    const inicio = local.slice(0, 2);
    const fin = local.length >= 5 ? local.slice(-2) : local.slice(-1);
    return `${inicio}***${fin}@${dominio}`;
}

async function buscarUsuarioPersonalParaRecuperacion(Usuario, { identificador, portal }) {
    const valor = String(identificador || "").trim().toLowerCase();
    if (!valor) return null;

    const rolesPersonal = ["propietario", "administrador", "recepcionista"];

    // 1. Si no contiene "@", buscar primero por nombre de usuario exacto
    if (!valor.includes("@")) {
        const porUsuario = await Usuario.findOne({
            usuario: valor,
            rol: { $in: rolesPersonal }
        }).select("+codigoRecuperacion +expiracionCodigoRecuperacion +tokenRecuperacion +expiracionTokenRecuperacion +intentosRecuperacion");
        if (porUsuario) return porUsuario;
    }

    // 2. Buscar por correo electrónico únicamente entre cuentas de personal (excluye registros de Cliente)
    const candidatos = await Usuario.find({
        correo: valor,
        rol: { $in: rolesPersonal }
    }).select("+codigoRecuperacion +expiracionCodigoRecuperacion +tokenRecuperacion +expiracionTokenRecuperacion +intentosRecuperacion");

    if (!candidatos || candidatos.length === 0) {
        return null;
    }

    const activos = candidatos.filter(u => u.activo !== false);
    const lista = activos.length > 0 ? activos : candidatos;

    if (lista.length === 1) {
        return lista[0];
    }

    // Si varias cuentas de personal comparten el mismo correo, priorizar según el portal desde donde solicitan
    const portalNorm = String(portal || "").toLowerCase();
    if (portalNorm === "recepcion") {
        const rec = lista.find(u => u.rol === "recepcionista");
        if (rec) return rec;
    } else if (portalNorm === "gerencia") {
        const prop = lista.find(u => u.rol === "propietario");
        if (prop) return prop;
        const adm = lista.find(u => u.rol === "administrador");
        if (adm) return adm;
    }

    const prioridad = { propietario: 1, administrador: 2, recepcionista: 3 };
    lista.sort((a, b) => (prioridad[a.rol] || 9) - (prioridad[b.rol] || 9));
    return lista[0];
}

async function crearPaqueteRecuperacion(usuarioDoc, baseUrl) {
    const codigo = generarCodigo6Digitos();
    const tokenEnlace = crypto.randomBytes(32).toString("hex");
    const ahora = Date.now();

    usuarioDoc.codigoRecuperacion = hashValorRecuperacion(codigo);
    usuarioDoc.expiracionCodigoRecuperacion = new Date(ahora + MINUTOS_CODIGO_OTP * 60 * 1000);
    usuarioDoc.tokenRecuperacion = hashValorRecuperacion(tokenEnlace);
    usuarioDoc.expiracionTokenRecuperacion = new Date(ahora + MINUTOS_ENLACE_RECUPERACION * 60 * 1000);
    usuarioDoc.intentosRecuperacion = 0;

    await usuarioDoc.save();

    const rutaPortal = usuarioDoc.rol === "recepcionista" ? "/recepcion" : "/gerencia";
    const enlace = `${baseUrl}${rutaPortal}?recuperar=${tokenEnlace}`;

    return {
        codigo,
        codigoVisual: formatearCodigoVisual(codigo),
        tokenEnlace,
        enlace,
        minutosCodigo: MINUTOS_CODIGO_OTP,
        minutosEnlace: MINUTOS_ENLACE_RECUPERACION
    };
}

module.exports = {
    MINUTOS_CODIGO_OTP,
    MINUTOS_ENLACE_RECUPERACION,
    MAX_INTENTOS_CODIGO,
    hashValorRecuperacion,
    generarCodigo6Digitos,
    formatearCodigoVisual,
    enmascararCorreo,
    buscarUsuarioPersonalParaRecuperacion,
    crearPaqueteRecuperacion
};
