"use strict";

    // 1. VALIDAR AUTENTICACIÓN / SESIÓN
    const token = sessionStorage.getItem("hotelVycToken");
    if (!token) {
      alert("Debes iniciar sesión para acceder al panel de administración.");
      window.location.href = "login-admin.html";
    }

    // Mostrar nombre del usuario logueado
    try {
      const usuarioGuardado = sessionStorage.getItem("hotelVycUsuario");
      if (usuarioGuardado) {
        const u = JSON.parse(usuarioGuardado);
        const el = document.getElementById("nombreUsuarioSesion");
        if (el) {
          el.innerHTML = `<i class="fa-solid fa-user-shield"></i> ${escapar(u.nombre || u.usuario)} (${escapar(u.rol || "admin")})`;
        }
      }
    } catch (e) {
      console.warn("No se pudo leer datos de usuario de sesión:", e);
    }

    // Botón Cerrar Sesión
    document.getElementById("btnCerrarSesion").addEventListener("click", () => {
      if (window.confirm("¿Seguro que deseas cerrar la sesión?")) {
        sessionStorage.removeItem("hotelVycToken");
        sessionStorage.removeItem("hotelVycUsuario");
        window.location.href = "login-admin.html";
      }
    });

    const API_ORIGEN = window.location.protocol.startsWith("http")
      ? window.location.origin
      : "http://localhost:3000";
    const API_RESERVAS = `${API_ORIGEN}/api/reservas`;

    const tabla = document.getElementById("tablaReservas");
    const mensaje = document.getElementById("mensaje");
    const buscar = document.getElementById("buscar");
    const filtroEstado = document.getElementById("filtroEstado");
    const btnActualizar = document.getElementById("btnActualizar");
    const btnLimpiar = document.getElementById("btnLimpiar");

    let reservas = [];
    let cargando = false;

    function escapar(valor) {
      return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[caracter]);
    }

    function dinero(valor) {
      return new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0
      }).format(Number(valor) || 0);
    }

    function fecha(valor) {
      if (!valor) return "No registrada";

      const date = new Date(valor);

      if (Number.isNaN(date.getTime())) {
        return "Fecha inválida";
      }

      return date.toLocaleDateString("es-CO", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC"
      });
    }

    function normalizarEstado(estado) {
      return String(estado || "pendiente").toLowerCase().trim();
    }

    function estadoSeguro(estado) {
      const permitidos = [
        "pendiente",
        "confirmada",
        "cancelada",
        "completada",
        "pagado",
        "fallido",
        "reembolsado"
      ];

      const valor = normalizarEstado(estado);
      return permitidos.includes(valor) ? valor : "pendiente";
    }

    function etiquetaEstado(estado) {
      const valor = estadoSeguro(estado);

      const nombres = {
        pendiente: "Pendiente",
        confirmada: "Confirmada",
        cancelada: "Cancelada",
        completada: "Completada",
        pagado: "Pagado",
        fallido: "Fallido",
        reembolsado: "Reembolsado"
      };

      return `
        <span class="estado ${valor}">
          ${escapar(nombres[valor] || valor)}
        </span>
      `;
    }

    function habitaciones(reserva) {
      if (
        Array.isArray(reserva.habitacionNumeros) &&
        reserva.habitacionNumeros.length
      ) {
        return reserva.habitacionNumeros.join(", ");
      }

      if (reserva.habitacionNumero) {
        return String(reserva.habitacionNumero);
      }

      return "Sin asignar";
    }

    function actualizarEstadisticas() {
      document.getElementById("totalReservas").textContent =
        reservas.length;

      document.getElementById("reservasPendientes").textContent =
        reservas.filter(
          reserva =>
            normalizarEstado(reserva.estadoReserva) === "pendiente"
        ).length;

      document.getElementById("reservasConfirmadas").textContent =
        reservas.filter(
          reserva =>
            normalizarEstado(reserva.estadoReserva) === "confirmada"
        ).length;

      document.getElementById("pagosPendientes").textContent =
        reservas.filter(
          reserva =>
            normalizarEstado(reserva.estadoPago) === "pendiente"
        ).length;
    }

    function mostrarMensaje(texto, tipo = "info") {
      mensaje.textContent = texto;
      mensaje.className = "mensaje " + tipo;
    }

    function mostrarReservas() {
      const texto = buscar.value.trim().toLowerCase();
      const estado = filtroEstado.value;

      const filtradas = reservas.filter(reserva => {
        const cliente = reserva.cliente || {};
        const nombre = String(cliente.nombre || "").toLowerCase();
        const correo = String(cliente.correo || "").toLowerCase();
        const codigo = String(reserva.codigoReserva || "").toLowerCase();
        const telefono = String(cliente.telefono || "").toLowerCase();

        const coincideTexto =
          nombre.includes(texto) ||
          correo.includes(texto) ||
          codigo.includes(texto) ||
          telefono.includes(texto);

        const estadoReserva = normalizarEstado(reserva.estadoReserva);
        const coincideEstado =
          estado === "todas" || estadoReserva === estado;

        return coincideTexto && coincideEstado;
      });

      actualizarEstadisticas();

      if (!filtradas.length) {
        tabla.innerHTML = `
          <tr>
            <td colspan="9" class="sin-resultados">
              No se encontraron reservas con esos filtros.
            </td>
          </tr>
        `;
        return;
      }

      tabla.innerHTML = filtradas.map(reserva => {
        const cliente = reserva.cliente || {};
        const adultos = Number(reserva.cantidadAdultos ?? 0);
        const ninos = Number(reserva.cantidadNinos ?? 0);
        const noches = Number(reserva.numeroNoches ?? 0);
        const estadoReserva = normalizarEstado(reserva.estadoReserva);
        const estadoPago = normalizarEstado(reserva.estadoPago);
        const id = escapar(reserva._id || "");

        // Botones de acción dinámicos
        const botonConfirmar =
          estadoReserva === "pendiente"
            ? `<button type="button" class="btn-accion btn-confirmar" data-accion="confirmar" data-id="${id}">Confirmar</button>`
            : "";

        const botonPago =
          estadoPago !== "pagado" && estadoReserva !== "cancelada"
            ? `<button type="button" class="btn-accion btn-pago" data-accion="pago" data-id="${id}">Registrar pago</button>`
            : "";

        const botonCancelar =
          estadoReserva !== "cancelada" && estadoReserva !== "completada"
            ? `<button type="button" class="btn-accion btn-cancelar" data-accion="cancelar" data-id="${id}">Cancelar</button>`
            : "";

        return `
          <tr>
            <td>
              <strong>${escapar(reserva.codigoReserva || "Sin código")}</strong>
              <small>Pago: ${escapar(reserva.metodoPago || "No indicado")}</small>
            </td>

            <td>
              ${escapar(cliente.nombre || "Sin nombre")}
              <small>${escapar(cliente.correo || cliente.email || "")}</small>
              <small>${escapar(cliente.telefono || "")}</small>
            </td>

            <td>
              Entrada: ${escapar(fecha(reserva.fechaEntrada))}
              <small>Salida: ${escapar(fecha(reserva.fechaSalida))}</small>
              <small>Noches: ${noches}</small>
            </td>

            <td>${escapar(habitaciones(reserva))}</td>

            <td>
              ${adultos} adulto(s)
              <small>${ninos} niño(s)</small>
            </td>

            <td><strong>${escapar(dinero(reserva.precioTotal))}</strong></td>

            <td>${etiquetaEstado(reserva.estadoReserva)}</td>

            <td>${etiquetaEstado(reserva.estadoPago)}</td>

            <td class="acciones-reserva">
              ${botonConfirmar}
              ${botonPago}
              ${botonCancelar}
            </td>
          </tr>
        `;
      }).join("");
    }

    async function cargarReservas() {
      if (cargando) return;
      cargando = true;

      btnActualizar.disabled = true;
      btnActualizar.textContent = "Consultando...";

      tabla.innerHTML = `
        <tr>
          <td colspan="9" class="sin-resultados">
            Consultando el servidor...
          </td>
        </tr>
      `;

      mostrarMensaje("Conectando con el backend del Hotel VYC…", "info");

      try {
        const respuesta = await fetch(API_RESERVAS, {
          method: "GET",
          headers: {
            "Accept": "application/json",
            "Authorization": `Bearer ${token}`
          },
          cache: "no-store"
        });

        if (respuesta.status === 401 || respuesta.status === 403) {
          alert("Tu sesión ha expirado o no tienes permisos administrativos. Por favor inicia sesión.");
          sessionStorage.removeItem("hotelVycToken");
          sessionStorage.removeItem("hotelVycUsuario");
          window.location.href = "login-admin.html";
          return;
        }

        if (!respuesta.ok) {
          throw new Error(
            "El servidor respondió con código " + respuesta.status + "."
          );
        }

        const datos = await respuesta.json();
        const lista = Array.isArray(datos) ? datos : datos.reservas;

        if (!Array.isArray(lista)) {
          throw new Error(
            "El servidor no devolvió una lista de reservas válida."
          );
        }

        reservas = lista;
        mostrarReservas();

        mostrarMensaje(
          "Se consultaron " + reservas.length + " reservas correctamente.",
          "exito"
        );

      } catch (error) {
        console.error("Error cargando reservas:", error);

        reservas = [];
        actualizarEstadisticas();

        tabla.innerHTML = `
          <tr>
            <td colspan="9" class="sin-resultados">
              No fue posible cargar las reservas.
              Revise el mensaje superior y la consola del navegador.
            </td>
          </tr>
        `;

        mostrarMensaje(
          "No se pudo cargar el listado. Compruebe que el backend esté " +
          "activo en http://localhost:3000 y que su sesión sea válida. " +
          "Detalle: " + error.message,
          "error"
        );

      } finally {
        cargando = false;
        btnActualizar.disabled = false;
        btnActualizar.textContent = "Actualizar listado";
      }
    }

    // EJECUTAR ACCIÓN (CONFIRMAR, PAGO, CANCELAR)
    async function ejecutarAccion(accion, id) {
      const reserva = reservas.find(r => String(r._id) === String(id));
      if (!reserva) {
        mostrarMensaje("No se encontró la reserva seleccionada.", "error");
        return;
      }

      let cambios = {};
      let confirmacion = "";

      if (accion === "confirmar") {
        if (normalizarEstado(reserva.estadoReserva) !== "pendiente") {
          mostrarMensaje("Solo se pueden confirmar reservas pendientes.", "error");
          return;
        }
        confirmacion = `¿Confirmas la reserva de ${reserva.cliente?.nombre || "este cliente"}?`;
        cambios = { estadoReserva: "confirmada" };
      }

      if (accion === "pago") {
        if (normalizarEstado(reserva.estadoReserva) === "cancelada") {
          mostrarMensaje("No se puede registrar un pago para una reserva cancelada.", "error");
          return;
        }

        const metodo = String(reserva.metodoPago || "").toLowerCase();
        if (metodo === "nequi") {
          confirmacion = "¿Confirmas que verificaste el comprobante y la transferencia en Nequi?";
        } else {
          confirmacion = "¿Confirmas que el cliente realizó el pago en el hotel?";
        }

        if (!window.confirm(confirmacion)) return;

        cambios = {
          estadoPago: "pagado",
          estadoReserva: "confirmada"
        };
      }

      if (accion === "cancelar") {
        confirmacion = `¿Seguro que deseas cancelar la reserva ${reserva.codigoReserva || ""}?`;
        cambios = { estadoReserva: "cancelada" };
      }

      if (accion !== "pago" && !window.confirm(confirmacion)) {
        return;
      }

      mostrarMensaje("Guardando cambios en el servidor...", "info");

      try {
        const respuesta = await fetch(`${API_RESERVAS}/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(cambios)
        });

        if (respuesta.status === 401 || respuesta.status === 403) {
          alert("Tu sesión ha expirado. Por favor inicia sesión nuevamente.");
          sessionStorage.removeItem("hotelVycToken");
          sessionStorage.removeItem("hotelVycUsuario");
          window.location.href = "login-admin.html";
          return;
        }

        const resultado = await respuesta.json().catch(() => ({}));

        if (!respuesta.ok) {
          throw new Error(
            resultado.mensaje || `El servidor respondió con código ${respuesta.status}.`
          );
        }

        mostrarMensaje(
          resultado.mensaje || "La reserva se actualizó correctamente.",
          "exito"
        );

        await cargarReservas();

      } catch (error) {
        console.error("Error al actualizar reserva:", error);
        mostrarMensaje(
          "No se pudo actualizar la reserva: " + (error.message || "Error desconocido"),
          "error"
        );
      }
    }

    // Delegación de eventos en la tabla para los botones de acción
    tabla.addEventListener("click", event => {
      const boton = event.target.closest("button[data-accion]");
      if (!boton) return;

      const accion = boton.dataset.accion;
      const id = boton.dataset.id;
      if (accion && id) {
        ejecutarAccion(accion, id);
      }
    });

    buscar.addEventListener("input", mostrarReservas);
    filtroEstado.addEventListener("change", mostrarReservas);
    btnActualizar.addEventListener("click", cargarReservas);

    btnLimpiar.addEventListener("click", () => {
      buscar.value = "";
      filtroEstado.value = "todas";
      mostrarReservas();
    });

    // Carga inicial
    cargarReservas();