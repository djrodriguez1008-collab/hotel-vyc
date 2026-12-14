const mongoose = require("mongoose");

const itemVentaSchema = new mongoose.Schema(
    {
        producto: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Producto"
        },
        nombre: {
            type: String,
            required: true,
            trim: true
        },
        cantidad: {
            type: Number,
            required: true,
            min: 1
        },
        precioUnitario: {
            type: Number,
            required: true,
            min: 0
        },
        subtotal: {
            type: Number,
            required: true,
            min: 0
        }
    },
    { _id: false }
);

const detalleHabitacionSchema = new mongoose.Schema(
    {
        numero: {
            type: Number,
            required: true
        },
        huespedNombre: {
            type: String,
            required: true,
            trim: true
        },
        documentoCliente: {
            type: String,
            trim: true,
            default: ""
        },
        telefonoCliente: {
            type: String,
            trim: true,
            default: ""
        },
        correoCliente: {
            type: String,
            trim: true,
            default: ""
        },
        noches: {
            type: Number,
            default: 0,
            min: 0
        },
        precioNoche: {
            type: Number,
            required: true,
            min: 0
        }
    },
    { _id: false }
);

const ventaSchema = new mongoose.Schema(
    {
        turno: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Turno",
            required: [true, "La venta debe estar asociada a un turno abierto"]
        },
        recepcionista: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Usuario",
            required: [true, "El recepcionista que registra la venta es obligatorio"]
        },
        nombreRecepcionista: {
            type: String,
            required: true
        },
        tipo: {
            type: String,
            enum: ["producto", "habitacion", "mixto"],
            required: true
        },
        items: [itemVentaSchema],
        habitacion: detalleHabitacionSchema,
        reserva: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Reserva",
            default: null
        },
        codigoReserva: {
            type: String,
            trim: true,
            default: null
        },
        clienteNombre: {
            type: String,
            trim: true,
            default: "Consumidor Final"
        },
        clienteDocumento: {
            type: String,
            trim: true,
            default: ""
        },
        clienteTelefono: {
            type: String,
            trim: true,
            default: ""
        },
        clienteCorreo: {
            type: String,
            trim: true,
            default: ""
        },
        metodoPago: {
            type: String,
            enum: ["efectivo", "nequi", "tarjeta"],
            default: "efectivo",
            required: true
        },
        total: {
            type: Number,
            required: true,
            min: 0
        },
        observaciones: {
            type: String,
            trim: true,
            default: ""
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

ventaSchema.index({ turno: 1, createdAt: -1 });
ventaSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Venta", ventaSchema);

