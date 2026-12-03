const path = require("path");
const mongoose = require("mongoose");
const readline = require("readline");
const bcrypt = require("bcryptjs");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const Usuario = require("./models/Usuario");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function preguntar(texto) {
    return new Promise((resolve) => {
        rl.question(texto, resolve);
    });
}

async function crearPropietario() {
    try {
        const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/hotel_vyc";

        console.log("\nConectando a MongoDB...");
        await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

        console.log("\n=== HOTEL VYC - CREAR CUENTA DE PROPIETARIO ===\n");

        const nombre = (await preguntar("Nombre completo del propietario: ")).trim();
        const usuario = (await preguntar("Usuario de acceso: ")).trim().toLowerCase();
        const correo = (await preguntar("Correo electrónico (opcional): ")).trim().toLowerCase();
        const telefono = (await preguntar("Teléfono (opcional): ")).trim() || null;

        if (!nombre || !usuario) {
            throw new Error("El nombre y el usuario son obligatorios.");
        }

        let password = "";
        while (!password || password.length < 6) {
            password = (await preguntar("Contraseña (mínimo 6 caracteres): ")).trim();
            if (password.length < 6) {
                console.log("La contraseña debe tener al menos 6 caracteres.");
            }
        }

        const existente = await Usuario.findOne({ usuario });
        const passwordHash = await bcrypt.hash(password, 12);

        if (existente) {
            const confirmar = (await preguntar(`El usuario "${usuario}" ya existe. ¿Actualizar clave y rol a propietario? (S/N): `)).trim().toLowerCase();
            if (confirmar !== "s" && confirmar !== "si") {
                console.log("Operación cancelada.");
                return;
            }
            existente.nombre = nombre;
            existente.password = passwordHash;
            existente.rol = "propietario";
            existente.activo = true;
            if (correo) existente.correo = correo;
            if (telefono) existente.telefono = telefono;
            await existente.save();
            console.log(`\nPropietario "${usuario}" actualizado correctamente.`);
            return;
        }

        await Usuario.create({
            nombre,
            usuario,
            correo: correo || null,
            telefono,
            password: passwordHash,
            rol: "propietario",
            activo: true
        });

        console.log(`\nPropietario "${usuario}" creado correctamente. Ya puede ingresar en /gerencia.`);
    } catch (error) {
        console.error("\n[ERROR]", error.message);
        process.exitCode = 1;
    } finally {
        rl.close();
        await mongoose.disconnect().catch(() => {});
    }
}

crearPropietario();
