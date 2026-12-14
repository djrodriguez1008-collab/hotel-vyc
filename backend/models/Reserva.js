
const mongoose = require("mongoose");

const reservaSchema = new mongoose.Schema(
  {
    codigoReserva: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },

    // Compatible con reservas antiguas de una habitación.
    habitacionNumero: {
      type: Number,
      min: 1
    },

    // Permite guardar varias habitaciones en una reserva.
    habitacionNumeros: {
      type: [Number],
      default: [],
      validate: {
        validator: function (numeros) {
          return numeros.every(
            n => Number.isInteger(n) && n > 0
          ) && new Set(numeros).size === numeros.length;
        },
        message: "Los números de habitación deben ser únicos y válidos."
      }
    },

    cliente: {
      nombre: {
        type: String,
        required: true,
        trim: true
      },
      documento: {
        type: String,
        trim: true,
        default: ""
      },
      correo: {
        type: String,
        required: true,
        trim: true,
        lowercase: true
      },
      telefono: {
        type: String,
        required: true,
        trim: true
      }
    },

    fechaEntrada: {
      type: Date,
      required: true
    },

    fechaSalida: {
      type: Date,
      required: true,
      validate: {
        validator: function (fecha) {
          return !this.fechaEntrada ||
            fecha > this.fechaEntrada;
        },
        message: "La salida debe ser posterior a la entrada."
      }
    },

// Cantidad total de huéspedes.
cantidadHuespedes: {
    type: Number,
    required: true,
    min: 1
},

// Cantidad de adultos.
cantidadAdultos: {
    type: Number,
    required: true,
    min: 1,
    default: 1
},

// Cantidad de niños.
cantidadNinos: {
    type: Number,
    required: true,
    min: 0,
    default: 0
},

// Precio por noche.
precioPorNoche: {
    type: Number,
    required: true,
    min: 0
},

// Número de noches.
numeroNoches: {
    type: Number,
    required: true,
    min: 1
},

// Precio total de la reserva.
precioTotal: {
    type: Number,
    required: true,
    min: 0
},
    metodoPago: {
      type: String,
      enum: ["nequi", "hotel"],
      required: true,
      default: "hotel"
    },

    observaciones: {
      type: String,
      trim: true,
      default: ""
    },

    estadoReserva: {
      type: String,
      enum: [
        "pendiente",
        "confirmada",
        "cancelada",
        "completada"
      ],
      default: "pendiente"
    },

    estadoPago: {
      type: String,
      enum: [
        "pendiente",
        "pagado",
        "fallido",
        "reembolsado"
      ],
      default: "pendiente"
    }
  },
  {
    timestamps: true,
    collection: "reservas"
  }
);

reservaSchema.index({ estadoReserva: 1, fechaEntrada: 1, fechaSalida: 1 });
reservaSchema.index({ createdAt: -1 });

module.exports = mongoose.model(
  "Reserva",
  reservaSchema
);
