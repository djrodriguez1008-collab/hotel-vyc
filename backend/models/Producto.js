const mongoose = require("mongoose");

const productoSchema = new mongoose.Schema(
    {
        nombre: {
            type: String,
            required: [true, "El nombre del producto es obligatorio"],
            trim: true
        },
        categoria: {
            type: String,
            required: [true, "La categoría es obligatoria"],
            enum: ["bebidas", "snacks", "preservativos", "otros"],
            default: "otros",
            lowercase: true,
            trim: true
        },
        precio: {
            type: Number,
            required: [true, "El precio de venta es obligatorio"],
            min: [0, "El precio no puede ser negativo"]
        },
        stock: {
            type: Number,
            required: [true, "El stock es obligatorio"],
            min: [0, "El stock no puede ser negativo"],
            default: 0
        },
        activo: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

module.exports = mongoose.model("Producto", productoSchema);

