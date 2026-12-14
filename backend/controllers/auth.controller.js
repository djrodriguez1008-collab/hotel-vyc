const Usuario = require("../models/Usuario");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const {
    enviarCorreo,
    obtenerUrlBase,
    generarHtmlRecuperacion
} = require("../utils/mailer");

// Iniciar sesión
const login = async (req, res) => {
    try {
        const { usuario, password } = req.body;

        if (!usuario || !password) {
            return res.status(400).json({
                mensaje: "Debes ingresar el usuario y la contraseña"
            });
        }

        const usuarioEncontrado = await Usuario.findOne({
            usuario: usuario.trim().toLowerCase()
        }).select("+password");

        if (!usuarioEncontrado) {
            return res.status(401).json({
                mensaje: "Usuario o contraseña incorrectos"
            });
        }

        if (!usuarioEncontrado.activo) {
            return res.status(403).json({
                mensaje: "Esta cuenta está desactivada"
            });
        }

        const passwordCorrecta = await bcrypt.compare(
            password,
            usuarioEncontrado.password
        );

        if (!passwordCorrecta) {
            return res.status(401).json({
                mensaje: "Usuario o contraseña incorrectos"
            });
        }

        if (!process.env.JWT_SECRET) {
            console.error("Falta configurar JWT_SECRET en .env");

            return res.status(500).json({
                mensaje: "El sistema de autenticación no está configurado"
            });
        }

        const token = jwt.sign(
            {
                id: usuarioEncontrado._id,
                rol: usuarioEncontrado.rol
            },
            process.env.JWT_SECRET,
            { expiresIn: "8h" }
        );

        usuarioEncontrado.ultimoAcceso = new Date();
        await usuarioEncontrado.save();

        return res.status(200).json({
            mensaje: "Inicio de sesión exitoso",
            token,
            usuario: {
                id: usuarioEncontrado._id,
                nombre: usuarioEncontrado.nombre,
                usuario: usuarioEncontrado.usuario,
                rol: usuarioEncontrado.rol
            }
        });

    } catch (error) {
        console.error("Error al iniciar sesión:", error);

        return res.status(500).json({
            mensaje: "Error interno al iniciar sesión"
        });
    }
};

// Exportar el controlador
// Solicitar recuperación de cuenta por correo electrónico
const solicitarRecuperacion = async (req, res) => {
    try {
        const { correo } = req.body;

        if (!correo) {
            return res.status(400).json({
                mensaje: "Debes ingresar tu correo electrónico registrado"
            });
        }

        const correoNormalizado = correo.trim().toLowerCase();

        // Buscar el usuario por correo electrónico
        const usuarioEncontrado = await Usuario.findOne({
            correo: correoNormalizado
        });

        // Por seguridad, se responde el mismo mensaje si el usuario no existe para no exponer cuentas
        if (!usuarioEncontrado) {
            return res.status(200).json({
                mensaje: "Si el correo está registrado en el sistema, recibirás las instrucciones de recuperación."
            });
        }

        if (!usuarioEncontrado.activo) {
            return res.status(403).json({
                mensaje: "Esta cuenta se encuentra desactivada. Contacta al propietario."
            });
        }

        const token = crypto.randomBytes(32).toString("hex");

        usuarioEncontrado.tokenRecuperacion = token;
        usuarioEncontrado.expiracionTokenRecuperacion = new Date(Date.now() + 3600000); // Válido por 1 hora
        await usuarioEncontrado.save();

        const baseUrl = obtenerUrlBase(req);
        const rutaPortal = usuarioEncontrado.rol === "recepcionista" ? "/recepcion" : "/gerencia";
        const enlaceRecuperacion = `${baseUrl}${rutaPortal}?token=${token}`;

        const html = generarHtmlRecuperacion({
            nombre: usuarioEncontrado.nombre,
            usuario: usuarioEncontrado.usuario,
            rol: usuarioEncontrado.rol,
            token,
            enlaceRecuperacion
        });

        const texto =
            `Hola ${usuarioEncontrado.nombre || usuarioEncontrado.usuario},\n\n` +
            `Recibimos una solicitud para restablecer tu contraseña en Hotel VYC.\n` +
            `Abre este enlace directo (válido por 1 hora):\n${enlaceRecuperacion}\n\n` +
            `O pega este código en el portal:\n${token}\n\n` +
            `Hotel VYC Pasto`;

        const resultadoEnvio = await enviarCorreo({
            para: usuarioEncontrado.correo,
            asunto: "Recuperación de contraseña - Hotel VYC Pasto",
            texto,
            html
        });

        console.log(
            `[RECUPERACIÓN] Token generado para ${usuarioEncontrado.usuario} (${usuarioEncontrado.correo}) | Correo enviado: ${resultadoEnvio.enviado ? "SÍ" : "NO (" + resultadoEnvio.motivo + ")"}`
        );

        return res.status(200).json({
            exito: true,
            correoEnviado: resultadoEnvio.enviado,
            mensaje: resultadoEnvio.enviado
                ? "Hemos enviado un correo electrónico con el enlace y código de recuperación (revisa tu bandeja de entrada o spam)."
                : "Token de recuperación generado. El servidor aún no tiene configurado el envío automático de correo (SMTP); solicita el enlace o restablecimiento al Administrador/Propietario."
        });

    } catch (error) {
        console.error("Error al procesar recuperación de cuenta:", error);

        return res.status(500).json({
            mensaje: "Error interno al procesar la solicitud de recuperación"
        });
    }
};

// Restablecer contraseña usando el token de recuperación vigente
const restablecerPassword = async (req, res) => {
    try {
        const { token, nuevaPassword } = req.body || {};

        if (!token || !String(token).trim()) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes proporcionar un token de recuperación válido."
            });
        }

        if (!nuevaPassword || String(nuevaPassword).length < 6) {
            return res.status(400).json({
                exito: false,
                mensaje: "La nueva contraseña debe tener al menos 6 caracteres."
            });
        }

        const usuarioEncontrado = await Usuario.findOne({
            tokenRecuperacion: String(token).trim(),
            expiracionTokenRecuperacion: { $gt: new Date() }
        }).select("+password +tokenRecuperacion +expiracionTokenRecuperacion");

        if (!usuarioEncontrado) {
            return res.status(400).json({
                exito: false,
                mensaje: "El token de recuperación es inválido o ya expiró."
            });
        }

        if (!usuarioEncontrado.activo) {
            return res.status(403).json({
                exito: false,
                mensaje: "Esta cuenta está desactivada. Contacta al propietario."
            });
        }

        usuarioEncontrado.password = await bcrypt.hash(String(nuevaPassword), 12);
        usuarioEncontrado.tokenRecuperacion = undefined;
        usuarioEncontrado.expiracionTokenRecuperacion = undefined;
        await usuarioEncontrado.save();

        return res.status(200).json({
            exito: true,
            mensaje: "Contraseña restablecida correctamente. Ya puedes iniciar sesión."
        });
    } catch (error) {
        console.error("Error al restablecer contraseña:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al restablecer la contraseña."
        });
    }
};

module.exports = { login, solicitarRecuperacion, restablecerPassword };