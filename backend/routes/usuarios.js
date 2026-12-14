const express = require("express");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const Usuario = require("../models/Usuario");
const verificarToken = require("../middleware/verificarToken");
const {
    enviarCorreo,
    obtenerUrlBase,
    generarHtmlRecuperacion
} = require("../utils/mailer");
const {
    enmascararCorreo,
    crearPaqueteRecuperacion
} = require("../utils/recuperacion");

const router = express.Router();

// Middleware: exclusivamente el propietario
const soloPropietario = (req, res, next) => {
    if (req.usuario.rol !== "propietario") {
        return res.status(403).json({
            mensaje: "Solo el propietario principal tiene permiso para realizar esta acción"
        });
    }
    next();
};

// Middleware: propietario o administrador pueden gestionar personal de recepción
const propietarioOAdmin = (req, res, next) => {
    if (!["propietario", "administrador"].includes(req.usuario.rol)) {
        return res.status(403).json({
            mensaje: "Solo el propietario o el administrador pueden gestionar el personal"
        });
    }
    next();
};

// 1. Listar usuarios del sistema (propietario o administrador)
router.get("/", verificarToken, propietarioOAdmin, async (req, res) => {
    try {
        const usuarios = await Usuario.find()
            .select("-password")
            .sort({ createdAt: -1 });

        res.json(usuarios);
    } catch (error) {
        console.error("Error al consultar usuarios:", error.message);

        res.status(500).json({
            mensaje: "Error al consultar los usuarios"
        });
    }
});

// 2. Consultar datos actuales del propietario (solo propietario)
router.get("/propietario", verificarToken, soloPropietario, async (req, res) => {
    try {
        const prop = await Usuario.findById(req.usuario.id).select("-password");
        if (!prop) {
            return res.status(404).json({ mensaje: "No se encontró el perfil del propietario" });
        }
        res.json({ exito: true, propietario: prop });
    } catch (error) {
        res.status(500).json({ mensaje: "Error al consultar datos del propietario" });
    }
});

// 3. Transferir o cambiar datos del Propietario sin perder registros históricos (solo propietario)
router.put("/propietario/transferir", verificarToken, soloPropietario, async (req, res) => {
    try {
        const {
            passwordActual,
            nuevoNombre,
            nuevoUsuario,
            nuevoCorreo,
            nuevoTelefono,
            nuevaPassword
        } = req.body;

        if (!passwordActual) {
            return res.status(400).json({
                mensaje: "Debes ingresar la contraseña actual del propietario para autorizar el cambio."
            });
        }

        const propietario = await Usuario.findById(req.usuario.id).select("+password");
        if (!propietario) {
            return res.status(404).json({
                mensaje: "No se encontró la cuenta del propietario."
            });
        }

        const passwordCorrecta = await bcrypt.compare(passwordActual, propietario.password);
        if (!passwordCorrecta) {
            return res.status(401).json({
                mensaje: "La contraseña actual ingresada es incorrecta. No se autorizó el cambio."
            });
        }

        if (!nuevoNombre || !nuevoNombre.trim() || !nuevoUsuario || !nuevoUsuario.trim()) {
            return res.status(400).json({
                mensaje: "El nombre completo y el nombre de usuario del propietario son obligatorios."
            });
        }

        const usuarioNormalizado = nuevoUsuario.trim().toLowerCase();
        if (usuarioNormalizado !== propietario.usuario) {
            const enUso = await Usuario.findOne({
                usuario: usuarioNormalizado,
                _id: { $ne: propietario._id }
            });
            if (enUso) {
                return res.status(409).json({
                    mensaje: "Ese nombre de usuario ya está siendo utilizado por otra cuenta."
                });
            }
            propietario.usuario = usuarioNormalizado;
        }

        if (nuevoCorreo !== undefined) {
            const correoLimpio = nuevoCorreo ? nuevoCorreo.trim().toLowerCase() : null;
            if (correoLimpio) {
                const correoEnUso = await Usuario.findOne({
                    correo: correoLimpio,
                    _id: { $ne: propietario._id }
                });
                if (correoEnUso) {
                    return res.status(409).json({
                        mensaje: "Ese correo electrónico ya está registrado en otra cuenta."
                    });
                }
            }
            propietario.correo = correoLimpio;
        }

        if (nuevoTelefono !== undefined) {
            propietario.telefono = nuevoTelefono ? nuevoTelefono.trim() : null;
        }

        propietario.nombre = nuevoNombre.trim();

        if (nuevaPassword && nuevaPassword.trim().length > 0) {
            if (nuevaPassword.length < 6) {
                return res.status(400).json({
                    mensaje: "La nueva contraseña debe tener al menos 6 caracteres."
                });
            }
            propietario.password = await bcrypt.hash(nuevaPassword, 12);
        }

        await propietario.save();

        res.json({
            exito: true,
            mensaje: "Datos de Propietario actualizados / transferidos con éxito. Todos los registros históricos del hotel se conservaron intactos.",
            usuario: {
                id: propietario._id,
                nombre: propietario.nombre,
                usuario: propietario.usuario,
                correo: propietario.correo,
                telefono: propietario.telefono,
                rol: propietario.rol
            }
        });
    } catch (error) {
        console.error("Error al transferir/actualizar propietario:", error.message);
        res.status(500).json({
            mensaje: "Error interno al actualizar los datos del propietario."
        });
    }
});

// 4. Crear administrador o recepcionista (propietario crea ambos; administrador solo crea recepcionistas)
router.post("/", verificarToken, propietarioOAdmin, async (req, res) => {
    try {
        const { nombre, usuario, password, rol, correo, telefono } = req.body;

        if (!nombre || !usuario || !password) {
            return res.status(400).json({
                mensaje: "Nombre, usuario y contraseña son obligatorios"
            });
        }

        let rolAsignado = rol && ["administrador", "recepcionista"].includes(rol)
            ? rol
            : "recepcionista";

        // Si quien crea es un administrador, solo tiene permiso para crear recepcionistas
        if (req.usuario.rol === "administrador" && rolAsignado === "administrador") {
            return res.status(403).json({
                mensaje: "Solo el propietario puede asignar nuevos administradores. Como administrador puedes registrar recepcionistas."
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                mensaje: "La contraseña debe tener al menos 6 caracteres"
            });
        }

        const usuarioNormalizado = usuario.trim().toLowerCase();

        const existente = await Usuario.findOne({
            usuario: usuarioNormalizado
        });

        if (existente) {
            return res.status(409).json({
                mensaje: "Ese nombre de usuario ya está registrado"
            });
        }

        let correoNormalizado = null;
        if (correo && correo.trim()) {
            correoNormalizado = correo.trim().toLowerCase();
            const correoEnUso = await Usuario.findOne({ correo: correoNormalizado });
            if (correoEnUso) {
                return res.status(409).json({
                    mensaje: "Ese correo electrónico ya está asociado a otra cuenta"
                });
            }
        }

        const passwordEncriptada = await bcrypt.hash(password, 12);

        const nuevoUsuario = await Usuario.create({
            nombre: nombre.trim(),
            usuario: usuarioNormalizado,
            correo: correoNormalizado,
            telefono: telefono ? telefono.trim() : null,
            password: passwordEncriptada,
            rol: rolAsignado,
            activo: true,
            creadoPor: req.usuario.id
        });

        res.status(201).json({
            mensaje: `${rolAsignado === "administrador" ? "Administrador" : "Recepcionista"} creado correctamente`,
            usuario: {
                id: nuevoUsuario._id,
                nombre: nuevoUsuario.nombre,
                usuario: nuevoUsuario.usuario,
                correo: nuevoUsuario.correo,
                telefono: nuevoUsuario.telefono,
                rol: nuevoUsuario.rol,
                activo: nuevoUsuario.activo
            }
        });
    } catch (error) {
        console.error("Error al crear usuario:", error.message);

        if (error.code === 11000) {
            return res.status(409).json({
                mensaje: "Ese nombre de usuario ya está registrado"
            });
        }

        res.status(500).json({
            mensaje: "Error al crear el usuario"
        });
    }
});

// 5. Activar o desactivar un usuario (propietario o administrador)
router.patch("/:id/estado", verificarToken, propietarioOAdmin, async (req, res) => {
    try {
        const { activo } = req.body;

        if (typeof activo !== "boolean") {
            return res.status(400).json({
                mensaje: "Debes indicar activo: true o activo: false"
            });
        }

        if (req.params.id === String(req.usuario.id)) {
            return res.status(400).json({
                mensaje: "No puedes desactivar tu propia cuenta"
            });
        }

        const usuario = await Usuario.findById(req.params.id);

        if (!usuario) {
            return res.status(404).json({
                mensaje: "Usuario no encontrado"
            });
        }

        if (usuario.rol === "propietario") {
            return res.status(403).json({
                mensaje: "No se puede desactivar la cuenta del propietario"
            });
        }

        if (req.usuario.rol === "administrador" && usuario.rol === "administrador") {
            return res.status(403).json({
                mensaje: "Solo el propietario puede activar o desactivar a otros administradores"
            });
        }

        usuario.activo = activo;
        await usuario.save();

        res.json({
            mensaje: activo
                ? `Acceso activado correctamente para ${usuario.nombre}`
                : `Acceso revocado/desactivado para ${usuario.nombre}`,
            usuario: {
                id: usuario._id,
                nombre: usuario.nombre,
                usuario: usuario.usuario,
                rol: usuario.rol,
                activo: usuario.activo
            }
        });
    } catch (error) {
        console.error("Error al cambiar estado:", error.message);

        res.status(500).json({
            mensaje: "Error al cambiar el estado del usuario"
        });
    }
});

// 5B. Generar enlace/código de recuperación de contraseña para un usuario (Propietario o Administrador)
router.post("/:id/recuperar-password", verificarToken, propietarioOAdmin, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de usuario inválido."
            });
        }

        const usuario = await Usuario.findById(req.params.id);
        if (!usuario) {
            return res.status(404).json({
                exito: false,
                mensaje: "Usuario no encontrado."
            });
        }

        if (usuario.rol === "propietario") {
            return res.status(403).json({
                exito: false,
                mensaje: "La clave del propietario se gestiona desde la opción 'Cambiar Propietario' o recuperación por correo."
            });
        }

        if (req.usuario.rol === "administrador" && usuario.rol === "administrador") {
            return res.status(403).json({
                exito: false,
                mensaje: "Solo el propietario puede generar recuperación de clave para otros administradores."
            });
        }

        const baseUrl = obtenerUrlBase(req);
        const paquete = await crearPaqueteRecuperacion(usuario, baseUrl);

        let resultadoEnvio = { enviado: false, motivo: "SIN_CORREO" };
        if (usuario.correo) {
            const html = generarHtmlRecuperacion({
                nombre: usuario.nombre,
                usuario: usuario.usuario,
                rol: usuario.rol,
                codigo: paquete.codigo,
                codigoVisual: paquete.codigoVisual,
                enlaceRecuperacion: paquete.enlace,
                minutosCodigo: paquete.minutosCodigo,
                minutosEnlace: paquete.minutosEnlace,
                solicitadoPorAdmin: true
            });
            const texto =
                `Hola ${usuario.nombre},\n\n` +
                `La administración del Hotel VYC generó una recuperación de contraseña para tu cuenta (${usuario.usuario}).\n` +
                `Tu código de 6 dígitos (válido por ${paquete.minutosCodigo} minutos): ${paquete.codigoVisual}\n\n` +
                `O abre este enlace directo (válido por ${paquete.minutosEnlace} minutos):\n${paquete.enlace}\n\n` +
                `Hotel VYC Pasto`;

            resultadoEnvio = await enviarCorreo({
                para: usuario.correo,
                asunto: `${paquete.codigoVisual} es tu código de recuperación - Hotel VYC`,
                texto,
                html
            });
        }

        return res.status(200).json({
            exito: true,
            correoEnviado: resultadoEnvio.enviado,
            motivoCorreo: resultadoEnvio.motivo || null,
            correoEnmascarado: usuario.correo ? enmascararCorreo(usuario.correo) : null,
            codigo: paquete.codigo,
            codigoVisual: paquete.codigoVisual,
            minutosCodigo: paquete.minutosCodigo,
            minutosEnlace: paquete.minutosEnlace,
            enlace: paquete.enlace,
            usuario: {
                id: usuario._id,
                nombre: usuario.nombre,
                usuario: usuario.usuario,
                correo: usuario.correo,
                telefono: usuario.telefono,
                rol: usuario.rol
            },
            mensaje: resultadoEnvio.enviado
                ? `Código ${paquete.codigoVisual} y enlace directo enviados al correo ${usuario.correo}.`
                : (usuario.correo
                    ? `Código ${paquete.codigoVisual} y enlace generados para ${usuario.nombre}. (El correo no pudo enviarse automáticamente: ${resultadoEnvio.mensaje || "verifica Brevo"}; compártelo por WhatsApp o cópialo).`
                    : `Código ${paquete.codigoVisual} y enlace generados para ${usuario.nombre} (no tiene correo registrado; compártelo por WhatsApp o cópialo).`)
        });
    } catch (error) {
        console.error("Error al generar recuperación desde administración:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible generar la recuperación de clave."
        });
    }
});

// 5C. Asignar nueva contraseña directamente a un usuario (Propietario o Administrador)
router.patch("/:id/password", verificarToken, propietarioOAdmin, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                exito: false,
                mensaje: "Identificador de usuario inválido."
            });
        }

        const { nuevaPassword } = req.body || {};
        if (!nuevaPassword || String(nuevaPassword).length < 6) {
            return res.status(400).json({
                exito: false,
                mensaje: "La nueva contraseña debe tener al menos 6 caracteres."
            });
        }

        const usuario = await Usuario.findById(req.params.id).select("+password");
        if (!usuario) {
            return res.status(404).json({
                exito: false,
                mensaje: "Usuario no encontrado."
            });
        }

        if (usuario.rol === "propietario") {
            return res.status(403).json({
                exito: false,
                mensaje: "La clave del propietario debe cambiarse desde la opción 'Cambiar Propietario'."
            });
        }

        if (req.usuario.rol === "administrador" && usuario.rol === "administrador") {
            return res.status(403).json({
                exito: false,
                mensaje: "Solo el propietario puede cambiar la contraseña de otros administradores."
            });
        }

        usuario.password = await bcrypt.hash(String(nuevaPassword), 12);
        usuario.tokenRecuperacion = undefined;
        usuario.expiracionTokenRecuperacion = undefined;
        usuario.codigoRecuperacion = undefined;
        usuario.expiracionCodigoRecuperacion = undefined;
        usuario.intentosRecuperacion = 0;
        await usuario.save();

        return res.status(200).json({
            exito: true,
            mensaje: `Contraseña actualizada correctamente para ${usuario.nombre} (${usuario.usuario}).`
        });
    } catch (error) {
        console.error("Error al actualizar contraseña de usuario:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al actualizar la contraseña."
        });
    }
});

// 6. Eliminar definitivamente un recepcionista / administrador
router.delete("/:id", verificarToken, propietarioOAdmin, async (req, res) => {
    try {
        if (req.params.id === String(req.usuario.id)) {
            return res.status(400).json({
                mensaje: "No puedes eliminar tu propia cuenta"
            });
        }

        const usuario = await Usuario.findById(req.params.id);

        if (!usuario) {
            return res.status(404).json({
                mensaje: "Usuario no encontrado"
            });
        }

        if (usuario.rol === "propietario") {
            return res.status(403).json({
                mensaje: "No se puede eliminar la cuenta del propietario"
            });
        }

        if (req.usuario.rol === "administrador" && usuario.rol === "administrador") {
            return res.status(403).json({
                mensaje: "Solo el propietario puede eliminar cuentas de administrador"
            });
        }

        await Usuario.findByIdAndDelete(req.params.id);

        res.json({
            exito: true,
            mensaje: `El usuario "${usuario.nombre}" (${usuario.usuario}) ha sido eliminado exitosamente.`
        });
    } catch (error) {
        console.error("Error al eliminar usuario:", error.message);

        res.status(500).json({
            mensaje: "Error al eliminar el usuario"
        });
    }
});

module.exports = router;
