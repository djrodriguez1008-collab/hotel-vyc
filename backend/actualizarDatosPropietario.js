const mongoose = require("mongoose");
const readline = require("readline");
const bcrypt = require("bcryptjs");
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
            throw new Error(
                "Falta configurar MONGO_URI en el archivo .env"
            );
        }

        await mongoose.connect(process.env.MONGO_URI);

        console.log("\n=== ACTUALIZAR DATOS DEL PROPIETARIO ===\n");

        const usuarioActual = (
            await preguntar("Usuario actual del propietario: ")
        ).trim().toLowerCase();

        const propietario = await Usuario.findOne({
            usuario: usuarioActual,
            rol: "propietario"
        });

        if (!propietario) {
            throw new Error(
                "No se encontró al propietario con ese usuario."
            );
        }

        console.log("\nDatos actuales:");
        console.log("Nombre:", propietario.nombre);
        console.log("Usuario:", propietario.usuario);
        console.log("Correo:", propietario.correo || "No registrado");
        console.log("Teléfono:", propietario.telefono || "No registrado");

        console.log(
            "\nDeja un campo vacío si deseas conservar su valor actual.\n"
        );

        const nuevoNombre = (
            await preguntar("Nuevo nombre completo: ")
        ).trim();

        const nuevoCorreo = (
            await preguntar("Nuevo correo electrónico: ")
        ).trim().toLowerCase();

        const nuevoTelefono = (
            await preguntar("Nuevo teléfono: ")
        ).trim();

        const nuevoUsuario = (
            await preguntar("Nuevo nombre de usuario: ")
        ).trim().toLowerCase();

        const nuevaPassword = await preguntar(
            "Nueva contraseña (mínimo 12 caracteres, o Enter para conservarla): "
        );

        if (nuevoCorreo) {
            const correoValido =
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevoCorreo);

            if (!correoValido) {
                throw new Error(
                    "El correo electrónico no tiene un formato válido."
                );
            }

            const correoEnUso = await Usuario.findOne({
                correo: nuevoCorreo,
                _id: { $ne: propietario._id }
            });

            if (correoEnUso) {
                throw new Error(
                    "Ese correo ya está asociado a otra cuenta."
                );
            }
        }

        if (nuevoUsuario && nuevoUsuario !== propietario.usuario) {
            const usuarioEnUso = await Usuario.findOne({
                usuario: nuevoUsuario,
                _id: { $ne: propietario._id }
            });

            if (usuarioEnUso) {
                throw new Error(
                    "Ese nombre de usuario ya está ocupado."
                );
            }
        }

        if (nuevaPassword && nuevaPassword.length < 12) {
            throw new Error(
                "La nueva contraseña debe tener al menos 12 caracteres."
            );
        }

        if (nuevoNombre) {
            propietario.nombre = nuevoNombre;
        }

        if (nuevoCorreo) {
            propietario.correo = nuevoCorreo;
        }

        if (nuevoTelefono) {
            propietario.telefono = nuevoTelefono;
        }

        if (nuevoUsuario) {
            propietario.usuario = nuevoUsuario;
        }

        if (nuevaPassword) {
            propietario.password = await bcrypt.hash(
                nuevaPassword,
                12
            );
        }

        console.log("\nResumen de los cambios:");
        console.log("Nombre:", propietario.nombre);
        console.log("Usuario:", propietario.usuario);
        console.log("Correo:", propietario.correo || "No registrado");
        console.log("Teléfono:", propietario.telefono || "No registrado");
        console.log(
            "Contraseña:",
            nuevaPassword ? "Se cambiará" : "Se conservará"
        );

        const confirmacion = (
            await preguntar("\n¿Confirmas los cambios? (S/N): ")
        ).trim().toLowerCase();

        if (confirmacion !== "s") {
            console.log("\nOperación cancelada. No se guardaron cambios.");
            return;
        }

        await propietario.save();

        console.log("\n¡Datos del propietario actualizados correctamente!");
        console.log("El rol se conservó como propietario.");

        if (nuevoUsuario || nuevaPassword) {
            console.log(
                "Si cambiaste las credenciales, utiliza las nuevas para iniciar sesión."
            );
        }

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