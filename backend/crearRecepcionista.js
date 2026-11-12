const path = require("path");
const mongoose = require("mongoose");
const readline = require("readline");
const bcrypt = require("bcryptjs");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const Usuario = require("./models/Usuario");
const Producto = require("./models/Producto");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function preguntar(texto) {
    return new Promise((resolve) => {
        rl.question(texto, resolve);
    });
}

// Productos iniciales recomendados para el hotel
const PRODUCTOS_INICIALES = [
    { nombre: "Agua con gas 600ml", categoria: "bebidas", precio: 3000, stock: 24 },
    { nombre: "Agua sin gas 600ml", categoria: "bebidas", precio: 2500, stock: 36 },
    { nombre: "Gaseosa Coca-Cola 400ml", categoria: "bebidas", precio: 4000, stock: 24 },
    { nombre: "Gaseosa Postobón Manzana 400ml", categoria: "bebidas", precio: 3500, stock: 20 },
    { nombre: "Cerveza Poker en lata", categoria: "bebidas", precio: 5000, stock: 30 },
    { nombre: "Cerveza Club Colombia en lata", categoria: "bebidas", precio: 6000, stock: 24 },
    { nombre: "Papas Margarita Pollo", categoria: "snacks", precio: 3500, stock: 20 },
    { nombre: "Papas Margarita Natural", categoria: "snacks", precio: 3500, stock: 20 },
    { nombre: "Papas De Todito Mixto", categoria: "snacks", precio: 4500, stock: 15 },
    { nombre: "Galletas Oreo (paquete)", categoria: "snacks", precio: 2500, stock: 20 },
    { nombre: "Chocolatina Jet Grande", categoria: "snacks", precio: 2000, stock: 30 },
    { nombre: "Preservativos Today Lubricado (caja x3)", categoria: "preservativos", precio: 12000, stock: 25 },
    { nombre: "Preservativos Durex Placer Prolongado (caja x3)", categoria: "preservativos", precio: 14000, stock: 20 },
    { nombre: "Kit de aseo personal (cepillo + crema + jabón)", categoria: "otros", precio: 5000, stock: 15 }
];

async function inicializarInventarioBase() {
    const totalProductos = await Producto.countDocuments();
    if (totalProductos === 0) {
        await Producto.insertMany(PRODUCTOS_INICIALES);
        console.log("✔ Catálogo de inventario base creado con éxito (Bebidas, Snacks, Preservativos).");
    } else {
        console.log(`✔ El inventario ya cuenta con ${totalProductos} productos registrados.`);
    }
}

async function crearRecepcionista() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error("Falta configurar MONGO_URI en el archivo .env");
        }

        console.log("\nConectando a la base de datos...");
        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 5000
        });

        console.log("\n========================================================");
        console.log("       HOTEL VYC - REGISTRAR RECEPCIONISTA");
        console.log("========================================================\n");

        // 1. Datos interactivos del recepcionista
        const nombreInput = await preguntar("Nombre completo del recepcionista (ej: Camila Narváez): ");
        const nombre = nombreInput.trim() || "Recepcionista Hotel VYC";

        const usuarioInput = await preguntar("Nombre de usuario para iniciar sesión (ej: recepcion1): ");
        const usuario = usuarioInput.trim().toLowerCase() || "recepcion1";

        const correoInput = await preguntar("Correo electrónico (para recuperar contraseña): ");
        const correo = correoInput.trim().toLowerCase();

        if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
            throw new Error("El formato del correo electrónico ingresado no es válido.");
        }

        const telefonoInput = await preguntar("Teléfono de contacto (opcional): ");
        const telefono = telefonoInput.trim() || null;

        let password = "";
        while (!password || password.length < 6) {
            password = (await preguntar("Contraseña (mínimo 6 caracteres): ")).trim();
            if (password.length < 6) {
                console.log("La contraseña debe tener al menos 6 caracteres.");
            }
        }

        // 2. Comprobar si ya existe el usuario
        const usuarioExistente = await Usuario.findOne({ usuario });

        if (usuarioExistente) {
            console.log(`\nEl usuario "${usuario}" ya existe en el sistema con rol: "${usuarioExistente.rol}".`);
            const respuesta = (await preguntar("¿Deseas actualizar su contraseña y dejarlo como recepcionista activo? (S/N): ")).trim().toLowerCase();

            if (respuesta !== "s" && respuesta !== "si") {
                console.log("\nOperación cancelada sin modificaciones.");
                return;
            }

            const salt = await bcrypt.genSalt(10);
            usuarioExistente.password = await bcrypt.hash(password, salt);
            usuarioExistente.nombre = nombre;
            if (correo) usuarioExistente.correo = correo;
            if (telefono) usuarioExistente.telefono = telefono;
            usuarioExistente.rol = "recepcionista";
            usuarioExistente.activo = true;

            await usuarioExistente.save();

            console.log("\n========================================================");
            console.log("       ¡RECEPCIONISTA ACTUALIZADO CON ÉXITO!");
            console.log("========================================================");
            console.log(`Nombre:  ${usuarioExistente.nombre}`);
            console.log(`Usuario: ${usuarioExistente.usuario}`);
            console.log(`Correo:  ${usuarioExistente.correo || "No asignado"}`);
            console.log(`Rol:     recepcionista`);
            console.log("========================================================");

            await inicializarInventarioBase();
            return;
        }

        // 3. Crear nuevo recepcionista
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        const nuevoRecepcionista = new Usuario({
            nombre,
            usuario,
            correo: correo || null,
            telefono,
            password: passwordHash,
            rol: "recepcionista",
            activo: true
        });

        await nuevoRecepcionista.save();

        console.log("\n========================================================");
        console.log("       ¡RECEPCIONISTA REGISTRADO CON ÉXITO!");
        console.log("========================================================");
        console.log(`Nombre:   ${nuevoRecepcionista.nombre}`);
        console.log(`Usuario:  ${nuevoRecepcionista.usuario}`);
        console.log(`Correo:   ${nuevoRecepcionista.correo || "No asignado (se recomienda asignar uno para recuperación)"}`);
        console.log(`Teléfono: ${nuevoRecepcionista.telefono || "No asignado"}`);
        console.log(`Rol:      recepcionista`);
        console.log("========================================================");
        console.log("Este recepcionista ya puede ingresar en login-admin.html.");
        console.log("Si olvida su clave, podrá recuperarla por correo electrónico.\n");

        // 4. Asegurar catálogo de inventario base para el hotel
        await inicializarInventarioBase();

    } catch (error) {
        console.error("\n[ERROR]", error.message);
        if (error.name === "MongooseServerSelectionError" || error.message.includes("ECONNREFUSED")) {
            console.log("\nConsejo: Asegúrate de que el servicio de MongoDB esté iniciado en tu equipo o verifica MONGO_URI en .env.");
        }
        process.exitCode = 1;
    } finally {
        rl.close();
        await mongoose.disconnect().catch(() => {});
    }
}

crearRecepcionista();

