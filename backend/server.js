const path = require("path");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/hotel_vyc";

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log("MongoDB conectado correctamente");
  })
  .catch((error) => {
    console.error("Error al conectar con MongoDB:", error.message);
  });

// ================================
// CONFIGURACIÓN
// ================================

app.use(cors());
app.use(express.json());

// ================================
// PÁGINA PRINCIPAL PÚBLICA (HOTEL VYC)
// ================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

app.get("/api/health", (req, res) => {
    const dbEstados = { 0: "desconectado", 1: "conectado", 2: "conectando", 3: "desconectando" };
    res.json({
        mensaje: "Backend Hotel VYC funcionando correctamente",
        estado: "online",
        baseDeDatos: dbEstados[mongoose.connection.readyState] || "desconocido"
    });
});

// ================================
// RUTAS DEL SISTEMA
// ================================

const authRoutes = require("./routes/auth");
app.use("/api/auth", authRoutes);

const usuariosRoutes = require("./routes/usuarios");
app.use("/api/usuarios", usuariosRoutes);

const reservasRoutes = require("./routes/reservas");
app.use("/api/reservas", reservasRoutes);

const pagosRoutes = require("./routes/pagos");
app.use("/api/pagos", pagosRoutes);

const inventarioRoutes = require("./routes/inventario");
app.use("/api/inventario", inventarioRoutes);

const turnosRoutes = require("./routes/turnos");
app.use("/api/turnos", turnosRoutes);

const contactoRoutes = require("./routes/contacto");
app.use("/api/contacto", contactoRoutes);

const { listarHabitaciones } = require("./config/habitaciones");
app.get("/api/habitaciones", (req, res) => {
    const habitaciones = listarHabitaciones();
    res.json({ exito: true, total: habitaciones.length, habitaciones });
});

// ================================
// RUTAS PRIVADAS DEL SISTEMA INTERNO (Única fuente: frontend/sistema)
// ================================
const SISTEMA_DIR = path.join(__dirname, "../frontend/sistema");

app.get(["/sistema", "/login-admin.html", "/sistema/login-admin.html"], (req, res) => {
    res.sendFile(path.join(SISTEMA_DIR, "login-admin.html"));
});

app.get(["/recepcion", "/login-recepcion.html", "/sistema/login-recepcion.html"], (req, res) => {
    res.sendFile(path.join(SISTEMA_DIR, "login-recepcion.html"));
});

app.get(["/gerencia", "/administracion", "/login-gerencia.html", "/sistema/login-gerencia.html"], (req, res) => {
    res.sendFile(path.join(SISTEMA_DIR, "login-gerencia.html"));
});

app.get(["/panel-recepcion.html", "/sistema/panel-recepcion.html"], (req, res) => {
    res.sendFile(path.join(SISTEMA_DIR, "panel-recepcion.html"));
});

app.get(["/admin-reservas.html", "/sistema/admin-reservas.html"], (req, res) => {
    res.sendFile(path.join(SISTEMA_DIR, "admin-reservas.html"));
});

// Servir archivos estáticos del frontend para acceso directo en http://localhost:3000/index.html
app.use(express.static(path.join(__dirname, "../frontend")));

// ================================
// SERVIDOR
// ================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log("=================================");
    console.log(" HOTEL VYC - BACKEND");
    console.log("=================================");
    console.log(`Servidor ejecutándose en: http://localhost:${PORT}`);
    console.log("Backend listo para recibir solicitudes");
});
