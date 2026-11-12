const mongoose = require("mongoose");
const readline = require("readline");
require("dotenv").config();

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

async function actualizarDatosPropietario() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error("Falta configurar MONGO_URI en el archivo .env");
        }

        await mongoose.connect(process.env.MONGO_URI);

        console.log("\n=== ACTUALIZAR DATOS DEL PROPIETARIO ===\n");

        const usuario = (
            await preguntar("Usuario del propietario: ")
        ).trim().toLowerCase();

        const propietario = await Usuario.findOne({
            usuario,
            rol: "propietario"
        });

        if (!propietario) {
            throw new Error(
                "No se encontró al propietario. Verifica el usuario y el rol."
            );
        }

        console.log("\nDatos actuales:");
        console.log("Nombre:", propietario.nombre);
        console.log("Usuario:", propietario.usuario);
        console.log("Correo:", propietario.correo || "No registrado");
        console.log("Teléfono:", propietario.telefono || "No registrado");

        console.log("\nDeja un campo vacío si no deseas modificarlo.\n");

        const nuevoNombre = (
            await preguntar("Nuevo nombre completo: ")
        ).trim();

        const nuevoCorreo = (
            await preguntar("Nuevo correo electrónico: ")
        ).trim().toLowerCase();

        const nuevoTelefono = (
            await preguntar("Nuevo teléfono: ")
        ).trim();

        if (nuevoNombre) {
            propietario.nombre = nuevoNombre;
        }

        if (nuevoCorreo) {
            const correoValido =
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevoCorreo);

            if (!correoValido) {
                throw new Error("El correo electrónico no es válido.");
            }

            const correoEnUso = await Usuario.findOne({
                correo: nuevoCorreo,
                _id: { $ne: propietario._id }
            });

            if (correoEnUso) {
                throw new Error(
                    "Ese correo ya está registrado en otra cuenta."
                );
            }

            propietario.correo = nuevoCorreo;
        }

        if (nuevoTelefono) {
            propietario.telefono = nuevoTelefono;
        }

        console.log("\nDatos que se van a guardar:");
        console.log("Nombre:", propietario.nombre);
        console.log("Usuario:", propietario.usuario);
        console.log("Correo:", propietario.correo || "No registrado");
        console.log("Teléfono:", propietario.telefono || "No registrado");

        const confirmar = (
            await preguntar("\n¿Deseas guardar estos cambios? (S/N): ")
        ).trim().toLowerCase();

        if (confirmar !== "s") {
            console.log("\nOperación cancelada.");
            return;
        }

        await propietario.save();

        console.log("\n¡Datos del propietario actualizados correctamente!");
        console.log("La contraseña y el rol no se modificaron.");

    } catch (error) {
        console.error(
            "\nNo fue posible actualizar los datos:",
            error.message
        );

        process.exitCode = 1;

    } finally {
        rl.close();
        await mongoose.disconnect().catch(() => {});
    }
}

actualizarDatosPropietario();