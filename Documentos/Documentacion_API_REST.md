# Documentacion Oficial de la API REST - DondeE (Versión Final)

**Proyecto:** DondeE — Plataforma Geo-Social de Vida Nocturna  
**Asignatura:** ICI 324 - Bases de Datos y Programacion Web (2026)  
**Institucion:** Universidad de Valparaiso / Escuela de Ingenieria Informatica  
**Grupo de Desarrollo:** Grupo 2 (Martin Araya, Jorge Bahamondes, Bruno Diaz)  
**Persistencia Híbrida Simultánea:** PostgreSQL Cloud (Supabase/Neon, SQL parametrizado `$1, $2`) + MongoDB Atlas Cluster 7.0+ (`2dsphere`)  
**Servidor & Cloud:** Node.js v20+, Express 5, TypeScript, Vercel Serverless, Resend API  
**Fecha:** Noviembre 2026  

---

## 1. Introduccion y Proposito de la API

La API REST de **DondeE** es una interfaz desacoplada orientada a recursos ejecutada en Vercel Serverless Functions que conecta la aplicacion cliente (Frontend React 19 + Leaflet) con nuestra **arquitectura de persistencia híbrida simultánea** (**PostgreSQL Cloud** + **MongoDB Atlas**) y el proveedor transaccional **Resend**.

### Proposito General:
- **Exploracion Urbana y Cartografica:** Proveer puntos de acceso de alto rendimiento para consultar recintos aprobados, eventos en estado `APROBADO` con cupos disponibles y sectores de Valparaiso, Viña del Mar y Santiago (`HU-02`).
- **Autenticación Segura con Cookies `HttpOnly` y Google OAuth 2.0:** Emitir y verificar sesiones JWT en cookies `HttpOnly; Secure; SameSite=Lax` contrastadas contra PostgreSQL (`HU-01`).
- **Geolocalizacion NoSQL de Precision:** Ejecutar consultas espaciales GeoJSON `Point [longitud, latitud]` en MongoDB Atlas (`2dsphere`, `$near`).
- **Gestion Transaccional ACID, Boleterias, Tarjetas y QR:** Garantizar reservas con bloqueo pesimista (`FOR UPDATE`) en PostgreSQL, soporte de modalidades `NATIVO_DONDEE`/`HIBRIDO`/`EXTERNO` (`Asistido sin verificación`), tarjetas Sandbox tokenizadas (`HU-04`), generacion de QR único y despacho Resend `< 60s` (`HU-03`).
- **Ciclo de Vida, Validación en Puerta y Reseñas Verificadas:** Flujo `CREANDO -> APROBADO -> REALIZADO/CANCELADO`, rol `VALIDADOR` (`VIGENTE -> ASISTIDA`), reseñas de asistentes verificados (`<= 150` palabras) y moderación global `ADMIN` (`HU-05`–`HU-08`).

---

## 2. Arquitectura de la API y Tecnologias Base

### 2.1 Stack Tecnologico
- **Entorno de Ejecucion:** Node.js v20+ / Vercel Serverless Functions.
- **Framework Web:** Express 5.x con TypeScript estricto, `cookie-parser`, `bcryptjs`, `jsonwebtoken`, `qrcode`, `resend`.
- **Drivers de Persistencia Simultáneos:** `pg` (PostgreSQL Cloud con **100% consultas parametrizadas `$1, $2`**) y `mongodb` (MongoDB Atlas Driver oficial).
- **Estructura Modular (`DondeE - BE/src/`):**
  - `server.ts`: Rutas REST, validacion de payloads y codigos HTTP.
  - `database.ts`: Orquestacion híbrida simultánea PostgreSQL + MongoDB Atlas.
  - `repositories/PostgresRepository.ts`: Consultas SQL parametrizadas/enmascaradas (`$1, $2...`) ACID.
  - `middleware/authMiddleware.ts`: Validacion JWT desde cookie `HttpOnly` + lookup en BD.
  - `services/AuthService.ts`, `QrService.ts`, `ResendMailAdapter.ts` e `interfaces/IMailProvider.ts` (Patrón Adapter / DIP).

### 2.2 Estrategia Híbrida Simultánea (PostgreSQL + MongoDB Atlas)
1. **PostgreSQL Cloud (Supabase / Neon):** Verdad transaccional ACID para identidades, Google OAuth, tarjetas Sandbox tokenizadas (`medio_pago_usuario`), documentación ultraligera SHA-256 (`documentacion_recinto`), eventos y estados (`evento`), reservas + `entrada_qr`, notificaciones (`notificacion`) y reseñas (`resena`).
2. **MongoDB Atlas Cluster (`dondee_db`):** Sincronizado en tiempo real para exploración geoespacial (`2dsphere`), búsquedas multi-entidad, reseñas embebidas (`recintos.resenas[]`) y Pipelines de Agregación analíticos.

---

## 3. Catalogo de Endpoints (Versión Final)

La API expone los endpoints originales de la rúbrica analítica más los endpoints transaccionales y administrativos de `HU-01` a `HU-08`:

| Metodo | Endpoint | Acceso | Proposito Principal | Categoria |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Público | Salud simultánea de PostgreSQL, MongoDB Atlas y métricas | Diagnostico |
| `POST` | `/api/auth/register` | Público | Registro email + password (`bcrypt`) + teléfono opcional (`HU-01`) | Auth |
| `POST` | `/api/auth/login` | Público | Autenticación y emisión de JWT en cookie `HttpOnly` (`dondee_session`) | Auth |
| `POST` | `/api/auth/google` | Público | Login o vinculación real con Google OAuth 2.0 (`HU-01`, `HU-02`) | Auth |
| `GET` | `/api/auth/me` | Autenticado | Verifica sesión cookie `HttpOnly` contra PostgreSQL | Auth |
| `POST` | `/api/auth/logout` | Autenticado | Cierra sesión limpiando la cookie `HttpOnly` | Auth |
| `GET` | `/api/search` | Público | Búsqueda multi-entidad (sectores, eventos `APROBADO`, recintos) | Busqueda |
| `GET` | `/api/venues` | Público | Catálogo de recintos aprobados, modalidad y reseñas embebidas | Recintos |
| `GET` | `/api/venues/near` | Público | Búsqueda geoespacial NoSQL por radio (`GeoJSON 2dsphere`) | Geoespacial |
| `GET` | `/api/events` | Público | Cartelera activa (`APROBADO`) con cupos en vivo | Eventos |
| `GET/POST/DEL` | `/api/payment-methods` | `CLIENTE` | Tarjetas Sandbox tokenizadas (máx. 5, `FISICA`/`VIRTUAL`, sin PAN) | Pagos (`HU-04`) |
| `POST` | `/api/reservations` | `CLIENTE` | Reserva ACID + QR único o registro `Asistido (Sin verificación)` + Resend | Transaccional |
| `GET` | `/api/reservations/my` | `CLIENTE` | Billetera digital de boletos QR y estado de asistencia | Billetera |
| `GET` | `/api/reservas/:id/resend-qr` | `CLIENTE` | Reenvío inmediato de código QR por correo vía Resend (`< 60s`) | Cloud Email |
| `GET` | `/api/reviews` | Público | Listado de reseñas verificadas globales o por local | Resennas |
| `POST/PUT/DEL` | `/api/reviews` | `CLIENTE` | Reseña ($\le 150$ pal.) exigiendo entrada `ASISTIDA` tras `REALIZADO` | Resennas (`HU-05`) |
| `POST` | `/api/host/venues` | `HOST` | Alta de recinto + ficha ultraligera SHA-256 + modo boletería | Host (`HU-06`) |
| `POST` | `/api/host/events` | `HOST` | Creación de evento en estado `CREANDO` (requiere aprobación `ADMIN`) | Host (`HU-07`) |
| `PATCH` | `/api/host/events/:id/status` | `HOST` | Confirma cierre en 0 cupos, marca `REALIZADO` o `CANCELADO` (+ emails) | Host (`HU-07`) |
| `POST` | `/api/validator/scan` | `VALIDADOR` | Validación QR en puerta del recinto (`VIGENTE -> ASISTIDA`) | Puerta (`HU-07`) |
| `PATCH` | `/api/admin/venues/:id/validate` | `ADMIN` | Aprueba/rechaza recintos pendientes + alerta dual | Admin (`HU-08`) |
| `PATCH` | `/api/admin/events/:id/validate` | `ADMIN` | Aprueba eventos validando `evento.aforo_total <= recinto.aforo_total` | Admin (`HU-08`) |
| `GET` | `/api/notifications` | Autenticado | Alertas in-app (aforo 0, aprobaciones, `Evento Cancelado`) | Notificaciones |
| `GET` | `/api/analytics/venues-summary` | `HOST`/`ADMIN` | Agregación NoSQL (`$group`): eventos, aforo y precio promedio | Analitica Rubrica |
| `GET` | `/api/venues/top-rated` | Público | Agregación NoSQL: Top 5 recintos mejor evaluados | Analitica Rubrica |
| `GET` | `/api/events/almost-sold-out` | Público | Expresión MQL (`$expr`): alerta de eventos con aforo `<= 20%` | Analitica Rubrica |
| `GET` | `/api/users/inactive` | `ADMIN` | Pipeline NoSQL (`$lookup`): usuarios sin compras registradas | Analitica Rubrica |
| `GET` | `/api/nosql/collections` | Público | Métricas y conteo de documentos por colección NoSQL | Diagnostico |

---

## 4. Detalle y Especificacion Tecnica por Endpoint

### 4.1 `GET /api/health`
- **Descripcion:** Informa la condicion operativa del servidor Express, el motor de base de datos activo (MongoDB Atlas o motor local JSON), la hora del sistema y el volumen de documentos cargados.
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/health HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK`):
```json
{
  "ok": true,
  "database": "connected",
  "engine": "MongoDB Atlas 7.0+ (NoSQL Cluster dondee_db / GeoJSON 2dsphere)",
  "now": "2026-10-09T18:45:00.000Z",
  "driver": "mongodb native driver",
  "venues_count": 42,
  "events_count": 126,
  "collections": [
    "recintos",
    "eventos",
    "usuarios",
    "reservas"
  ]
}
```

---

### 4.2 `GET /api/search`
- **Descripcion:** Realiza busquedas full-text y difusas sobre tres entidades simultaneamente: sectores/localidades urbanas, eventos nocturnos y recintos validados.
- **Parametros Query:**
  - `q` (string, opcional): Cadena de texto a buscar (ej: `cerro`, `techno`, `viña`, `rock`).
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/search?q=Alegre HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK`):
```json
{
  "venues": [
    {
      "id_recinto": 2,
      "nombre_local": "Cerveceria Altamira",
      "direccion": "Av. Elias 126, Cerro Alegre",
      "sector": "Cerro Alegre",
      "ciudad": "Valparaiso",
      "tipo": "pub",
      "lat": -33.0412,
      "lng": -71.6288,
      "patente_municipal": "VAL-PUB-2024-002",
      "estado_validacion": "APROBADO",
      "rating": 4.8,
      "reviews_count": 94,
      "aforo_total": 140,
      "aforo_disponible": 60,
      "precio_entrada": 5000
    }
  ],
  "events": [
    {
      "id_evento": 4,
      "titulo": "Degustacion Cerveza Artesanal y Jazz Manouche",
      "descripcion": "Cata guiada de 4 variedades Altamira maridadas con musica en vivo.",
      "fecha_hora": "2026-10-18T20:00:00.000Z",
      "precio_entrada": 12000,
      "categoria_musical": "Jazz / Acustico",
      "aforo_total": 90,
      "aforo_disponible": 35,
      "id_recinto": 2,
      "nombre_local": "Cerveceria Altamira",
      "direccion": "Av. Elias 126, Cerro Alegre",
      "ciudad": "Valparaiso",
      "sector": "Cerro Alegre",
      "artistas": ["Quinteto Gypsy Porteno"]
    }
  ],
  "sectors": [
    {
      "name": "Cerro Alegre",
      "city": "Valparaiso",
      "lat": -33.0412,
      "lng": -71.6288,
      "venuesCount": 3
    }
  ]
}
```

---

### 4.3 `GET /api/venues`
- **Descripcion:** Retorna la coleccion completa de los 42 recintos comerciales nocturnos distribuidos entre Valparaiso y Vinna del Mar, conteniendo las coordenadas GeoJSON, datos del host y resennas embebidas.
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/venues HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK` - Fragmento):
```json
[
  {
    "id_recinto": 1,
    "nombre_local": "El Huevo Club",
    "direccion": "Blanco 1386, Bellavista",
    "sector": "Bellavista / Av. Errazuriz",
    "ciudad": "Valparaiso",
    "tipo": "club",
    "lat": -33.0418,
    "lng": -71.6212,
    "patente_municipal": "VAL-ALC-2024-001",
    "estado_validacion": "APROBADO",
    "rating": 4.6,
    "reviews_count": 128,
    "aforo_total": 1200,
    "aforo_disponible": 450,
    "precio_entrada": 8000,
    "ubicacion": {
      "type": "Point",
      "coordinates": [-71.6212, -33.0418]
    },
    "host": {
      "id_usuario": 11,
      "nombre": "Administracion El Huevo SpA",
      "email": "contacto@elhuevo.cl"
    }
  }
]
```

---

### 4.4 `GET /api/venues/near`
- **Descripcion:** Consulta geoespacial NoSQL que localiza y ordena recintos por distancia utilizando el operador `$near` sobre el indice espacial `2dsphere` de MongoDB. En modo desconectado, calcula distancias geodesicas exactas mediante la formula de Haversine.
- **Parametros Query:**
  - `lng` (number, opcional, por defecto `-71.6245`): Longitud del punto de referencia.
  - `lat` (number, opcional, por defecto `-33.0425`): Latitud del punto de referencia.
  - `maxDistance` (number, opcional, por defecto `3000`): Radio maximo de busqueda en metros.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/venues/near?lng=-71.6245&lat=-33.0425&maxDistance=1500 HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_recinto": 6,
    "nombre_local": "El Internado Bar & Arte",
    "direccion": "Pasaje Dimalow 167, Cerro Alegre",
    "sector": "Cerro Alegre",
    "ciudad": "Valparaiso",
    "distancia_metros": 210,
    "rating": 4.7,
    "ubicacion": {
      "type": "Point",
      "coordinates": [-71.6265, -33.0425]
    }
  },
  {
    "id_recinto": 2,
    "nombre_local": "Cerveceria Altamira",
    "direccion": "Av. Elias 126, Cerro Alegre",
    "sector": "Cerro Alegre",
    "ciudad": "Valparaiso",
    "distancia_metros": 435,
    "rating": 4.8,
    "ubicacion": {
      "type": "Point",
      "coordinates": [-71.6288, -33.0412]
    }
  }
]
```

---

### 4.5 `GET /api/events`
- **Descripcion:** Obtiene los 126 eventos nocturnos del catalogo, incluyendo el estado de aforo en vivo (`aforo_disponible / aforo_total`), categorizacion musical, productora organizadora y proveedor de boletos.
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/events HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK` - Fragmento):
```json
[
  {
    "id_evento": 1,
    "titulo": "Noche de Techno Industrial Subterraneo",
    "descripcion": "Cuatro ambientes con DJs internacionales de Berlin y Santiago.",
    "fecha_hora": "2026-10-17T23:00:00.000Z",
    "precio_entrada": 12000,
    "categoria_musical": "Techno / Underground",
    "aforo_total": 600,
    "aforo_disponible": 140,
    "id_recinto": 1,
    "nombre_local": "El Huevo Club",
    "direccion": "Blanco 1386, Bellavista",
    "ciudad": "Valparaiso",
    "sector": "Bellavista / Av. Errazuriz",
    "ticket_provider": "Passline Chile",
    "hot": true,
    "artistas": ["DJ Klang", "Vortex Live", "Sara Valenzuela"]
  }
]
```

---

### 4.6 `GET /api/users`
- **Descripcion:** Entrega el listado de usuarios de la plataforma (Administradores, Clientes y Hosts/Organizadores). Por directriz de seguridad de datos, omite de forma estricta los campos sensibles como hashes de contrasennas (`password_hash`).
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/users HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_usuario": 1,
    "nombre": "Administrador General DondeE",
    "email": "admin@dondee.cl",
    "rol": "ADMIN",
    "fecha_registro": "2026-09-01T10:00:00.000Z"
  },
  {
    "id_usuario": 2,
    "nombre": "Valentina Morales",
    "email": "valen.morales@gmail.com",
    "rol": "CLIENTE",
    "fecha_registro": "2026-09-10T14:30:00.000Z"
  }
]
```

---

### 4.7 `GET /api/reviews`
- **Descripcion:** Consulta las opiniones sociales emitidas por los usuarios. Puede obtener todas las resennas globales o filtrar exclusivamente por el identificador del recinto anfitrion.
- **Parametros Query:**
  - `venueId` (number, opcional): Identificador del recinto (ej: `?venueId=1`).
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Solicitud:
```http
GET /api/reviews?venueId=1 HTTP/1.1
Host: localhost:3001
Accept: application/json
```

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_resena": 101,
    "calificacion": 5,
    "comentario": "Excelente ambiente en el subterraneo, la musica y el sonido estuvieron de nivel internacional.",
    "fecha": "2026-09-20T03:15:00.000Z",
    "usuario": {
      "id_usuario": 2,
      "nombre": "Valentina Morales"
    }
  }
]
```

---

### 4.8 `POST /api/reviews`
- **Descripcion:** Crea una nueva resenna con valoracion numerica de 1 a 5 estrellas. En MongoDB, realiza un operador `$push` al arreglo embebido `resenas` dentro del documento del recinto e incrementa el contador `reviews_count` con `$inc`.
- **Cuerpo de Solicitud (JSON):**
  - `rating` (number, obligatorio): Entero de 1 a 5.
  - `comment` (string, opcional): Texto explicativo de la experiencia.
  - `userId` (number, obligatorio): Identificador del usuario que publica.
  - `venueId` (number, obligatorio): Identificador del recinto calificado.
  - `userName` (string, opcional): Nombre legible del autor.
- **Codigos de Respuesta:** `201 Created` en exito; `400 Bad Request` si faltan campos obligatorios.

#### Ejemplo de Solicitud:
```http
POST /api/reviews HTTP/1.1
Host: localhost:3001
Content-Type: application/json

{
  "rating": 5,
  "comment": "La cocteleria y la vista panoramica son insuperables en Valparaiso.",
  "userId": 2,
  "venueId": 2,
  "userName": "Valentina Morales"
}
```

#### Ejemplo de Respuesta (`201 Created`):
```json
{
  "id_resena": 1728500200123,
  "calificacion": 5,
  "comentario": "La cocteleria y la vista panoramica son insuperables en Valparaiso.",
  "fecha": "2026-10-09T18:48:00.000Z",
  "usuario": {
    "id_usuario": 2,
    "nombre": "Valentina Morales"
  }
}
```

---

### 4.9 `POST /api/reservations`
- **Descripcion:** Registra una reserva formal de entradas. Realiza una operacion atomica que inserta el documento en la coleccion `reservas` y actualiza la coleccion `eventos` decrementando el campo `aforo_disponible` con `$inc: { aforo_disponible: -quantity }`.
- **Cuerpo de Solicitud (JSON):**
  - `userId` (number, obligatorio): ID del cliente que compra.
  - `eventId` (number, obligatorio): ID del evento a asistir.
  - `quantity` (number, obligatorio): Cantidad de entradas (ej: `1` a `10`).
  - `totalPaid` (number, opcional): Monto total pagado en CLP.
  - `userName` (string, opcional): Nombre del cliente.
- **Codigos de Respuesta:** `201 Created` en exito; `400 Bad Request` si los parametros requeridos no estan presentes.

#### Ejemplo de Solicitud:
```http
POST /api/reservations HTTP/1.1
Host: localhost:3001
Content-Type: application/json

{
  "userId": 3,
  "eventId": 1,
  "quantity": 2,
  "totalPaid": 24000,
  "userName": "Diego Silva"
}
```

#### Ejemplo de Respuesta (`201 Created`):
```json
{
  "id_reserva": 1728500350456,
  "fecha_reserva": "2026-10-09T18:50:00.000Z",
  "estado_pago": "PAGADO",
  "cantidad_entradas": 2,
  "total_pagado": 24000,
  "usuario": {
    "id_usuario": 3,
    "nombre": "Diego Silva"
  },
  "evento": {
    "id_evento": 1,
    "titulo": "Noche de Techno Industrial Subterraneo",
    "nombre_local": "El Huevo Club"
  }
}
```

---

### 4.10 `GET /api/analytics/venues-summary`
- **Descripcion:** Implementacion directa del **Requerimiento 4 de la Rubrica (Group By y Funciones de Agregacion)**. Ejecuta un Pipeline de Agregacion sobre la coleccion `eventos` agrupando por recinto para computar el conteo total de eventos, la capacidad acumulada y el precio promedio de entradas.
- **Pipeline MQL:**
  ```javascript
  db.eventos.aggregate([
    {
      $group: {
        _id: "$id_recinto",
        nombre_local: { $first: "$nombre_local" },
        total_eventos: { $sum: 1 },
        capacidad_total_eventos: { $sum: "$aforo_total" },
        precio_promedio: { $avg: "$precio_entrada" }
      }
    },
    {
      $project: {
        id_recinto: "$_id",
        nombre_local: 1,
        total_eventos: 1,
        capacidad_total_eventos: 1,
        precio_promedio: { $round: ["$precio_promedio", 2] }
      }
    },
    { $sort: { total_eventos: -1 } }
  ])
  ```
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_recinto": 1,
    "nombre_local": "El Huevo Club",
    "total_eventos": 3,
    "capacidad_total_eventos": 2200,
    "precio_promedio": 10666.67
  },
  {
    "id_recinto": 22,
    "nombre_local": "OVO Nightclub Enjoy",
    "total_eventos": 3,
    "capacidad_total_eventos": 2400,
    "precio_promedio": 18333.33
  }
]
```

---

### 4.11 `GET /api/venues/top-rated`
- **Descripcion:** Implementacion directa del **Requerimiento 5 de la Rubrica (Filtro Posagregacion / Having)**. Realiza una agregacion sobre la coleccion `recintos` filtrando mediante `$match` los locales con resennas existentes, proyectando el promedio real con `$avg` sobre el arreglo embebido y ordenando de forma descendente para retornar los 5 recintos con mayor calificacion.
- **Pipeline MQL:**
  ```javascript
  db.recintos.aggregate([
    { $match: { "resenas.0": { $exists: true } } },
    {
      $project: {
        id_recinto: 1,
        nombre_local: 1,
        cantidad_resenas: { $size: "$resenas" },
        promedio_real: { $round: [{ $avg: "$resenas.calificacion" }, 1] }
      }
    },
    { $sort: { promedio_real: -1, cantidad_resenas: -1 } },
    { $limit: 5 }
  ])
  ```
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_recinto": 2,
    "nombre_local": "Cerveceria Altamira",
    "cantidad_resenas": 1,
    "promedio_real": 5.0
  },
  {
    "id_recinto": 6,
    "nombre_local": "El Internado Bar & Arte",
    "cantidad_resenas": 1,
    "promedio_real": 4.8
  },
  {
    "id_recinto": 1,
    "nombre_local": "El Huevo Club",
    "cantidad_resenas": 1,
    "promedio_real": 4.6
  }
]
```

---

### 4.12 `GET /api/events/almost-sold-out`
- **Descripcion:** Implementacion directa del **Requerimiento 8 de la Rubrica (Operacion Matematica en Predicado)**. Ejecuta una consulta MQL con el operador `$expr` evaluando en tiempo real una division aritmetica entre campos (`aforo_disponible / aforo_total <= 0.20`), detectando eventos con aforo disponible menor o igual al 20% (alerta de cupos criticos o FOMO).
- **Consulta MQL:**
  ```javascript
  db.eventos.find({
    aforo_disponible: { $gt: 0 },
    $expr: {
      $lte: [{ $divide: ["$aforo_disponible", "$aforo_total"] }, 0.20]
    }
  }).sort({ aforo_disponible: 1 })
  ```
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_evento": 12,
    "titulo": "Sesion Vinilos Secretos en Mirador",
    "nombre_local": "Bar Cinzano",
    "aforo_disponible": 8,
    "aforo_total": 80,
    "porcentaje_disponible": 10.0
  },
  {
    "id_evento": 45,
    "titulo": "Sunset Rooftop Tropical House",
    "nombre_local": "Del Barrio Pub",
    "aforo_disponible": 18,
    "aforo_total": 120,
    "porcentaje_disponible": 15.0
  }
]
```

---

### 4.13 `GET /api/users/inactive`
- **Descripcion:** Implementacion directa del **Requerimiento 10 de la Rubrica (Teoria de Conjuntos / Operacion Except)**. Ejecuta una agregacion NoSQL con `$lookup` entre la coleccion `usuarios` y la coleccion `reservas`, aplicando un filtro `$match` sobre arreglos de compras vacios (`{ compras: { $size: 0 } }`), identificando usuarios registrados que jamas han realizado una transaccion de pago.
- **Pipeline MQL:**
  ```javascript
  db.usuarios.aggregate([
    {
      $lookup: {
        from: "reservas",
        localField: "id_usuario",
        foreignField: "usuario.id_usuario",
        as: "compras"
      }
    },
    { $match: { "compras": { $size: 0 } } },
    { $project: { _id: 0, id_usuario: 1, nombre: 1, email: 1, rol: 1 } }
  ])
  ```
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Respuesta (`200 OK`):
```json
[
  {
    "id_usuario": 4,
    "nombre": "Camila Rojas",
    "email": "camila.rojas@gmail.com",
    "rol": "CLIENTE"
  },
  {
    "id_usuario": 5,
    "nombre": "Ignacio Valenzuela",
    "email": "ignacio.valenzuela@gmail.com",
    "rol": "CLIENTE"
  }
]
```

---

### 4.14 `GET /api/nosql/collections`
- **Descripcion:** Entrega el estado cuantitativo y conectividad de las cuatro colecciones principales de MongoDB en tiempo real.
- **Parametros:** Ninguno.
- **Codigos de Respuesta:** `200 OK`.

#### Ejemplo de Respuesta (`200 OK`):
```json
{
  "recintos": 42,
  "eventos": 126,
  "usuarios": 13,
  "reservas": 4,
  "isMongoAvailable": true
}
```

---

## 5. Autenticacion, Cookie HttpOnly y Autorizacion (RBAC)

### 5.1 Jerarquia de Roles (RBAC - Opcion B)
La plataforma DondeE implementa **Control de Acceso Basado en Roles (RBAC)** con cuatro perfiles diferenciados:

| Rol | Codigo Interno | Descripcion | Endpoints Principales Permitidos |
| :--- | :--- | :--- | :--- |
| **Administrador Global** | `ADMIN` | Moderacion y fiscalizacion global DondeE: aprueba/rechaza recintos y eventos (`evento.aforo_total <= recinto.aforo_total`), recibe alertas de `Evento Cancelado` y monitorea PostgreSQL + MongoDB. | `PATCH /api/admin/venues/:id/validate`, `PATCH /api/admin/events/:id/validate`, `GET /api/users/inactive`, `GET /api/analytics/*` |
| **Administrador de Local** | `HOST` | En UI mostrado como **"Administrador de Local"**. Registra recintos con ficha SHA-256 ultraligera, define boleteria (`NATIVO_DONDEE`/`HIBRIDO`/`EXTERNO`), gestiona eventos (`CREANDO → APROBADO → REALIZADO/CANCELADO`) y designa validadores. | `POST /api/host/venues`, `POST /api/host/events`, `PATCH /api/host/events/:id/status`, `GET /api/analytics/venues-summary` |
| **Validador de Puerta** | `VALIDADOR` | Personal operativo vinculado a un `id_recinto`. Escanea y valida codigos QR y cantidad de entradas en puerta (`VIGENTE → ASISTIDA`). | `POST /api/validator/scan` |
| **Cliente / Asistente** | `CLIENTE` | Consumidor final. Explora el mapa, gestiona hasta 5 tarjetas Sandbox tokenizadas, compra entradas/QR, solicita reenvio Resend y publica resennas verificadas ($\le 150$ pal.). | `GET/POST/DEL /api/payment-methods`, `POST /api/reservations`, `GET /api/reservations/my`, `GET /api/reservas/:id/resend-qr`, `POST/PUT/DEL /api/reviews` |

### 5.2 Mecanismo de Autenticacion (`HttpOnly` Cookie + Google OAuth 2.0)

#### 5.2.1 Registro, Telefono Opcional y Hash de Contrasennas
- **Algoritmo:** **bcrypt** con factor de costo **10 rondas** (`$2b$10$...`).
- **Flujo (`POST /api/auth/register` y `POST /api/auth/google`):**
  1. Validacion de email unico (con telefono opcional `+569...` o Google OAuth 2.0 real).
  2. Hash criptografico en PostgreSQL con SQL parametrizado (`INSERT INTO usuario ... VALUES ($1, $2, $3, $4, ...)`).
  3. **Nunca** se almacena, retorna ni imprime en consola la contrasena, hash o token JWT.

#### 5.2.2 Emision de JWT en Cookie `HttpOnly`
- **Endpoints:** `POST /api/auth/login` / `POST /api/auth/google` / `POST /api/auth/logout` / `GET /api/auth/me`.
- **Cookie segura emitida:**
  ```http
  Set-Cookie: dondee_session=<jwt>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800
  ```
- **Verificacion contra Base de Datos Relacional:** En cada solicitud protegida, `authMiddleware.ts` extrae `req.cookies.dondee_session`, valida la firma con `JWT_SECRET` y consulta `SELECT id_usuario, email, rol, id_recinto_asignado FROM usuario WHERE id_usuario = $1` en PostgreSQL antes de autorizar el controlador.

#### 5.2.3 Proyeccion Segura y Codigos de Error Auth
| HTTP | Codigo | Causa |
| :--- | :--- | :--- |
| `401` | `ERR_AUTH_MISSING` | Cookie `dondee_session` ausente |
| `401` | `ERR_AUTH_TOKEN_INVALID` | Cookie/JWT invalido o expirado |
| `403` | `ERR_AUTH_FORBIDDEN` | Rol insuficiente, dueno intentando auto-resena o falta asistencia `ASISTIDA` |
| `409` | `ERR_AUTH_EMAIL_EXISTS` | Registro con email duplicado |
| `409` | `ERR_QR_ALREADY_USED` | QR ya escaneado (`ASISTIDA`) en puerta |

### 5.3 Flujo Completo de Autenticacion (Secuencia)

```mermaid
sequenceDiagram
    participant Client as Frontend (React + credentials: include)
    participant API as Express API + authMiddleware
    participant PG as PostgreSQL (SQL $1, $2)
    
    Client->>API: POST /api/auth/login {email, password}
    API->>PG: SELECT * FROM usuario WHERE email = $1
    PG-->>API: Usuario (con password_hash)
    API->>API: bcrypt.compare(password, hash)
    alt Credenciales validas
        API->>API: jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' })
        API-->>Client: 200 OK + Set-Cookie: dondee_session=...; HttpOnly
    else Credenciales invalidas
        API-->>Client: 401 ERR_AUTH_CREDENTIALS
    end
    
    Client->>API: POST /api/reservations (Cookie: dondee_session=...)
    API->>API: jwt.verify(cookie, JWT_SECRET)
    API->>PG: SELECT rol, activo FROM usuario WHERE id_usuario = $1
    PG-->>API: Rol verificado en BD
    API-->>Client: 201 Created + QR + Despacho Resend (< 60s)
```

### 5.4 Configuracion de Variables de Entorno (`.env`)
```env
PORT=3001
NODE_ENV=production

# PostgreSQL Cloud (Supabase / Neon) - SQL Parametrizado
DATABASE_URL=postgresql://<user>:<pass>@<host>:5432/dondee_db?sslmode=require

# MongoDB Atlas
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/dondee_db?retryWrites=true&w=majority
MONGODB_DBNAME=dondee_db

# JWT Cookie HttpOnly & OAuth
JWT_SECRET=clave_secreta_min_32_caracteres_aleatorios
GOOGLE_CLIENT_ID=<client_id>.apps.googleusercontent.com

# Resend Cloud Email
RESEND_API_KEY=re_xxxxxxxxx
RESEND_FROM_EMAIL=tickets@dondee.cl

# CORS Productivo (Vercel)
ALLOWED_ORIGINS=https://dondee.vercel.app
```

> **Seguridad:** El archivo `.env` esta en `.gitignore`. Solo se versiona `.env.example` con placeholders.

---

## 6. Manejo y Formato de Errores

Todos los errores generados por la API responden con un cuerpo JSON normalizado y codigos de estado estandar RFC 9110:

```json
{
  "error": "Descripcion legible del error",
  "codigo": "ERR_CODIGO_IDENTIFICADOR"
}
```

### Tabla de Codigos HTTP Utilizados:

| Codigo HTTP | Nombre | Escenario de Activacion |
| :--- | :--- | :--- |
| `200 OK` | Exito | Peticion procesada correctamente con retorno de datos. |
| `201 Created` | Creado | Recurso generado exitosamente (reserva + QR, tarjeta, resena o evento). |
| `400 Bad Request` | Solicitud Invalida | Faltan parametros requeridos, resena > 150 palabras o payload invalido. |
| `401 Unauthorized` | No Autorizado | Ausencia o invalidez de cookie `dondee_session`. |
| `403 Forbidden` | Prohibido | Rol insuficiente, local no aprobado o resena sin asistencia verificada. |
| `404 Not Found` | No Encontrado | La ruta, evento, recinto o QR no existe. |
| `409 Conflict` | Conflicto | Aforo excedido (`CAPACITY_EXCEEDED`), evento > aforo recinto o QR ya usado. |
| `429 Too Many Requests` | Limite Excedido | Se supero la cuota permitida de solicitudes o intentos de login. |
| `500 Internal Error` | Error Interno | Fallo interno controlado sin exponer trazas de servidor ni secretos. |

---

## 7. Limites y Cuotas de Solicitud (Rate Limiting)

- **Endpoints de Lectura Publica (`/api/search`, `/api/venues`, `/api/events`):** Limite de **120 solicitudes/minuto por IP**.
- **Endpoints Transaccionales y de Escritura (`/api/reservations`, `/api/reviews`, `/api/host/*`):** Limite de **20 solicitudes/minuto por sesion autenticada**.
- **Autenticacion y Reenvio QR (`/api/auth/login`, `/api/reservas/:id/resend-qr`):** Ventana estricta anti-fuerza bruta y anti-spam.

---

## 8. Consideraciones de Seguridad y Buenas Practicas

1. **Consultas SQL Parametrizadas y Enmascaradas (`$1, $2`):**
   - Todas las interacciones con PostgreSQL en `PostgresRepository.ts` utilizan sentencias preparadas con marcadores posicionales, impidiendo inyecciones SQL.
2. **Cookie `HttpOnly` JWT y Cero Secretos en Navegador/Consola:**
   - Las cookies de sesion usan `HttpOnly`, `Secure` y `SameSite=Lax`. Nunca se exponen contrasenas, hashes ni JWTs en respuestas JSON ni `console.log`.
3. **Tokenizacion PCI-DSS Sandbox (`HU-04`) y Docs Ultraligeros (`HU-06`):**
   - No se almacenan PAN completos ni CVV; solo tokens enmascarados y ultimos 4 digitos. Los documentos legales del `HOST` persisten unicamente metadatos, hash `SHA-256` y ficha resumen (`< 1 KB`).
4. **Prevencion de Inyecciones NoSQL, CORS Restrictivo y TLS 1.3:**
   - Saneamiento estricto contra operadores `$`, lista blanca CORS en Vercel con `credentials: true` y conexiones cifradas TLS hacia PostgreSQL Cloud, MongoDB Atlas y Resend.

---

## 9. Instrucciones de Compilacion y Ejecucion

```bash
cd "DondeE - BE"
npm install
npm run build
npm start
```

En Vercel, las rutas serverless se exponen bajo `/api/*` sin depender de URLs locales (`localhost`).

---

## 10. Trazabilidad con el Repositorio

- **Rutas REST y Middleware:** `DondeE - BE/src/server.ts`, `DondeE - BE/src/middleware/authMiddleware.ts`
- **Repositorio SQL Parametrizado (`$1, $2`):** `DondeE - BE/src/repositories/PostgresRepository.ts`
- **Orquestador Híbrido (PostgreSQL + MongoDB):** `DondeE - BE/src/database.ts`
- **Adaptador Cloud Resend & QR:** `DondeE - BE/src/interfaces/IMailProvider.ts`, `DondeE - BE/src/services/ResendMailAdapter.ts`, `DondeE - BE/src/services/QrService.ts`
- **Servicios de Identidad:** `DondeE - BE/src/services/AuthService.ts`
- **Historias de Usuario Cerradas:** `Documentos/Historias_de_Usuario_DondeE.md`
- **Informe Técnico Final (LaTeX):** `Documentos/Informe_DondeE/main.tex`
