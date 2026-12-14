const mongoose = require("mongoose");

const usuarioSchema = new mongoose.Schema(
    {
        nombre: {
            type: String,
            required: [true, "El nombre es obligatorio"],
            trim: true
        },

        usuario: {
            type: String,
            required: [true, "El nombre de usuario es obligatorio"],
            unique: true,
            trim: true,
            lowercase: true
        },

        correo: {
            type: String,
            trim: true,
            lowercase: true,
            default: null,
            validate: {
                validator: function (valor) {
                    if (!valor) return true;
                    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
                },
                message: "Debes ingresar un correo electrónico válido"
            }
        },

        telefono: {
            type: String,
            trim: true,
            default: null
        },

        password: {
            type: String,
            required: [true, "La contraseña es obligatoria"],
            select: false
        },

        rol: {
            type: String,
            enum: [
                "propietario",
                "administrador",
                "recepcionista",
                "cliente",
                "Cliente"
            ],
            required: true,
            default: "cliente"
        },

        activo: {
            type: Boolean,
            default: true
        },

        creadoPor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Usuario",
            default: null
        },

        ultimoAcceso: {
            type: Date,
            default: null
        },

        tokenRecuperacion: {
            type: String,
            select: false,
            default: undefined
        },

        expiracionTokenRecuperacion: {
            type: Date,
            select: false,
            default: undefined
        },

        codigoRecuperacion: {
            type: String,
            select: false,
            default: undefined
        },

        expiracionCodigoRecuperacion: {
            type: Date,
            select: false,
            default: undefined
        },

        intentosRecuperacion: {
            type: Number,
            select: false,
            default: 0
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

module.exports = mongoose.model("Usuario", usuarioSchema);