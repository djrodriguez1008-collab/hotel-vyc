"use strict";

document.addEventListener("DOMContentLoaded", () => {

    // API del backend Hotel VYC (compatible local y producción).
    const API_ORIGEN = window.location.protocol.startsWith("http")
        ? window.location.origin
        : "http://localhost:3000";
    const API_RESERVAS = `${API_ORIGEN}/api/reservas`;

    // Habitaciones reales y tarifas definidas para el hotel.
    const habitaciones = [];

    for (let piso = 1; piso <= 4; piso++) {

        const inicio = piso * 100;

        const ultimaHabitacion = piso === 1 ? 105 : (piso === 4 ? 407 : inicio + 8);

        for (let numero = inicio + 1; numero <= ultimaHabitacion; numero++) {

            // La habitación terminada en 01 es doble.
            const doble = numero % 100 === 1;

            habitaciones.push({
                numero,
                tipo: doble ? "doble" : "sencilla",
                capacidad: doble ? 4 : 2,
                precio: doble ? 80000 : 40000
            });
        }
    }

    const seleccionadas = new Set();
    let habitacionesOcupadas = new Set();
    let consultandoDisponibilidad = false;

    const $ = id => document.getElementById(id);

    const entrada = $("fechaEntrada");
    const salida = $("fechaSalida");
    const adultos = $("cantidadAdultos");
    const ninos = $("cantidadNinos");

    const selector = $("selectorHabitaciones");
    const botonSelector = $("abrirSelector");
    const panelSelector = $("panelHabitaciones");
    const listaHabitaciones = $("listaHabitaciones");

    const seccionCliente = $("seccionCliente");
    const formulario = $("formReserva");
    const bloqueQR = $("bloqueQR");
    const imagenQR = $("imagenQR");
    const btnPagar = $("btnPagar");

    let filtroActual = "todas";
    let enviando = false;

    function dinero(valor) {
        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            maximumFractionDigits: 0
        }).format(valor);
    }

    function mostrarMensaje(id, texto, tipo = "error") {
        const elemento = $(id);
        if (!elemento) return;
        elemento.textContent = texto;
        elemento.className = "estado-mensaje visible " + tipo;
    }

    function ocultarMensaje(id) {
        const elemento = $(id);
        if (!elemento) return;
        elemento.textContent = "";
        elemento.className = "estado-mensaje";
    }

    function fechaLocal(fecha = new Date()) {
        const anio = fecha.getFullYear();
        const mes = String(fecha.getMonth() + 1).padStart(2, "0");
        const dia = String(fecha.getDate()).padStart(2, "0");

        return `${anio}-${mes}-${dia}`;
    }

    function calcularNoches() {
        if (!entrada.value || !salida.value) return 0;

        const fecha1 = new Date(entrada.value + "T00:00:00Z");
        const fecha2 = new Date(salida.value + "T00:00:00Z");

        const diferencia = fecha2.getTime() - fecha1.getTime();

        return Math.round(diferencia / 86400000);
    }

    function habitacionesElegidas() {
        return habitaciones.filter(h => seleccionadas.has(h.numero));
    }

    function capacidadElegida() {
        return habitacionesElegidas().reduce(
            (total, h) => total + h.capacidad, 0
        );
    }

    function precioPorNoche() {
        return habitacionesElegidas().reduce(
            (total, h) => total + h.precio, 0
        );
    }

    function totalHuespedes() {
        return Number(adultos.value) + Number(ninos.value);
    }

    function generarHabitaciones() {
        listaHabitaciones.innerHTML = "";

        const filtradas = habitaciones.filter(h => {
            return filtroActual === "todas" || h.tipo === filtroActual;
        });

        const fechasListas = Boolean(entrada.value && salida.value && salida.value > entrada.value);

        filtradas.forEach(h => {
            const estaOcupada = fechasListas && habitacionesOcupadas.has(h.numero);

            const etiqueta = document.createElement("label");
            etiqueta.className = "opcion-habitacion" + (estaOcupada ? " ocupada" : "");

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.value = String(h.numero);
            checkbox.checked = seleccionadas.has(h.numero) && !estaOcupada;
            checkbox.disabled = estaOcupada;
            checkbox.setAttribute(
                "aria-label",
                `Habitación ${h.numero}, ${h.tipo}, capacidad ${h.capacidad}${estaOcupada ? " (No disponible)" : ""}`
            );

            if (!estaOcupada) {
                checkbox.addEventListener("change", () => {
                    if (checkbox.checked) {
                        seleccionadas.add(h.numero);
                    } else {
                        seleccionadas.delete(h.numero);
                    }
                    actualizarResumen();
                    actualizarEstadoPago();
                    ocultarMensaje("mensajeHabitaciones");
                    ocultarMensaje("mensajeEstancia");
                });
            }

            const informacion = document.createElement("span");
            informacion.className = "opcion-info";
            informacion.style.width = "100%";

            const filaSuperior = document.createElement("div");
            filaSuperior.style.display = "flex";
            filaSuperior.style.justifyContent = "space-between";
            filaSuperior.style.alignItems = "center";
            filaSuperior.style.gap = "6px";
            filaSuperior.style.width = "100%";

            const nombre = document.createElement("strong");
            nombre.textContent = `Habitación ${h.numero}`;
            filaSuperior.appendChild(nombre);

            if (fechasListas) {
                const badge = document.createElement("span");
                if (estaOcupada) {
                    badge.className = "badge-ocupada";
                    badge.innerHTML = '<i class="fa-solid fa-ban"></i> Ocupada';
                } else {
                    badge.className = "badge-disponible";
                    badge.innerHTML = '<i class="fa-solid fa-check"></i> Libre';
                }
                filaSuperior.appendChild(badge);
            }

            const detalle = document.createElement("small");
            detalle.textContent =
                `${h.tipo === "doble" ? "Doble" : "Sencilla"} · ` +
                `${h.capacidad} personas · ${dinero(h.precio)}/noche`;

            informacion.append(filaSuperior, detalle);
            etiqueta.append(checkbox, informacion);

            listaHabitaciones.appendChild(etiqueta);
        });
    }

    function actualizarFechas() {
        const hoy = fechaLocal();
        entrada.min = hoy;

        if (entrada.value) {
            salida.min = entrada.value;
        } else {
            salida.min = hoy;
        }

        if (entrada.value && salida.value && salida.value <= entrada.value) {
            salida.value = "";
        }
    }

    function actualizarResumen() {
        const noches = calcularNoches();
        const elegidas = habitacionesElegidas();
        const capacidad = capacidadElegida();
        const precio = precioPorNoche();
        const total = noches > 0 ? noches * precio : 0;

        if (entrada.value && salida.value && noches > 0) {
            $("resumenFechas").textContent =
                `${entrada.value.split("-").reverse().join("/")} al ` +
                `${salida.value.split("-").reverse().join("/")}`;
        } else {
            $("resumenFechas").textContent = "Selecciona las fechas";
        }

        $("resumenNoches").textContent =
            noches > 0 ? `${noches} ${noches === 1 ? "noche" : "noches"}` : "—";

        $("resumenHuespedes").textContent =
            `${adultos.value} ${Number(adultos.value) === 1 ? "adulto" : "adultos"}, ` +
            `${ninos.value} ${Number(ninos.value) === 1 ? "niño" : "niños"}`;

        $("resumenHabitaciones").textContent =
            elegidas.length
                ? elegidas.map(h => h.numero).join(", ")
                : "Ninguna seleccionada";

        $("resumenCapacidad").textContent =
            `${capacidad} ${capacidad === 1 ? "persona" : "personas"}`;

        $("resumenPrecioNoche").textContent = dinero(precio);
        $("resumenTotal").textContent = dinero(total);
        $("textoTotalQR").textContent = `Total estimado: ${dinero(total)}`;

        $("textoSeleccion").textContent = elegidas.length
            ? `${elegidas.length} ${elegidas.length === 1 ? "habitación seleccionada" : "habitaciones seleccionadas"}`
            : "Selecciona tus habitaciones";

        const fechasListas = Boolean(entrada.value && salida.value && salida.value > entrada.value);
        const disponiblesCount = fechasListas ? (habitaciones.length - habitacionesOcupadas.size) : habitaciones.length;

        if (!consultandoDisponibilidad) {
            $("subtextoSeleccion").textContent = elegidas.length
                ? elegidas.map(h => h.numero).join(", ")
                : (fechasListas
                    ? `${disponiblesCount} de ${habitaciones.length} habitaciones disponibles`
                    : `${habitaciones.length} habitaciones para elegir`);
        }
    }

    async function consultarDisponibilidadEnServidor() {
        const fechasListas = Boolean(entrada.value && salida.value && salida.value > entrada.value);
        const aviso = $("avisoDisponibilidad");

        if (!fechasListas) {
            habitacionesOcupadas.clear();
            if (aviso) {
                aviso.className = "aviso-disponibilidad";
                aviso.innerHTML = '<i class="fa-solid fa-circle-info"></i> <span id="textoAvisoDisponibilidad">Elige fechas de entrada y salida para verificar disponibilidad en tiempo real.</span>';
            }
            actualizarTodo();
            return;
        }

        consultandoDisponibilidad = true;
        if (aviso) {
            aviso.className = "aviso-disponibilidad cargando";
            aviso.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span id="textoAvisoDisponibilidad">Verificando disponibilidad en tiempo real...</span>';
        }
        $("subtextoSeleccion").innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Verificando disponibilidad...';

        try {
            const url = `${API_RESERVAS}/disponibilidad?fechaEntrada=${encodeURIComponent(entrada.value)}&fechaSalida=${encodeURIComponent(salida.value)}`;
            const respuesta = await fetch(url);

            if (!respuesta.ok) {
                throw new Error("El servidor respondió con código " + respuesta.status);
            }

            const datos = await respuesta.json();

            if (datos.exito && Array.isArray(datos.habitacionesDisponibles)) {
                const disponibles = new Set(datos.habitacionesDisponibles.map(h => Number(h.numero)));
                habitacionesOcupadas = new Set(habitaciones.map(h => h.numero).filter(num => !disponibles.has(num)));

                // Deseleccionar habitaciones ocupadas
                const deseleccionadas = [];
                for (const num of seleccionadas) {
                    if (habitacionesOcupadas.has(num)) {
                        seleccionadas.delete(num);
                        deseleccionadas.push(num);
                    }
                }

                if (deseleccionadas.length > 0) {
                    mostrarMensaje(
                        "mensajeHabitaciones",
                        `La(s) habitación(es) ${deseleccionadas.join(", ")} no están disponibles para esas fechas y se deseleccionaron.`,
                        "error"
                    );
                }

                const totalLibres = disponibles.size;
                if (aviso) {
                    aviso.className = "aviso-disponibilidad verificado";
                    aviso.innerHTML = `<i class="fa-solid fa-circle-check"></i> <span id="textoAvisoDisponibilidad"><strong>${totalLibres}</strong> de ${habitaciones.length} habitaciones disponibles entre el ${entrada.value.split("-").reverse().join("/")} y el ${salida.value.split("-").reverse().join("/")}.</span>`;
                }
            }
        } catch (error) {
            console.warn("Aviso al consultar disponibilidad:", error.message);
            if (aviso) {
                aviso.className = "aviso-disponibilidad";
                aviso.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span id="textoAvisoDisponibilidad">No fue posible conectar con el servidor para verificar disponibilidad. Puedes continuar tu selección.</span>';
            }
        } finally {
            consultandoDisponibilidad = false;
            actualizarTodo();
        }
    }

    function actualizarTodo() {
        generarHabitaciones();
        actualizarResumen();
        actualizarEstadoPago();
        ocultarMensaje("mensajeHabitaciones");
        ocultarMensaje("mensajeEstancia");
    }

    function validarEstancia(mostrar = true) {
        const fechaEntrada = entrada.value;
        const fechaSalida = salida.value;
        const noches = calcularNoches();
        const elegidas = habitacionesElegidas();
        const capacidad = capacidadElegida();
        const huespedes = totalHuespedes();

        let error = "";

        if (!fechaEntrada || !fechaSalida) {
            error = "Selecciona las fechas de entrada y salida.";
        } else if (fechaEntrada < fechaLocal()) {
            error = "La fecha de entrada no puede estar en el pasado.";
        } else if (noches < 1) {
            error = "La salida debe ser posterior a la entrada.";
        } else if (elegidas.length === 0) {
            error = "Selecciona al menos una habitación.";
        } else if (huespedes > capacidad) {
            error =
                `Las habitaciones seleccionadas tienen capacidad para ${capacidad} personas, ` +
                `pero indicaste ${huespedes} huéspedes. Selecciona más habitaciones.`;
        } else {
            // Validar que ninguna habitación seleccionada esté ocupada
            for (const h of elegidas) {
                if (habitacionesOcupadas.has(h.numero)) {
                    error = `La habitación ${h.numero} ya está reservada para las fechas seleccionadas. Elige otra habitación.`;
                    break;
                }
            }
        }

        if (error) {
            if (mostrar) {
                mostrarMensaje("mensajeEstancia", error);
            }
            return false;
        }

        ocultarMensaje("mensajeEstancia");
        return true;
    }

    function actualizarEstadoPago() {
        const metodo = formulario.querySelector(
            'input[name="metodoPago"]:checked'
        )?.value;

        bloqueQR.classList.toggle("visible", metodo === "nequi");

        $("notaPago").textContent = metodo === "hotel"
            ? "Has seleccionado el pago presencial. El personal del hotel te indicará cómo completar el pago."
            : "Al enviar la solicitud, el servidor verificará la disponibilidad. La selección de Nequi no confirma automáticamente el pago.";

        $("errorQR").className = "estado-mensaje error";
        $("errorQR").textContent = "";

        btnPagar.innerHTML = metodo === "nequi"
            ? '<i class="fa-solid fa-paper-plane"></i> Enviar solicitud de reserva'
            : '<i class="fa-solid fa-check"></i> Enviar solicitud de reserva';
    }

    function abrirSelector() {
        panelSelector.classList.add("abierto");
        botonSelector.setAttribute("aria-expanded", "true");
        $("iconoSelector").className = "fa-solid fa-chevron-up";
    }

    function cerrarSelector() {
        panelSelector.classList.remove("abierto");
        botonSelector.setAttribute("aria-expanded", "false");
        $("iconoSelector").className = "fa-solid fa-chevron-down";
    }

    botonSelector.addEventListener("click", () => {
        if (panelSelector.classList.contains("abierto")) {
            cerrarSelector();
        } else {
            abrirSelector();
        }
    });

    $("cerrarSelector").addEventListener("click", cerrarSelector);

    document.addEventListener("click", evento => {
        if (!selector.contains(evento.target)) {
            cerrarSelector();
        }
    });

    document.querySelectorAll(".filtro").forEach(boton => {
        boton.addEventListener("click", () => {
            filtroActual = boton.dataset.filtro;

            document.querySelectorAll(".filtro").forEach(item => {
                item.classList.toggle("activo", item === boton);
            });

            generarHabitaciones();
        });
    });

    $("limpiarHabitaciones").addEventListener("click", () => {
        seleccionadas.clear();
        actualizarTodo();
    });

    entrada.addEventListener("change", () => {
        actualizarFechas();
        consultarDisponibilidadEnServidor();
    });

    salida.addEventListener("change", () => {
        consultarDisponibilidadEnServidor();
    });

    adultos.addEventListener("change", () => {
        actualizarResumen();
        actualizarEstadoPago();
    });

    ninos.addEventListener("change", () => {
        actualizarResumen();
        actualizarEstadoPago();
    });

    formulario.querySelectorAll('input[name="metodoPago"]').forEach(radio => {
        radio.addEventListener("change", actualizarEstadoPago);
    });

    imagenQR.addEventListener("error", () => {
        $("errorQR").textContent =
            "No se encontró img/qr-nequi.png. Verifica que el archivo exista en esa carpeta y que su nombre coincida.";
        $("errorQR").className = "estado-mensaje visible error";
    });

    imagenQR.addEventListener("load", () => {
        $("errorQR").className = "estado-mensaje error";
        $("errorQR").textContent = "";
    });

    $("continuarReserva").addEventListener("click", () => {
        if (!validarEstancia()) {
            $("mensajeEstancia").scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
            return;
        }

        seccionCliente.classList.add("visible");
        $("paso2").classList.add("activo");
        $("paso3").classList.add("activo");

        cerrarSelector();

        seccionCliente.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    });

    $("volverResumen").addEventListener("click", () => {
        seccionCliente.classList.remove("visible");
        $("paso2").classList.remove("activo");
        $("paso3").classList.remove("activo");

        $("seccionResumen").scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    });

    formulario.addEventListener("submit", async evento => {
        evento.preventDefault();

        if (enviando) return;

        ocultarMensaje("mensajeReserva");

        if (!validarEstancia()) {
            mostrarMensaje(
                "mensajeReserva",
                "Revisa las fechas y las habitaciones seleccionadas."
            );
            $("seccionResumen").scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
            return;
        }

        if (!formulario.reportValidity()) {
            return;
        }

        const metodoPago = formulario.querySelector(
            'input[name="metodoPago"]:checked'
        )?.value;

        if (!metodoPago) {
            mostrarMensaje("mensajeReserva", "Selecciona un método de pago.");
            return;
        }

        const elegidas = habitacionesElegidas();
        const noches = calcularNoches();
        const precioNoche = precioPorNoche();
        const huespedes = totalHuespedes();

        const datosReserva = {
            habitacionNumeros: elegidas.map(h => h.numero),
            cliente: {
                nombre: $("nombre").value.trim(),
                documento: $("documento") ? $("documento").value.trim() : "",
                correo: $("correo").value.trim(),
                telefono: $("telefono").value.trim()
            },
            fechaEntrada: entrada.value,
            fechaSalida: salida.value,
            cantidadAdultos: Number(adultos.value),
            cantidadNinos: Number(ninos.value),
            cantidadHuespedes: huespedes,
            metodoPago,
            observaciones: $("observaciones").value.trim()
        };

        enviando = true;
        btnPagar.disabled = true;
        btnPagar.innerHTML =
            '<i class="fa-solid fa-spinner fa-spin"></i> Enviando solicitud...';

        try {
            const respuesta = await fetch(API_RESERVAS, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(datosReserva)
            });

            const resultado = await respuesta.json().catch(() => ({}));

            if (!respuesta.ok) {
                throw new Error(
                    resultado.mensaje ||
                    "No fue posible registrar la reserva. Inténtalo nuevamente."
                );
            }

            mostrarMensaje(
                "mensajeReserva",
                `${resultado.mensaje || "Solicitud registrada correctamente"}. ` +
                `Código de reserva: ${resultado.reserva?.codigoReserva || "Registrado"}. ` +
                `Total estimado: ${dinero(noches * precioNoche)}. ` +
                (metodoPago === "nequi"
                    ? "Verifica que hayas realizado el pago por Nequi; esta respuesta no confirma el pago."
                    : "Recuerda completar el pago presencial según las indicaciones del hotel."),
                "exito"
            );

            btnPagar.innerHTML =
                '<i class="fa-solid fa-check"></i> Solicitud enviada';

            formulario.querySelectorAll("input, textarea, button").forEach(elemento => {
                if (elemento.id !== "volverResumen") {
                    elemento.disabled = true;
                }
            });

            // Refrescar disponibilidad en segundo plano
            consultarDisponibilidadEnServidor().catch(() => {});

        } catch (error) {
            mostrarMensaje(
                "mensajeReserva",
                error.message ||
                "No se pudo conectar con el servidor. Verifica que el backend esté funcionando."
            );

            btnPagar.disabled = false;
            btnPagar.innerHTML =
                '<i class="fa-solid fa-rotate"></i> Intentar nuevamente';

        } finally {
            enviando = false;
        }
    });

    // Estado inicial.
    entrada.min = fechaLocal();
    salida.min = fechaLocal();

    generarHabitaciones();
    actualizarResumen();
    actualizarEstadoPago();

});