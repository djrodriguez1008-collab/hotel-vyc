# PROYECTO HOTEL V Y C

## 1. Información general

Este proyecto corresponde al desarrollo de un sitio web para el HOTEL V Y C,
ubicado frente al Parque de San Miguel, Pasto, Nariño, Colombia.

El objetivo es crear un sitio web moderno, profesional, accesible y adaptable
a computadores, tablets y celulares.

El sistema permitirá promocionar el hotel y gestionar las reservas de
habitaciones.

Este proyecto hace parte del proyecto productivo del SENA para el programa
Técnico en Programación de Software.

---

## 2. Objetivo principal

Desarrollar e implementar un sitio web para la promoción de los servicios
del Hotel V y C y la gestión de reservas de habitaciones.

---

## 3. Tecnologías

### Frontend
- React
- HTML5
- CSS3
- JavaScript
- Diseño responsive

### Backend
- Node.js
- Express.js
- API REST

### Base de datos
- MongoDB

### Herramientas
- Visual Studio Code
- Git
- GitHub
- Claude Code

---

## 4. Funcionalidades principales

El sistema debe incluir:

### Sitio público

- Página de inicio
- Información del hotel
- Habitaciones
- Características de cada habitación
- Fotografías
- Servicios
- Tarifas
- Promociones
- Galería
- Información de contacto
- Ubicación
- Mapa
- Botón de WhatsApp
- Redes sociales
- Formulario de reservas

### Sistema de reservas

El usuario debe poder:

1. Seleccionar una habitación.
2. Consultar disponibilidad.
3. Seleccionar fecha de entrada.
4. Seleccionar fecha de salida.
5. Indicar cantidad de huéspedes.
6. Registrar sus datos.
7. Enviar la solicitud de reserva.
8. Recibir confirmación.

### Panel administrativo

El administrador debe poder:

- Iniciar sesión.
- Ver reservas.
- Crear reservas.
- Editar reservas.
- Cancelar reservas.
- Consultar habitaciones.
- Crear habitaciones.
- Editar habitaciones.
- Eliminar habitaciones.
- Gestionar disponibilidad.
- Gestionar tarifas.
- Consultar información de clientes.

---

## 5. Horarios del hotel

Check-in:
15:00 horas.

Check-out:
13:00 horas del día siguiente.

Las mascotas son permitidas de acuerdo con las normas establecidas
por el hotel.

---

## 6. Diseño

El diseño debe ser:

- Moderno
- Profesional
- Elegante
- Limpio
- Fácil de utilizar
- Responsive
- Accesible

La interfaz debe transmitir una imagen de confianza y comodidad.

No utilizar diseños excesivamente cargados.

Utilizar componentes reutilizables.

Mantener una estructura visual coherente en todas las páginas.

---

## 7. Accesibilidad

El sitio debe seguir buenas prácticas de accesibilidad:

- Textos alternativos para imágenes.
- Contraste adecuado.
- Botones claramente identificables.
- Formularios con etiquetas.
- Navegación mediante teclado.
- Uso correcto de HTML semántico.
- Atributos ARIA cuando sean necesarios.
- No depender únicamente del color para comunicar información.

---

## 8. Arquitectura

Mantener separadas las responsabilidades del frontend y backend.

Frontend:
- Componentes
- Páginas
- Servicios
- Hooks
- Estilos
- Recursos

Backend:
- Rutas
- Controladores
- Modelos
- Middleware
- Configuración
- Conexión a MongoDB

Evitar colocar toda la lógica en un único archivo.

---

## 9. API

La API debe utilizar una estructura REST.

Ejemplos:

GET    /api/habitaciones
POST   /api/habitaciones
PUT    /api/habitaciones/:id
DELETE /api/habitaciones/:id

GET    /api/reservas
POST   /api/reservas
PUT    /api/reservas/:id
DELETE /api/reservas/:id

GET    /api/clientes
POST   /api/clientes
PUT    /api/clientes/:id
DELETE /api/clientes/:id

---

## 10. Seguridad

Nunca guardar contraseñas en texto plano.

Utilizar variables de entorno para información sensible.

No colocar contraseñas, claves API o credenciales directamente
en el código.

Validar los datos recibidos desde el frontend.

Proteger las rutas administrativas.

Utilizar autenticación y autorización cuando corresponda.

---

## 11. Base de datos

La base de datos principal será MongoDB.

Las colecciones principales podrán ser:

- usuarios
- habitaciones
- reservas
- clientes
- servicios
- promociones

Antes de crear nuevas colecciones, revisar si la información puede
integrarse correctamente en una colección existente.

---

## 12. Reglas para modificar el código

Antes de realizar cambios importantes:

1. Revisar la estructura existente.
2. Identificar archivos relacionados.
3. Evitar eliminar funcionalidades que ya funcionan.
4. No modificar archivos innecesariamente.
5. Mantener compatibilidad con el código existente.
6. Explicar los cambios importantes.
7. Comprobar que no existan errores después de modificar el código.

No crear archivos duplicados sin necesidad.

No instalar dependencias nuevas si no son necesarias.

---

## 13. Forma de trabajo con Claude Code

Antes de programar una funcionalidad nueva:

- Revisar primero el proyecto.
- Explicar brevemente qué se va a modificar.
- Realizar cambios de forma organizada.
- Revisar posibles errores.
- Indicar cómo probar la funcionalidad.

Si existe un error, analizar primero la causa antes de cambiar
varios archivos.

No reemplazar código funcional sin una razón clara.

---

## 14. Calidad del código

El código debe ser:

- Claro
- Ordenado
- Mantenible
- Modular
- Reutilizable
- Comentado únicamente cuando sea necesario

Evitar código repetido.

Utilizar nombres descriptivos para variables, funciones y componentes.

---

## 15. Idioma

La interfaz del usuario debe estar en español.

Los textos visibles para los clientes del hotel deben ser claros,
profesionales y naturales.

---

## 16. Regla importante

Este es un proyecto real de desarrollo para el HOTEL V Y C.

No realizar cambios grandes de arquitectura, tecnologías o estructura
sin explicar primero por qué son necesarios.

Priorizar siempre:

1. Funcionamiento.
2. Seguridad.
3. Accesibilidad.
4. Experiencia del usuario.
5. Mantenibilidad.
6. Diseño profesional.

---

## 17. Antes de finalizar una tarea

Verificar:

- Que el código compile.
- Que no haya errores evidentes.
- Que las rutas funcionen.
- Que los formularios funcionen.
- Que el diseño responsive no se haya afectado.
- Que las funcionalidades existentes continúen funcionando.