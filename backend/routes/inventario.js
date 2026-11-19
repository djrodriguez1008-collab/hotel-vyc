const express = require("express");
const Producto = require("../models/Producto");
const verificarToken = require("../middleware/verificarToken");

const router = express.Router();

// Middleware: solo personal autorizado (propietario, administrador, recepcionista)
const soloPersonal = (req, res, next) => {
    if (!["propietario", "administrador", "recepcionista"].includes(req.usuario.rol)) {
        return res.status(403).json({
            exito: false,
            mensaje: "Acceso no autorizado para gestionar inventario."
        });
    }
    next();
};

// 1. Consultar todos los productos del inventario
router.get("/", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { categoria } = req.query;
        const filtro = { activo: true };

        if (categoria && categoria !== "todas") {
            filtro.categoria = categoria.toLowerCase().trim();
        }

        const productos = await Producto.find(filtro).sort({ categoria: 1, nombre: 1 }).lean();

        res.status(200).json({
            exito: true,
            total: productos.length,
            productos
        });
    } catch (error) {
        console.error("Error al consultar inventario:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "No fue posible consultar el inventario."
        });
    }
});

// 2. Crear un nuevo producto en el inventario
router.post("/", verificarToken, soloPersonal, async (req, res) => {
    try {
        if (req.usuario.rol === "recepcionista") {
            return res.status(403).json({
                exito: false,
                mensaje: "Acceso no autorizado: Solo la administración o gerencia pueden ingresar nuevos productos al catálogo."
            });
        }

        const { nombre, categoria, precio, stock } = req.body;

        if (!nombre || precio === undefined || stock === undefined) {
            return res.status(400).json({
                exito: false,
                mensaje: "El nombre, precio y stock inicial son obligatorios."
            });
        }

        const nuevoProducto = await Producto.create({
            nombre: nombre.trim(),
            categoria: categoria ? categoria.toLowerCase().trim() : "otros",
            precio: Number(precio),
            stock: Number(stock),
            activo: true
        });

        res.status(201).json({
            exito: true,
            mensaje: "Producto agregado al inventario correctamente.",
            producto: nuevoProducto
        });
    } catch (error) {
        console.error("Error al registrar producto:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error al registrar el producto."
        });
    }
});

// 3. Modificar datos de un producto
router.put("/:id", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { nombre, categoria, precio, stock, activo } = req.body;

        // RESTRICCIÓN DE SEGURIDAD: Solo propietario y administrador pueden modificar precios
        if (precio !== undefined && req.usuario.rol === "recepcionista") {
            return res.status(403).json({
                exito: false,
                mensaje: "Acceso denegado: El personal de recepción solo tiene acceso a vender productos, no a modificar los precios establecidos."
            });
        }

        const producto = await Producto.findById(req.params.id);

        if (!producto) {
            return res.status(404).json({
                exito: false,
                mensaje: "Producto no encontrado."
            });
        }

        if (nombre) producto.nombre = nombre.trim();
        if (categoria) producto.categoria = categoria.toLowerCase().trim();
        if (precio !== undefined) producto.precio = Number(precio);
        if (stock !== undefined) producto.stock = Number(stock);
        if (typeof activo === "boolean") producto.activo = activo;

        await producto.save();

        res.status(200).json({
            exito: true,
            mensaje: "Producto actualizado correctamente.",
            producto
        });
    } catch (error) {
        console.error("Error al actualizar producto:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error al actualizar el producto."
        });
    }
});

// 4. Ajustar existencias (reabastecimiento)
router.patch("/:id/stock", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { cantidad } = req.body;

        if (cantidad === undefined || isNaN(Number(cantidad))) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes indicar la cantidad a sumar o restar del stock."
            });
        }

        const producto = await Producto.findById(req.params.id);

        if (!producto) {
            return res.status(404).json({
                exito: false,
                mensaje: "Producto no encontrado."
            });
        }

        const nuevoStock = producto.stock + Number(cantidad);

        if (nuevoStock < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: `Stock insuficiente. El stock actual es ${producto.stock}.`
            });
        }

        producto.stock = nuevoStock;
        await producto.save();

        res.status(200).json({
            exito: true,
            mensaje: "Stock ajustado correctamente.",
            producto
        });
    } catch (error) {
        console.error("Error al ajustar stock:", error.message);
        res.status(500).json({
            exito: false,
            mensaje: "Error al ajustar el stock."
        });
    }
});

module.exports = router;

