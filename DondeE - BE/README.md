# DondeE - Backend (BE)

API RESTful serverless con **arquitectura híbrida simultánea (PostgreSQL Cloud + MongoDB Atlas)**, autenticación JWT en **cookies `HttpOnly`**, OAuth 2.0 con Google y envío transaccional de entradas QR mediante **Resend**. Desarrollada con **Node.js v20+, Express 5 y TypeScript**.

---

## Características Principales (Versión Final)

1. **Persistencia Híbrida Simultánea (PostgreSQL + MongoDB Atlas)**:
   - **PostgreSQL Cloud (Supabase / Neon)**: Custodia identidades, Google OAuth, medios de pago tokenizados, documentación legal ultraligera (`SHA-256`), ciclo de vida de eventos, reservas ACID (`FOR UPDATE`), boletos `entrada_qr`, notificaciones y reseñas verificadas. Todas las sentencias usan **SQL parametrizado/enmascarado (`$1, $2, ...`)** en [`PostgresRepository.ts`](src/repositories/PostgresRepository.ts).
   - **MongoDB Atlas (`dondee_db`)**: Opera en paralelo para búsquedas geoespaciales (`2dsphere` GeoJSON `Point [lng, lat]`), cartelera rápida, `resenas[]` embebidas y Aggregation Pipelines (`$group`, `$lookup`, `$expr`).
2. **Autenticación Segura por Cookie `HttpOnly` y RBAC de 4 Roles**:
   - Contraseñas con `bcryptjs` (10 rondas), soporte **Google OAuth 2.0** real y verificación de JWT contra la base de datos relacional en [`authMiddleware.ts`](src/middleware/authMiddleware.ts).
   - Roles: `CLIENTE`, `HOST` (*Administrador de Local* en UI), `VALIDADOR` (puerta de recinto) y `ADMIN` (*Administrador Global*).
   - Cero exposición de contraseñas, hashes o tokens en navegador o logs de consola.
3. **Resend Cloud API con Patrón Adapter (`IMailProvider`)**:
   - Despacho de códigos QR únicos en menos de 60 segundos (`SLA < 1 min`), notificaciones de aprobación/rechazo al `HOST`, correo de cancelación con instrucciones de reembolso externo y alertas de `Evento Cancelado` al `ADMIN`.
4. **Reglas de Negocio `HU-01` a `HU-08`**:
   - Boleterías `NATIVO_DONDEE`, `HIBRIDO` y `EXTERNO` (marcando registros externos como `Asistido (Sin verificación)`).
   - Reseñas restringidas a asistentes verificados (`ASISTIDA`) tras eventos `REALIZADO` (máx. 150 palabras, bloqueadas al dueño).
   - Tarjetas Sandbox tokenizadas (`FISICA`/`VIRTUAL`, máx. 5 por cliente, sin PAN/CVV).

---

## Catálogo Resumido de Endpoints REST

| Método | Endpoint | Acceso | Propósito |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Público | Estado simultáneo de PostgreSQL, MongoDB Atlas y métricas |
| `POST` | `/api/auth/register` | Público | Registro con email, teléfono opcional y hash `bcrypt` |
| `POST` | `/api/auth/login` | Público | Autenticación y emisión de JWT en cookie `HttpOnly` |
| `POST` | `/api/auth/google` | Público | Login o vinculación real con Google OAuth 2.0 |
| `GET` | `/api/auth/me` | Autenticado | Valida cookie `dondee_session` contra PostgreSQL |
| `POST` | `/api/auth/logout` | Autenticado | Cierra sesión limpiando cookie `HttpOnly` |
| `GET` | `/api/search` | Público | Búsqueda multi-entidad (sectores, eventos aprobados, locales) |
| `GET` | `/api/venues` / `near` | Público | Catálogo y búsqueda geoespacial `2dsphere` |
| `GET` | `/api/events` | Público | Cartelera activa (`APROBADO`) con cupos en tiempo real |
| `GET/POST/DEL` | `/api/payment-methods` | `CLIENTE` | Tarjetas Sandbox tokenizadas (máx. 5, sin PAN/CVV) |
| `POST` | `/api/reservations` | `CLIENTE` | Compra ACID + QR único (o registro `Asistido`) + email Resend |
| `GET` | `/api/reservations/my` | `CLIENTE` | Billetera digital de entradas del usuario autenticado |
| `GET` | `/api/reservas/:id/resend-qr` | `CLIENTE` | Reenvío inmediato de ticket QR vía Resend (`< 60s`) |
| `GET/POST/PUT/DEL` | `/api/reviews` | Público / `CLIENTE` | Reseñas verificadas ($\le 150$ pal.) con verificación en puerta |
| `POST/PATCH` | `/api/host/*` | `HOST` | Alta local (ficha SHA-256), crear evento `CREANDO`, cierre 0, `REALIZADO`/`CANCELADO` |
| `POST` | `/api/validator/scan` | `VALIDADOR` | Escaneo QR en puerta del recinto (`VIGENTE` → `ASISTIDA`) |
| `PATCH` | `/api/admin/venues/:id/validate` | `ADMIN` | Aprobación/rechazo de recintos + alerta dual |
| `PATCH` | `/api/admin/events/:id/validate` | `ADMIN` | Aprobación de eventos validando `evento.aforo_total <= recinto.aforo_total` |
| `GET` | `/api/notifications` | Autenticado | Bandeja de alertas in-app del usuario/host/admin |
| `GET` | `/api/analytics/*` & `top-rated` & `almost-sold-out` & `inactive` | Mixto / `ADMIN` | Pipelines de agregación NoSQL (`$group`, `$expr`, `$lookup`) |

Documentación detallada en [Documentacion_API_REST.md](../Documentos/Documentacion_API_REST.md).

---

## Instalación y Variables de Entorno

Configurar `.env` tomando como plantilla [`.env.example`](.env.example):
- `DATABASE_URL` (PostgreSQL Cloud Supabase/Neon)
- `MONGODB_URI` y `MONGODB_DBNAME` (MongoDB Atlas)
- `JWT_SECRET` (secreto HMAC para cookie `HttpOnly`)
- `RESEND_API_KEY` y `RESEND_FROM_EMAIL` (envío de QR y notificaciones)
- `GOOGLE_CLIENT_ID` (validación de ID Token OAuth 2.0)
- `ALLOWED_ORIGINS` (dominios frontend en Vercel / desarrollo)

```bash
cd "DondeE - BE"
npm install
npm run build
npm start
```

Para desarrollo local, el puerto por defecto es `process.env.PORT || 3001`; en producción corre como Serverless Function en **Vercel**.

### Carga inicial de datos de demostración

Para poblar Atlas y PostgreSQL con los locales y eventos de demostración, configura `MONGODB_URI`, `MONGODB_DBNAME` y `DATABASE_URL` en el `.env` local del backend. No compartas esos valores ni los subas al repositorio.

Desde `DondeE - BE`, ejecuta primero el preflight de solo lectura y, si no informa conflictos, confirma la carga:

```bash
npm run seed:demo
npm run seed:demo -- --apply
```

La carga inserta locales/eventos demo en ambas bases, limita el aforo de eventos a la capacidad de su local y no borra ni importa usuarios o reservas. No la ejecutes para una boletería real: los eventos incluidos son datos de demostración.

