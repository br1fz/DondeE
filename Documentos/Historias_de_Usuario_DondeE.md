# Historias de Usuario y Especificación Funcional — Proyecto DondeE

**Asignatura:** ICI-324 — Bases de Datos y Programación Web  
**Proyecto:** DondeE — Plataforma Geo-Social de Vida Nocturna y Cartelera en Tiempo Real (Gran Valparaíso)  
**Arquitectura:** Híbrida / Políglota (PostgreSQL + MongoDB Atlas) + Correo transaccional en la nube (Resend) + Despliegue Vercel  

> Esta versión describe lo que la aplicación **hace hoy** según el código del repositorio (backend `DondeE - BE`, frontend `DondeE - FE`). Los nombres de tablas, columnas, estados y rutas son los mismos que usa el código.

## Índice de Historias

| Código | Título | Estado | Fecha confirmación |
|--------|--------|--------|--------------------|
| **HU-01** | Registro, inicio de sesión y privacidad de la sesión | Cerrada | 2026-11-26 |
| **HU-02** | Navegación por el mapa interactivo, filtros geoespaciales y ficha del local | Cerrada | 2026-11-26 |
| **HU-03** | Reserva de entradas, emisión de QR por correo e historial | Cerrada | 2026-11-26 |
| **HU-04** | Asociación de tarjetas tokenizadas (físicas o virtuales) y uso en el checkout | Cerrada | 2026-11-26 |
| **HU-05** | Publicación, edición y eliminación de reseñas para asistentes verificados | Cerrada | 2026-11-26 |
| **HU-06** | Registro de Administrador de Local (Host), alta de recinto y modalidad de entradas | Cerrada | 2026-11-26 |
| **HU-07** | Gestión de eventos del local, Validador QR en puerta, cierre a 0 cupos y finalización | Cerrada | 2026-11-26 |
| **HU-08** | Fiscalización de recintos y eventos (`ADMIN`), notificaciones y monitoreo híbrido | Cerrada | 2026-11-26 |

---

## Convenciones globales

Estas definiciones salen directamente del esquema que crea el backend al iniciar (`PostgresRepository.ensureSchemaAndSeed`) y aplican a todas las historias.

**Roles (`usuario.rol`)**

| Rol | En la interfaz | Qué puede hacer |
|-----|----------------|-----------------|
| `CLIENTE` | Usuario asistente | Explorar el mapa, reservar entradas, guardar tarjetas y reseñar si es asistente verificado |
| `HOST` | Administrador de Local | Registrar recintos, crear eventos, crear cuentas `VALIDADOR`, confirmar cierres, finalizar o cancelar eventos y escanear QR de sus locales |
| `VALIDADOR` | Personal de puerta | Escanear QR solo del recinto que tiene asignado (`usuario.id_recinto_asignado`) |
| `ADMIN` | Administrador Global de DondeE | Aprobar o rechazar recintos y eventos, ver listados y analíticas, recibir alertas; también puede escanear QR de cualquier recinto (soporte) |

**Estados**

| Tabla.columna | Valores |
|---------------|---------|
| `recinto.estado_validacion` | `PENDIENTE`, `APROBADO`, `RECHAZADO` |
| `recinto.modalidad_entradas` | `NATIVO_DONDEE`, `HIBRIDO`, `EXTERNO` |
| `evento.estado_evento` | `CREANDO`, `APROBADO`, `RECHAZADO`, `REALIZADO`, `CANCELADO` |
| `evento.stock_cero_confirmado` | `true` / `false` (cierre por aforo completo; el evento sigue `APROBADO`) |
| `reserva.estado_pago` | `PENDIENTE`, `PAGADO`, `CANCELADO` (las reservas se crean como `PAGADO`) |
| `reserva.tipo_registro` | `DONDEE_VERIFICABLE` (con QR) o `ASISTIDO_SIN_VERIFICACION` (compra externa, sin QR) |
| `entrada_qr.estado_qr` | `VIGENTE`, `ASISTIDA` |

**Visibilidad pública:** el mapa, el buscador y la cartelera muestran solo recintos `APROBADO` y eventos `APROBADO` con `stock_cero_confirmado = false`.

**Modo de respaldo:** si PostgreSQL o MongoDB no están disponibles, el backend sigue funcionando con datos en memoria (semilla de `eventsData.ts`), y `GET /api/health` informa el estado de cada base.

**Límites de uso (rate limiting):** lectura pública 120 solicitudes/min, autenticación 25 solicitudes/15 min, escritura 45 solicitudes/min.

---

# HU-01 — Registro, inicio de sesión y privacidad de la sesión

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como nuevo usuario, quiero crear una cuenta con mi nombre, correo y contraseña (con teléfono opcional) o entrar con Google, y poder iniciar sesión desde cualquier dispositivo, para guardar mis datos y entradas de forma privada sin que mi contraseña ni mi sesión queden expuestas en el navegador.

## Trazabilidad
- **Caso de uso:** CU-00 / RF-01 — Gestión de Identidad, Registro y Acceso Seguro. Actor principal: Nuevo Usuario (`CLIENTE`, u `HOST` si elige perfil comercial). Actor externo: Google Identity Services.
- **Requisitos que cubre:**
  - **RF-01:** Registro, inicio de sesión, cierre de sesión y vinculación de teléfono o Google.
  - **RNF-Seguridad-01:** JWT firmado en el servidor, entregado solo en cookie `HttpOnly` y verificado en cada petición contra PostgreSQL.
  - **RNF-Seguridad-02:** Consultas SQL parametrizadas (`$1, $2...`) y contraseñas guardadas solo como hash `bcrypt`.
- **Persistencia involucrada:**
  - **PostgreSQL:** tabla `usuario`.
  - **MongoDB Atlas:** lectura de recintos aprobados para mostrar el mapa después del registro.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `usuario` (PostgreSQL) | crea, lee y actualiza (`telefono`, `google_sub`) | `id_usuario`, `nombre`, `email` (único), `telefono`, `password_hash`, `auth_provider` (`LOCAL` / `GOOGLE`), `google_sub` (único), `rol`, `id_recinto_asignado`, `fecha_registro` | `usuario 1 – 0..* reserva`; `usuario 1 – 0..* resena`; `usuario 1 – 0..5 medio_pago_usuario` |
| Sesión JWT (cookie) | emite y verifica en servidor | `sub` (`id_usuario`), `rol`, `iat`, `exp` | Cookie `dondee_session`, una por navegador |

**Datos de ejemplo (semilla):** usuarios `CLIENTE`, `HOST` y `ADMIN` con contraseñas en `bcrypt`.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Registro con correo (`POST /api/auth/register`):**
   - Nombre de al menos 2 caracteres y correo con `@`; si no, `400`.
   - Contraseña de **mínimo 8 caracteres y al menos 1 número**, validada en el formulario y en el servidor (`400` si no cumple).
   - Teléfono opcional con formato `+56912345678` (8 a 20 dígitos, admite espacios y guiones); si el formato es inválido, `400`.
   - Si el correo ya existe, responde `409` con el mensaje *"Ya existe una cuenta registrada con ese correo electrónico."*
   - El rol solo puede ser `CLIENTE` o `HOST`; `ADMIN` y `VALIDADOR` nunca se crean desde el formulario público.
2. **Inicio de sesión (`POST /api/auth/login`):** con correo y contraseña. Si faltan datos, `400`; si no coinciden, `401` con *"Credenciales inválidas."* (sin indicar cuál de los dos falló). Sirve para entrar desde un computador, teléfono o tablet nuevo.
3. **Google (`POST /api/auth/google`):** el backend valida el `id_token` contra el endpoint oficial `tokeninfo` de Google, revisando que la audiencia sea el `GOOGLE_CLIENT_ID` y que el correo esté verificado. Luego crea o actualiza el usuario (`google_sub`). Si no está configurado `GOOGLE_CLIENT_ID`, responde `503`; si el token es inválido, `401`.
4. **Vinculación posterior:** con sesión activa, el usuario puede agregar su teléfono (`PATCH /api/auth/link-phone`) o vincular Google (`POST /api/auth/link-google`).
5. **Privacidad de la sesión:**
   - El JWT dura **8 horas** y viaja solo en la cookie `dondee_session` con `HttpOnly`, `SameSite=Lax`, `path=/` y `Secure` en producción.
   - El token **no** se devuelve en el JSON, no se guarda en `localStorage` ni `sessionStorage` y no es accesible desde JavaScript.
   - Las respuestas solo devuelven datos públicos del usuario (nunca `password_hash`).
   - Cada ruta protegida (`requireAuth`) verifica la firma del token y vuelve a leer al usuario en PostgreSQL. Si el token es inválido o el usuario ya no existe, borra la cookie y responde `401`.
   - El identificador del usuario siempre sale de la cookie, nunca del cuerpo de la petición (anti-IDOR).
6. **Cierre de sesión (`POST /api/auth/logout`):** borra la cookie. `GET /api/auth/me` devuelve el usuario de la sesión actual.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `usuario` | (no registrado) | Envío del formulario de registro | Correo nuevo y contraseña válida | Hash `bcrypt`, `INSERT` parametrizado y cookie `HttpOnly` | **Registrado / Sesión activa** |
| `usuario` | (no registrado o registrado) | Autorización con Google | `id_token` válido según `tokeninfo` | Crear o actualizar usuario con `google_sub` y emitir cookie | **Sesión activa** |
| Sesión | Sin sesión | Inicio de sesión | Correo y contraseña correctos | Emitir cookie `HttpOnly` | **Sesión activa** |
| Sesión | Sesión activa | Cerrar sesión o token vencido | — | Borrar cookie | **Sin sesión** |

## Flujo de interacción
1. El visitante abre el modal de acceso, que tiene las pestañas **Iniciar Sesión**, **Crear Cuenta** y **Vincular**.
2. En **Crear Cuenta** ingresa nombre, correo, teléfono opcional, contraseña (oculta) y elige si es asistente o Administrador de Local; también puede usar **Continuar con Google**.
3. El servidor valida, guarda al usuario en PostgreSQL y responde `201` con la cookie de sesión.
4. El formulario borra la contraseña de memoria, se cierra el modal y el usuario queda en el mapa con su sesión activa.
5. En otro dispositivo, el usuario usa **Iniciar Sesión** con su correo y contraseña (o Google) y recupera sus datos y entradas.

**Variantes:**
- Contraseña corta o sin número: el sistema muestra el error y no crea la cuenta.
- Correo ya registrado: `409` sin revelar datos de la cuenta existente.
- Google no configurado en el servidor: `503` con mensaje claro; el usuario puede registrarse con correo.
- Al recargar la página, la sesión sigue activa porque el navegador reenvía la cookie.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| Google Identity Services | `id_token` enviado al backend | Verificado contra `https://oauth2.googleapis.com/tokeninfo` (audiencia y correo verificado) |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Registro, inicio de sesión y privacidad de la sesión

  Escenario: HU-01-ESC-01 Registro exitoso con correo y teléfono opcional
    Dado que ingreso el nombre "Camila Fuentes", el correo "camila.fuentes@uv.cl" y el teléfono "+56987654321"
    Y escribo la contraseña "Nocturna2026"
    Cuando envío el formulario de registro
    Entonces el backend guarda el usuario en PostgreSQL con la contraseña en hash bcrypt
    Y responde HTTP 201 con mis datos públicos y la cookie de sesión HttpOnly
    Y el modal se cierra dejándome en el mapa con la sesión activa

  Escenario: HU-01-ESC-02 Rechazo por contraseña que no cumple la política
    Dado que estoy en la pestaña "Crear Cuenta"
    Cuando intento registrarme con la contraseña "abcdefg"
    Entonces el sistema responde HTTP 400 indicando que la contraseña necesita 8 caracteres y un número
    Y no se crea ninguna cuenta

  Escenario: HU-01-ESC-03 Rechazo por correo ya registrado
    Dado que ya existe una cuenta con el correo "valen.morales@gmail.com"
    Cuando envío el registro con ese mismo correo
    Entonces el sistema responde HTTP 409 indicando que el correo ya está registrado
    Y no muestra datos de la cuenta existente

  Escenario: HU-01-ESC-04 Inicio de sesión desde un dispositivo nuevo
    Dado que tengo una cuenta registrada y abro DondeE en una tablet sin sesión
    Cuando inicio sesión con mi correo y contraseña correctos
    Entonces el sistema emite la cookie de sesión HttpOnly en esa tablet
    Y puedo ver mis datos y mis entradas

  Escenario: HU-01-ESC-05 Credenciales incorrectas
    Dado que estoy en la pestaña "Iniciar Sesión"
    Cuando ingreso una contraseña equivocada
    Entonces el sistema responde HTTP 401 con el mensaje "Credenciales inválidas."
    Y no se crea ninguna sesión

  Escenario: HU-01-ESC-06 Ingreso con Google
    Dado que el servidor tiene configurado GOOGLE_CLIENT_ID
    Cuando elijo "Continuar con Google" y autorizo mi cuenta
    Entonces el backend valida el token con Google y crea o actualiza mi usuario
    Y emite la cookie de sesión HttpOnly

  Escenario: HU-01-ESC-07 La sesión no queda expuesta en el navegador
    Dado que inicié sesión en DondeE
    Cuando reviso localStorage, sessionStorage, document.cookie y la consola
    Entonces no encuentro ningún token JWT ni contraseña
    Y al recargar la página la sesión sigue activa gracias a la cookie HttpOnly
```

## Decisiones tomadas en la validación
- **Modal unificado** con pestañas Iniciar Sesión / Crear Cuenta / Vincular, para que un usuario existente en un dispositivo nuevo encuentre rápido cómo entrar.
- **Cookie `HttpOnly`** en lugar de `localStorage` para que el token no sea legible desde el navegador.
- **Facebook queda fuera** del MVP para evitar trámites con Meta y botones sin respaldo real.

## Fuera de alcance de esta historia
- Inicio de sesión con número de teléfono o verificación por SMS.
- Recuperación de contraseña por correo.
- Unicidad del teléfono (hoy se guarda como dato de contacto opcional).

---

# HU-02 — Navegación por el mapa interactivo, filtros geoespaciales y ficha del local

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario, quiero recorrer el mapa y buscar bares, pubs, clubs y eventos filtrando por ciudad, radio y categoría, para decidir a dónde ir viendo la ficha de cada local al tocar su burbuja (y si no tengo sesión, que se me pida entrar o crear una cuenta antes de ver el detalle).

## Trazabilidad
- **Caso de uso:** CU-01 — Explorar mapa nocturno y consultar ficha de recinto/evento. Actor principal: Visitante o usuario autenticado. Actor externo: OpenStreetMap / Esri (teselas del mapa con Leaflet).
- **Requisitos que cubre:**
  - **RF-03:** Exploración por ciudad, radio (1 a 50 km o Sin Límite), categoría (`Todos`, `Clubs`, `Bares`, `Pubs`, `Eventos`) y buscador de texto.
  - **RF-04:** Ficha del recinto con sus eventos, precios, cupos y reseñas.
  - **RNF-Usabilidad:** mensajes claros ante GPS denegado, búsquedas sin resultados y acceso de visitantes.
- **Persistencia involucrada:**
  - **MongoDB Atlas:** colecciones `recintos` (con índice `2dsphere`) y `eventos`, más las reseñas embebidas en `recintos.resenas[]`.
  - **PostgreSQL:** verificación de la sesión y origen del stock real (`evento.aforo_disponible`), replicado en MongoDB.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `recinto` / colección `recintos` | lee (solo `APROBADO`) | `id_recinto`, `nombre_local`, `direccion`, `sector`, `ciudad`, `tipo` (`pub` / `bar` / `club`), `lat`, `lng` (GeoJSON en MongoDB), `estado_validacion`, `modalidad_entradas`, `aforo_total`, `precio_entrada`, `rating`, `reviews_count`, `resenas[]` | `recinto 1 – 0..* evento` |
| `evento` / colección `eventos` | lee (solo `APROBADO` y no cerrados) | `id_evento`, `titulo`, `descripcion`, `fecha_hora`, `precio_entrada`, `categoria_musical`, `aforo_total`, `aforo_disponible`, `estado_evento`, `stock_cero_confirmado`, `productora`, `ticket_provider` | Pertenece a `recinto` |
| `usuario` | verifica sesión | `id_usuario`, `rol` | Decide si se muestra la ficha o se pide iniciar sesión |

**Datos de ejemplo (semilla):** 42 recintos reales aprobados (21 en Valparaíso y 21 en Viña del Mar) y 126 eventos (3 por local). Santiago aparece como ciudad de referencia en el selector, pero todavía no tiene locales cargados.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Visitante sin sesión:**
   - Puede recorrer libremente el mapa y ver las burbujas.
   - Si toca **una burbuja** o el **ícono de Usuario**, el mapa centra el local y aparece el mensaje *"Inicia sesión o crea tu cuenta para ver detalles, cupos y entradas"*, junto con el modal de acceso de HU-01. Como sin cookie el sistema no puede saber si la persona ya tiene cuenta, ella elige si inicia sesión o se registra.
2. **Solo lo aprobado es público:**
   - `GET /api/venues`, `GET /api/venues/near` y `GET /api/search` devuelven solo recintos `APROBADO`.
   - Los eventos visibles son los `APROBADO` con `stock_cero_confirmado = false`; los que están en `CREANDO`, `RECHAZADO`, `CANCELADO` o `REALIZADO` no aparecen.
3. **Búsqueda y cercanía:**
   - `GET /api/search` busca en nombre, dirección, sector y ciudad de los recintos, y en título, descripción, categoría y local de los eventos, usando una expresión regular escapada (sin inyección).
   - `GET /api/venues/near` usa `$near` sobre el índice `2dsphere` de MongoDB con un radio por defecto de 3 km.
4. **Ficha del local (usuario autenticado):** al tocar una burbuja (diferenciada por color según sea club, pub o bar) se abre la ficha con la información del local, el rating, la cantidad de reseñas y las pestañas **Eventos** (precio, fecha y cupos disponibles de cada evento) y **Reseñas**.
5. **GPS y respaldo:**
   - Si el navegador no soporta GPS o el usuario rechaza el permiso, se le pide elegir una ciudad de referencia (Valparaíso, Viña del Mar o Santiago).
   - Si MongoDB no responde, el backend usa el catálogo en memoria.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `VistaMapa` | Carga inicial | Apertura de la app | GPS permitido o ciudad elegida | Centrar el mapa y dibujar las burbujas aprobadas | **Mapa visible** |
| `VistaMapa` | Mapa sin sesión | Clic en burbuja o en ícono de Usuario | No hay cookie de sesión | Mostrar aviso y abrir el modal de acceso | **Modal de acceso abierto** |
| `VistaMapa` | Mapa con sesión | Clic en una burbuja | Sesión válida | Centrar el local y abrir su ficha | **Ficha desplegada** |

## Flujo de interacción
1. El usuario abre DondeE; el mapa se centra según su GPS o la ciudad que elija.
2. Sin sesión, puede mirar el mapa, pero al tocar una burbuja o su perfil se le pide iniciar sesión o crear una cuenta.
3. Con sesión, filtra por ciudad, ajusta el radio (1 a 50 km o Sin Límite), elige una categoría o escribe en el buscador.
4. Toca la burbuja que le interesa y revisa la ficha: eventos, precios, cupos y reseñas.

**Variantes:**
- GPS rechazado: se elige una ciudad de referencia.
- Búsqueda sin coincidencias: la lista queda vacía y el usuario puede limpiar filtros o ampliar el radio.
- Evento agotado: se muestra sin cupos y no permite reservar; si el Host confirma el cierre (HU-07), desaparece del mapa.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| OpenStreetMap / Esri World Imagery (Leaflet) | Teselas `{z}/{x}/{y}` | Dibujan el mapa urbano o satelital donde se ubican los puntos |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Navegación por el mapa, filtros y ficha del local

  Esquema del escenario: HU-02-ESC-01 Visitante sin sesión intenta ver un detalle
    Dado que abro DondeE sin sesión y veo el mapa centrado en "Valparaíso"
    Cuando hago clic en <elemento>
    Entonces el sistema muestra un aviso pidiendo iniciar sesión o crear una cuenta
    Y abre el modal de acceso sin mostrar datos privados

    Ejemplos:
      | elemento                        |
      | la burbuja de un pub            |
      | el ícono de Usuario             |

  Escenario: HU-02-ESC-02 Usuario autenticado abre la ficha de un local
    Dado que tengo una sesión activa
    Cuando hago clic en la burbuja de "Club El Huevo"
    Entonces el mapa centra el local
    Y se despliega su ficha con rating, reseñas y la lista de eventos con precio y cupos disponibles

  Escenario: HU-02-ESC-03 Búsqueda que excluye recintos no aprobados
    Dado que existe un recinto en estado "PENDIENTE" en Cerro Alegre
    Cuando busco "Cerro Alegre"
    Entonces el backend consulta MongoDB Atlas solo sobre recintos "APROBADO"
    Y el recinto "PENDIENTE" no aparece en los resultados

  Escenario: HU-02-ESC-04 Filtro por categoría y radio
    Dado que soy un usuario autenticado explorando "Viña del Mar"
    Cuando selecciono la categoría "Pubs" con un radio de 8 km
    Entonces el mapa muestra solo los pubs aprobados dentro de ese radio

  Escenario: HU-02-ESC-05 Permiso de GPS rechazado
    Dado que rechazo el permiso de geolocalización
    Cuando el mapa se carga
    Entonces el sistema me pide elegir una ciudad de referencia
    Y centra el mapa en la ciudad que elijo

  Escenario: HU-02-ESC-06 Evento con cierre por aforo confirmado
    Dado que un evento "APROBADO" tiene stock_cero_confirmado = true
    Cuando consulto la cartelera o el buscador
    Entonces ese evento no aparece en los resultados
```

## Decisiones tomadas en la validación
- **Exploración libre, detalle con cuenta:** cualquiera puede mirar el mapa, pero el detalle de locales y entradas exige sesión.
- **Mensaje de acceso genérico:** el aviso dice "inicia sesión o crea tu cuenta", porque sin cookie no se puede saber si la persona ya está registrada.

## Fuera de alcance de esta historia
- Compra de entradas, QR y reseñas (HU-03 y HU-05).
- Paneles del Host y del Administrador (HU-06 a HU-08).

---

# HU-03 — Reserva de entradas, emisión de QR por correo e historial

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario autenticado, quiero elegir un evento, reservar entre 1 y 5 entradas pasando por un checkout de pago simulado, y recibir en mi correo un código QR por cada entrada (o uno solo para todo el grupo), para tener mis accesos listos en la puerta y un historial de las actividades a las que asistí.

## Trazabilidad
- **Caso de uso:** CU-02 — Reservar cupo y recibir QR (`RF-05`, `RF-12`). Actor principal: `CLIENTE` autenticado. Actor secundario: `VALIDADOR` / `HOST` (lectura del QR en HU-07). Actor externo: Resend.
- **Requisitos que cubre:**
  - **RF-05:** Reserva transaccional de 1 a 5 entradas con descuento atómico de stock y cargo de servicio transparente.
  - **RF-12 / RNF-04 (Control 3):** Generación de QR y envío por correo en menos de 1 minuto mediante el patrón Adapter (`IMailProvider` / `ResendMailAdapter`), con reenvío.
  - **RNF-Seguridad:** identificación desde la cookie `HttpOnly`; SQL parametrizado.
- **Persistencia involucrada:**
  - **PostgreSQL:** transacción `BEGIN ... COMMIT` sobre `evento`, `reserva` y `entrada_qr`.
  - **MongoDB Atlas:** actualización del stock en `eventos` y copia de la reserva en `reservas`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `evento` | lee y modifica (`aforo_disponible`) | `id_evento`, `titulo`, `fecha_hora`, `precio_entrada`, `aforo_disponible`, `estado_evento`, `stock_cero_confirmado` | Genera `0..* reserva` |
| `reserva` | crea y lee | `id_reserva`, `ticket_code` (único), `fecha_reserva`, `estado_pago` (`PAGADO`), `tipo_registro` (`DONDEE_VERIFICABLE`), `cantidad_entradas` (1 a 5), `total_pagado`, `id_medio_pago`, `id_usuario`, `id_evento` | `reserva 1 – 1..5 entrada_qr` |
| `entrada_qr` | crea y lee | `id_entrada_qr`, `id_reserva`, `id_evento`, `codigo_qr` (único), `cupos_asociados`, `estado_qr` (`VIGENTE`), `validado_por_id`, `fecha_validacion` | Pertenece a `reserva`; pasa a `ASISTIDA` en HU-07 |

**Datos de ejemplo (semilla):** reservas pagadas de clientes ficticios en eventos de Valparaíso y Viña del Mar.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Solo con sesión:** `POST /api/reservas` (alias `/api/reservations`) exige cookie válida; el `id_usuario` sale siempre del JWT.
2. **Cantidad y disponibilidad:**
   - `cantidad_entradas` entre **1 y 5** (`CHECK` en la tabla y validación en el servidor; si no, `400`).
   - El evento debe estar `APROBADO` y sin cierre por aforo; si no, `409` *"Este evento no se encuentra disponible para reservas actualmente."*
3. **Transacción atómica en PostgreSQL:**
   - `BEGIN` → `SELECT ... FOR UPDATE` del evento (bloquea la fila para que dos compras no tomen los mismos cupos) → si no hay stock suficiente, `ROLLBACK` y `409` *"Cupos insuficientes para el evento seleccionado."*
   - Si hay stock: `UPDATE evento SET aforo_disponible = aforo_disponible - $1`, `INSERT` de la `reserva` en `PAGADO` y de sus filas en `entrada_qr` → `COMMIT`.
   - Si se eligió una tarjeta guardada, se verifica dentro de la misma transacción que sea del usuario y esté activa (`400` si no).
   - Si el stock queda en `0`, se crea una notificación `STOCK_CERO_CONFIRMACION` para el Host (HU-07).
   - Después se sincroniza MongoDB (stock del evento y copia de la reserva).
4. **Precio:** total = precio unitario × cantidad + **cargo de servicio del 5%**, mostrado antes de confirmar.
5. **Pago simulado:** el checkout ofrece Webpay, CuentaRUT, Mercado Pago o una tarjeta guardada (HU-04). La autorización bancaria se simula en el frontend; no hay cobro real.
6. **QR individual o consolidado:** si reserva más de una entrada, el usuario elige entre **1 QR por entrada** (`INDIVIDUAL`, cada uno con `cupos_asociados = 1`) o **1 QR para el grupo** (`CONSOLIDADA`, con `cupos_asociados` igual a la cantidad).
7. **Correo con QR:** el backend genera la imagen QR y la envía con Resend a través de `IMailProvider`. Si falta `RESEND_API_KEY`, el envío queda en modo simulado y la respuesta lo indica. El usuario puede reenviarlo con `GET /api/reservas/:id/resend-qr`, que solo funciona si la reserva es suya (`404` si no).
8. **Historial:** `GET /api/reservations/my` lista solo las reservas del usuario con sus QR, mostradas como **VIGENTE**, **ASISTIDA ✓** o **ASISTIDO SIN VERIFICACIÓN** (compra externa, HU-06).

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `CompraUI` | Ficha del local | Clic en reservar | Sesión válida y evento disponible | Mostrar selector de cantidad, modalidad de QR y medio de pago | **Selección** |
| `reserva` | (no existe) | Confirmación tras el pago simulado | Evento `APROBADO`, sin cierre y con stock suficiente | Descontar stock, crear `reserva` (`PAGADO`) y `entrada_qr` (`VIGENTE`), enviar correo | **PAGADO / QR VIGENTE** |
| `reserva` | (no existe) | Confirmación | Stock insuficiente | `ROLLBACK` y `409` | **(no creada)** |
| `entrada_qr` | `VIGENTE` | Lectura en puerta (HU-07) | Validador autorizado | Guardar `fecha_validacion` y `validado_por_id` | **ASISTIDA** |

## Flujo de interacción
1. El usuario abre la ficha de un local (HU-02) y elige un evento.
2. Selecciona la cantidad (1 a 5), la modalidad de QR si son varias entradas y el medio de pago, y revisa el total con el cargo del 5%.
3. Confirma; el checkout muestra la autorización simulada del pago.
4. El backend crea la reserva en una transacción, descuenta los cupos, genera los QR y envía el correo.
5. El usuario ve la confirmación, el QR en pantalla, el estado del correo y un botón **Reenviar QR**; sus entradas quedan en su cuenta.

**Variantes:**
- Dos usuarios compiten por los últimos cupos: el bloqueo `FOR UPDATE` hace que el segundo reciba `409` sin entradas ni stock negativo.
- El correo no llega: el usuario presiona **Reenviar QR**.
- Resend sin configurar: el sistema informa que el envío fue simulado.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| Resend API (`IMailProvider`) | Correo HTML con la imagen del QR adjunta | Envío real si existe `RESEND_API_KEY`; si no, modo simulado |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Reserva de entradas, QR por correo e historial

  Escenario: HU-03-ESC-01 Reserva exitosa con un QR por entrada
    Dado que soy un usuario autenticado y elijo un evento "APROBADO" con 20 cupos disponibles
    Cuando reservo 2 entradas con modalidad "INDIVIDUAL" y confirmo el pago simulado
    Entonces el backend descuenta 2 cupos en PostgreSQL dentro de una transacción y sincroniza MongoDB dejando 18 cupos
    Y crea la reserva en estado "PAGADO" con 2 códigos QR en estado "VIGENTE"
    Y envía los QR a mi correo mediante Resend

  Escenario: HU-03-ESC-02 Reserva con QR consolidado
    Dado que soy un usuario autenticado y elijo un evento disponible
    Cuando reservo 3 entradas con modalidad "CONSOLIDADA"
    Entonces se genera un único código QR con 3 cupos asociados

  Escenario: HU-03-ESC-03 Protección contra sobreventa
    Dado que solo queda 1 cupo disponible en el evento
    Cuando intento reservar 3 entradas
    Entonces PostgreSQL hace ROLLBACK y el sistema responde HTTP 409 "Cupos insuficientes para el evento seleccionado."
    Y no se crea ninguna reserva ni código QR

  Escenario: HU-03-ESC-04 Evento no disponible
    Dado que el evento está en estado "CREANDO" o tiene el cierre por aforo confirmado
    Cuando intento reservar
    Entonces el sistema responde HTTP 409 indicando que el evento no está disponible

  Escenario: HU-03-ESC-05 Reenvío seguro del QR
    Dado que tengo una reserva propia con QR
    Cuando presiono "Reenviar QR"
    Entonces el servidor verifica con mi cookie que la reserva es mía y reenvía el correo

  Escenario: HU-03-ESC-06 Reenvío de una reserva ajena
    Dado que la reserva 55 pertenece a otro usuario
    Cuando pido reenviar el QR de la reserva 55
    Entonces el sistema responde HTTP 404 "Reserva no encontrada para tu cuenta."
```

## Decisiones tomadas en la validación
- **Pago simulado:** para la demo, la autorización bancaria se simula en el frontend; el backend registra la reserva como pagada.
- **El usuario elige el tipo de QR:** individual por defecto o consolidado para grupos.
- **Resend detrás de un Adapter:** el proveedor de correo se puede cambiar sin tocar la lógica de reservas.

## Fuera de alcance de esta historia
- Integración real con Webpay u otra pasarela.
- Cancelación de reservas por parte del usuario y reembolsos.
- Lectura del QR en la puerta (HU-07).

---

# HU-04 — Asociación de tarjetas tokenizadas (físicas o virtuales) y uso en el checkout

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario autenticado, quiero guardar hasta 5 tarjetas (físicas o virtuales) sin que DondeE almacene sus datos sensibles, para elegirlas rápidamente al reservar entradas y poder eliminarlas cuando quiera.

## Trazabilidad
- **Caso de uso:** CU-06 — Gestionar medios de pago tokenizados (`RF-08`). Actor principal: `CLIENTE` autenticado. Actor externo: ninguno (tokenización simulada en el servidor).
- **Requisitos que cubre:**
  - **RF-08:** Registrar, listar y eliminar hasta 5 tarjetas activas.
  - **RNF-Seguridad-PCI:** nunca se reciben ni guardan el número completo (PAN) ni el CVV; el token interno no sale del servidor; SQL parametrizado y control de propiedad.
- **Persistencia involucrada:**
  - **PostgreSQL:** tabla `medio_pago_usuario`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `medio_pago_usuario` | crea, lee y desactiva | `id_medio_pago`, `id_usuario`, `tipo` (`FISICA` / `VIRTUAL`), `marca`, `ultimos_4`, `alias`, `card_token_hash` (solo servidor), `activa`, `fecha_registro` | Pertenece a `usuario`; referenciada por `reserva.id_medio_pago` |

**Datos de ejemplo (semilla):** tarjetas enmascaradas de prueba (por ejemplo, `Visa •••• 8412`) sin números completos.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Sin datos sensibles:** si la petición trae `pan`, `cardNumber`, `cvv` o `cvc`, el servidor la rechaza con `400`. Solo se reciben `tipo`, `marca`, `ultimos_4` (exactamente 4 dígitos) y `alias`.
2. **Token interno:** el servidor genera un `card_token_hash` (SHA-256) que representa la tarjeta tokenizada. Nunca se devuelve al navegador; el frontend solo recibe `id_medio_pago`, `tipo`, `marca`, `ultimos_4`, `alias` y `activa`.
3. **Máximo 5 tarjetas activas:** al intentar agregar una sexta, `409` *"Límite alcanzado: puedes registrar máximo 5 tarjetas activas por cuenta."*
4. **Eliminación:** `DELETE /api/payment-methods/:id` desactiva la tarjeta (`activa = FALSE`) solo si pertenece al usuario de la cookie (`WHERE id_medio_pago = $1 AND id_usuario = $2`). Si no es suya o no existe, `404`.
5. **Uso en el checkout:** al reservar (HU-03) el usuario puede elegir una tarjeta guardada; el backend comprueba en la transacción que sea suya y esté activa. En compras externas (HU-06) la tarjeta no se usa.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `medio_pago_usuario` | (no existe) | Registro de tarjeta | Sesión válida, menos de 5 activas, 4 dígitos válidos, sin PAN ni CVV | Generar `card_token_hash` y guardar los metadatos | **Activa** |
| `medio_pago_usuario` | Activa | Eliminación | La tarjeta es del usuario | `UPDATE ... SET activa = FALSE` | **Inactiva** |

## Flujo de interacción
1. El usuario abre su cuenta y entra a **Métodos de Pago**.
2. Elige si la tarjeta es física o virtual, la marca, los últimos 4 dígitos y un alias.
3. La tarjeta aparece enmascarada (`Visa •••• 8412`).
4. Al reservar, puede seleccionarla como medio de pago.
5. Puede eliminarla cuando quiera.

**Variantes:**
- Ya tiene 5 tarjetas activas: `409`.
- Se envían datos completos de la tarjeta: `400`.
- Intenta borrar una tarjeta ajena: `404` y no se modifica nada.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| No aplica | — | La tokenización se simula en el servidor; no hay procesador de pagos conectado |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Tarjetas tokenizadas y uso en el checkout

  Escenario: HU-04-ESC-01 Registro de una tarjeta virtual
    Dado que soy un usuario autenticado con menos de 5 tarjetas activas
    Cuando registro una tarjeta "VIRTUAL" marca "Visa" con últimos 4 dígitos "8412" y alias "Prepago Nocturna"
    Entonces PostgreSQL guarda los metadatos y un card_token_hash generado en el servidor
    Y la respuesta no incluye el card_token_hash
    Y veo "Visa •••• 8412" en mi lista de tarjetas

  Escenario: HU-04-ESC-02 Rechazo de datos sensibles
    Dado que soy un usuario autenticado
    Cuando envío una tarjeta que incluye el número completo o el CVV
    Entonces el sistema responde HTTP 400 y no guarda nada

  Escenario: HU-04-ESC-03 Límite de 5 tarjetas
    Dado que ya tengo 5 tarjetas activas
    Cuando intento registrar una sexta
    Entonces el sistema responde HTTP 409 indicando el máximo de 5 tarjetas

  Escenario: HU-04-ESC-04 Eliminación de una tarjeta ajena
    Dado que la tarjeta 42 pertenece a otro usuario
    Cuando intento eliminarla con mi sesión
    Entonces el sistema responde HTTP 404 y la tarjeta no se modifica

  Escenario: HU-04-ESC-05 Uso de una tarjeta guardada al reservar
    Dado que tengo una tarjeta activa guardada
    Cuando reservo 2 entradas eligiendo esa tarjeta
    Entonces el backend valida que la tarjeta sea mía dentro de la transacción de reserva (HU-03)
    Y la reserva queda asociada a ese id_medio_pago
```

## Decisiones tomadas en la validación
- **Tokenización simulada:** se guarda un hash interno en lugar de datos de la tarjeta, para dejar listo el patrón sin manejar información bancaria real.
- **Eliminación lógica:** las tarjetas se desactivan en vez de borrarse, para no romper reservas antiguas que las referencian.

## Fuera de alcance de esta historia
- Cobros reales con Webpay Oneclick u otro procesador.
- Tarjeta predeterminada.
- Configuración por local para habilitar o deshabilitar el pago con tarjeta guardada.

---

# HU-05 — Publicación, edición y eliminación de reseñas para asistentes verificados

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario que asistió a un evento ya finalizado, quiero dejar una calificación de 1 a 5 estrellas y un comentario de hasta 150 palabras sobre el local, con la marca de asistente verificado, y poder editarla o eliminarla, para que el ranking sea confiable y libre de spam.

## Trazabilidad
- **Caso de uso:** CU-04 — Calificar y reseñar recinto nocturno (`RF-09`). Actor principal: `CLIENTE` con asistencia verificada.
- **Requisitos que cubre:**
  - **RF-09:** Una reseña por usuario y recinto, solo para asistentes verificados, con edición, eliminación y recálculo del rating.
  - **RNF-Integridad-Híbrida:** escritura en PostgreSQL (`resena`) y en MongoDB (`recintos.resenas[]`, `rating`, `reviews_count`).
  - **RNF-Seguridad:** el dueño del local no puede reseñarse; SQL parametrizado.
- **Persistencia involucrada:**
  - **PostgreSQL:** `resena` (índice único `uq_resena_usuario_recinto` sobre `id_usuario, id_recinto`), consultando `reserva`, `entrada_qr` y `evento`.
  - **MongoDB Atlas:** arreglo embebido `recintos.resenas[]` (con `verificada_asistencia: true`) y recálculo de `rating` y `reviews_count`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `reserva` / `entrada_qr` / `evento` | solo lee (condición obligatoria) | `id_usuario`, `estado_qr = 'ASISTIDA'`, `estado_evento = 'REALIZADO'` | Habilitan la reseña |
| `resena` (PostgreSQL) | crea, actualiza y elimina | `id_resena`, `calificacion` (1 a 5), `comentario`, `fecha_publicacion`, `id_usuario`, `id_recinto` | Única por `(id_usuario, id_recinto)` |
| `recintos.resenas[]` (MongoDB) | inserta, actualiza y quita | `id_resena`, `calificacion`, `comentario`, `verificada_asistencia`, `fecha`, `usuario { id_usuario, nombre }` | Embebida en el recinto |

**Datos de ejemplo (semilla):** reseñas en locales de Valparaíso y Viña del Mar (`Club El Huevo`, `Bar La Playa`, `Cervecería Altamira`, `Club OVO`).

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Asistente verificado:** solo puede reseñar quien tenga al menos una entrada con `estado_qr = 'ASISTIDA'` en un evento de ese recinto que esté en estado `REALIZADO`. Si no, `403` *"Solo asistentes verificados (entrada QR validada en puerta en evento REALIZADO) pueden dejar reseña."* Las compras externas (`ASISTIDO_SIN_VERIFICACION`) no cuentan, porque no tienen QR.
2. **Sin autocalificación:** si el usuario es el `id_host` del recinto, `403`.
3. **Contenido:** calificación entera entre 1 y 5 y comentario obligatorio (`400` si falta algo); máximo **150 palabras**, contadas en el servidor (`400` si se excede).
4. **Una por local:** si ya reseñó el recinto, `409` *"Ya publicaste una reseña para este recinto. Puedes editarla o eliminarla."*; la interfaz abre su reseña en modo edición.
5. **Edición y eliminación:** `PUT /api/reviews/:id` y `DELETE /api/reviews/:id` solo funcionan sobre reseñas propias (`404` si no lo es). Cada cambio actualiza MongoDB y recalcula el rating (redondeado a 1 decimal) y la cantidad de reseñas.
6. **Recinto inexistente:** `404`.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `resena` | (no existe) | Envío de calificación y comentario | Entrada `ASISTIDA` en evento `REALIZADO`, no es el Host, ≤ 150 palabras | `INSERT` en `resena`, `$push` en `recintos.resenas[]` y recálculo | **Publicada** |
| `resena` | Publicada | Edición | Es del usuario y ≤ 150 palabras | `UPDATE` en PostgreSQL y en el subdocumento de MongoDB | **Actualizada** |
| `resena` | Publicada | Eliminación | Es del usuario | `DELETE` en PostgreSQL y `$pull` en MongoDB | **Eliminada** |

## Flujo de interacción
1. El usuario abre la ficha de un local y entra a la pestaña **Reseñas**.
2. Presiona **Dejar Reseña** (o **Editar** si ya opinó).
3. Elige de 1 a 5 estrellas y escribe su comentario viendo el contador de palabras.
4. El backend valida y guarda; la reseña aparece en la ficha con la marca de asistente verificado y el rating se actualiza.

**Variantes:**
- Sin asistencia verificada o evento aún no finalizado: `403` con mensaje explicativo.
- Es el dueño del local: `403`.
- Más de 150 palabras: `400` sin perder lo escrito.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| No aplica | — | Todo se resuelve entre PostgreSQL y MongoDB |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Reseñas exclusivas para asistentes verificados

  Escenario: HU-05-ESC-01 Publicación exitosa
    Dado que tengo una entrada "ASISTIDA" en un evento "REALIZADO" de "Club El Huevo"
    Y no soy el Host de ese recinto
    Cuando envío 5 estrellas y un comentario de 25 palabras
    Entonces se guarda en la tabla "resena" y se embebe en "recintos.resenas[]" de MongoDB
    Y el rating promedio y la cantidad de reseñas del local se recalculan

  Esquema del escenario: HU-05-ESC-02 Bloqueo a quien no puede reseñar
    Dado que <situacion> en "Bar La Playa"
    Cuando intento publicar una reseña
    Entonces el sistema responde HTTP 403

    Ejemplos:
      | situacion                                                   |
      | no tengo entradas en estado "ASISTIDA"                      |
      | mi entrada "ASISTIDA" es de un evento que no está "REALIZADO" |
      | soy el Host propietario del recinto                          |

  Escenario: HU-05-ESC-03 Segunda reseña en el mismo local
    Dado que ya publiqué una reseña en "Cervecería Altamira"
    Cuando intento publicar otra en el mismo local
    Entonces el sistema responde HTTP 409 y me ofrece editar o eliminar la existente

  Escenario: HU-05-ESC-04 Edición de la propia reseña
    Dado que tengo una reseña de 3 estrellas en "Cervecería Altamira"
    Cuando la edito y cambio la nota a 5 estrellas
    Entonces se actualiza en PostgreSQL y en MongoDB sin crear una reseña nueva
    Y se recalcula el rating del local

  Escenario: HU-05-ESC-05 Comentario demasiado largo
    Dado que soy asistente verificado del local
    Cuando envío un comentario de 165 palabras
    Entonces el sistema responde HTTP 400 "La reseña no puede superar las 150 palabras."
```

## Decisiones tomadas en la validación
- **Solo asistentes verificados** con QR validado en la puerta y evento finalizado.
- **Una reseña por local**, editable y eliminable, con tope de 150 palabras.
- **Sin autocalificación** del dueño del local.

## Fuera de alcance de esta historia
- Moderación de reseñas por el Administrador.
- Respuesta pública del Host a las reseñas.

---

# HU-06 — Registro de Administrador de Local (Host), alta de recinto y modalidad de entradas

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como dueño o administrador de un local nocturno, quiero crear una cuenta comercial, registrar mi local con su ubicación, patente y documentación legal en formato ultraligero, y elegir cómo vendo mis entradas (todo en DondeE, mixto o en una boletería externa), para quedar en revisión y después publicar eventos.

## Trazabilidad
- **Caso de uso:** CU-03 — Registrar cuenta comercial y dar de alta un recinto (`RF-06`). Actor principal: Administrador de Local (`HOST`). Actor secundario: `ADMIN` (revisa en HU-08). Actores externos: boleterías externas (Passline, Ticketmaster, Puntoticket, etc.).
- **Requisitos que cubre:**
  - **RF-06:** Cuenta `HOST`, alta del recinto en `PENDIENTE` y elección de `modalidad_entradas`.
  - **RNF-Cloud / Vercel:** documentación ligera (metadatos + huella SHA-256 + ficha de hasta 2 KB), sin subir archivos pesados.
  - **RNF-Seguridad:** cookie `HttpOnly`; SQL parametrizado.
- **Persistencia involucrada:**
  - **PostgreSQL:** `usuario` (rol `HOST`), `recinto` y `documentacion_recinto`.
  - **MongoDB Atlas:** copia del recinto en `recintos`, oculta del mapa mientras esté `PENDIENTE`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `usuario` | crea | `nombre`, `email`, `telefono` (opcional), `password_hash`, `rol` (`HOST`) | `usuario (HOST) 1 – 0..* recinto` |
| `recinto` | crea y lee | `id_recinto`, `nombre_local`, `direccion`, `sector`, `ciudad`, `tipo`, `lat`, `lng`, `patente_municipal`, `estado_validacion` (`PENDIENTE`), `modalidad_entradas`, `url_boleteria_externa`, `aforo_total`, `precio_entrada`, `id_host` | `recinto 1 – 0..* documentacion_recinto`; `recinto 1 – 0..* evento` |
| `documentacion_recinto` | crea | `id_doc`, `id_recinto`, `tipo_doc` (`PATENTE_ALCOHOLES` / `EVENTOS_MASIVOS` / `PLAN_SEGURIDAD` / `OTRO`), `nombre_archivo`, `mime_type`, `tamano_bytes`, `sha256_hash`, `ficha_resumen` (JSONB), `fecha_carga` | Una fila por documento |
| `reserva` | crea (compra externa) | `tipo_registro` (`ASISTIDO_SIN_VERIFICACION`), `ticket_code` (`EXT-...`), `total_pagado` (0) | Sin filas en `entrada_qr` |

**Datos de ejemplo (semilla):** recintos asociados a Hosts en Valparaíso y Viña del Mar, más solicitudes `PENDIENTE` creadas durante la demo.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Roles:** `HOST` en la base de datos es el *Administrador de Local* en la interfaz; `ADMIN` es el Administrador Global de DondeE.
2. **Cuenta comercial:** se crea desde el mismo modal de HU-01 eligiendo *Administrador de Local*, con correo, contraseña y teléfono opcional.
3. **Alta del recinto (`POST /api/host/venues`):**
   - Obligatorios: nombre del local, dirección y patente municipal (`400` si falta alguno).
   - `aforo_total` mínimo 20 (150 por defecto) y `precio_entrada` ≥ 0.
   - Todo recinto nace **`PENDIENTE`**, invisible en el mapa público, y se avisa a los `ADMIN` con una notificación `NUEVO_RECINTO_PENDIENTE`.
4. **Documentación ultraligera:**
   - El navegador calcula la huella SHA-256 de cada archivo (permiso de eventos masivos, patente de alcoholes, plan de seguridad u otro) y envía solo sus metadatos, sin subir el archivo.
   - El servidor rechaza con `400` una huella que no tenga 64 caracteres hexadecimales o una ficha resumen de más de 2 KB.
5. **Modalidad de entradas (`modalidad_entradas`):**
   - **`NATIVO_DONDEE`:** toda la venta ocurre en DondeE, con QR (HU-03).
   - **`HIBRIDO`:** el usuario elige en el checkout si compra en DondeE (con QR) o en la boletería externa del local. Exige `url_boleteria_externa`. Es la modalidad por defecto.
   - **`EXTERNO`:** la venta ocurre en la boletería externa. Exige `url_boleteria_externa`.
   - Si la modalidad es `HIBRIDO` o `EXTERNO` y falta una URL que empiece con `http`, `400`.
6. **Asistido (Sin verificación):** cuando el usuario compra por la boletería externa, DondeE lo anota con `tipo_registro = 'ASISTIDO_SIN_VERIFICACION'`: no descuenta stock, no cobra cargo de servicio, no genera QR y no permite reenvío (`400`). En el historial aparece como **ASISTIDO SIN VERIFICACIÓN** y no habilita reseñas (HU-05).
7. **Eventos en recinto pendiente:** si el Host intenta crear un evento en un local que no está `APROBADO`, `409` (HU-07).

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `usuario` | (no registrado) | Registro como Administrador de Local | Correo nuevo y contraseña válida | Crear usuario `HOST` y emitir cookie | **Host autenticado** |
| `recinto` | (no existe) | Envío del formulario de alta | Nombre, dirección y patente presentes; URL si es `HIBRIDO`/`EXTERNO`; huellas válidas | `INSERT` en `recinto` y `documentacion_recinto`, copia en MongoDB, aviso al `ADMIN` | **PENDIENTE** |
| `reserva` | (no existe) | Usuario confirma compra externa | Local `EXTERNO`, o `HIBRIDO` eligiendo boletería externa | Crear reserva sin QR ni descuento de stock | **ASISTIDO_SIN_VERIFICACION** |

## Flujo de interacción
1. El dueño del local se registra eligiendo *Administrador de Local* y queda con sesión activa.
2. En su panel completa los datos del local: nombre, dirección, sector, ciudad, tipo, ubicación, patente, aforo y precio.
3. Adjunta sus documentos; el navegador calcula cada huella SHA-256 y muestra la ficha sin subir archivos.
4. Elige la modalidad de entradas e ingresa la URL de su boletería si corresponde.
5. Envía la solicitud; el local queda **PENDIENTE** en su panel y oculto en el mapa hasta la revisión del `ADMIN`.

**Variantes:**
- Falta la patente, el nombre o la dirección: `400`.
- `HIBRIDO` o `EXTERNO` sin URL válida: `400`.
- Huella SHA-256 inválida o ficha de más de 2 KB: `400`.
- Compra en boletería externa: queda como **Asistido (Sin verificación)**, sin QR ni reseña.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| Boleterías externas (Passline, Ticketmaster, URL propia) | Redirección al enlace configurado | La compra ocurre fuera de DondeE; DondeE solo anota el registro sin verificación |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Registro de Administrador de Local, alta de recinto y modalidad de entradas

  Escenario: HU-06-ESC-01 Alta de recinto con documentación ultraligera
    Dado que me registré como Administrador de Local (rol "HOST")
    Cuando registro mi local con patente, ubicación y aforo de 200 personas
    Y adjunto el permiso de eventos masivos, la patente de alcoholes y el plan de seguridad
    Y elijo la modalidad "NATIVO_DONDEE"
    Entonces el navegador envía solo metadatos y huellas SHA-256, sin subir los archivos
    Y PostgreSQL guarda el recinto en estado "PENDIENTE" y una fila por documento
    Y MongoDB guarda la copia del recinto sin mostrarlo en el mapa público
    Y los ADMIN reciben la notificación de nuevo local pendiente

  Escenario: HU-06-ESC-02 Modalidad Externa sin URL
    Dado que tengo sesión como Administrador de Local
    Cuando registro un local con modalidad "EXTERNO" sin URL de boletería
    Entonces el sistema responde HTTP 400 pidiendo la URL de la boletería externa

  Escenario: HU-06-ESC-03 Huella SHA-256 inválida
    Dado que estoy dando de alta un local
    Cuando envío un documento con una huella que no tiene 64 caracteres hexadecimales
    Entonces el sistema responde HTTP 400 y no crea el recinto

  Escenario: HU-06-ESC-04 Compra en boletería externa
    Dado que un local aprobado opera en modalidad "EXTERNO"
    Cuando un usuario autenticado elige comprar en la boletería externa y confirma
    Entonces se crea una reserva con tipo_registro "ASISTIDO_SIN_VERIFICACION", sin QR y sin descontar stock
    Y en su historial aparece como "ASISTIDO SIN VERIFICACIÓN" sin permiso para reseñar

  Escenario: HU-06-ESC-05 Evento en un local pendiente
    Dado que mi recinto está en estado "PENDIENTE"
    Cuando intento crear un evento en él
    Entonces el sistema responde HTTP 409 indicando que el recinto espera validación
```

## Decisiones tomadas en la validación
- **Roles:** se mantiene `HOST` para los dueños de locales y `ADMIN` para los administradores de DondeE.
- **Documentación ultraligera:** no se guardan archivos en las bases ni en Vercel, solo metadatos y huellas verificables.
- **Asistido (Sin verificación):** las compras externas quedan anotadas, pero no cuentan como asistencia verificada.

## Fuera de alcance de esta historia
- Aprobación o rechazo del recinto (HU-08).
- Registro de Host solo con teléfono.
- Exigir los 3 documentos como obligatorios en el servidor.

---

# HU-07 — Gestión de eventos del local, Validador QR en puerta, cierre a 0 cupos y finalización

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como Administrador de Local, quiero crear eventos en mi local aprobado, dar acceso a mi personal de puerta para escanear los QR, confirmar el cierre cuando se agoten los cupos y marcar el evento como realizado o cancelado, para controlar el ingreso real y habilitar las reseñas de quienes asistieron.

## Trazabilidad
- **Caso de uso:** CU-07 — Ciclo de vida de eventos, control de puerta y cancelación (`RF-10`, `RF-11`). Actor principal: `HOST`. Actores secundarios: `VALIDADOR` y `ADMIN`. Actor externo: Resend.
- **Requisitos que cubre:**
  - **RF-10:** Evento en `CREANDO` hasta que lo apruebe el `ADMIN`; luego `REALIZADO` o `CANCELADO`; confirmación de cierre a 0 cupos.
  - **RF-11:** Cuentas `VALIDADOR` asociadas a un recinto para validar QR (`VIGENTE` → `ASISTIDA`).
  - **RNF-Integridad-Híbrida / Seguridad:** sincronización PostgreSQL + MongoDB; control de propiedad por recinto.
- **Persistencia involucrada:**
  - **PostgreSQL:** `evento`, `usuario` (`rol = 'VALIDADOR'`, `id_recinto_asignado`), `entrada_qr` y `notificacion`.
  - **MongoDB Atlas:** estado y visibilidad del evento en `eventos`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `evento` | crea, lee y modifica | `id_evento`, `titulo`, `descripcion`, `fecha_hora`, `precio_entrada`, `categoria_musical`, `aforo_total`, `aforo_disponible`, `estado_evento`, `stock_cero_confirmado`, `motivo_rechazo_cancelacion`, `ticket_provider`, `id_recinto` | Pertenece a `recinto` |
| `usuario` (`VALIDADOR`) | crea | `nombre`, `email`, `password_hash`, `rol`, `id_recinto_asignado` | Asociado a un solo recinto |
| `entrada_qr` | lee y modifica | `codigo_qr`, `cupos_asociados`, `estado_qr`, `validado_por_id`, `fecha_validacion` | Pertenece a `reserva` |
| `notificacion` | crea | `id_usuario_destino`, `tipo`, `titulo`, `mensaje`, `leida`, `fecha_creacion` | Avisos al Host, a los compradores y al `ADMIN` |

**Datos de ejemplo (semilla):** eventos con `aforo_total` dentro del aforo de su recinto y entradas `VIGENTE` listas para validar.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Creación de eventos (`POST /api/host/events`):**
   - Obligatorios: título, fecha, recinto y aforo de al menos 1 (`400`).
   - El recinto debe ser del Host (`403`) y estar `APROBADO` (`409`).
   - El aforo del evento no puede superar el `aforo_total` del recinto (`409`).
   - El evento nace en **`CREANDO`**, oculto del mapa, y se avisa a los `ADMIN` con `EVENTO_POR_APROBAR` (aprobación en HU-08).
2. **Cuentas Validador (`POST /api/host/validators`):** el Host crea una cuenta con nombre, correo y contraseña asociada a uno de sus recintos (`403` si el recinto no es suyo; `409` si el correo ya existe). El Validador solo tiene acceso a la vista de escaneo: las rutas del Host y del Admin le responden `403`.
3. **Lectura del QR en puerta (`POST /api/validator/scan`):**
   - Pueden escanear el `VALIDADOR` (solo QR de su recinto), el `HOST` (solo de sus locales) y el `ADMIN` (de cualquier recinto).
   - Respuestas: QR inexistente `404`; QR de otro recinto `403`; evento cancelado `409`; QR ya usado `409`.
   - Si todo está bien, la entrada pasa a **`ASISTIDA`** y se guardan `validado_por_id` y `fecha_validacion`. El panel muestra el evento y los **cupos asociados** al QR.
4. **Cierre a 0 cupos:** cuando una reserva deja el evento en 0, el Host recibe la notificación `STOCK_CERO_CONFIRMACION`. Al confirmar (`PATCH /api/host/events/:id/status` con `CONFIRM_ZERO_STOCK`), el evento queda con `stock_cero_confirmado = true`: sigue `APROBADO`, pero sale del mapa, del buscador y de la cartelera. Si el stock no es 0, `409`.
5. **Ajuste manual de stock (`PATCH /api/host/events/:id/stock`):** el Host puede corregir el `aforo_disponible` de su evento; si queda mayor que 0, se quita el cierre por aforo y el evento vuelve a mostrarse.
6. **Finalización (`REALIZADO`):** el Host marca el evento como realizado; desde ese momento quienes tengan entradas `ASISTIDA` pueden reseñar (HU-05).
7. **Cancelación (`CANCELADO`):** el Host cancela con un motivo opcional. El evento sale del mapa, sus QR dejan de servir en la puerta y cada comprador con reserva pagada recibe una **notificación en la app y un correo vía Resend** explicando que el reembolso se gestiona por el canal externo (DondeE no procesa devoluciones). Los `ADMIN` reciben la alerta **"Evento Cancelado"**.
8. Solo el Host dueño del evento puede cambiar su estado (`403` si no lo es).

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `evento` | (no existe) | El Host crea el evento | Recinto propio, `APROBADO` y aforo dentro del límite | Guardar en PostgreSQL y MongoDB y avisar al `ADMIN` | **CREANDO** |
| `evento` | `CREANDO` | El `ADMIN` aprueba (HU-08) | Aforo dentro del límite | Publicar en mapa y cartelera | **APROBADO** |
| `evento` | `APROBADO` | El Host confirma el cierre por aforo | `aforo_disponible = 0` | `stock_cero_confirmado = true` | **APROBADO** (oculto) |
| `entrada_qr` | `VIGENTE` | Escaneo en puerta | Validador del recinto, evento no cancelado | Guardar validador y fecha | **ASISTIDA** |
| `evento` | `APROBADO` | El Host marca el término | Es el dueño | Cambiar estado y habilitar reseñas | **REALIZADO** |
| `evento` | `APROBADO` / `CREANDO` | El Host cancela | Es el dueño | Ocultar, avisar a compradores (app + correo) y al `ADMIN` | **CANCELADO** |

## Flujo de interacción
1. El Host crea un evento desde su panel; queda en **CREANDO** hasta la revisión del `ADMIN`.
2. Opcionalmente crea cuentas Validador para su personal de puerta.
3. Una vez aprobado, el evento aparece en el mapa y comienza la venta.
4. Si se agotan los cupos, el Host recibe el aviso y confirma el cierre; el evento desaparece del mapa.
5. En la puerta, el Validador escanea o escribe el código del QR, ve cuántas entradas trae y confirma el ingreso.
6. Al terminar, el Host marca el evento como **REALIZADO** y se habilitan las reseñas.
7. Si hay un problema, el Host lo cancela indicando el motivo; los compradores y el `ADMIN` son avisados.

**Variantes:**
- QR ya usado o de evento cancelado: alerta y `409`.
- QR de otro local: `403`.
- Confirmar cierre con cupos disponibles: `409`.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| Resend API (`IMailProvider`) | Correo de cancelación con instrucciones de reembolso externo y alerta al `ADMIN` | Mismo contenido que la notificación en la app; modo simulado si falta `RESEND_API_KEY` |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Ciclo de vida de eventos, Validador QR, cierre a 0 cupos y finalización

  Escenario: HU-07-ESC-01 Creación de evento en estado CREANDO
    Dado que soy Host de un recinto "APROBADO" con aforo de 200 personas
    Cuando creo un evento con 180 cupos
    Entonces el evento queda en estado "CREANDO" oculto del mapa
    Y los ADMIN reciben la notificación de evento por aprobar

  Escenario: HU-07-ESC-02 Evento que supera el aforo del local
    Dado que soy Host de un recinto "APROBADO" con aforo de 150 personas
    Cuando intento crear un evento con 250 cupos
    Entonces el sistema responde HTTP 409 indicando que supera el aforo autorizado

  Escenario: HU-07-ESC-03 Habilitación de un Validador
    Dado que soy Host de un recinto aprobado
    Cuando creo una cuenta "VALIDADOR" para ese recinto
    Entonces la cuenta queda asociada a mi recinto
    Y solo puede acceder a la vista de escaneo QR

  Escenario: HU-07-ESC-04 Validación de un QR con 2 entradas
    Dado que un asistente presenta un QR "VIGENTE" con 2 cupos asociados
    Cuando el Validador de ese recinto lo escanea
    Entonces el panel muestra el evento y las 2 entradas válidas
    Y la entrada pasa a "ASISTIDA" con el validador y la fecha registrados

  Esquema del escenario: HU-07-ESC-05 QR rechazado en la puerta
    Dado que el Validador de "Club El Huevo" escanea <qr>
    Cuando intenta confirmar el ingreso
    Entonces el sistema responde <codigo>

    Ejemplos:
      | qr                                  | codigo             |
      | un QR ya validado                   | HTTP 409 Conflict  |
      | un QR de un evento cancelado        | HTTP 409 Conflict  |
      | un QR de otro recinto               | HTTP 403 Forbidden |

  Escenario: HU-07-ESC-06 Confirmación del cierre por aforo completo
    Dado que un evento "APROBADO" llegó a 0 cupos y recibí la notificación
    Cuando confirmo el cierre desde mi panel
    Entonces el evento queda con stock_cero_confirmado en PostgreSQL y MongoDB
    Y deja de aparecer en el mapa, el buscador y la cartelera

  Escenario: HU-07-ESC-07 Finalización del evento
    Dado que concluye un evento con entradas en estado "ASISTIDA"
    Cuando marco el evento como "REALIZADO"
    Entonces esos asistentes quedan habilitados para reseñar el local (HU-05)

  Escenario: HU-07-ESC-08 Cancelación con aviso a compradores y al ADMIN
    Dado que un evento "APROBADO" tiene compradores con reservas pagadas
    Cuando lo cancelo indicando el motivo
    Entonces el evento sale del mapa y sus QR dejan de servir en la puerta
    Y cada comprador recibe una notificación en la app y un correo con el procedimiento de reembolso externo
    Y los ADMIN reciben la alerta "Evento Cancelado"
```

## Decisiones tomadas en la validación
- **Aprobación del `ADMIN`:** todo evento pasa por revisión antes de publicarse (HU-08).
- **Validador acotado:** cada cuenta de puerta queda ligada a un solo recinto.
- **Cierre por aforo como marca:** el evento sigue `APROBADO` y solo se oculta (`stock_cero_confirmado`).
- **Reembolsos fuera de la app:** DondeE solo informa el procedimiento.

## Fuera de alcance de esta historia
- Edición y reenvío de un evento rechazado.
- Procesamiento de devoluciones dentro de DondeE.

---

# HU-08 — Fiscalización de recintos y eventos (`ADMIN`), notificaciones y monitoreo híbrido

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como Administrador Global de DondeE, quiero aprobar o rechazar los recintos pendientes y los eventos en creación (verificando que el aforo del evento no supere el del local), recibir avisos de nuevos locales, nuevos eventos y cancelaciones, y monitorear las bases de datos y las métricas, para que todo lo publicado sea legal, seguro y consistente.

## Trazabilidad
- **Caso de uso:** CU-05 / CU-08 — Fiscalización y observabilidad (`RF-07`). Actor principal: `ADMIN`. Actor secundario: `HOST` (recibe las resoluciones). Actor externo: Resend.
- **Requisitos que cubre:**
  - **RF-07:** Panel exclusivo del `ADMIN` para aprobar o rechazar recintos y eventos.
  - **RNF-Integridad-Híbrida:** regla `evento.aforo_total <= recinto.aforo_total`; sincronización con MongoDB; estado de ambas bases en `GET /api/health`; consultas de agregación en MongoDB.
  - **RNF-Seguridad / Privacidad:** acceso solo para `ADMIN` (`403` al resto) y correos enmascarados en los listados.
- **Persistencia involucrada:**
  - **PostgreSQL:** `recinto`, `documentacion_recinto`, `evento`, `usuario` y `notificacion`.
  - **MongoDB Atlas:** sincronización de estados y analíticas (`venues-summary`, `top-rated`, `almost-sold-out`).

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `recinto` + `documentacion_recinto` | lee y modifica | `estado_validacion`, `motivo_rechazo`, `patente_municipal`, `aforo_total`, `modalidad_entradas`, metadatos y `sha256_hash` | Al aprobarse aparece en el mapa |
| `evento` | lee y modifica | `estado_evento`, `aforo_total`, `motivo_rechazo_cancelacion` | Debe cumplir `aforo_total <= recinto.aforo_total` |
| `notificacion` | crea y lee | `id_usuario_destino`, `tipo`, `titulo`, `mensaje`, `leida` | Avisos en la app; el correo se envía en paralelo con Resend |
| `usuario` | lee (enmascarado) | `id_usuario`, `nombre`, `email` (ej. `va***@gmail.com`), `rol` | Listados del panel |

**Datos de ejemplo (semilla):** recintos `PENDIENTE`, eventos `CREANDO`, eventos con poco stock y usuarios sin compras.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Acceso exclusivo:** las rutas `/api/admin/*`, `GET /api/users` y `GET /api/users/inactive` exigen rol `ADMIN`; cualquier otro rol recibe `403`.
2. **Revisión de recintos (`PATCH /api/admin/venues/:id/validate`):**
   - El `ADMIN` revisa patente, aforo, modalidad y la ficha documental, y resuelve `APROBADO` o `RECHAZADO` con observación opcional.
   - Se actualiza PostgreSQL y MongoDB (si se aprueba, la burbuja aparece en el mapa), y el Host recibe una **notificación en la app y un correo** con el resultado.
3. **Revisión de eventos (`PATCH /api/admin/events/:id/validate`):**
   - Al aprobar, el backend vuelve a comprobar que el aforo del evento no supere el del recinto; si lo supera, `409` y el evento no se publica.
   - Al aprobar o rechazar (con motivo opcional), el Host recibe la notificación en la app y por correo.
4. **Avisos al `ADMIN`:** recibe notificaciones cuando un Host registra un local (`NUEVO_RECINTO_PENDIENTE`), crea un evento (`EVENTO_POR_APROBAR`) o cancela uno (alerta **"Evento Cancelado"** en la app y por correo).
5. **Notificaciones:** cada usuario ve las suyas en `GET /api/notifications` y las marca como leídas con `PATCH /api/notifications/:id/read`.
6. **Monitoreo:**
   - `GET /api/health` muestra el estado de PostgreSQL y MongoDB.
   - Analíticas: resumen por recinto, ranking de mejor evaluados, eventos con **20% o menos** de stock y usuarios registrados sin compras.
   - Los listados de usuarios muestran los correos enmascarados y nunca exponen `password_hash` ni tokens.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `recinto` | `PENDIENTE` | El `ADMIN` aprueba | — | Actualizar PostgreSQL y MongoDB, mostrar en el mapa y avisar al Host | **APROBADO** |
| `recinto` | `PENDIENTE` | El `ADMIN` rechaza | — | Guardar observación y avisar al Host | **RECHAZADO** |
| `evento` | `CREANDO` | El `ADMIN` aprueba | `aforo_total <= recinto.aforo_total` | Publicar y avisar al Host | **APROBADO** |
| `evento` | `CREANDO` | El `ADMIN` intenta aprobar | Aforo mayor al del recinto | `409`, sin publicar | **CREANDO** |
| `evento` | `CREANDO` | El `ADMIN` rechaza | — | Guardar motivo y avisar al Host | **RECHAZADO** |

## Flujo de interacción
1. El `ADMIN` inicia sesión y abre el **Panel Administrador**.
2. Revisa los recintos pendientes con sus documentos y huellas, y los aprueba o rechaza.
3. Revisa los eventos en creación (fecha, precio y aforo) y los aprueba o rechaza.
4. En la pestaña de monitoreo revisa el estado de las bases, los eventos casi agotados, los usuarios sin compras y las alertas recibidas.

**Variantes:**
- Evento que supera el aforo del local: `409` *"No se puede aprobar: el aforo del evento supera el aforo máximo del local."*
- Usuario sin rol `ADMIN` que entra a las rutas del panel: `403`.

## Sistemas externos
| Sistema | Mensajes | Comportamiento |
|---------|----------|----------------|
| Resend API (`IMailProvider`) | Correos de resolución al Host y alertas al `ADMIN` | Mismo mensaje que la notificación en la app; modo simulado si falta `RESEND_API_KEY` |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Fiscalización de recintos y eventos, notificaciones y monitoreo

  Escenario: HU-08-ESC-01 Aprobación de un recinto pendiente
    Dado que soy ADMIN y existe el recinto "Terraza Mirador" en estado "PENDIENTE"
    Cuando lo apruebo desde el panel
    Entonces PostgreSQL y MongoDB lo dejan en estado "APROBADO" y aparece en el mapa
    Y el Host recibe una notificación en la app y un correo informando la aprobación

  Escenario: HU-08-ESC-02 Aprobación de un evento dentro del aforo
    Dado que "Terraza Mirador" tiene un aforo de 200 personas
    Y existe un evento "CREANDO" con 180 cupos
    Cuando lo apruebo
    Entonces el evento pasa a "APROBADO", se publica en el mapa y el Host es notificado

  Escenario: HU-08-ESC-03 Evento que supera el aforo del local
    Dado que un recinto tiene aforo de 150 personas
    Y un evento "CREANDO" de ese recinto tiene 250 cupos
    Cuando intento aprobarlo
    Entonces el sistema responde HTTP 409 y el evento no se publica

  Escenario: HU-08-ESC-04 Alerta de evento cancelado
    Dado que un Host cancela uno de sus eventos (HU-07)
    Cuando se registra la cancelación
    Entonces recibo la alerta "Evento Cancelado" en la app y por correo

  Esquema del escenario: HU-08-ESC-05 Acceso denegado a otros roles
    Dado que tengo sesión con rol <rol>
    Cuando intento entrar a las rutas del panel administrador
    Entonces el sistema responde HTTP 403

    Ejemplos:
      | rol         |
      | "CLIENTE"   |
      | "HOST"      |
      | "VALIDADOR" |

  Escenario: HU-08-ESC-06 Monitoreo con correos enmascarados
    Dado que tengo sesión como ADMIN
    Cuando abro la vista de monitoreo
    Entonces veo el estado de PostgreSQL y MongoDB, los eventos con 20% o menos de stock y los usuarios sin compras
    Y los correos aparecen enmascarados
```

## Decisiones tomadas en la validación
- **Regla dura de aforo:** se revisa al crear el evento y otra vez al aprobarlo.
- **Notificación doble:** cada resolución llega al Host en la app y por correo.
- **Alerta de cancelación al `ADMIN`:** toda cancelación de un local avisa al Administrador Global.

## Fuera de alcance de esta historia
- Auditoría de reembolsos (se gestionan fuera de la app, HU-07).
- Moderación de reseñas.
