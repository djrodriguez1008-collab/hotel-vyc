# Hotel VYC — Plataforma Web y Sistema Administrativo

Sistema web full-stack para el **Hotel VYC** (frente al Parque de San Miguel, Pasto, Nariño, Colombia), desarrollado como proyecto productivo del SENA (Técnico en Programación de Software).

Permite a los huéspedes conocer el hotel, consultar disponibilidad real de sus **30 habitaciones**, solicitar reservas y enviar mensajes de contacto; y al personal interno gestionar **reservas, usuarios por rol, inventario, ventas de mostrador y turnos con arqueo de caja**.

---

## Arquitectura y Tecnologías

- **Frontend:** HTML5 semántico, CSS3 responsive, JavaScript (ES6+), accesibilidad (alto contraste, cambio de tamaño de fuente y lectura en voz alta).
- **Backend:** Node.js + Express.js (API REST).
- **Base de Datos:** MongoDB + Mongoose ODM.
- **Seguridad:** Autenticación con JWT (`jsonwebtoken`), contraseñas encriptadas con `bcryptjs`, variables de entorno (`dotenv`) y control de permisos por rol (`propietario`, `administrador`, `recepcionista`).

```text
hotel-vyc/
├── backend/
│   ├── config/
│   │   └── habitaciones.js       # Catálogo oficial de 30 habitaciones y validación de conflictos
│   ├── controllers/
│   │   └── auth.controller.js    # Login, recuperación y restablecimiento de contraseña
│   ├── middleware/
│   │   └── verificarToken.js     # Verificación JWT y estado activo del usuario
│   ├── models/                   # Esquemas Mongoose (Usuario, Reserva, Pago, Producto, Turno, Venta, MensajeContacto)
│   ├── routes/                   # Rutas REST (/auth, /usuarios, /reservas, /pagos, /inventario, /turnos, /contacto)
│   ├── tests/
│   │   └── pruebas-funcionales.js # Suite automatizada de pruebas funcionales
│   ├── .env.example              # Plantilla de variables de entorno
│   └── server.js                 # Servidor principal Express + archivos estáticos
├── frontend/
│   ├── index.html, habitaciones.html, servicios.html, normas.html, reservas.html, contacto.html
│   ├── css/, img/, js/
│   └── sistema/                  # Única fuente de verdad para portales privados (Gerencia y Recepción)
├── docs/
│   └── EVIDENCIA_PRUEBAS.md      # Reporte documentado de pruebas funcionales ejecutadas
└── package.json
```

---

## Requisitos Previos

- **Node.js** v18 o superior.
- **MongoDB Community Server** en ejecución local (`mongodb://127.0.0.1:27017`) o una URI de **MongoDB Atlas**.

---

## Instalación y Configuración

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/djrodriguez1008-collab/hotel-vyc.git
   cd hotel-vyc
   ```

2. **Instalar dependencias del backend:**
   ```bash
   cd backend
   npm install
   ```

3. **Configurar variables de entorno:**
   Copia `backend/.env.example` como `backend/.env` y ajusta tus valores:
   ```env
   PORT=3000
   MONGO_URI=mongodb://127.0.0.1:27017/hotel_vyc
   JWT_SECRET=tu_clave_secreta_segura
   NODE_ENV=development
   ```
   *(El archivo `backend/.env` está excluido en `.gitignore` y nunca debe subirse al repositorio).*

4. **Crear cuentas iniciales (opcional si la base de datos está vacía):**
   ```bash
   node backend/crearPropietario.js
   node backend/crearRecepcionista.js
   ```

---

## Ejecución del Proyecto

Desde la raíz del proyecto:
```bash
npm start
```
El servidor iniciará en `http://localhost:3000` y confirmará la conexión con MongoDB.

### Portales Disponibles
- **Sitio público:** `http://localhost:3000/`
- **Reservas en tiempo real:** `http://localhost:3000/reservas.html`
- **Formulario de contacto:** `http://localhost:3000/contacto.html`
- **Portal de Gerencia (Propietario / Administrador):** `http://localhost:3000/gerencia`
- **Portal de Recepción (Turnos, Ventas y Caja):** `http://localhost:3000/recepcion`
- **Estado del sistema y MongoDB:** `http://localhost:3000/api/health`

---

## API REST Principal

| Módulo | Endpoints | Control de Acceso |
|---|---|---|
| **Salud y Catálogo** | `GET /api/health`, `GET /api/habitaciones` | Público |
| **Autenticación** | `POST /api/auth/login`, `POST /api/auth/recuperar-password`, `POST /api/auth/restablecer-password` | Público |
| **Reservas** | `GET /api/reservas/disponibilidad`, `POST /api/reservas` | Público |
| **Gestión Reservas** | `GET /api/reservas`, `PATCH /api/reservas/:id`, `PATCH /api/reservas/:id/estado`, `PATCH /api/reservas/:id/pago` | Personal autenticado |
| **Pagos** | `POST /api/pagos/crear-pago` | Público |
| **Inventario** | `GET /api/inventario` (personal), `POST/PUT/PATCH /api/inventario` | Solo Propietario / Administrador |
| **Turnos y Ventas** | `GET /api/turnos/activo`, `POST /abrir`, `POST /venta`, `DELETE /venta/:id`, `POST /cerrar`, `GET /historial` | Personal autenticado (anulación aislada por turno) |
| **Usuarios** | `GET/POST/PATCH/DELETE /api/usuarios`, `PUT /api/usuarios/propietario/transferir` | Propietario / Administrador |
| **Contacto** | `POST /api/contacto` (público), `GET /api/contacto` | Solo Propietario / Administrador |

---

## Pruebas Funcionales Automatizadas

Con MongoDB activo y el servidor ejecutándose en `http://localhost:3000`, ejecuta:

```bash
npm test
```

La suite ([backend/tests/pruebas-funcionales.js](backend/tests/pruebas-funcionales.js)) verifica de extremo a extremo y limpia sus datos de prueba automáticamente:
1. Conexión activa con MongoDB (`/api/health`).
2. Creación de reserva, rechazo `409` por traslape de fechas y **bloqueo `409` al intentar reactivar una reserva cancelada cuando otra ocupa esas fechas**.
3. Validaciones estrictas de habitaciones inexistentes, capacidad máxima, tarifas y cantidades inválidas.
4. Apertura de turno, venta exitosa, y **rollback atómico** ante venta fallida (sin modificar existencias, caja ni reservas).
5. **Anulación aislada 1 a 1** (anular una venta restituye únicamente su stock, su reserva asociada y sus saldos de caja, dejando intactas otras ventas).
6. Seguridad por roles, recuperación/restablecimiento de contraseña y formulario de contacto.

Consulta los resultados completos en [`docs/EVIDENCIA_PRUEBAS.md`](docs/EVIDENCIA_PRUEBAS.md).
