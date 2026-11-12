/* ============================================================
   APP.JS
   HOTEL VYC
   Funciones generales del sitio web
============================================================ */

document.addEventListener("DOMContentLoaded", function () {

    console.log("Hotel VYC - JavaScript cargado correctamente");


    /* ========================================================
       AÑO DEL FOOTER
    ======================================================== */

    const añoActual = new Date().getFullYear();

    const elementosAño = document.querySelectorAll("[data-year]");

    elementosAño.forEach(function (elemento) {
        elemento.textContent = añoActual;
    });


    const añoActualElemento = document.getElementById("añoActual");

    if (añoActualElemento) {
        añoActualElemento.textContent = añoActual;
    }


    /* ========================================================
       ACCESIBILIDAD
    ======================================================== */

    const btnAccesibilidad =
        document.getElementById("btnAccesibilidad");

    const btnAumentar =
        document.getElementById("btnAumentar");

    const btnDisminuir =
        document.getElementById("btnDisminuir");

    const btnContraste =
        document.getElementById("btnContraste");

    const btnHablar =
        document.getElementById("btnHablar");

    const btnRestablecer =
        document.getElementById("btnRestablecer");

    const barraAccesibilidad =
        document.getElementById("barraAccesibilidad");


    /* ========================================================
       TAMAÑO ORIGINAL DEL TEXTO
    ======================================================== */

    let tamañoTexto = 100;


    const tamañoGuardado =
        localStorage.getItem("tamañoTextoVYC");

    if (tamañoGuardado) {

        tamañoTexto =
            parseInt(tamañoGuardado);

        aplicarTamañoTexto();

    }


    function aplicarTamañoTexto() {

        document.documentElement.style.fontSize =
            tamañoTexto + "%";

    }


    /* ========================================================
       MOSTRAR / OCULTAR BARRA DE ACCESIBILIDAD
    ======================================================== */

    if (btnAccesibilidad && barraAccesibilidad) {

        btnAccesibilidad.addEventListener(
            "click",
            function () {

                barraAccesibilidad.classList.toggle(
                    "accesibilidad-abierta"
                );

            }
        );

    }


    /* ========================================================
       AUMENTAR TEXTO
    ======================================================== */

    if (btnAumentar) {

        btnAumentar.addEventListener(
            "click",
            function () {

                if (tamañoTexto < 140) {

                    tamañoTexto += 10;

                    aplicarTamañoTexto();

                    localStorage.setItem(
                        "tamañoTextoVYC",
                        tamañoTexto
                    );

                }

            }
        );

    }


    /* ========================================================
       DISMINUIR TEXTO
    ======================================================== */

    if (btnDisminuir) {

        btnDisminuir.addEventListener(
            "click",
            function () {

                if (tamañoTexto > 80) {

                    tamañoTexto -= 10;

                    aplicarTamañoTexto();

                    localStorage.setItem(
                        "tamañoTextoVYC",
                        tamañoTexto
                    );

                }

            }
        );

    }


    /* ========================================================
       ALTO CONTRASTE
    ======================================================== */

    if (btnContraste) {

        btnContraste.addEventListener(
            "click",
            function () {

                document.body.classList.toggle(
                    "alto-contraste"
                );


                const contrasteActivo =
                    document.body.classList.contains(
                        "alto-contraste"
                    );


                localStorage.setItem(
                    "contrasteVYC",
                    contrasteActivo
                );

            }
        );

    }


    /* ========================================================
       RECUPERAR CONTRASTE
    ======================================================== */

    const contrasteGuardado =
        localStorage.getItem(
            "contrasteVYC"
        );


    if (
        contrasteGuardado === "true"
    ) {

        document.body.classList.add(
            "alto-contraste"
        );

    }


    /* ========================================================
       LECTURA EN VOZ ALTA
    ======================================================== */

    if (btnHablar) {

        btnHablar.addEventListener(
            "click",
            function () {

                if (
                    !("speechSynthesis" in window)
                ) {

                    alert(
                        "Tu navegador no permite la lectura en voz alta."
                    );

                    return;

                }


                /*
                   Si ya está leyendo,
                   detener la lectura.
                */

                if (
                    speechSynthesis.speaking
                ) {

                    speechSynthesis.cancel();

                    return;

                }


                /*
                   Obtener el contenido principal.
                */

                const contenido =
                    document.querySelector("main");


                if (!contenido) {

                    return;

                }


                const texto =
                    contenido.innerText;


                if (!texto.trim()) {

                    return;

                }


                const lectura =
                    new SpeechSynthesisUtterance(
                        texto
                    );


                lectura.lang =
                    "es-CO";


                lectura.rate =
                    0.9;


                lectura.pitch =
                    1;


                speechSynthesis.speak(
                    lectura
                );

            }
        );

    }


    /* ========================================================
       RESTABLECER ACCESIBILIDAD
    ======================================================== */

    if (btnRestablecer) {

        btnRestablecer.addEventListener(
            "click",
            function () {

                tamañoTexto = 100;

                aplicarTamañoTexto();


                localStorage.removeItem(
                    "tamañoTextoVYC"
                );


                document.body.classList.remove(
                    "alto-contraste"
                );


                localStorage.removeItem(
                    "contrasteVYC"
                );


                if (
                    "speechSynthesis" in window
                ) {

                    speechSynthesis.cancel();

                }

            }
        );

    }


    /* ========================================================
       MENÚ MÓVIL
    ======================================================== */

    const menu =
        document.querySelector(".menu");


    const enlacesMenu =
        document.querySelectorAll(
            ".menu a"
        );


    /*
       Marcar página actual.
    */

    const paginaActual =
        window.location.pathname
            .split("/")
            .pop()
            .toLowerCase();


    enlacesMenu.forEach(
        function (enlace) {

            const href =
                enlace.getAttribute("href");


            if (!href) {
                return;
            }


            const paginaEnlace =
                href
                    .split("/")
                    .pop()
                    .toLowerCase();


            if (
                paginaEnlace === paginaActual
            ) {

                enlace.classList.add(
                    "activo"
                );

            }

        }
    );


    /* ========================================================
       SCROLL SUAVE
    ======================================================== */

    const enlacesInternos =
        document.querySelectorAll(
            'a[href^="#"]'
        );


    enlacesInternos.forEach(
        function (enlace) {

            enlace.addEventListener(
                "click",
                function (evento) {

                    const destino =
                        enlace.getAttribute("href");


                    if (
                        !destino ||
                        destino === "#"
                    ) {

                        return;

                    }


                    const elemento =
                        document.querySelector(
                            destino
                        );


                    if (elemento) {

                        evento.preventDefault();


                        elemento.scrollIntoView({
                            behavior: "smooth",
                            block: "start"
                        });

                    }

                }
            );

        }
    );


    /* ========================================================
       BOTÓN VOLVER ARRIBA
    ======================================================== */

    let btnArriba =
        document.getElementById(
            "btnVolverArriba"
        );


    if (!btnArriba) {

        btnArriba =
            document.createElement("button");


        btnArriba.id =
            "btnVolverArriba";


        btnArriba.type =
            "button";


        btnArriba.innerHTML =
            '<i class="fa-solid fa-arrow-up"></i>';


        btnArriba.title =
            "Volver arriba";


        btnArriba.setAttribute(
            "aria-label",
            "Volver arriba"
        );


        document.body.appendChild(
            btnArriba
        );

    }


    window.addEventListener(
        "scroll",
        function () {

            if (
                window.scrollY > 400
            ) {

                btnArriba.classList.add(
                    "mostrar"
                );

            } else {

                btnArriba.classList.remove(
                    "mostrar"
                );

            }

        }
    );


    btnArriba.addEventListener(
        "click",
        function () {

            window.scrollTo({
                top: 0,
                behavior: "smooth"
            });

        }
    );


    /* ========================================================
       WHATSAPP
    ======================================================== */

    const botonesWhatsApp =
        document.querySelectorAll(
            ".btn-whatsapp, [data-whatsapp]"
        );


    botonesWhatsApp.forEach(
        function (boton) {

            boton.addEventListener(
                "click",
                function (evento) {

                    const mensaje =
                        boton.dataset.whatsapp ||
                        "Hola Hotel VYC, quiero recibir información sobre las habitaciones y servicios.";


                    const numero =
                        "573226141304";


                    const url =
                        "https://wa.me/" +
                        numero +
                        "?text=" +
                        encodeURIComponent(
                            mensaje
                        );


                    /*
                       Si el enlace no es directamente
                       un enlace de WhatsApp,
                       prevenimos el comportamiento.
                    */

                    if (
                        !boton.href ||
                        !boton.href.includes("wa.me")
                    ) {

                        evento.preventDefault();

                    }


                    window.open(
                        url,
                        "_blank",
                        "noopener,noreferrer"
                    );

                }
            );

        }
    );


    /* ========================================================
       ANIMACIONES AL HACER SCROLL
    ======================================================== */

    const elementosAnimados =
        document.querySelectorAll(
            ".servicio, .habitacion-card, .card, .nosotros-contenido"
        );


    if (
        "IntersectionObserver" in window
    ) {

        const observador =
            new IntersectionObserver(
                function (
                    entradas,
                    observer
                ) {

                    entradas.forEach(
                        function (entrada) {

                            if (
                                entrada.isIntersecting
                            ) {

                                entrada.target.classList.add(
                                    "visible"
                                );


                                observer.unobserve(
                                    entrada.target
                                );

                            }

                        }
                    );

                },
                {
                    threshold: 0.10
                }
            );


        elementosAnimados.forEach(
            function (elemento) {

                elemento.classList.add(
                    "animar-entrada"
                );


                observador.observe(
                    elemento
                );

            }
        );

    }


    /* ========================================================
       IMÁGENES
    ======================================================== */

    const imagenes =
        document.querySelectorAll(
            "img"
        );


    imagenes.forEach(
        function (imagen) {

            imagen.addEventListener(
                "error",
                function () {

                    console.warn(
                        "No se pudo cargar:",
                        imagen.src
                    );

                    imagen.classList.add(
                        "imagen-error"
                    );

                }
            );

        }
    );


    /* ========================================================
       ENLACES EXTERNOS
    ======================================================== */

    const enlacesExternos =
        document.querySelectorAll(
            'a[target="_blank"]'
        );


    enlacesExternos.forEach(
        function (enlace) {

            enlace.setAttribute(
                "rel",
                "noopener noreferrer"
            );

        }
    );


    /* ========================================================
       FINAL
    ======================================================== */

    console.log(
        "✓ Accesibilidad activada"
    );

    console.log(
        "✓ Menú activado"
    );

    console.log(
        "✓ WhatsApp activado"
    );

    console.log(
        "✓ Animaciones activadas"
    );

});