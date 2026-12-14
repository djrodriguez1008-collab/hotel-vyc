const Usuario = require("../models/Usuario");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const {
    enviarCorreo,
    obtenerUrlBase,
    generarHtmlRecuperacion
} = require("../utils/mailer");
const {
    MAX_INTENTOS_CODIGO,
    hashValorRecuperacion,
    enmascararCorreo,
    buscarUsuarioPersonalParaRecuperacion,
    crearPaqueteRecuperacion
} = require("../utils/recuperacion");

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

// Solicitar recuperación de cuenta por correo electrónico o usuario
const solicitarRecuperacion = async (req, res) => {
    try {
        const identificador = String(req.body?.identificador || req.body?.correo || "").trim();
        const portal = String(req.body?.portal || "").trim().toLowerCase();

        if (!identificador) {
            return res.status(400).json({
                exito: false,
                mensaje: "Ingresa tu correo electrónico o nombre de usuario registrado."
            });
        }

        const usuarioEncontrado = await buscarUsuarioPersonalParaRecuperacion(Usuario, {
            identificador,
            portal
        });

        if (!usuarioEncontrado) {
            return res.status(404).json({
                exito: false,
                correoEnviado: false,
                mensaje: "No encontramos una cuenta de personal registrada con ese correo o usuario. Verifica el dato o pide ayuda al Propietario / Administrador."
            });
        }

        if (!usuarioEncontrado.activo) {
            return res.status(403).json({
                exito: false,
                correoEnviado: false,
                mensaje: "Esta cuenta se encuentra desactivada. Contacta al propietario."
            });
        }

        if (!usuarioEncontrado.correo) {
            return res.status(400).json({
                exito: false,
                correoEnviado: false,
                mensaje: `La cuenta "${usuarioEncontrado.usuario}" no tiene correo electrónico registrado. Solicita al Propietario o Administrador que te envíe el código desde Gerencia.`
            });
        }

        const baseUrl = obtenerUrlBase(req);
        const paquete = await crearPaqueteRecuperacion(usuarioEncontrado, baseUrl);

        const html = generarHtmlRecuperacion({
            nombre: usuarioEncontrado.nombre,
            usuario: usuarioEncontrado.usuario,
            rol: usuarioEncontrado.rol,
            codigo: paquete.codigo,
            codigoVisual: paquete.codigoVisual,
            enlaceRecuperacion: paquete.enlace,
            minutosCodigo: paquete.minutosCodigo,
            minutosEnlace: paquete.minutosEnlace,
            solicitadoPorAdmin: false
        });

        const texto =
            `Hola ${usuarioEncontrado.nombre || usuarioEncontrado.usuario},\n\n` +
            `Tu código de verificación para restablecer tu contraseña en Hotel VYC (${usuarioEncontrado.usuario}) es:\n` +
            `${paquete.codigoVisual} (válido por ${paquete.minutosCodigo} minutos)\n\n` +
            `O abre este enlace directo (válido por ${paquete.minutosEnlace} minutos):\n` +
            `${paquete.enlace}\n\n` +
            `Si no solicitaste este cambio, ignora este correo.\nHotel VYC Pasto`;

        const resultadoEnvio = await enviarCorreo({
            para: usuarioEncontrado.correo,
            asunto: `${paquete.codigoVisual} es tu código de recuperación - Hotel VYC`,
            texto,
            html
        });

        const correoEnmascarado = enmascararCorreo(usuarioEncontrado.correo);

        console.log(
            `[RECUPERACIÓN] Código OTP + enlace generados para ${usuarioEncontrado.usuario} (${usuarioEncontrado.correo}) | Correo enviado: ${resultadoEnvio.enviado ? "SÍ (" + (resultadoEnvio.proveedor || "mail") + ")" : "NO (" + resultadoEnvio.motivo + ")"}`
        );

        if (!resultadoEnvio.enviado) {
            return res.status(502).json({
                exito: false,
                correoEnviado: false,
                correoEnmascarado,
                mensaje: `No fue posible enviar el correo de recuperación en este momento (${resultadoEnvio.mensaje || "error de correo"}). Pide al Propietario o Administrador que restablezca tu clave desde Gerencia.`
            });
        }

        return res.status(200).json({
            exito: true,
            correoEnviado: true,
            correoEnmascarado,
            usuario: usuarioEncontrado.usuario,
            minutosCodigo: paquete.minutosCodigo,
            mensaje: `Enviamos un código de 6 dígitos y un enlace seguro a ${correoEnmascarado}. Revisa tu bandeja de entrada (o carpeta de Spam).`
        });

    } catch (error) {
        console.error("Error al procesar recuperación de cuenta:", error);

        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al procesar la solicitud de recuperación."
        });
    }
};

// Verificar validez de un enlace de recuperación de 1 clic (GET /api/auth/verificar-recuperacion?token=...)
const verificarRecuperacion = async (req, res) => {
    try {
        const tokenPlano = String(req.query?.token || "").trim();
        if (!tokenPlano || tokenPlano.length < 16) {
            return res.status(400).json({
                exito: false,
                valido: false,
                mensaje: "El enlace de recuperación es inválido."
            });
        }

        const hash = hashValorRecuperacion(tokenPlano);
        const usuarioEncontrado = await Usuario.findOne({
            tokenRecuperacion: { $in: [hash, tokenPlano] },
            expiracionTokenRecuperacion: { $gt: new Date() },
            activo: true
        }).select("nombre usuario rol correo");

        if (!usuarioEncontrado) {
            return res.status(400).json({
                exito: false,
                valido: false,
                mensaje: "Este enlace de recuperación es inválido o ya expiró. Solicita un nuevo código."
            });
        }

        return res.status(200).json({
            exito: true,
            valido: true,
            usuario: {
                nombre: usuarioEncontrado.nombre,
                usuario: usuarioEncontrado.usuario,
                rol: usuarioEncontrado.rol,
                correoEnmascarado: usuarioEncontrado.correo ? enmascararCorreo(usuarioEncontrado.correo) : null
            }
        });
    } catch (error) {
        console.error("Error al verificar enlace de recuperación:", error);
        return res.status(500).json({
            exito: false,
            valido: false,
            mensaje: "Error interno al validar el enlace de recuperación."
        });
    }
};

// Restablecer contraseña usando código numérico de 6 dígitos O enlace directo seguro
const restablecerPassword = async (req, res) => {
    try {
        const { token, codigo, identificador, correo, portal, nuevaPassword } = req.body || {};

        if (!nuevaPassword || String(nuevaPassword).length < 6) {
            return res.status(400).json({
                exito: false,
                mensaje: "La nueva contraseña debe tener al menos 6 caracteres."
            });
        }

        const ahora = new Date();
        let usuarioEncontrado = null;
        const codigoLimpio = String(codigo || "").replace(/\D/g, "");
        const tokenPlano = String(token || "").trim();

        // Caso A: Restablecimiento mediante enlace seguro de 1 clic
        if (tokenPlano && tokenPlano.length >= 16) {
            const hashToken = hashValorRecuperacion(tokenPlano);
            usuarioEncontrado = await Usuario.findOne({
                tokenRecuperacion: { $in: [hashToken, tokenPlano] },
                expiracionTokenRecuperacion: { $gt: ahora }
            }).select("+password +tokenRecuperacion +expiracionTokenRecuperacion +codigoRecuperacion +expiracionCodigoRecuperacion +intentosRecuperacion");

            if (!usuarioEncontrado) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "El enlace de recuperación es inválido o ya expiró. Solicita un nuevo código."
                });
            }
        }
        // Caso B: Restablecimiento mediante código de verificación de 6 dígitos
        else if (codigoLimpio.length === 6) {
            const hashCodigo = hashValorRecuperacion(codigoLimpio);
            const idTexto = String(identificador || correo || "").trim();

            if (idTexto) {
                const candidato = await buscarUsuarioPersonalParaRecuperacion(Usuario, {
                    identificador: idTexto,
                    portal
                });

                if (candidato && candidato.codigoRecuperacion) {
                    const intentosActuales = Number(candidato.intentosRecuperacion || 0);
                    if (intentosActuales >= MAX_INTENTOS_CODIGO) {
                        candidato.codigoRecuperacion = undefined;
                        candidato.expiracionCodigoRecuperacion = undefined;
                        candidato.intentosRecuperacion = 0;
                        await candidato.save();
                        return res.status(429).json({
                            exito: false,
                            mensaje: "Se superó el número máximo de intentos. Solicita un nuevo código de recuperación."
                        });
                    }

                    const noExpirado = candidato.expiracionCodigoRecuperacion && candidato.expiracionCodigoRecuperacion > ahora;
                    if (noExpirado && candidato.codigoRecuperacion === hashCodigo) {
                        usuarioEncontrado = await Usuario.findById(candidato._id)
                            .select("+password +tokenRecuperacion +expiracionTokenRecuperacion +codigoRecuperacion +expiracionCodigoRecuperacion +intentosRecuperacion");
                    } else {
                        candidato.intentosRecuperacion = intentosActuales + 1;
                        const restantes = Math.max(0, MAX_INTENTOS_CODIGO - candidato.intentosRecuperacion);
                        if (restantes === 0) {
                            candidato.codigoRecuperacion = undefined;
                            candidato.expiracionCodigoRecuperacion = undefined;
                        }
                        await candidato.save();
                        return res.status(400).json({
                            exito: false,
                            mensaje: noExpirado
                                ? `Código incorrecto. Te quedan ${restantes} intento(s).`
                                : "El código de verificación ya expiró. Solicita uno nuevo."
                        });
                    }
                }
            }

            // Respaldo: buscar directamente por el hash del código vigente (si el usuario recargó la página y solo ingresó los 6 dígitos)
            if (!usuarioEncontrado) {
                usuarioEncontrado = await Usuario.findOne({
                    codigoRecuperacion: hashCodigo,
                    expiracionCodigoRecuperacion: { $gt: ahora }
                }).select("+password +tokenRecuperacion +expiracionTokenRecuperacion +codigoRecuperacion +expiracionCodigoRecuperacion +intentosRecuperacion");
            }

            if (!usuarioEncontrado) {
                return res.status(400).json({
                    exito: false,
                    mensaje: "El código de 6 dígitos es incorrecto o ya expiró. Solicita un nuevo código."
                });
            }
        } else {
            return res.status(400).json({
                exito: false,
                mensaje: "Ingresa el código numérico de 6 dígitos recibido en tu correo o abre el enlace directo."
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
        usuarioEncontrado.codigoRecuperacion = undefined;
        usuarioEncontrado.expiracionCodigoRecuperacion = undefined;
        usuarioEncontrado.intentosRecuperacion = 0;
        await usuarioEncontrado.save();

        return res.status(200).json({
            exito: true,
            usuario: usuarioEncontrado.usuario,
            mensaje: `Contraseña actualizada correctamente para ${usuarioEncontrado.usuario}. Ya puedes iniciar sesión.`
        });
    } catch (error) {
        console.error("Error al restablecer contraseña:", error);
        return res.status(500).json({
            exito: false,
            mensaje: "Error interno al restablecer la contraseña."
        });
    }
};

module.exports = { login, solicitarRecuperacion, verificarRecuperacion, restablecerPassword };