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

async function actualizarCorreoPropietario() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error(
                "Falta configurar MONGO_URI en el archivo .env"
            );
        }

        await mongoose.connect(process.env.MONGO_URI);

        console.log("\n=== ACTUALIZAR CORREO DEL PROPIETARIO ===\n");

        const usuario = (
            await preguntar("Nombre de usuario del propietario: ")
        ).trim().toLowerCase();

        const correo = (
            await preguntar("Nuevo correo electrónico: ")
        ).trim().toLowerCase();

        if (!usuario) {
            throw new Error("Debes ingresar el nombre de usuario.");
        }

        const correoValido =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);

        if (!correoValido) {
            throw new Error(
                "El correo electrónico no tiene un formato válido."
            );
        }

        const propietario = await Usuario.findOne({
            usuario,
            rol: "propietario"
        });

        if (!propietario) {
            throw new Error(
                "No se encontró un propietario con ese nombre de usuario."
            );
        }

        const correoEnUso = await Usuario.findOne({
            correo,
            _id: { $ne: propietario._id }
        });

        if (correoEnUso) {
            throw new Error(
                "Ese correo ya está asociado a otra cuenta."
            );
        }

        console.log("\nSe encontró la cuenta del propietario.");
        console.log("Nombre:", propietario.nombre);
        console.log("Usuario:", propietario.usuario);
        console.log(
            "Correo actual:",
            propietario.correo || "Sin correo registrado"
        );

        const confirmacion = (
            await preguntar(
                "\n¿Confirmas que deseas guardar el nuevo correo? (S/N): "
            )
        ).trim().toLowerCase();

        if (confirmacion !== "s") {
            console.log(
                "\nOperación cancelada. No se realizaron cambios."
            );
            return;
        }

        propietario.correo = correo;
        await propietario.save();

        console.log("\nCorreo actualizado correctamente.");
        console.log("Correo registrado:", propietario.correo);
        console.log(
            "La contraseña, el usuario y las reservas no se modificaron."
        );

    } catch (error) {
        console.error(
            "\nNo fue posible actualizar el correo:",
            error.message
        );

        process.exitCode = 1;

    } finally {
        rl.close();
        await mongoose.disconnect().catch(() => {});
    }
}

actualizarCorreoPropietario();