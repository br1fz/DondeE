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

## Guía de Documentación en esta Carpeta

- [`Historias_de_Usuario_DondeE.md`](Historias_de_Usuario_DondeE.md): Especificación completa de las 8 Historias de Usuario (`HU-01` a `HU-08`), reglas, máquinas de estado y criterios Gherkin.
- [`Documentacion_API_REST.md`](Documentacion_API_REST.md): Contratos REST finales, autenticación por cookie `HttpOnly`, RBAC de 4 roles, SQL parametrizado y ejemplos.
- [`Control3_Seleccion_Servicio_Nube_DondeE.md`](Control3_Seleccion_Servicio_Nube_DondeE.md): Selección del servicio cloud **Resend**, cálculos de carga, Patrón Adapter y arquitectura Vercel.
- [`Analisis_Migracion_NoSQL_MongoDB.md`](Analisis_Migracion_NoSQL_MongoDB.md): Modelado documental MongoDB Atlas y transformación de las 10 consultas SQL a MQL / Pipelines.
- [`Informe_DondeE/main.tex`](Informe_DondeE/main.tex): Informe Técnico Final completo compilable en Overleaf (con diagramas vectoriales TikZ y mockups actualizados).

---

## Equipo de Desarrollo

Proyecto desarrollado para **ICI 324 - Bases de Datos y Programación Web** — **Universidad de Valparaíso (2026)**:
- **Martín Araya Riquelme**
- **Jorge Bahamondes Amador**
- **Bruno Díaz Fernández**

