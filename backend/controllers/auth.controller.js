const Usuario = require("../models/Usuario");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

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

        const crypto = require("crypto");
        const token = crypto.randomBytes(32).toString("hex");

        usuarioEncontrado.tokenRecuperacion = token;
        usuarioEncontrado.expiracionTokenRecuperacion = new Date(Date.now() + 3600000); // Válido por 1 hora
        await usuarioEncontrado.save();

        console.log(`[RECUPERACIÓN] Token de recuperación generado para ${usuarioEncontrado.usuario} (${usuarioEncontrado.correo}): ${token}`);

        return res.status(200).json({
            mensaje: "Si el correo está registrado en el sistema, recibirás las instrucciones de recuperación."
        });

    } catch (error) {
        console.error("Error al procesar recuperación de cuenta:", error);

        return res.status(500).json({
            mensaje: "Error interno al procesar la solicitud de recuperación"
        });
    }
};

module.exports = { login, solicitarRecuperacion };