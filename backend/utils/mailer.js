"use strict";

const nodemailer = require("nodemailer");

function estaConfiguradoBrevo() {
    return Boolean(process.env.BREVO_API_KEY && process.env.BREVO_API_KEY.trim());
}

function estaConfiguradoResend() {
    return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim());
}

function estaConfiguradoSMTP() {
    return Boolean(
        process.env.SMTP_USER &&
        process.env.SMTP_USER.trim() &&
        process.env.SMTP_PASS &&
        process.env.SMTP_PASS.trim()
    );
}

function estaConfiguradoCorreo() {
    return estaConfiguradoBrevo() || estaConfiguradoResend() || estaConfiguradoSMTP();
}

function obtenerRemitente() {
    const email = (
        process.env.EMAIL_FROM_ADDRESS ||
        process.env.SMTP_USER ||
        "hotelvycpasto@gmail.com"
    ).trim();
    const nombre = (process.env.EMAIL_FROM_NAME || "Hotel VYC Pasto").trim();
    return { email, nombre, completo: (process.env.SMTP_FROM || `${nombre} <${email}>`).trim() };
}

async function enviarViaBrevo({ para, asunto, texto, html }) {
    const remitente = obtenerRemitente();
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
            "accept": "application/json",
            "content-type": "application/json",
            "api-key": process.env.BREVO_API_KEY.trim()
        },
        body: JSON.stringify({
            sender: { name: remitente.nombre, email: remitente.email },
            to: [{ email: String(para).trim() }],
            subject: asunto,
            htmlContent: html,
            textContent: texto
        }),
        signal: AbortSignal.timeout(12000)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.message || `Brevo HTTP ${res.status}`);
    }

    return {
        enviado: true,
        proveedor: "brevo",
        messageId: data.messageId || null,
        mensaje: "Correo enviado correctamente."
    };
}

async function enviarViaResend({ para, asunto, texto, html }) {
    const remitente = obtenerRemitente();
    const from = (process.env.RESEND_FROM || remitente.completo).trim();
    const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${process.env.RESEND_API_KEY.trim()}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            from,
            to: [String(para).trim()],
            subject: asunto,
            html,
            text: texto
        }),
        signal: AbortSignal.timeout(12000)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.message || `Resend HTTP ${res.status}`);
    }

    return {
        enviado: true,
        proveedor: "resend",
        messageId: data.id || null,
        mensaje: "Correo enviado correctamente."
    };
}

function crearTransporter() {
    const user = process.env.SMTP_USER.trim();
    const pass = process.env.SMTP_PASS.replace(/\s+/g, "").trim();
    const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
    const port = Number(process.env.SMTP_PORT) || 465;
    const secure = process.env.SMTP_SECURE !== undefined
        ? String(process.env.SMTP_SECURE).toLowerCase() === "true"
        : port === 465;

    return nodemailer.createTransport({
        host,
        port,
        secure,
        family: 4,
        connectionTimeout: 6000,
        greetingTimeout: 6000,
        socketTimeout: 8000,
        auth: { user, pass }
    });
}

async function enviarCorreo({ para, asunto, texto, html }) {
    if (!para || !String(para).includes("@")) {
        return {
            enviado: false,
            motivo: "CORREO_DESTINO_INVALIDO",
            mensaje: "El correo de destino no es válido."
        };
    }

    if (!estaConfiguradoCorreo()) {
        return {
            enviado: false,
            motivo: "SMTP_NO_CONFIGURADO",
            mensaje: "El servidor aún no tiene configurado el servicio de correo (BREVO_API_KEY / RESEND_API_KEY / SMTP)."
        };
    }

    // 1. Prioridad HTTPS (puerto 443): Brevo API — nunca bloqueado en Render Free
    if (estaConfiguradoBrevo()) {
        try {
            return await enviarViaBrevo({ para, asunto, texto, html });
        } catch (error) {
            console.error("[MAILER-BREVO] Error:", error.message);
            return {
                enviado: false,
                motivo: "ERROR_BREVO",
                mensaje: `No fue posible enviar el correo vía Brevo: ${error.message}`
            };
        }
    }

    // 2. Prioridad HTTPS (puerto 443): Resend API — nunca bloqueado en Render Free
    if (estaConfiguradoResend()) {
        try {
            return await enviarViaResend({ para, asunto, texto, html });
        } catch (error) {
            console.error("[MAILER-RESEND] Error:", error.message);
            return {
                enviado: false,
                motivo: "ERROR_RESEND",
                mensaje: `No fue posible enviar el correo vía Resend: ${error.message}`
            };
        }
    }

    // 3. Respaldo SMTP directo (funciona en local y en planes pagos de Render; Render Free bloquea puertos 465/587)
    try {
        const transporter = crearTransporter();
        const remitente = obtenerRemitente();

        const info = await transporter.sendMail({
            from: remitente.completo,
            to: String(para).trim(),
            subject: asunto,
            text: texto,
            html
        });

        return {
            enviado: true,
            proveedor: "smtp",
            messageId: info.messageId,
            mensaje: "Correo enviado correctamente."
        };
    } catch (error) {
        console.error("[MAILER-SMTP] Error enviando correo:", error.message);
        const esBloqueoPuerto = /timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(error.message);
        return {
            enviado: false,
            motivo: esBloqueoPuerto ? "SMTP_NO_CONFIGURADO" : "ERROR_SMTP",
            mensaje: esBloqueoPuerto
                ? "Render Free bloquea los puertos SMTP (465/587). Configura BREVO_API_KEY (gratis sobre HTTPS) en Render para envío automático."
                : `No fue posible enviar el correo: ${error.message}`
        };
    }
}

function escaparHtml(valor) {
    return String(valor ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatearCop(monto) {
    return "$" + Number(monto || 0).toLocaleString("es-CO");
}

function obtenerUrlBase(req) {
    if (process.env.APP_URL && process.env.APP_URL.trim()) {
        return process.env.APP_URL.trim().replace(/\/+$/, "");
    }
    if (req) {
        const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
        const host = req.headers["x-forwarded-host"] || req.get("host");
        if (host) return `${proto}://${host}`;
    }
    return "https://hotelvycpasto.com";
}

function generarHtmlRecuperacion({
    nombre,
    usuario,
    rol,
    codigo,
    codigoVisual,
    enlaceRecuperacion,
    minutosCodigo = 15,
    minutosEnlace = 60,
    solicitadoPorAdmin = false
}) {
    const rolLegible = rol === "propietario"
        ? "Propietario"
        : (rol === "administrador" ? "Administrador" : "Recepcionista");
    const codigoMostrar = codigoVisual || codigo || "------";
    const intro = solicitadoPorAdmin
        ? `La administración del <strong>Hotel VYC</strong> generó una solicitud segura para que puedas restablecer la contraseña de tu cuenta.`
        : `Recibimos una solicitud para <strong>restablecer la contraseña</strong> de tu cuenta en el sistema del <strong>Hotel VYC</strong>.`;

    return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,0.06);">
      <div style="background: #111111; color: #ffffff; padding: 24px; border-bottom: 4px solid #e7b91b; text-align: center;">
        <h1 style="margin: 0; font-size: 22px; letter-spacing: 3px; color: #e7b91b; font-weight: 800;">HOTEL VYC</h1>
        <p style="margin: 6px 0 0; font-size: 12.5px; color: #d4d4d8;">Pasto, Nariño · Seguridad y Acceso al Sistema</p>
      </div>

      <div style="padding: 26px 26px 22px; color: #1f2937; line-height: 1.6; font-size: 14px;">
        <p style="margin-top: 0; font-size: 15px;">Hola <strong>${escaparHtml(nombre || usuario)}</strong>,</p>
        <p style="margin-bottom: 16px;">${intro}</p>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 11px 14px; margin-bottom: 20px; font-size: 13px;">
          <div><strong>Usuario de acceso:</strong> ${escaparHtml(usuario)}</div>
          <div><strong>Perfil:</strong> ${escaparHtml(rolLegible)}</div>
        </div>

        <p style="margin: 0 0 8px; font-weight: 700; color: #111111; text-align: center;">Tu código de verificación (válido por ${escaparHtml(minutosCodigo)} minutos):</p>
        <div style="background: #fffbeb; border: 2px solid #e7b91b; border-radius: 10px; padding: 16px 12px; text-align: center; margin-bottom: 22px;">
          <span style="font-family: 'Courier New', monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #111111;">
            ${escaparHtml(codigoMostrar)}
          </span>
        </div>

        <p style="margin: 0 0 12px; text-align: center; color: #4b5563; font-size: 13.5px;">
          También puedes cambiar tu contraseña con un solo clic usando este botón seguro:
        </p>

        <div style="text-align: center; margin: 18px 0 22px;">
          <a href="${escaparHtml(enlaceRecuperacion)}" style="display: inline-block; background: #111111; color: #e7b91b; border: 2px solid #e7b91b; text-decoration: none; font-weight: 700; padding: 13px 28px; border-radius: 8px; font-size: 15px;">
            Restablecer mi Contraseña
          </a>
        </div>

        <div style="background: #f9fafb; border-left: 3px solid #d1d5db; padding: 10px 12px; font-size: 12px; color: #6b7280; border-radius: 4px;">
          • El código numérico expira en <strong>${escaparHtml(minutosCodigo)} minutos</strong> y el enlace directo en <strong>${escaparHtml(minutosEnlace)} minutos</strong>.<br>
          • Por tu seguridad, nunca compartas este código con terceros.<br>
          • Si no solicitaste este cambio, puedes ignorar este mensaje; tu contraseña actual seguirá intacta.
        </div>
      </div>

      <div style="background: #111111; padding: 14px 20px; text-align: center; font-size: 11.5px; color: #a1a1aa;">
        <strong style="color: #e7b91b;">Hotel VYC Pasto</strong> · Cl. 10 #14-89, Frente al Parque de San Miguel<br>
        Tel: 322 614 1304 - 314 658 4839 · hotelvycpasto@gmail.com
      </div>
    </div>`;
}

function generarHtmlFactura({ numeroFactura, fecha, metodoPago, atendidoPor, estadoReserva, estadoPago, cliente, filas, total }) {
    const filasHtml = (filas || []).map(f => `
      <tr>
        <td style="padding: 8px 6px; border-bottom: 1px solid #e5e7eb;">${escaparHtml(f.cantidad)}</td>
        <td style="padding: 8px 6px; border-bottom: 1px solid #e5e7eb;">${escaparHtml(f.descripcion)}</td>
        <td style="padding: 8px 6px; border-bottom: 1px solid #e5e7eb; text-align: right;">${formatearCop(f.unitario)}</td>
        <td style="padding: 8px 6px; border-bottom: 1px solid #e5e7eb; text-align: right;"><strong>${formatearCop(f.subtotal)}</strong></td>
      </tr>
    `).join("");

    return `
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #111111; color: #ffffff; padding: 22px 24px; border-bottom: 4px solid #e7b91b; text-align: center;">
        <h1 style="margin: 0; font-size: 24px; letter-spacing: 2px; color: #e7b91b;">HOTEL VYC</h1>
        <p style="margin: 4px 0 0; font-size: 13px; color: #f3f4f6;"><strong>NIT: 12960993-0</strong> · No Responsable de IVA</p>
        <p style="margin: 3px 0 0; font-size: 12px; color: #d4d4d8;">Cl. 10 #14-89, Frente al Parque de San Miguel · Pasto, Nariño</p>
        <p style="margin: 2px 0 0; font-size: 12px; color: #d4d4d8;">Tel: 322 614 1304 - 314 658 4839 · hotelvycpasto@gmail.com</p>
      </div>

      <div style="padding: 22px 24px; color: #1f2937; font-size: 13.5px; line-height: 1.6;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px;">
          <div><strong>FACTURA / COMPROBANTE N°:</strong> ${escaparHtml(numeroFactura)}</div>
          <div><strong>FECHA / HORA:</strong> ${escaparHtml(fecha)}</div>
          ${atendidoPor ? `<div><strong>ATENDIDO POR:</strong> ${escaparHtml(atendidoPor)}</div>` : ""}
          ${estadoReserva ? `<div><strong>ESTADO RESERVA:</strong> ${escaparHtml(estadoReserva)}</div>` : ""}
          ${estadoPago ? `<div><strong>ESTADO PAGO:</strong> ${escaparHtml(estadoPago)}</div>` : ""}
          <div><strong>MÉTODO DE PAGO:</strong> ${escaparHtml(String(metodoPago || "EFECTIVO").toUpperCase())}</div>
        </div>

        <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px;">
          <div style="font-weight: bold; margin-bottom: 4px; color: #92400e;">DATOS DEL CLIENTE / HUÉSPED</div>
          <div><strong>Nombre / Razón Social:</strong> ${escaparHtml(cliente?.nombre || "Consumidor Final")}</div>
          <div><strong>NIT / Cédula:</strong> ${escaparHtml(cliente?.documento || "No registra")}</div>
          <div><strong>Teléfono:</strong> ${escaparHtml(cliente?.telefono || "No registra")}</div>
          <div><strong>Correo:</strong> ${escaparHtml(cliente?.correo || "No registra")}</div>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
          <thead>
            <tr style="background: #111111; color: #e7b91b;">
              <th style="padding: 8px 6px; text-align: left;">Cant.</th>
              <th style="padding: 8px 6px; text-align: left;">Descripción</th>
              <th style="padding: 8px 6px; text-align: right;">Unitario</th>
              <th style="padding: 8px 6px; text-align: right;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${filasHtml}
          </tbody>
        </table>

        <div style="border-top: 2px dashed #cbd5e1; padding-top: 12px; font-size: 14px;">
          <div style="display: flex; justify-content: space-between;">
            <span>Subtotal:</span>
            <span>${formatearCop(total)}</span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>IVA / Impuestos:</span>
            <span>$0</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 18px; font-weight: bold; color: #111111; margin-top: 6px;">
            <span>TOTAL:</span>
            <span style="color: #15803d;">${formatearCop(total)}</span>
          </div>
        </div>
      </div>

      <div style="background: #f9fafb; padding: 14px 20px; text-align: center; font-size: 11.5px; color: #6b7280; border-top: 1px solid #e5e7eb;">
        *** No Responsable de IVA (Art. 437 E.T.) ***<br>
        Documento Equivalente Electrónico / Comprobante de Pago — ¡Gracias por elegir Hotel VYC!
      </div>
    </div>`;
}

module.exports = {
    estaConfiguradoCorreo,
    enviarCorreo,
    obtenerUrlBase,
    generarHtmlRecuperacion,
    generarHtmlFactura
};
