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

// ================================
// RUTAS PRIVADAS DEL SISTEMA INTERNO (Carpeta frontend/sistema)
// ================================
app.get("/sistema", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/sistema/login-admin.html"));
});

// Portal exclusivo para recepción (apertura de turno y caja)
app.get("/recepcion", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/sistema/login-recepcion.html"));
});

// Portal exclusivo para gerencia (propietario y administración)
app.get("/gerencia", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/sistema/login-gerencia.html"));
});
app.get("/administracion", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/sistema/login-gerencia.html"));
});

// Acceso directo a los paneles dentro de /sistema
app.get("/sistema/panel-recepcion.html", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/sistema/panel-recepcion.html"));
});
app.get("/sistema/admin-reservas.html", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/sistema/admin-reservas.html"));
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
