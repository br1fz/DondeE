# DondeE - Frontend (FE)

Aplicación web SPA para **DondeE**, plataforma geo-social nocturna desarrollada con **React 19, TypeScript, Tailwind CSS v4, Leaflet y Vite**, desplegada en **Vercel Edge Network** y enfocada en la cartelera formal de **Valparaíso**, **Viña del Mar** y **Santiago**.

---

## Características Integradas (Versión Final)

### Interfaz adaptable
- La interfaz se ajusta automáticamente al ancho disponible: ocupa la pantalla en móviles y se centra con un ancho máximo cómodo en escritorio. No hace falta elegir manualmente un modo de dispositivo.

### 1. Exploración Cartográfica Libre y Filtros Geoespaciales (`HU-02`)
- **Inicio Multi-Ciudad**: Permite iniciar centrado en **Valparaíso**, **Viña del Mar** o **Santiago**, navegar libremente con teselas Dark Matter, controlar escala de zoom y configurar radio territorial (`3 km`, `8 km`, `15 km`, `30 km`, `50 km`, `Sin Límite`).
- **Búsqueda Multi-Entidad Conectada (`GET /api/search`)**: Localidades con vuelo animado (`flyTo`), eventos activos (`APROBADO`) y recintos validados con aforo en vivo.

### 2. Autenticación Real, Cookie `HttpOnly` y Google OAuth 2.0 (`HU-01`, `HU-02`)
- **Modal Unificado (`AuthModal.tsx`)**: Accesible al pulsar cualquier burbuja del mapa sin sesión o el botón de perfil; ofrece pestañas de **Iniciar Sesión**, **Crear Cuenta** (reglas de contraseña visibles WCAG AA + teléfono opcional) y **Vincular Google / Teléfono**.
- **Seguridad Total en Cliente**: Todas las peticiones usan `credentials: 'include'` para transportar la cookie `HttpOnly` de sesión; jamás se muestran contraseñas ni tokens JWT en pantalla, consola o almacenamiento del navegador.

### 3. Boleterías, Tarjetas Sandbox y Billetera QR (`HU-03`, `HU-04`)
- **Flujo Dual de Boletería (`ReservationScreen.tsx`)**: Soporta pago directo en DondeE (`NATIVO_DONDEE` / `HIBRIDO`) o redirección externa segura (`Passline`, `Puntoticket`, `Ticketmaster`, `Ticketek`, `Toliv Pay`) registrando el intento como `Asistido (Sin verificación)`.
- **Tarjetas Tokenizadas**: Gestión de hasta **5 tarjetas** (`FISICA`/`VIRTUAL`) sin solicitar ni mostrar PAN completo ni CVV.
- **Billetera Digital**: Muestra cada código QR único asociado a la entrada y botón de reenvío instantáneo vía **Resend** (`< 60s`).

### 4. Reseñas Verificadas (`HU-05`)
- El modal de reseña solo se habilita para asistentes cuya entrada tenga estado **`ASISTIDA`** en un evento marcado como **`REALIZADO`** (máximo 150 palabras, 1 reseña editable/eliminable por usuario y recinto; bloqueado para el dueño del local).

### 5. Paneles por Rol: `HOST`, `VALIDADOR` y `ADMIN` (`HU-06`, `HU-07`, `HU-08`)
- **Administrador de Local (`HostDashboardModal.tsx`, rol `HOST`)**:
  - Alta de locales con carga ultraligera de documentos (cálculo local de huella **SHA-256** + ficha resumen `< 1 KB` sin subir archivos pesados a Vercel).
  - Selección de modalidad (`NATIVO_DONDEE`, `HIBRIDO`, `EXTERNO`).
  - Ciclo de vida de eventos (`CREANDO` → `APROBADO` → `REALIZADO` / `CANCELADO`), verificación al alcanzar 0 cupos y notificación de cancelación con correo de reembolso externo.
- **Validador de Puerta (`VALIDADOR`)**: Vista ágil para escanear o ingresar códigos QR de entradas y confirmar ingresos (`VIGENTE` → `ASISTIDA`).
- **Administrador Global (`AdminDashboardModal.tsx`, rol `ADMIN`)**: Aprobación de recintos (`PENDIENTE`) y eventos validando aforo máximo, bandeja de alertas (incluyendo `Evento Cancelado`) y monitor de salud simultánea PostgreSQL + MongoDB Atlas.

---

## Ejecución y Despliegue en Nube

- **Despliegue Cloud (Vercel):** Las peticiones `/api/*` apuntan al backend serverless en el mismo dominio (`credentials: 'include'`), sin referencias hardcodeadas a `localhost`.
- **Desarrollo Local:**

```bash
cd "DondeE - FE"
npm install
npm run dev
```

