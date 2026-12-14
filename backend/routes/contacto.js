"use strict";

const express = require("express");
const MensajeContacto = require("../models/MensajeContacto");
const verificarToken = require("../middleware/verificarToken");
const { crearRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();

const limitarContacto = crearRateLimiter({
    ventanaMs: 15 * 60 * 1000,
    maxSolicitudes: 10,
    mensaje: "Has enviado demasiados mensajes en poco tiempo. Espera unos minutos e intenta de nuevo."
});

// Enviar mensaje desde el formulario público de contacto
router.post("/", limitarContacto, async (req, res) => {
    try {
        const { nombre, email, telefono, motivo, mensaje } = req.body || {};

        if (!nombre || !String(nombre).trim()) {
            return res.status(400).json({ exito: false, mensaje: "El nombre es obligatorio." });
        }

        const correoLimpio = email ? String(email).trim().toLowerCase() : "";
        if (!correoLimpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
            return res.status(400).json({ exito: false, mensaje: "Ingresa un correo electrónico válido." });
        }

        if (!mensaje || String(mensaje).trim().length < 5) {
            return res.status(400).json({ exito: false, mensaje: "Escribe un mensaje de al menos 5 caracteres." });
        }

        const registro = await MensajeContacto.create({
            nombre: String(nombre).trim(),
            email: correoLimpio,
            telefono: telefono ? String(telefono).trim() : "",
            motivo: motivo ? String(motivo).trim() : "Consulta general",
            mensaje: String(mensaje).trim()
        });

        return res.status(201).json({
            exito: true,
            mensaje: `Gracias por contactarnos, ${registro.nombre}. Tu solicitud fue registrada correctamente.`,
            contacto: {
                id: registro._id,
                nombre: registro.nombre,
                email: registro.email,
                motivo: registro.motivo,
                createdAt: registro.createdAt
            }
        });
    } catch (error) {
        console.error("Error al guardar mensaje de contacto:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible registrar tu mensaje de contacto."
        });
    }
});

// Consultar mensajes recibidos (solo propietario o administrador)
router.get("/", verificarToken, async (req, res) => {
    try {
        if (!["propietario", "administrador"].includes(req.usuario.rol)) {
            return res.status(403).json({
                exito: false,
                mensaje: "Solo la gerencia puede consultar los mensajes de contacto."
            });
        }

        const mensajes = await MensajeContacto.find().sort({ createdAt: -1 }).limit(100).lean();
        return res.status(200).json({ exito: true, total: mensajes.length, mensajes });
    } catch (error) {
        console.error("Error al consultar mensajes de contacto:", error.message);
        return res.status(500).json({ exito: false, mensaje: "Error al consultar mensajes." });
    }
});

module.exports = router;
