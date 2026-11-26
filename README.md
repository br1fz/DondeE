# Proyecto: DondeE (Versión Final)

**DondeE** es una plataforma web *full-stack* en la nube con enfoque geo-social diseñada para dinamizar la vida nocturna formal y segura en **Valparaíso**, **Viña del Mar** y **Santiago**. Opera bajo una **arquitectura híbrida simultánea** (**PostgreSQL Cloud** + **MongoDB Atlas**), autenticación mediante **cookies `HttpOnly` con JWT** (más **Google OAuth 2.0**), envío transaccional de entradas QR y notificaciones vía **Resend**, y despliegue productivo en **Vercel**.

---

## Contexto Académico

- **Asignatura:** ICI 324 - Bases de Datos y Programación Web
- **Carrera:** Ingeniería Civil Informática — Universidad de Valparaíso
- **Grupo 2:** Martín Araya Riquelme, Jorge Bahamondes Amador, Bruno Díaz Fernández
- **Periodo:** Segundo Semestre 2026 — **Entrega Final**

---

## Características Principales (HU-01 a HU-08)

### 1. Mapa Interactivo Libre y Gatillo Unificado de Autenticación (`HU-01`, `HU-02`)
- **Exploración Sin Fricción**: Al ingresar por primera vez, el mapa centra la vista en **Valparaíso**, **Viña del Mar** o **Santiago**, permitiendo explorar eventos y locales libremente con teselas oscuras CartoDB, filtros por radio (`3 km` a `50 km` / `Sin Límite`), categoría y búsqueda multi-entidad (`GET /api/search`).
- **Inicio de Sesión y Registro Real**: Al seleccionar una burbuja de evento o tocar el icono de perfil se abre el modal unificado (**Iniciar Sesión / Crear Cuenta / Vincular**), compatible con correo + contraseña (`bcrypt`), teléfono opcional y **Google OAuth 2.0 real**.
- **Sesión Blindada (`HttpOnly`)**: El token JWT viaja exclusivamente en una cookie `HttpOnly; Secure; SameSite=Lax` verificada contra PostgreSQL; jamás se exponen contraseñas ni tokens en el DOM, almacenamiento local ni consola.

### 2. Reservas, Boleterías Externas, Tarjetas Tokenizadas y QR (`HU-03`, `HU-04`)
- **Boletería Nativa, Híbrida o Externa**: Los locales pueden operar con entradas nativas DondeE, modo híbrido o redirección segura hacia **Passline, Puntoticket, Ticketmaster, Ticketek o Toliv Pay**. Las derivaciones externas se registran bajo la categoría **`Asistido (Sin verificación)`**.
- **Control Anti-Sobreventa y QR Único**: Transacciones ACID en PostgreSQL (`SELECT ... FOR UPDATE`) sincronizadas con MongoDB Atlas. Por defecto genera **1 código QR único por entrada** (con soporte consolidado) y lo despacha por correo vía **Resend en < 60 segundos** (`IMailProvider` + `ResendMailAdapter`).
- **Tarjetas Sandbox Tokenizadas**: Permite guardar hasta **5 tarjetas** (`FISICA` o `VIRTUAL`, compatible con Webpay Oneclick Sandbox) sin almacenar PAN ni CVV ni devolver `card_token` al navegador.

### 3. Reseñas Exclusivas para Asistentes Verificados (`HU-05`)
- Solo usuarios cuya entrada haya sido validada en puerta (**`ASISTIDA`**) y cuyo evento esté marcado como **`REALIZADO`** pueden publicar **1 reseña editable/eliminable** por local (máximo **150 palabras**). Los propietarios del local tienen bloqueada la auto-reseña.

### 4. Gestión de Locales (`HOST`), Validación en Puerta (`VALIDADOR`) y Fiscalización (`ADMIN`) (`HU-06`–`HU-08`)
- **Administrador de Local (`HOST` en BD / "Administrador de Local" en UI)**:
  - Registra su local adjuntando **documentación legal ultraligera en Vercel** (**metadatos + huella criptográfica SHA-256 + ficha resumen < 1 KB**, sin binarios pesados).
  - Administra el ciclo completo de eventos: **`CREANDO` → `APROBADO` → `REALIZADO` / `CANCELADO`**.
  - Confirma cierre cuando el aforo llega a `0` cupos para retirar la burbuja del mapa, y al cancelar dispara notificación in-app + correo desde cuenta administrativa con instrucciones de **reembolso externo** (sin gestión financiera de reembolsos dentro de la app).
- **Validador de Puerta (`VALIDADOR`)**: Personal asignado a un recinto que escanea códigos QR y verifica la cantidad de entradas (`VIGENTE` → `ASISTIDA`).
- **Administrador Global (`ADMIN`)**: Aprueba/rechaza recintos (`PENDIENTE`) y eventos (`CREANDO`) exigiendo **`evento.aforo_total <= recinto.aforo_total`**, recibe alertas automáticas de **`Evento Cancelado`** y audita la salud simultánea de **PostgreSQL + MongoDB Atlas**.

---

## Stack Tecnológico Final

| Capa | Tecnologías y Estándares |
| :--- | :--- |
| **Frontend Cloud** | React 19, TypeScript, Tailwind CSS v4, Vite, Leaflet (`Vercel Global Edge Network`) |
| **Backend Serverless** | Node.js v20+, Express 5, TypeScript, `cookie-parser`, `jsonwebtoken`, `bcryptjs`, `qrcode` |
| **BD Relacional ACID** | **PostgreSQL Cloud (Supabase / Neon)** con **consultas SQL parametrizadas/enmascaradas (`$1, $2`)** |
| **BD NoSQL Geoespacial** | **MongoDB Atlas (Cluster 7.0+)** conectado en simultáneo (`2dsphere`, `resenas[]`, Pipelines MQL) |
| **Servicio Cloud Adicional** | **Resend API** (Patrón Adapter `IMailProvider`, SLA `< 60s` para QR y alertas de estado) |

---

## Variables de Entorno y Ejecución

Consulta las guías detalladas en [`DondeE - BE/README.md`](DondeE%20-%20BE/README.md) y [`DondeE - FE/README.md`](DondeE%20-%20FE/README.md).

```bash
# Backend (DondeE - BE)
cd "DondeE - BE"
npm install
npm run build
npm start

# Frontend (DondeE - FE)
cd "DondeE - FE"
npm install
npm run dev
```

En producción (**Vercel**), todas las URLs consumen rutas relativas `/api/*` configuradas mediante `vercel.json`, variables de entorno protegidas (`DATABASE_URL`, `MONGODB_URI`, `JWT_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`) y origen CORS restringido con `credentials: true`.

---

## Estructura del Repositorio

```text
DondeE/
├── README.md                                        # Documentación maestra (Versión Final)
├── docker-compose.yml                               # Orquestación local opcional (PostgreSQL/Mongo)
├── Documentos/
│   ├── README.md                                    # Espejo de documentación maestra
│   ├── Historias_de_Usuario_DondeE.md               # Especificación cerrada HU-01 a HU-08
│   ├── Documentacion_API_REST.md                    # Contratos REST, Cookie HttpOnly, RBAC y seguridad
│   ├── Control3_Seleccion_Servicio_Nube_DondeE.md   # Decisión cloud: Vercel + Resend + Híbrido
│   ├── Analisis_Migracion_NoSQL_MongoDB.md          # Modelo documental NoSQL y 10 consultas MQL
│   └── Informe_DondeE/
│       ├── main.tex                                 # Informe Técnico Final en LaTeX (Overleaf)
│       └── Control3_DondeE.tex                      # Informe Control 3 en LaTeX
├── DondeE - BD/
│   ├── database/                                    # Esquema DDL relacional, consultas SQL y seeds
│   └── nosql/                                       # Colecciones JSON canónicas (recintos, eventos, etc.)
├── DondeE - BE/
│   ├── src/
│   │   ├── interfaces/IMailProvider.ts              # Abstracción DIP para envío transaccional
│   │   ├── services/                                # AuthService, QrService, ResendMailAdapter
│   │   ├── middleware/authMiddleware.ts             # Verificación JWT Cookie HttpOnly + DB lookup
│   │   ├── repositories/PostgresRepository.ts       # SQL 100% parametrizado ($1, $2...)
│   │   ├── database.ts                              # Orquestación híbrida MongoDB + PostgreSQL
│   │   └── server.ts                                # API REST Express 5
│   ├── .env.example
│   └── package.json
└── DondeE - FE/
    ├── src/
    │   ├── api.ts                                   # Cliente HTTP con credentials: 'include'
    │   ├── screens/                                 # MapScreen, ReservationScreen
    │   ├── components/                              # AuthModal, HostDashboardModal, AdminDashboardModal, etc.
    │   ├── data/ & types/                           # Tipado estricto TypeScript
    └── package.json
```

---

## Equipo de Desarrollo

Proyecto desarrollado para **ICI 324 - Bases de Datos y Programación Web** — **Universidad de Valparaíso (2026)**:
- **Martín Araya Riquelme**
- **Jorge Bahamondes Amador**
- **Bruno Díaz Fernández**
