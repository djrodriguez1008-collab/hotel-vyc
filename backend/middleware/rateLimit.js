"use strict";

/**
 * Limitador de peticiones en memoria (sin dependencias externas).
 * Protege rutas sensibles contra fuerza bruta y abuso de correo/reservas.
 */
function crearRateLimiter({
    ventanaMs = 15 * 60 * 1000,
    maxSolicitudes = 20,
    mensaje = "Has realizado demasiadas solicitudes. Por favor espera unos minutos e intenta de nuevo."
} = {}) {
    const registros = new Map();

    // Limpieza periódica para evitar acumulación de IPs expiradas en memoria
    const intervalo = setInterval(() => {
        const ahora = Date.now();
        for (const [clave, entry] of registros.entries()) {
            if (ahora >= entry.resetAt) {
                registros.delete(clave);
            }
        }
    }, Math.min(ventanaMs, 10 * 60 * 1000));
    if (typeof intervalo.unref === "function") {
        intervalo.unref();
    }

    return function rateLimitMiddleware(req, res, next) {
        const ip = String(req.ip || req.socket?.remoteAddress || "desconocida");
        const ahora = Date.now();
        let entry = registros.get(ip);

        if (!entry || ahora >= entry.resetAt) {
            entry = { count: 1, resetAt: ahora + ventanaMs };
            registros.set(ip, entry);
            return next();
        }

        entry.count += 1;

        if (entry.count > maxSolicitudes) {
            const segundosRestantes = Math.max(1, Math.ceil((entry.resetAt - ahora) / 1000));
            res.setHeader("Retry-After", String(segundosRestantes));
            return res.status(429).json({
                exito: false,
                mensaje
            });
        }

        return next();
    };
}

module.exports = { crearRateLimiter };
