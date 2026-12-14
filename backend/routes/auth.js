const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const { crearRateLimiter } = require("../middleware/rateLimit");

const limitarLogin = crearRateLimiter({
    ventanaMs: 15 * 60 * 1000,
    maxSolicitudes: 15,
    mensaje: "Demasiados intentos de inicio de sesión. Espera unos minutos e intenta nuevamente."
});

const limitarRecuperacion = crearRateLimiter({
    ventanaMs: 15 * 60 * 1000,
    maxSolicitudes: 5,
    mensaje: "Ya solicitaste varios códigos de recuperación. Espera unos minutos antes de solicitar otro."
});

const limitarRestablecimiento = crearRateLimiter({
    ventanaMs: 15 * 60 * 1000,
    maxSolicitudes: 10,
    mensaje: "Demasiados intentos de restablecimiento. Espera unos minutos e intenta nuevamente."
});

router.post("/login", limitarLogin, authController.login);
router.post("/recuperar-password", limitarRecuperacion, authController.solicitarRecuperacion);
router.get("/verificar-recuperacion", authController.verificarRecuperacion);
router.post("/restablecer-password", limitarRestablecimiento, authController.restablecerPassword);

module.exports = router;