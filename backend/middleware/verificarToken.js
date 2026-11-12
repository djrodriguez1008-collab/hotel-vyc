const jwt = require("jsonwebtoken");
const Usuario = require("../models/Usuario");

module.exports = async (req, res, next) => {
    try {
        const autorizacion = req.headers.authorization;

        if (!autorizacion || !autorizacion.startsWith("Bearer ")) {
            return res.status(401).json({
                mensaje: "Debes iniciar sesión para acceder"
            });
        }

        const token = autorizacion.split(" ")[1];

        const datosToken = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const usuario = await Usuario.findById(datosToken.id);

        if (!usuario || !usuario.activo) {
            return res.status(401).json({
                mensaje: "El usuario no existe o está desactivado"
            });
        }

        req.usuario = {
            id: usuario._id,
            nombre: usuario.nombre,
            usuario: usuario.usuario,
            rol: usuario.rol
        };

        next();

    } catch (error) {
        return res.status(401).json({
            mensaje: "Sesión inválida o expirada"
        });
    }
};