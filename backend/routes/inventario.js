const express = require("express");
const mongoose = require("mongoose");
const Producto = require("../models/Producto");
const verificarToken = require("../middleware/verificarToken");

const router = express.Router();
const CATEGORIAS_VALIDAS = ["bebidas", "snacks", "preservativos", "otros"];

const soloPersonal = (req, res, next) => {
    if (!req.usuario || !["propietario", "administrador", "recepcionista"].includes(req.usuario.rol)) {
        return res.status(403).json({
            exito: false,
            mensaje: "Acceso no autorizado para gestionar inventario."
        });
    }
    next();
};

const soloGerencia = (req, res, next) => {
    if (!req.usuario || !["propietario", "administrador"].includes(req.usuario.rol)) {
        return res.status(403).json({
            exito: false,
            mensaje: "Acceso restringido: solo propietario o administrador pueden modificar el catálogo o existencias manualmente."
        });
    }
    next();
};

// 1. Consultar todos los productos activos del inventario
router.get("/", verificarToken, soloPersonal, async (req, res) => {
    try {
        const { categoria } = req.query;
        const filtro = { activo: true };

        if (categoria && categoria !== "todas") {
            filtro.categoria = String(categoria).toLowerCase().trim();
        }

        const productos = await Producto.find(filtro).sort({ categoria: 1, nombre: 1 }).lean();

        return res.status(200).json({
            exito: true,
            total: productos.length,
            productos
        });
    } catch (error) {
        console.error("Error al consultar inventario:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "No fue posible consultar el inventario."
        });
    }
});

// 2. Crear un nuevo producto en el inventario (solo propietario o administrador)
router.post("/", verificarToken, soloGerencia, async (req, res) => {
    try {
        const { nombre, categoria, precio, stock } = req.body || {};

        if (!nombre || !String(nombre).trim() || precio === undefined || stock === undefined) {
            return res.status(400).json({
                exito: false,
                mensaje: "El nombre, precio y stock inicial son obligatorios."
            });
        }

        const precioNum = Number(precio);
        const stockNum = Number(stock);
        const cat = categoria ? String(categoria).toLowerCase().trim() : "otros";

        if (!Number.isFinite(precioNum) || precioNum < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "El precio debe ser un valor numérico válido mayor o igual a 0."
            });
        }

        if (!Number.isInteger(stockNum) || stockNum < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "El stock inicial debe ser un número entero mayor o igual a 0."
            });
        }

        if (!CATEGORIAS_VALIDAS.includes(cat)) {
            return res.status(400).json({
                exito: false,
                mensaje: `Categoría inválida. Permitidas: ${CATEGORIAS_VALIDAS.join(", ")}.`
            });
        }

        const nuevoProducto = await Producto.create({
            nombre: String(nombre).trim(),
            categoria: cat,
            precio: precioNum,
            stock: stockNum,
            activo: true
        });

        return res.status(201).json({
            exito: true,
            mensaje: "Producto agregado al inventario correctamente.",
            producto: nuevoProducto
        });
    } catch (error) {
        console.error("Error al registrar producto:", error.message);
        return res.status(500).json({
            exito: false,
            mensaje: "Error al registrar el producto."
        });
    }
});

// 3. Modificar datos de un producto (solo propietario o administrador)
router.put("/:id", verificarToken, soloGerencia, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ exito: false, mensaje: "Identificador de producto inválido." });
        }

        const { nombre, categoria, precio, stock, activo } = req.body || {};

        const producto = await Producto.findById(req.params.id);
        if (!producto) {
            return res.status(404).json({ exito: false, mensaje: "Producto no encontrado." });
        }

        if (nombre !== undefined) {
            if (!String(nombre).trim()) {
                return res.status(400).json({ exito: false, mensaje: "El nombre del producto no puede quedar vacío." });
            }
            producto.nombre = String(nombre).trim();
        }

        if (categoria !== undefined) {
            const cat = String(categoria).toLowerCase().trim();
            if (!CATEGORIAS_VALIDAS.includes(cat)) {
                return res.status(400).json({
                    exito: false,
                    mensaje: `Categoría inválida. Permitidas: ${CATEGORIAS_VALIDAS.join(", ")}.`
                });
            }
            producto.categoria = cat;
        }

        if (precio !== undefined) {
            const precioNum = Number(precio);
            if (!Number.isFinite(precioNum) || precioNum < 0) {
                return res.status(400).json({ exito: false, mensaje: "El precio debe ser un número válido mayor o igual a 0." });
            }
            producto.precio = precioNum;
        }

        if (stock !== undefined) {
            const stockNum = Number(stock);
            if (!Number.isInteger(stockNum) || stockNum < 0) {
                return res.status(400).json({ exito: false, mensaje: "El stock debe ser un número entero mayor o igual a 0." });
            }
            producto.stock = stockNum;
        }

        if (typeof activo === "boolean") {
            producto.activo = activo;
        }

        await producto.save();

        return res.status(200).json({
            exito: true,
            mensaje: "Producto actualizado correctamente.",
            producto
        });
    } catch (error) {
        console.error("Error al actualizar producto:", error.message);
        return res.status(500).json({ exito: false, mensaje: "Error al actualizar el producto." });
    }
});

// 4. Ajustar existencias (reabastecimiento / ajuste manual - solo propietario o administrador)
router.patch("/:id/stock", verificarToken, soloGerencia, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ exito: false, mensaje: "Identificador de producto inválido." });
        }

        const { cantidad } = req.body || {};
        const delta = Number(cantidad);

        if (cantidad === undefined || !Number.isInteger(delta) || delta === 0) {
            return res.status(400).json({
                exito: false,
                mensaje: "Debes indicar una cantidad entera distinta de cero para ajustar el stock."
            });
        }

        const producto = await Producto.findById(req.params.id);
        if (!producto) {
            return res.status(404).json({ exito: false, mensaje: "Producto no encontrado." });
        }

        const nuevoStock = producto.stock + delta;
        if (nuevoStock < 0) {
            return res.status(400).json({
                exito: false,
                mensaje: `Stock insuficiente. El stock actual es ${producto.stock}.`
            });
        }

        producto.stock = nuevoStock;
        await producto.save();

        return res.status(200).json({
            exito: true,
            mensaje: "Stock ajustado correctamente.",
            producto
        });
    } catch (error) {
        console.error("Error al ajustar stock:", error.message);
        return res.status(500).json({ exito: false, mensaje: "Error al ajustar el stock." });
    }
});

module.exports = router;
