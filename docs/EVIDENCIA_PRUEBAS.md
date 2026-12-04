# Evidencia de Pruebas Funcionales — Proyecto Hotel VYC

- **Proyecto:** Plataforma Web y Sistema Administrativo Hotel VYC (Pasto, Nariño)
- **Programa:** SENA — Técnico en Programación de Software
- **Fecha de ejecución:** 2026-12-04
- **Entorno verificado:** Node.js v24.19.0 · Express.js 4.21 · MongoDB local (`hotel_vyc`)
- **Comando reproducible:** `npm test` (`node backend/tests/pruebas-funcionales.js`)

---

## 1. Matriz de Cumplimiento frente a las Observaciones del Instructor

| # | Requerimiento de Mejora | Solución Implementada | Archivo(s) Clave | Resultado |
|---|---|---|---|---|
| 1 | **Gestión de reservas sin traslape (incluyendo reactivación de canceladas)** | Se centralizó la validación `verificarConflictoHabitaciones()` para `POST /api/reservas`, `POST /api/pagos/crear-pago`, `POST /api/turnos/venta`, `PATCH /api/reservas/:id` y `PATCH /api/reservas/:id/estado`. Al intentar reactivar o confirmar una reserva cancelada cuando otra ocupa esas habitaciones y fechas, el sistema responde `409 Conflict` (`HABITACIONES_NO_DISPONIBLES`). | `backend/config/habitaciones.js`, `backend/routes/reservas.js`, `backend/routes/pagos.js` | **APROBADA** |
| 2 | **Ventas e inventario atómicos (venta fallida no altera stock ni caja)** | `POST /api/turnos/venta` pre-valida todos los productos (consolidando duplicados), existencias, habitación, capacidad y tarifas antes de escribir en MongoDB. Además aplica descuento condicional (`stock: { $gte: cantidad }`) y ejecuta **rollback automático** de existencias y reservas si ocurre cualquier error. | `backend/routes/turnos.js` | **APROBADA** |
| 3 | **Anulación aislada 1 a 1 de ventas** | El modelo `Venta` almacena directamente la referencia exacta `reserva` (`ObjectId`) y `codigoReserva`. `DELETE /api/turnos/venta/:id` elimina atómicamente solo esa venta (evitando doble anulación), restituye solo el stock de sus ítems, elimina únicamente su reserva vinculada y actualiza los saldos de caja del turno correspondiente. | `backend/models/Venta.js`, `backend/routes/turnos.js` | **APROBADA** |
| 4 | **Validaciones estrictas (habitaciones, capacidad, tarifas y cantidades)** | Se valida existencia contra el catálogo oficial de 30 habitaciones (`101-106`, `201-208`, `301-308`, `401-408`), capacidad máxima (`2` sencilla, `4` doble), noches enteras `1..365`, tarifas numéricas `> 0`, cantidades enteras `>= 1` e identificadores `ObjectId` válidos. | `backend/config/habitaciones.js`, `backend/routes/turnos.js`, `backend/routes/inventario.js`, `backend/routes/reservas.js` | **APROBADA** |
| 5 | **Seguridad y permisos por rol** | `recepcionista` solo puede consultar inventario y anular ventas de su propio turno abierto; crear/editar productos o ajustar stock manualmente (`POST/PUT/PATCH /api/inventario`) y consultar usuarios/contactos quedan restringidos a `propietario` y `administrador` (`403 Forbidden`). | `backend/routes/inventario.js`, `backend/routes/turnos.js`, `backend/routes/contacto.js` | **APROBADA** |
| 6 | **Recuperación de contraseña y formulario de contacto completos** | Se implementó `POST /api/auth/restablecer-password` con validación de token y expiración + interfaz en los 3 portales de login, y `POST/GET /api/contacto` persistido en MongoDB (`mensajes_contacto`) conectado a `frontend/contacto.html`. | `backend/controllers/auth.controller.js`, `backend/routes/contacto.js`, `backend/models/MensajeContacto.js`, `frontend/contacto.html` | **APROBADA** |
| 7 | **Reducción de duplicidad y documentación** | Se eliminó la duplicidad del catálogo de habitaciones y de los 5 archivos HTML repetidos fuera de `frontend/sistema/`, dejando una única fuente de verdad servida por `server.js`, y se documentó la instalación, configuración y ejecución en `README.md`. | `backend/config/habitaciones.js`, `backend/server.js`, `README.md` | **APROBADA** |

---

## 2. Evidencia de Ejecución Real (`npm test`)

```text
===============================================================
  HOTEL VYC - SUITE DE PRUEBAS FUNCIONALES AUTOMATIZADAS
===============================================================

  [PASS] 1. Conexión al servidor y MongoDB (/api/health y /api/habitaciones) (76 ms) -> MongoDB=conectado, habitaciones=30
  [PASS] 2. Inicio de sesión JWT (propietario y recepcionista) (325 ms) -> Tokens JWT emitidos correctamente
  [PASS] 3. Gestión de reservas: crear, bloquear doble reserva y bloquear reactivación conflictiva (107 ms) -> Doble reserva (409) y reactivación de cancelada en conflicto (409) bloqueadas
  [PASS] 4. Validaciones estrictas (habitación inexistente, capacidad, tarifas y cantidades) (138 ms) -> Habitación #999, exceso capacidad y tarifa negativa rechazadas (400)
  [PASS] 5. Ventas e inventario: venta fallida NO modifica existencias ni caja (62 ms) -> Stock intacto (10 y 2) y caja intacta ($50.000) tras ventas rechazadas
  [PASS] 6. Anulación aislada de venta (restituye inventario, caja y solo su reserva) (161 ms) -> Venta 1 anulada (stock 10, reserva liberada, caja $50.000); Venta 2 intacta ($5.000 Nequi)
  [PASS] 7. Seguridad por roles, recuperación de contraseña y formulario de contacto (953 ms) -> Permisos 403 verificados, contraseña restablecida y contacto guardado en MongoDB

===============================================================
  RESULTADO FINAL: 7/7 PRUEBAS APROBADAS
===============================================================
```

---

## 3. Cómo Reproducir las Pruebas en Cualquier Equipo

1. Iniciar MongoDB y el servidor backend:
   ```bash
   npm start
   ```
2. En otra terminal, ejecutar la suite automatizada:
   ```bash
   npm test
   ```
Todos los registros creados durante la prueba se eliminan automáticamente en el bloque `finally` al finalizar, manteniendo intacta la base de datos de producción del hotel.
