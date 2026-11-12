const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");

router.post("/login", authController.login);
router.post("/recuperar-password", authController.solicitarRecuperacion);

module.exports = router;