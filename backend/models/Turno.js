const mongoose = require("mongoose");

const turnoSchema = new mongoose.Schema(
    {
        recepcionista: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Usuario",
            required: [true, "El recepcionista es obligatorio"]
        },
        nombreRecepcionista: {
            type: String,
            required: true,
            trim: true
        },
        fechaApertura: {
            type: Date,
            default: Date.now
        },
        fechaCierre: {
            type: Date,
            default: null
        },
        baseEfectivo: {
            type: Number,
            required: [true, "La base inicial de efectivo en caja es obligatoria"],
            min: [0, "La base no puede ser negativa"],
            default: 0
        },
        totalEfectivoVentas: {
            type: Number,
            default: 0
        },
        totalNequiVentas: {
            type: Number,
            default: 0
        },
        totalVentasHabitaciones: {
            type: Number,
            default: 0
        },
        totalVentasProductos: {
            type: Number,
            default: 0
        },
        totalGeneral: {
            type: Number,
            default: 0
        },
        efectivoEsperadoEnCaja: {
            type: Number,
            default: 0
        },
        efectivoEntregado: {
            type: Number,
            default: null
        },
        diferenciaCaja: {
            type: Number,
            default: 0
        },
        observaciones: {
            type: String,
            trim: true,
            default: ""
        },
        estado: {
            type: String,
            enum: ["abierto", "cerrado"],
            default: "abierto"
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

turnoSchema.index({ recepcionista: 1, estado: 1 });
turnoSchema.index({ fechaApertura: -1 });
turnoSchema.index({ fechaCierre: -1 });

module.exports = mongoose.model("Turno", turnoSchema);

