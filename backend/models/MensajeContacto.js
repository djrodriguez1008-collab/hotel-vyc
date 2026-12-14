"use strict";

const mongoose = require("mongoose");

const mensajeContactoSchema = new mongoose.Schema(
    {
        nombre: {
            type: String,
            required: [true, "El nombre es obligatorio"],
            trim: true
        },
        email: {
            type: String,
            required: [true, "El correo electrónico es obligatorio"],
            trim: true,
            lowercase: true
        },
        telefono: {
            type: String,
            trim: true,
            default: ""
        },
        motivo: {
            type: String,
            trim: true,
            default: "Consulta general"
        },
        mensaje: {
            type: String,
            required: [true, "El mensaje es obligatorio"],
            trim: true
        },
        estado: {
            type: String,
            enum: ["nuevo", "leido", "respondido"],
            default: "nuevo"
        }
    },
    {
        timestamps: true,
        collection: "mensajes_contacto"
    }
);

mensajeContactoSchema.index({ estado: 1, createdAt: -1 });

module.exports = mongoose.model("MensajeContacto", mensajeContactoSchema);
