
"use strict";

const mongoose = require("mongoose");

const pagoSchema = new mongoose.Schema(
  {
    idPago: {
      type: String,
      required: true,
      unique: true
    },
    reserva: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reserva",
      required: true
    },
    metodoPago: {
      type: String,
      enum: ["nequi", "pse", "hotel"],
      required: true
    },
    monto: {
      type: Number,
      required: true,
      min: 0
    },
    moneda: {
      type: String,
      default: "COP"
    },
    estado: {
      type: String,
      enum: [
        "pendiente",
        "procesando",
        "pagado",
        "fallido",
        "reembolsado"
      ],
      default: "pendiente"
    },
    proveedor: {
      type: String,
      default: null
    },
    referenciaProveedor: {
      type: String,
      default: null
    },
    fechaConfirmacion: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    collection: "pagos"
  }
);

module.exports = mongoose.model("Pago", pagoSchema);
