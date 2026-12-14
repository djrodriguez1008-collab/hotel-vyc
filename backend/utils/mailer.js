"use strict";

const nodemailer = require("nodemailer");

function estaConfiguradoCorreo() {
    return Boolean(
        process.env.SMTP_USER &&
        process.env.SMTP_USER.trim() &&
        process.env.SMTP_PASS &&
        process.env.SMTP_PASS.trim()
    );
}

function crearTransporter() {
    const user = process.env.SMTP_USER.trim();
    const pass = process.env.SMTP_PASS.trim();
    const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
    const port = Number(process.env.SMTP_PORT) || 465;
    const secure = process.env.SMTP_SECURE !== undefined
        ? String(process.env.SMTP_SECURE).toLowerCase() === "true"
        : port === 465;

    return nodemailer.createTransport({
        host,
        port,
        secure,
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
            mensaje: "El servidor aún no tiene configuradas las variables SMTP_USER y SMTP_PASS."
        };
    }

    try {
        const transporter = crearTransporter();
        const remitente = (process.env.SMTP_FROM || `Hotel VYC Pasto <${process.env.SMTP_USER.trim()}>`).trim();

        const info = await transporter.sendMail({
            from: remitente,
            to: String(para).trim(),
            subject: asunto,
            text: texto,
            html
        });

        return {
            enviado: true,
            messageId: info.messageId,
            mensaje: "Correo enviado correctamente."
        };
    } catch (error) {
        console.error("[MAILER] Error enviando correo:", error.message);
        return {
            enviado: false,
            motivo: "ERROR_SMTP",
            mensaje: `No fue posible enviar el correo: ${error.message}`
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

function generarHtmlRecuperacion({ nombre, usuario, rol, token, enlaceRecuperacion }) {
    return `
    <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #111111; color: #ffffff; padding: 22px 24px; border-bottom: 4px solid #e7b91b; text-align: center;">
        <h1 style="margin: 0; font-size: 22px; letter-spacing: 2px; color: #e7b91b;">HOTEL VYC</h1>
        <p style="margin: 4px 0 0; font-size: 13px; color: #d4d4d8;">Pasto, Nariño · Sistema de Recuperación de Clave</p>
      </div>
      <div style="padding: 24px; color: #1f2937; line-height: 1.6; font-size: 14px;">
        <p style="margin-top: 0;">Hola <strong>${escaparHtml(nombre || usuario)}</strong>,</p>
        <p>Se ha generado una solicitud para <strong>restablecer la contraseña</strong> de tu cuenta (<strong>${escaparHtml(usuario)}</strong> · ${escaparHtml(rol || "personal")}) en el sistema del <strong>Hotel VYC</strong>.</p>

        <div style="text-align: center; margin: 24px 0;">
          <a href="${escaparHtml(enlaceRecuperacion)}" style="display: inline-block; background: #e7b91b; color: #111111; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 6px; font-size: 15px;">
            Restablecer mi Contraseña
          </a>
        </div>

        <p style="margin-bottom: 6px;">Si el botón no abre automáticamente, copia este <strong>código de recuperación</strong> y pégalo en el portal:</p>
        <div style="background: #f8fafc; border: 1px dashed #94a3b8; border-radius: 6px; padding: 12px; font-family: monospace; font-size: 13px; word-break: break-all; text-align: center; color: #111111;">
          ${escaparHtml(token)}
        </div>

        <p style="font-size: 12px; color: #6b7280; margin-top: 18px;">
          • Este código es válido por <strong>1 hora</strong>.<br>
          • Si no solicitaste este cambio, puedes ignorar este correo de forma segura.
        </p>
      </div>
      <div style="background: #f9fafb; padding: 14px 20px; text-align: center; font-size: 12px; color: #6b7280; border-top: 1px solid #e5e7eb;">
        Hotel VYC · Cl. 10 #14-89, Frente al Parque de San Miguel, Pasto, Nariño<br>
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
