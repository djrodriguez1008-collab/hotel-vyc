const path = require("path");
const zlib = require("zlib");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Encabezados de seguridad HTTP estándar
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "").toLowerCase();
    if (proto.includes("https")) {
        res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
});

// Compresión Gzip nativa para acelerar la carga de HTML, CSS, JS y JSON
app.use((req, res, next) => {
    const acceptEncoding = req.headers["accept-encoding"] || "";
    if (!acceptEncoding.includes("gzip")) return next();
    if (/\.(jpg|jpeg|png|gif|webp|ico|woff2?|mp4)$/i.test(req.path)) return next();

    const originalSend = res.send.bind(res);
    const originalJson = res.json.bind(res);

    res.json = (body) => {
        const jsonStr = JSON.stringify(body);
        if (Buffer.byteLength(jsonStr) < 1024) {
            return originalJson(body);
        }
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        return res.end(zlib.gzipSync(jsonStr));
    };

    res.send = (body) => {
        if (typeof body === "string" && Buffer.byteLength(body) >= 1024 && !res.getHeader("Content-Encoding")) {
            res.setHeader("Content-Encoding", "gzip");
            res.setHeader("Vary", "Accept-Encoding");
            return res.end(zlib.gzipSync(body));
        }
        return originalSend(body);
    };

    next();
});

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

const origenesPermitidos = new Set([
    "https://hotelvycpasto.com",
    "https://www.hotelvycpasto.com",
    "https://hotel-vyc.onrender.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000"
]);
if (process.env.APP_URL && process.env.APP_URL.trim()) {
    origenesPermitidos.add(process.env.APP_URL.trim().replace(/\/+$/, ""));
}

app.use(cors({
    origin: (origin, callback) => {
        // Permitir solicitudes del mismo origen (sin cabecera Origin) o desde dominios autorizados
        if (!origin || origenesPermitidos.has(origin)) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Accept"]
}));
app.use(express.json({ limit: "1mb" }));

// ================================
// PÁGINA PRINCIPAL PÚBLICA (HOTEL VYC)
// ================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

app.get("/api/health", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const dbEstados = { 0: "desconectado", 1: "conectado", 2: "conectando", 3: "desconectando" };
    res.json({
        mensaje: "Backend Hotel VYC funcionando correctamente",
        estado: "online",
        baseDeDatos: dbEstados[mongoose.connection.readyState] || "desconocido",
        hora: new Date().toISOString()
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

// Servir archivos estáticos del frontend con caché para imágenes, CSS y JS (carga mucho más rápida)
app.use(express.static(path.join(__dirname, "../frontend"), {
    maxAge: "7d",
    etag: true,
    setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache");
        } else if (/\.(jpg|jpeg|png|webp|css|js)$/i.test(filePath)) {
            res.setHeader("Cache-Control", "public, max-age=604800");
        }
    }
}));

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
