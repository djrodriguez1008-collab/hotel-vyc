const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");

router.post("/login", authController.login);
router.post("/recuperar-password", authController.solicitarRecuperacion);
router.get("/verificar-recuperacion", authController.verificarRecuperacion);
router.post("/restablecer-password", authController.restablecerPassword);

module.exports = router;