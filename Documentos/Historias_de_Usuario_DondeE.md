# Historias de Usuario y Especificación Funcional — Proyecto DondeE

**Asignatura:** ICI-324 — Bases de Datos y Programación Web  
**Proyecto:** DondeE — Plataforma Geo-Social de Vida Nocturna y Cartelera en Tiempo Real (Gran Valparaíso)  
**Arquitectura:** Híbrida / Políglota (PostgreSQL + MongoDB Atlas) + API Transaccional en la Nube (Resend QR) + Despliegue Vercel  

## Índice de Historias

| Código | Título | Estado | Fecha confirmación |
|--------|--------|--------|--------------------|
| **HU-01** | Registro de nuevo usuario, privacidad de sesión y acceso al mapa interactivo | Cerrada | 2026-11-26 |
| **HU-02** | Navegación por el mapa interactivo, filtros geoespaciales y detalle de burbujas | Cerrada | 2026-11-26 |
| **HU-03** | Selección de actividad nocturna, pago por redirección, emisión de QR e historial | Cerrada | 2026-11-26 |
| **HU-04** | Asociación de tarjetas bancarias (físicas o virtuales) y pago directo habilitado | Cerrada | 2026-11-26 |
| **HU-05** | Publicación, edición y control de reseñas exclusivas para asistentes verificados | Cerrada | 2026-11-26 |
| **HU-06** | Registro de Administrador de Local (Host), documentación ligera y modelo de boletería | Cerrada | 2026-11-26 |
| **HU-07** | Gestión de eventos del local, Validador QR en puerta, cierre a 0 cupos y finalización | Cerrada | 2026-11-26 |
| **HU-08** | Fiscalización de recintos, verificación de parámetros de eventos (`ADMIN`) y monitoreo híbrido | Cerrada | 2026-11-26 |

---

# HU-01 — Registro de nuevo usuario, privacidad de sesión y acceso al mapa interactivo

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como nuevo usuario asistente, quiero crear una cuenta asociada a mi correo electrónico y contraseña (con opción de asociar mi número telefónico o vincularla mediante Google OAuth), para registrar mis datos, preferencias e historial de entradas de forma privada, garantizando que nadie más acceda a mi cuenta ni quede información de mi sesión expuesta en la consola del navegador, y acceder directamente al mapa interactivo al finalizar el registro.

## Trazabilidad
- **Caso de uso:** CU-00 / RF-01 — Gestión de Identidad, Registro y Acceso Seguro. Actor principal: Nuevo Usuario Asistente (`CLIENTE`; opcionalmente `HOST` en flujo comercial). Actores externos: Google Identity Services (OAuth 2.0).
- **Requisitos que cubre:**
  - **RF-01:** Creación de cuenta y autenticación por rol en base relacional.
  - **RNF-Seguridad-01:** Verificación de usuarios con JWT contra base de datos relacional (`PostgreSQL`) mediante cookie `HttpOnly` sin exponer contraseña ni token en el navegador/consola.
  - **RNF-Seguridad-02:** Consultas SQL parametrizadas/enmascaradas en todo el backend (`$1, $2...`) e irreproducibilidad de contraseñas (`bcrypt`).
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional):** Custodia la tabla `usuario` (`id_usuario`, `nombre`, `email`, `telefono`, `google_sub`, `password_hash`, `rol`, `ciudad_preferida`, `fecha_registro`) y valida unicidad e identidad en cada petición.
  - **MongoDB Atlas (NoSQL):** Lectura inmediata de recintos aprobados y cartelera geoespacial para poblar el mapa interactivo tras completar el registro.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Usuario` | crea y lee (sin `password_hash`) | `id_usuario`, `nombre`, `email`, `telefono`, `google_sub`, `password_hash`, `rol`, `ciudad_preferida`, `fecha_registro` | `Usuario 1 – 0..* Reserva` (asocia entradas); `Usuario 1 – 0..* Resena` |
| `SesionJWT` | emite en servidor (cookie `HttpOnly`) | `sub` (`id_usuario`), `rol`, `iat`, `exp` | Asociada 1 a 1 con sesión activa del navegador mediante cookie firmada `dondee_session` |
| `Recinto` (MongoDB) | lee al redirigir al mapa | `id_recinto`, `nombre_local`, `estado_validacion`, `ubicacion` | Mostrado en el mapa interactivo posterior al registro |

**Datos de ejemplo (semilla):** Cuentas iniciales en PostgreSQL con contraseñas cifradas en `bcrypt` (`ADMIN`, `HOST` y `CLIENTE`) sin contraseñas visibles en el código del Front-end ni en las respuestas de red.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Unicidad y SQL Enmascarado (Parametrizado):**
   - Toda consulta de lectura o inserción sobre `usuario` utiliza consultas SQL parametrizadas (`$1, $2...`) en `pg`; se prohíbe concatenar o interpolar variables directamente en strings SQL.
   - Tanto `email` como `telefono` (si se ingresa) deben ser únicos; un intento duplicado retorna HTTP `409 Conflict` sin divulgar información sensible de la cuenta preexistente.
2. **Política de Contraseñas y Accesibilidad (WCAG):**
   - El formulario muestra explícitamente la regla antes de escribir: **mínimo 8 caracteres y al menos 1 número**.
   - El campo contraseña usa `type="password"`, se valida en cliente y servidor, y el estado del input en memoria se limpia inmediatamente al enviar.
   - En PostgreSQL se almacena exclusivamente el hash criptográfico (`bcrypt`); jamás se retorna `password_hash` ni `password` hacia el navegador.
3. **Privacidad Total en Navegador y Consola (`JWT HttpOnly` + Anti-IDOR):**
   - Al completarse el registro o vinculación con Google, el backend firma el JWT (`HMAC-SHA256`, expiración 8 horas) y lo adjunta **solo** mediante cabecera `Set-Cookie` con atributos `HttpOnly`, `SameSite=Lax` y `Secure` (en HTTPS/producción).
   - El token JWT **no** viaja en el JSON de respuesta, **no** se guarda en `localStorage` ni `sessionStorage`, no es accesible desde `document.cookie` y nunca se imprime por `console.log`.
   - Cualquier consulta posterior de entradas, preferencias o perfil identifica al usuario **únicamente** extrayendo `id_usuario` desde la cookie JWT verificada contra PostgreSQL, bloqueando accesos horizontales entre usuarios (Anti-IDOR).
4. **Vinculación Google OAuth y Teléfono (Opción A):**
   - El campo teléfono acepta formato chileno normalizado (opcional en el registro, vinculable al perfil).
   - El botón **"Continuar con Google"** valida el `id_token` oficial en el backend antes de crear o vincular al usuario en PostgreSQL y emitir la cookie `HttpOnly`.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `Usuario` | (no registrado) | Envío de formulario de registro por correo | `email` único, contraseña válida ($\ge 8$ chars + 1 dígito) | Cifrar password con `bcrypt`, ejecutar `INSERT` parametrizado en PostgreSQL, emitir cookie JWT `HttpOnly` | **Registrado / Sesión Activa** |
| `Usuario` | (no registrado) | Autorización exitosa con Google OAuth | `id_token` de Google verificado criptográficamente en backend | Crear o vincular registro en PostgreSQL (`google_sub`) sin password plano, emitir cookie JWT `HttpOnly` | **Registrado / Sesión Activa** |
| `InterfazFE` | Modal `Crear Cuenta` | Registro confirmado (`HTTP 201`) | Cookie de sesión recibida, `user` público en estado | Limpiar password del formulario, cerrar modal, mostrar toast de bienvenida y montar vista de mapa | **Mapa Interactivo** |

## Flujo de interacción
1. El usuario visitante accede a DondeE y abre la vista modal de **«Crear Cuenta»** (manteniendo la estética oscura/neón del Front-end).
2. Visualiza las dos opciones de registro: formulario tradicional (**Nombre, Correo, Teléfono opcional y Contraseña**) o botón oficial **«Continuar con Google»**.
3. En el registro por correo, ve previamente la indicación *"Requisito: mínimo 8 caracteres e incluir al menos un número"* y completa los campos (con la contraseña oculta tras `••••••`).
4. Presiona **«Registrar Cuenta»**:
   - El servidor valida formato, verifica unicidad en PostgreSQL con SQL parametrizado, genera el hash `bcrypt`, inserta al usuario y responde `HTTP 201` adjuntando la cookie `HttpOnly`.
5. Si opta por **Google OAuth**: autoriza en el pop-up oficial de Google, el backend verifica el token con Google, crea o vincula su registro en PostgreSQL y emite la misma cookie `HttpOnly`.
6. Al confirmarse cualquiera de los dos caminos, el formulario limpia los datos sensibles de memoria, cierra el modal, muestra una notificación discreta de bienvenida y deja al usuario **directamente en el mapa interactivo** con su sesión activa y lista para consultar locales y asociar futuras entradas.

**Variantes:**
- Si la contraseña tiene menos de 8 caracteres o no contiene números: el sistema bloquea el envío y muestra el detalle exacto bajo el campo sin recargar ni borrar correo/nombre.
- Si el correo ya existe en PostgreSQL: el sistema devuelve `409 Conflict` con el mensaje *"Ya existe una cuenta registrada con ese correo electrónico"* sin exponer datos del titular.
- Si el usuario abre las DevTools (`Console`, `Application → Cookies / LocalStorage`, `Network`) durante o después del registro: no visualiza contraseñas guardadas ni ningún token JWT legible desde JavaScript.
- Si falla la validación de Google OAuth o el usuario cancela el pop-up: permanece en el modal con aviso claro y sin crear sesión ni registro en PostgreSQL.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción |
|---------|----------|------------------------------|
| Google Identity Services (OAuth 2.0) | Token de identidad (`id_token`) enviado al backend para verificación criptográfica | El backend verifica audiencia (`GOOGLE_CLIENT_ID`), firma y correo verificado antes de crear/vincular la cuenta en PostgreSQL |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Registro de nuevo usuario con privacidad de sesión y acceso al mapa interactivo

  Antecedentes:
    Dado que me encuentro en la plataforma DondeE como visitante
    Y abro la vista modal de "Crear Cuenta" manteniendo la estética del sitio

  Escenario: HU-01-ESC-01 Registro exitoso con correo, teléfono opcional y acceso directo al mapa
    Dado que ingreso el nombre "Camila Fuentes", correo "camila.fuentes@uv.cl" y teléfono "+56987654321"
    Y escribo la contraseña válida "Nocturna2026" en un campo oculto de tipo password
    Cuando envío el formulario de registro
    Entonces el backend inserta el usuario en PostgreSQL mediante consulta SQL parametrizada con hash bcrypt
    Y emite el token JWT exclusivamente dentro de una cookie HttpOnly
    Y el cuerpo JSON de respuesta contiene únicamente datos públicos sin token ni password_hash
    Y el formulario se cierra mostrándome el mapa interactivo con una notificación de bienvenida

  Escenario: HU-01-ESC-02 Registro o vinculación exitosa mediante Google OAuth
    Dado que no tengo sesión iniciada en DondeE
    Cuando selecciono "Continuar con Google" y autorizo mi cuenta en la ventana oficial de Google
    Entonces el backend verifica el token de Google en el servidor sin exponer credenciales en el navegador
    Y crea o vincula mi usuario en la tabla "usuario" de PostgreSQL asociando mis datos y preferencias
    Y emite la cookie de sesión JWT HttpOnly
    Y me redirige directamente al mapa interactivo con la sesión activa

  Escenario: HU-01-ESC-03 Rechazo por contraseña que no cumple la política mínima
    Dado que visualizo la instrucción "Mínimo 8 caracteres y al menos un número"
    Cuando intento registrarme con el correo "nuevo@dondee.cl" y la contraseña "abcdefg"
    Entonces el sistema rechaza el registro mostrando un mensaje descriptivo de validación
    Y no inserta registros en PostgreSQL ni emite cookie de sesión

  Escenario: HU-01-ESC-04 Rechazo por correo electrónico ya registrado
    Dado que existe previamente una cuenta en PostgreSQL con el correo "valen.morales@gmail.com"
    Cuando envío el registro con el correo "valen.morales@gmail.com"
    Entonces el sistema responde con estado HTTP 409 e informa que el correo ya está registrado
    Y protege la confidencialidad de la cuenta preexistente sin revelar datos adicionales

  Escenario: HU-01-ESC-05 Invisibilidad total de credenciales y sesión desde la consola del navegador
    Dado que completé mi registro exitosamente en DondeE
    Cuando inspecciono "localStorage", "sessionStorage", "document.cookie" y la consola del navegador
    Entonces no existe ningún token JWT legible ni contraseña almacenada o impresa en el cliente
    Y al recargar la página la sesión se mantiene activa porque el navegador envía la cookie HttpOnly al backend

  Escenario: HU-01-ESC-06 Aislamiento estricto de cuenta e historial de entradas
    Dado que inicié sesión como la nueva usuaria "Camila Fuentes"
    Cuando consulto mis preferencias o mi billetera de entradas en DondeE
    Entonces el servidor resuelve mi identidad exclusivamente desde la cookie JWT verificada en PostgreSQL
    Y devuelve únicamente mis datos y cero entradas pertenecientes a otros usuarios
```

## Decisiones tomadas en la validación
- **Pestaña unificada de acceso (`Iniciar Sesión` / `Crear Cuenta` / `Vincular`):** Se unifica en un único modal con pestañas la creación de cuenta nueva, el inicio de sesión (clave para usuarios ya registrados que abren la app desde un computador, teléfono o tablet nuevo) y la vinculación con **Google OAuth 2.0** o **número telefónico** en PostgreSQL. Se descarta Facebook del alcance MVP (Opción A) para evitar bloqueos administrativos de Meta Business y evitar botones simulados sin respaldo real.
- **Manejo de sesión JWT:** Se adopta cookie `HttpOnly` (`dondee_session`) en lugar de `localStorage` o retorno de token en JSON para cumplir estrictamente la restricción de no mostrar contraseñas ni tokens de acceso en el navegador o su consola.
- **Rol por defecto en registro abierto:** Todo nuevo usuario asistente se crea con rol `CLIENTE` (y opcionalmente `HOST` si elige perfil comercial); el rol `ADMIN` nunca se expone en el formulario público.

## Fuera de alcance de esta historia
- Autenticación mediante Facebook Login o verificación SMS OTP con pasarela paga de telefonía.
- Recuperación/restablecimiento de contraseña por enlace temporal (se abordará como historia independiente si se prioriza).
- Flujo de reserva transaccional, compra de entradas, código QR por correo y gestión de locales/patentes (corresponden a las siguientes HU).

---

# HU-02 — Navegación por el mapa interactivo, filtros geoespaciales y detalle de burbujas

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario asistente, quiero ver el mapa interactivo y navegar por él buscando bares, pubs, clubs y fiestas mediante filtros y radio geoespacial, para tomar una decisión basada en la información que se despliega al hacer clic en una de las burbujas que representan su ubicación en el mapa (exigiendo registro previo a los visitantes no autenticados al seleccionar una burbuja o intentar acceder a la cuenta).

## Trazabilidad
- **Caso de uso:** CU-01 — Explorar mapa nocturno y consultar ficha de recinto/evento. Actor principal: Usuario Asistente (Visitante o `CLIENTE` autenticado). Actores externos: OpenStreetMap / Esri Satélite (teselas cartográficas).
- **Requisitos que cubre:**
  - **RF-03:** Exploración geoespacial con filtros por ciudad/sector, radio en km, categoría (`Todos`, `Bares`, `Pubs`, `Clubs`, `Eventos`) y buscador multi-entidad.
  - **RF-04:** Despliegue de ficha de recinto con aforo disponible en vivo, cartelera de eventos, precios y reseñas sociales.
  - **RNF-Usabilidad / WCAG:** Identificación de tipos de local y estados por ícono, etiqueta textual y contraste; retroalimentación clara ante GPS denegado, búsquedas sin resultados o acceso de visitante.
- **Persistencia involucrada:**
  - **MongoDB Atlas (NoSQL):** Fuente principal de lectura geoespacial (`recintos` con índice `2dsphere` GeoJSON `$near`, búsqueda `$or` con regex escapada, `resenas[]` embebidas y `eventos` activos).
  - **PostgreSQL (Relacional):** Verificación de sesión activa (`dondee_session` JWT `HttpOnly`) y origen transaccional del stock real (`evento.aforo_disponible`) replicado en MongoDB.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Recinto` (MongoDB) | lee (solo `APROBADO`) | `id_recinto`, `nombre_local`, `direccion`, `sector`, `ciudad`, `tipo`, `ubicacion` (GeoJSON), `estado_validacion`, `rating`, `reviews_count`, `aforo_total`, `aforo_disponible`, `precio_entrada`, `resenas[]` | `Recinto 1 – 0..* Evento`; `Recinto 1 – 0..* Resena` (embebidas) |
| `Evento` (MongoDB) | lee | `id_evento`, `titulo`, `descripcion`, `fecha_hora`, `precio_entrada`, `categoria_musical`, `aforo_total`, `aforo_disponible`, `artistas[]`, `ticket_provider`, `hot` | Pertenece a `Recinto` (`id_recinto`) |
| `Sector` | lee (índice espacial) | `name`, `city`, `lat`, `lng`, `venuesCount` | Agrupa geográficamente locales de Valparaíso y Viña del Mar |
| `Usuario` (PostgreSQL) | verifica sesión (lectura) | `id_usuario`, `rol` | Determina si accede al detalle completo o se solicita registro (HU-01) |

**Datos de ejemplo (semilla):** Catálogo georreferenciado con cobertura inicial en **Valparaíso**, **Viña del Mar** y **Santiago** (42 recintos aprobados y 126 eventos en el Gran Valparaíso + punto de referencia metropolitano en Santiago).

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Apertura Inicial y Ramas de Acceso (Visitante vs. Dispositivo Nuevo):**
   - Si es la primera vez que se abre la aplicación (sin sesión previa), el mapa muestra inicialmente la vista centrada en **Valparaíso**, **Viña del Mar** o **Santiago** según referencia/GPS.
   - Mientras no exista una cookie `HttpOnly` activa en ese navegador/dispositivo, el usuario puede recorrer libremente el mapa y observar las burbujas activas del día, pero si hace clic en cualquiera de estas **dos opciones**:
     1. **Una burbuja del mapa** (intentando seleccionar un bar, fiesta o evento existente ese día), o
     2. **El ícono / botón de Usuario** (que lleva a la información de la cuenta),
     el sistema **intercepta la acción**, muestra un mensaje claro y abre la vista unificada (**Iniciar Sesión / Crear Cuenta / Vincular con Google o Teléfono**) cubriendo dos ramas:
     - **Rama A — Usuario no registrado (primer uso):** Le solicita crear una cuenta para continuar y asociar sus datos.
     - **Rama B — Usuario ya registrado en un nuevo dispositivo (otro computador, teléfono o tablet):** Al no existir sesión en ese equipo, le solicita **iniciar sesión** para validar su cuenta en PostgreSQL y recuperar sus datos y entradas.
2. **Visibilidad Exclusiva de Recintos Aprobados (`estado_validacion`) y Stock Cero:**
   - El mapa, el buscador (`GET /api/search`) y la consulta geoespacial (`GET /api/venues/near`) solo retornan y grafican recintos en estado **`APROBADO`**. Los locales `PENDIENTE` o `RECHAZADO` permanecen ocultos.
   - Si un recinto o evento llega a `0` cupos disponibles, deshabilita la compra mostrando estado agotado; su verificación al Admin del local y posterior ocultamiento del mapa se especifican en una historia de usuario dedicada.
3. **Despliegue de Información y Stock en la Ficha (Usuario Autenticado):**
   - Al seleccionar una burbuja (`Club`, `Pub` o `Bar`, diferenciados por color e ícono), se despliega el panel inferior con:
     - Nombre, tipo, ciudad, sector, dirección, horario, precio (`Gratis` o `$X.XXX CLP`), género musical, distintivo `✓ QR Inmediato` y boletería.
     - Rating promedio, cantidad de reseñas y **aforo en vivo** (`X cupos`).
     - Pestañas expandibles para **Eventos** y **Reseñas**.
4. **Resiliencia ante GPS Denegado y Red:**
   - Si el usuario rechaza el permiso de ubicación del navegador, el mapa adopta automáticamente el centro urbano de **Valparaíso**, **Viña del Mar** o **Santiago** informando que usa referencia de ciudad.
   - Ante caída momentánea de API/MongoDB, muestra aviso de respaldo sobre catálogo local.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `VistaMapa` | Primera apertura | Carga inicial de la app | Sin GPS o con ciudad por defecto | Centrar mapa en **Valparaíso**, **Viña del Mar** o **Santiago** mostrando burbujas activas | **Mapa Inicial Visible** |
| `VistaMapa` | Mapa sin cookie (`Rama A: No registrado`) | Clic en burbuja **o** clic en ícono de Usuario | Sin sesión JWT en el dispositivo | Mostrar mensaje solicitando **crear cuenta** y abrir pestaña unificada `Crear Cuenta / Iniciar Sesión / Vincular` | **Modal Auth (Crear Cuenta)** |
| `VistaMapa` | Mapa sin cookie (`Rama B: Nuevo dispositivo`) | Clic en burbuja **o** clic en ícono de Usuario | Cuenta existente en PostgreSQL, sin cookie en dispositivo nuevo | Mostrar mensaje solicitando **iniciar sesión** en este dispositivo para recuperar cuenta y entradas | **Modal Auth (Iniciar Sesión)** |
| `VistaMapa` | Mapa libre (`Autenticado`) | Clic en una burbuja de recinto aprobado | Sesión JWT `HttpOnly` activa | Enfocar coordenadas GeoJSON en Leaflet y abrir ficha inferior con info, eventos, stock y reseñas | **Ficha de Recinto Desplegada** |

## Flujo de interacción
1. En la primera apertura de la app, el usuario visualiza el mapa centrado en **Valparaíso**, **Viña del Mar** o **Santiago** (con ajuste automático si otorgó permiso GPS) y recorre libremente las burbujas activas.
2. **Si no tiene sesión activa en ese dispositivo**, al hacer clic en **una burbuja del día** o en el **ícono de Usuario**, el sistema despliega el mensaje y la vista con pestañas (**Iniciar Sesión / Crear Cuenta / Vincular con Google o Teléfono**):
   - **Rama A (Nuevo usuario):** Completa el registro para seguir (**HU-01**).
   - **Rama B (Usuario registrado en computador, teléfono o tablet nuevo):** Selecciona *Iniciar Sesión* (o Google) para autenticar su dispositivo.
3. **Una vez autenticado**, filtra por ciudad (`Valparaíso`, `Viña del Mar`, `Santiago`), ajusta el radio (`1–50 km` o `Sin Límite`), elige categoría (`Todos`, `Bares`, `Pubs`, `Clubs`, `Eventos`) o busca texto en la barra superior (`GET /api/search`).
4. Hace clic en la burbuja de su interés: el mapa centra el pin y despliega la ficha inferior con precio, horario, ubicación, cupos disponibles en tiempo real, eventos programados y reseñas reales de otros asistentes para tomar su decisión.

**Variantes:**
- Si el permiso GPS es rechazado: el sistema centra la vista en la ciudad seleccionada (**Valparaíso**, **Viña del Mar** o **Santiago**) e informa mediante indicador discreto.
- Si una búsqueda o radio geoespacial no arroja coincidencias: la interfaz muestra estado vacío descriptivo sugiriendo ampliar el radio o limpiar los filtros activos.
- Si un evento o recinto alcanza `0` cupos disponibles: queda en estado agotado (botón de compra bloqueado) a la espera de la confirmación de cierre por parte del Admin del local (regulado en historia posterior).

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción |
|---------|----------|------------------------------|
| OpenStreetMap / Esri World Imagery (Leaflet) | Solicitud de teselas XYZ (`{z}/{x}/{y}.png`) | Renderiza cartografía urbana y satelital interactiva para posicionar los puntos GeoJSON de MongoDB |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Navegación por el mapa interactivo, filtros y detalle de burbujas

  Escenario: HU-02-ESC-01 Apertura inicial y visitante no registrado hace clic en una burbuja (Rama A)
    Dado que abro DondeE por primera vez sin cuenta previa y veo el mapa centrado en Valparaíso, Viña del Mar o Santiago
    Cuando hago clic sobre la burbuja de un bar, pub o fiesta activa de ese día
    Entonces el sistema muestra un mensaje solicitando crear una cuenta para continuar
    Y abre la pestaña unificada de "Crear Cuenta / Iniciar Sesión / Vincular (Google o Teléfono)" sin exponer datos privados

  Escenario: HU-02-ESC-02 Usuario ya registrado en un dispositivo nuevo hace clic en ícono de Usuario o burbuja (Rama B)
    Dado que ya poseo una cuenta registrada en PostgreSQL pero abro DondeE por primera vez en otro computador, teléfono o tablet sin cookie activa
    Cuando hago clic en el ícono de Usuario o sobre una burbuja del mapa
    Entonces el sistema me solicita iniciar sesión mediante el modal unificado para validar mi identidad en el nuevo dispositivo
    Y tras iniciar sesión recupera mis datos, preferencias y entradas sin haber expuesto contraseñas ni tokens

  Escenario: HU-02-ESC-03 Usuario autenticado consulta el detalle de una burbuja en el mapa
    Dado que tengo una sesión activa válida y visualizo burbujas de recintos aprobados en el mapa
    Cuando hago clic en la burbuja de "Club El Huevo"
    Entonces el mapa enfoca suavemente las coordenadas del local
    Y despliega la ficha inferior con dirección, sector, rating, precio de entrada, distintivo "QR Inmediato" y stock en vivo
    Y me permite alternar entre la pestaña de "Eventos" y la de "Reseñas" para tomar una decisión

  Escenario: HU-02-ESC-04 Filtrado geoespacial por radio, categoría y búsqueda en MongoDB Atlas
    Dado que soy un usuario autenticado explorando el mapa de Valparaíso, Viña del Mar o Santiago
    Cuando busco "Cerro Alegre" o selecciono la categoría "Pubs" con un radio de 8 km
    Entonces el backend consulta MongoDB Atlas excluyendo recintos "PENDIENTE" o "RECHAZADO"
    Y el mapa actualiza las burbujas visibles y resultados coincidentes dentro del rango configurado

  Escenario: HU-02-ESC-05 Rechazo de permiso GPS y búsqueda sin coincidencias
    Dado que rechazo el permiso de geolocalización del navegador e ingreso un término de búsqueda inexistente
    Cuando el mapa aplica la ubicación urbana por defecto en Valparaíso, Viña del Mar o Santiago y ejecuta la búsqueda
    Entonces el sistema centra el mapa en el punto de referencia de la ciudad seleccionada
    Y muestra un mensaje claro indicando que no se encontraron resultados con opción para limpiar filtros
```

## Decisiones tomadas en la validación
- **Centrado inicial de primera apertura:** Al iniciar por primera vez, el mapa se centra en una vista urbana de **Valparaíso**, **Viña del Mar** o **Santiago**.
- **Ramas de acceso para visitantes vs. nuevo dispositivo:** Quien no tenga sesión activa puede explorar el mapa, pero al pinchar cualquier burbuja o el ícono de Usuario se despliega la vista unificada de **Iniciar Sesión / Crear Cuenta / Vincular (Google o Teléfono)**: si es nuevo, crea su cuenta (Rama A); si ya está registrado y abre desde un nuevo computador/teléfono/tablet, inicia sesión (Rama B).
- **Gestión de aforo `0` cupos (pendiente de próxima HU):** Al llegar a `0` cupos disponibles, el sistema enviará una verificación al Administrador del local para confirmar y, una vez confirmada, la burbuja desaparecerá del mapa. Este flujo se detallará íntegramente en una próxima Historia de Usuario.

## Fuera de alcance de esta historia
- Verificación al Administrador del local cuando el stock llega a `0` y ocultamiento confirmado de la burbuja del mapa (se documentará en una próxima HU).
- Ejecución del pago y descuento transaccional de stock en PostgreSQL + envío de correo QR.
- Publicación de nuevas reseñas sociales y paneles administrativos de Host/Admin.

---

# HU-03 — Selección de actividad nocturna, pago por redirección, emisión de QR e historial

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario autenticado que explora el mapa interactivo, quiero seleccionar una burbuja de actividad nocturna disponible para revisar su detalle, ser redirigido a la plataforma oficial de pagos, recibir mis entradas asociadas a mi cuenta con un código QR único por cada entrada (o consolidado según la respuesta de confirmación de compra) y almacenar esa compra en base de datos, para contar con mis accesos listos en puerta y mantener un historial verificable de las actividades a las que he asistido.

## Trazabilidad
- **Caso de uso:** CU-02 — Reservar cupo / comprar entrada con pasarela externa y entrega QR (`RF-05`, `RF-12`). Actor principal: Usuario Asistente (`CLIENTE` autenticado). Actor secundario: Host/Admin/Validador (en la confirmación posterior de lectura del QR). Actores externos: Boletería / Pasarela Oficial (`Passline`, `Ticketmaster`, `Puntoticket`, `Ticketek`, `Toliv` + `Webpay`) y Servicio Cloud de Correo Transaccional (`Resend`).
- **Requisitos que cubre:**
  - **RF-05:** Reserva transaccional con tope anti-reventa (`1 a 5` entradas), cálculo transparente en CLP y descuento atómico de stock.
  - **RF-12 / RNF-04 (Control 3):** Generación de código QR único por entrada y envío por correo electrónico en menos de 1 minuto (SLA $< 60\,\text{s}$) mediante Patrón Adapter (`IMailProvider` / `ResendMailAdapter`), con endpoint de reenvío (`GET /api/reservas/:id/resend-qr`).
  - **RNF-Seguridad:** Identificación exclusivamente desde cookie `HttpOnly` JWT verificada en PostgreSQL; consultas SQL parametrizadas (`$1, $2...`); cero exposición de contraseñas ni tokens en navegador/consola.
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional ACID):** Transacción `BEGIN ... COMMIT` que bloquea y descuenta `evento.aforo_disponible`, registra `reserva` e inserta cada `EntradaQR` (`VIGENTE` / `ASISTIDA`) asociada al `id_usuario`.
  - **MongoDB Atlas (NoSQL):** Replicación inmediata del `aforo_disponible` actualizado en `eventos` y registro snapshot en colección `reservas`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Usuario` (PostgreSQL) | lee (desde cookie JWT `HttpOnly`) | `id_usuario`, `nombre`, `email`, `rol` | `Usuario 1 – 0..* Reserva` |
| `Evento` (PostgreSQL + MongoDB) | lee y modifica (`aforo_disponible`) | `id_evento`, `titulo`, `fecha_hora`, `precio_entrada`, `aforo_total`, `aforo_disponible`, `ticket_provider` | Pertenece a `Recinto`; genera `0..* Reserva` |
| `Reserva` (PostgreSQL + MongoDB) | crea y lee | `id_reserva`, `fecha_reserva`, `estado_pago`, `cantidad_entradas`, `total_pagado`, `id_usuario`, `id_evento` | `Reserva 1 – 1..5 EntradaQR` |
| `EntradaQR` (PostgreSQL) | crea y lee | `id_entrada`, `codigo_qr`, `modalidad` (`INDIVIDUAL` / `CONSOLIDADA`), `estado_uso` (`VIGENTE` / `ASISTIDA`), `fecha_validacion` | Pertenece a `Reserva`; pasa a `ASISTIDA` al validarse lectura en puerta |

**Datos de ejemplo (semilla):** Reservas iniciales en `reservas` vinculadas a clientes reales ficticios y eventos con cupos disponibles en Valparaíso y Viña del Mar.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Prerrequisito de Sesión Activa (Conexión con HU-01 y HU-02):**
   - Solo un usuario autenticado con cookie `HttpOnly` verificada contra **PostgreSQL** puede iniciar el pago. El `id_usuario` se extrae siempre del JWT en el servidor (nunca del cliente).
2. **Control Transaccional de Stock e Inventario (`1 a 5` cupos):**
   - El usuario puede elegir entre **1 y 5 entradas** (`CHECK cantidad_entradas BETWEEN 1 AND 5`) sin superar el `aforo_disponible`.
   - Tras el retorno aprobado de la pasarela, PostgreSQL ejecuta un `UPDATE` atómico parametrizado (`UPDATE evento SET aforo_disponible = aforo_disponible - $1 WHERE id_evento = $2 AND aforo_disponible >= $1`). Si el stock resulta insuficiente por concurrencia, se ejecuta `ROLLBACK`, retorna HTTP `409 Conflict` y notifica al usuario sin generar cobro ni QR.
   - El stock actualizado se replica inmediatamente a **MongoDB Atlas**. Si `aforo_disponible` alcanza `0`, dispara la verificación de cierre al Admin del local (regulada en una historia posterior).
3. **Redirección a Boletería / Pasarela y Regla de Privacidad:**
   - La pantalla de reserva muestra el precio unitario, cargo de servicio transparente (5%) y total en CLP antes de redirigir a la plataforma de pago externa (`Passline`, `Ticketmaster`, etc.).
   - Ningún token JWT, secreto de pasarela ni contraseña se imprime o almacena visiblemente en el navegador o su consola.
4. **Emisión de QR por Entrada, Correo Resend e Historial (`VIGENTE` $\rightarrow$ `ASISTIDA`):**
   - Por defecto, DondeE emite **1 código QR único por cada entrada** adquirida (pudiendo emitir 1 QR maestro si la boletería externa confirma modalidad consolidada).
   - El backend despacha los códigos QR por correo vía `IMailProvider` (**Resend**) con SLA $< 60\,\text{s}$ (o en modo simulación controlada si no hay dominio/API key), presentando botón de **Reenviar QR** ante retrasos de red móvil.
   - Todas las entradas quedan almacenadas en PostgreSQL y visibles en el historial de cuenta en estado inicial **`VIGENTE`**; solo cambian a estado **`ASISTIDA`** cuando el Host, Admin o Validador del local confirma la lectura/uso del QR en puerta.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `CompraUI` | `Ficha de Local` | Clic en *"Reservar Cupo"* / *"Comprar"* | Sesión JWT válida y `aforo_disponible > 0` | Desplegar selector de cupos (1–5) y resumen de pago en CLP | **Selección de Cupos** |
| `CompraUI` | `Selección de Cupos` | Clic en *"Pagar vía Boletería"* | Cantidad $\in [1, 5]$ y $\le$ stock | Redirigir a pasarela oficial externa con retorno garantizado | **En Pasarela / Procesando** |
| `Reserva` | (no creada) | Retorno de pago aprobado | Stock suficiente en PostgreSQL (`BEGIN/COMMIT`) | Descontar stock en PostgreSQL y MongoDB, crear `Reserva` + `EntradaQR` (`VIGENTE`), enviar correo Resend | **PAGADO / QR Vigente** |
| `EntradaQR` | `VIGENTE` | Confirmación de uso/lectura del QR | Validado por `HOST` / `ADMIN` / Validador autorizado | Registrar marca temporal de ingreso en base de datos para historial del cliente | **ASISTIDA** |

## Flujo de interacción
1. El usuario autenticado selecciona una burbuja disponible en el mapa (HU-02), evalúa la información de la actividad/local y presiona **«Reservar Cupo»** o **«Comprar»**.
2. Elige la cantidad de entradas (`1` a `5`), revisa el desglose de precios en CLP y presiona **«Pagar vía [Boletería] (Redirección Segura)»**.
3. Es redirigido al flujo de pago de la boletería/pasarela externa (`Webpay` / emisor bancario).
4. Al aprobarse el pago, regresa automáticamente a DondeE:
   - PostgreSQL descuenta el aforo de manera atómica, persiste la reserva y los códigos QR (por defecto 1 QR por cada entrada), replica el stock en MongoDB y dispara el envío del correo mediante Resend.
5. El usuario recibe confirmación visual (con mensaje de despacho en $< 1$ minuto y botón **Reenviar QR**) y accede desde su cuenta a sus tickets vigentes y al registro histórico de actividades asistidas.

**Variantes:**
- Si dos usuarios intentan comprar simultáneamente los últimos cupos y uno llega tarde al `UPDATE` en PostgreSQL: el segundo recibe `HTTP 409 Conflict` (*"Stock insuficiente"*) sin emitirse entradas ni descontar saldos negativos.
- Si la boletería externa responde modalidad consolidada en lugar de individual: el sistema adapta el comprobante generando el QR maestro indicando la cantidad de cupos válidos.
- Si el usuario no recibe el correo de inmediato por red móvil lenta: presiona **«Reenviar QR»** (`GET /api/reservas/:id/resend-qr`) validando autoría desde su cookie JWT.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción |
|---------|----------|------------------------------|
| Boletería / Pasarela de Pago (`Passline`, `Ticketmaster`, `Puntoticket`, `Ticketek`, `Toliv` + `Webpay`) | Redirección con orden de compra y retorno por callback con estado de pago e indicador de emisión | Confirma aprobación financiera y modalidad de tickets (`INDIVIDUAL` o `CONSOLIDADA`) |
| Resend API (`IMailProvider`) | Payload HTML + adjunto `ticket-qr.png` (uno por entrada o consolidado) | Despacho de correo en $< 60\,\text{s}$ con alta entregabilidad; modo simulado controlado si falta `RESEND_API_KEY` |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Selección de actividad nocturna, pago por redirección, emisión de QR e historial

  Escenario: HU-03-ESC-01 Compra exitosa por redirección, descuento de stock y entrega de QR por entrada
    Dado que soy un usuario autenticado y seleccioné una burbuja con 20 cupos disponibles
    Cuando elijo 2 entradas, completo el pago en la plataforma de redirección y retorna aprobado
    Entonces el backend descuenta 2 cupos en PostgreSQL en una transacción ACID y sincroniza MongoDB dejando 18 cupos
    Y almacena la reserva en estado "PAGADO" generando un código QR único por cada una de las 2 entradas en estado "VIGENTE"
    Y envía los códigos QR al correo del usuario mediante Resend en menos de 1 minuto
    Y muestra las entradas en mi cuenta sin exponer contraseñas ni tokens en el navegador

  Escenario: HU-03-ESC-02 Adaptación a respuesta consolidada de boletería externa
    Dado que la confirmación de compra proviene de una boletería en modalidad "CONSOLIDADA" para 3 entradas
    Cuando el backend procesa la emisión tras aprobarse el pago
    Entonces genera un código QR único válido para los 3 cupos asociados a mi reserva
    Y lo almacena junto al total de entradas en la base de datos y en el correo de confirmación

  Escenario: HU-03-ESC-03 Protección contra sobreventa por concurrencia (stock insuficiente)
    Dado que solo queda 1 cupo disponible en PostgreSQL para una actividad nocturna
    Cuando intento confirmar una compra de 3 entradas
    Entonces PostgreSQL ejecuta ROLLBACK devolviendo estado HTTP 409 Conflict
    Y notifica que no hay cupos suficientes sin crear reservas ni enviar códigos QR

  Escenario: HU-03-ESC-04 Reenvío seguro de QR y registro de asistencia confirmada en historial
    Dado que tengo una reserva propia con un código QR en estado "VIGENTE" asociado a mi cuenta
    Cuando solicito reenviar el QR por correo o posteriormente el Host/Admin/Validador del local confirma la lectura del QR en puerta
    Entonces para el reenvío el servidor valida mi sesión JWT en PostgreSQL y reenvía el correo mediante Resend
    Y tras confirmarse la lectura en puerta la entrada cambia a estado "ASISTIDA" quedando en mi registro histórico de actividades
```

## Decisiones tomadas en la validación
- **Un QR por entrada (por defecto):** Cada entrada individual emitida recibe su propio código QR único (ej. 3 entradas = 3 QR), manteniendo compatibilidad si una boletería externa entrega pase consolidado.
- **Estado `ASISTIDA` por verificación presencial:** Una entrada pasa al historial como `ASISTIDA` únicamente cuando el Host, Admin o Validador del local confirma la lectura/uso del QR en puerta (el módulo de validación de lectura QR por parte del local se detallará en una historia de usuario propia).
- **Resend con Adapter:** Todo despacho de correo queda desacoplado tras `IMailProvider` para evitar acoplamiento de proveedor.

## Fuera de alcance de esta historia
- Módulo de escaneo y confirmación presencial del QR por parte del Host/Admin/Validador en puerta (se documentará como HU específica del lado del local).
- Flujo de cancelación de reservas o reembolsos.
- Notificación y confirmación al Admin del local cuando el aforo llega a `0` cupos para ocultar la burbuja del mapa (próxima HU).

---

# HU-04 — Asociación de tarjetas bancarias (físicas o virtuales) y pago directo habilitado

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario autenticado, quiero asociar y administrar mis tarjetas bancarias (físicas o virtuales, de débito, crédito o prepago) en mi cuenta mediante un flujo seguro tokenizado, para pagar directamente con un clic en los locales o eventos que tengan habilitado el cobro directo en DondeE (y ser informado con claridad cuando el local opere exclusivamente mediante boletería externa como Passline o Ticketmaster).

## Trazabilidad
- **Caso de uso:** CU-06 — Gestionar métodos de pago tokenizados y ejecutar pago directo (`RF-08`). Actor principal: Usuario Asistente (`CLIENTE` autenticado). Actores externos: Procesador de Pagos Tokenizado (Sandbox compatible con Webpay Oneclick).
- **Requisitos que cubre:**
  - **RF-08:** Registro (hasta 5 tarjetas), selección como predeterminada y eliminación de tarjetas físicas o virtuales asociadas al perfil.
  - **RNF-Seguridad-PCI / Privacidad:** Cero almacenamiento de número completo de tarjeta (PAN) ni código CVV en bases de datos propias; tokenización opaca en servidor sin exposición de `card_token` ni JWT en navegador/consola; SQL parametrizado en PostgreSQL.
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional ACID):** Tabla `medio_pago_usuario` vinculada por `id_usuario` (extraído exclusivamente de cookie JWT `HttpOnly`), guardando únicamente `alias`, `marca`, `tipo_tarjeta` (`FISICA` / `VIRTUAL`), `ultimos_4`, `es_predeterminada` y el `card_token` opaco solo en servidor.
  - **MongoDB Atlas (NoSQL):** Lectura de metadata del recinto/evento (`ticket_provider`, `pago_directo_habilitado`) y actualización sincronizada de stock tras cobro directo exitoso (vía HU-03).

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Usuario` (PostgreSQL) | lee (desde cookie JWT `HttpOnly`) | `id_usuario`, `email`, `rol` | `Usuario 1 – 0..5 MedioPagoUsuario` |
| `MedioPagoUsuario` (PostgreSQL) | crea, lee, actualiza (`es_predeterminada`) y elimina | `id_medio_pago`, `alias`, `marca`, `tipo_tarjeta`, `ultimos_4`, `card_token` (solo backend), `es_predeterminada`, `fecha_registro` | Pertenece a `Usuario`; usada en `Reserva` directa |
| `Recinto` / `Evento` | lee (`pago_directo_habilitado`, `ticket_provider`) | `id_evento`, `ticket_provider`, `pago_directo_habilitado` | Determina si acepta pago directo o exige redirección externa (HU-03) |

**Datos de ejemplo (semilla):** Metadatos de tarjetas enmascaradas de prueba (ej. `Visa VIRTUAL •••• 8412`, `Redcompra FISICA •••• 3901`) sin números completos ni códigos de seguridad.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **No Almacenamiento de Datos Crudos de Tarjeta (Estándar PCI / Seguridad):**
   - DondeE **nunca** guarda el número completo de tarjeta (PAN), fecha de expiración ni CVV en PostgreSQL ni en MongoDB.
   - La inscripción pasa por flujo tokenizado (Sandbox compatible con Webpay Oneclick): en PostgreSQL solo se almacenan el `card_token` opaco interno, `alias`, `marca`, `tipo_tarjeta` (`FISICA` / `VIRTUAL`) y `ultimos_4`.
2. **Invisibilidad de Tokens en Navegador y Consultas SQL Enmascaradas:**
   - Ninguna respuesta JSON enviada al navegador incluye `card_token`, `password_hash` ni el JWT. El Front-end únicamente recibe `{ id_medio_pago, alias, marca, tipo_tarjeta, ultimos_4, es_predeterminada }`.
   - Toda consulta a `medio_pago_usuario` usa SQL parametrizado (`WHERE id_usuario = $1`) y valida propiedad antes de cobrar, marcar predeterminada o eliminar (Anti-IDOR).
3. **Condición de Disponibilidad del Pago Directo vs. Boleterías Externas:**
   - **Si `pago_directo_habilitado = true`:** En el checkout se habilita el selector de tarjetas guardadas para cobrar con un clic, ejecutando el descuento ACID de stock en PostgreSQL + sincronización MongoDB + envío QR por Resend (HU-03).
   - **Si el evento opera bajo boletería externa exclusiva (`Passline`, `Ticketmaster`, `Puntoticket`, etc., `pago_directo_habilitado = false`):** El pago directo con tarjeta guardada se muestra deshabilitado con el mensaje claro: *"Este evento gestiona pagos directamente en [Passline]; continúa mediante redirección segura (HU-03)"*.
4. **Márgenes de Administración de Tarjetas:**
   - Tope estricto de **hasta 5 tarjetas asociadas** por usuario (físicas o virtuales). Al intentar registrar una sexta, el sistema rechaza con `HTTP 409`.
   - El usuario puede marcar **1 tarjeta como predeterminada** y **eliminar** cualquiera de sus tarjetas en cualquier momento.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `MedioPagoUsuario` | (no registrada) | Usuario completa inscripción tokenizada | Sesión JWT válida, `< 5` tarjetas previas | Guardar metadatos (`marca`, `tipo`, `ultimos_4`) + `card_token` en PostgreSQL sin retornar token al cliente | **Tarjeta Asociada Activa** |
| `MedioPagoUsuario` | `Tarjeta Asociada Activa` | Marca otra tarjeta como predeterminada | Propietario coincide con JWT | Transacción en PostgreSQL: desmarcar anterior (`false`) y marcar seleccionada (`true`) | **Predeterminada Actualizada** |
| `Checkout` | `Selección de Cupos` | Evaluación de modalidad del local | `pago_directo_habilitado == true` y $\ge 1$ tarjeta | Habilitar selector de tarjeta guardada para pago en 1 clic + emisión QR (HU-03) | **Pago Directo Disponible** |
| `Checkout` | `Selección de Cupos` | Evaluación de modalidad del local | `pago_directo_habilitado == false` (ej. Passline) | Mostrar aviso de boletería externa exclusiva y dirigir al flujo de redirección (HU-03) | **Solo Redirección Externa** |
| `MedioPagoUsuario` | `Tarjeta Asociada Activa` | Solicitud de desvinculación / eliminación | Propietario coincide con JWT | Ejecutar `DELETE` parametrizado en PostgreSQL e invalidar referencia | **Desvinculada** |

## Flujo de interacción
1. El usuario autenticado ingresa a **«Cuenta / Métodos de Pago»** en su perfil y presiona **«+ Asociar Tarjeta Bancaria»**.
2. Selecciona modalidad (**Física** o **Virtual**), asigna un alias opcional (ej. *"Prepago Virtual"*) y completa la inscripción segura mediante el flujo Sandbox tokenizado.
3. Su cuenta exhibe la tarjeta enmascarada (ej. `Visa Virtual · •••• 8412`) sin mostrar dígitos centrales ni tokens internos.
4. Al comprar entradas para una actividad nocturna:
   - **Si el recinto admite pago directo:** selecciona su tarjeta guardada y confirma el pago sin abandonar DondeE, disparando la emisión de QR y actualización de stock (HU-03).
   - **Si el recinto opera exclusivamente con Passline / Ticketmaster / Puntoticket:** visualiza el aviso explicativo y continúa por la redirección oficial (HU-03).

**Variantes:**
- Si el usuario ya tiene **5 tarjetas asociadas**: el sistema bloquea el botón o responde `409 Conflict` indicando *"Alcanzaste el máximo de 5 tarjetas asociadas. Elimina una para agregar otra"*.
- Si intenta pagar directamente en un local exclusivo de boletería externa: el cobro directo permanece bloqueado tanto en UI como en backend (`400 Bad Request`) manteniendo solo la vía de redirección.
- Si el pago tokenizado es rechazado en el Sandbox por falta de fondos simulados: retorna error descriptivo sin descontar stock ni generar reserva.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción / Sandbox |
|---------|----------|----------------------------------------|
| Procesador Tokenizado (Sandbox compatible Webpay Oneclick) | Solicitud de inscripción de tarjeta y cobro por `card_token` sin PAN/CVV en BD propia | Entrega `card_token` opaco + últimos 4 dígitos; autoriza o rechaza cargos directos sin exponer secretos en el navegador |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Asociación segura de tarjetas bancarias (físicas o virtuales) y pago directo condicional

  Escenario: HU-04-ESC-01 Asociación exitosa de tarjeta física o virtual sin almacenar datos sensibles
    Dado que soy un usuario autenticado con menos de 5 tarjetas asociadas en PostgreSQL
    Cuando inscribo una tarjeta de tipo "VIRTUAL" con alias "Prepago Nocturna" en el flujo tokenizado Sandbox
    Entonces PostgreSQL guarda únicamente alias, marca, tipo "VIRTUAL", últimos 4 dígitos y el card_token opaco mediante SQL parametrizado
    Y la respuesta hacia el navegador omite por completo número completo, CVV, card_token y JWT
    Y visualizo "Prepago Nocturna (•••• 8412)" en mi lista de tarjetas guardadas

  Escenario: HU-04-ESC-02 Pago directo exitoso cuando el recinto lo tiene habilitado
    Dado que tengo una tarjeta asociada en mi cuenta y selecciono un evento con pago directo habilitado
    Cuando elijo pagar directamente con mi tarjeta guardada y confirmo la compra de 2 entradas
    Entonces el backend resuelve el card_token desde PostgreSQL sin reingresar datos bancarios en el cliente
    Y ejecuta la transacción ACID de stock y emisión de QR por entrada (HU-03)

  Escenario: HU-04-ESC-03 Restricción clara cuando el recinto opera con boletería externa exclusiva
    Dado que tengo tarjetas asociadas en mi cuenta
    Y selecciono un evento administrado exclusivamente por "Passline" (pago directo deshabilitado)
    Cuando avanzo a la pantalla de pago
    Entonces la opción de cobro directo con tarjeta guardada se encuentra deshabilitada
    Y la interfaz informa claramente que debe continuar por redirección hacia la pasarela oficial de "Passline"

  Escenario: HU-04-ESC-04 Límite máximo de 5 tarjetas y protección anti-IDOR al eliminar
    Dado que ya poseo 5 tarjetas registradas asociadas a mi cuenta en PostgreSQL
    Cuando intento asociar una sexta tarjeta o cuando otro usuario intenta eliminar una tarjeta mía
    Entonces para la sexta tarjeta el sistema rechaza con estado HTTP 409 indicando el tope de 5 tarjetas
    Y ante el intento ajeno valida la cookie JWT devolviendo HTTP 403 o 404 sin modificar la base de datos
```

## Decisiones tomadas en la validación
- **Tokenización Sandbox compatible con Webpay Oneclick:** Se implementa bajo esquema Sandbox seguro sin guardar PAN ni CVV en bases de datos propias ni exponer tokens al cliente.
- **Límite y gestión:** Se fija tope de **5 tarjetas asociadas** por usuario (físicas o virtuales), permitiendo elegir **1 predeterminada** y eliminar cualquiera libremente.
- **Respeto a boleterías externas:** Solo habilita cobro directo en recintos donde esté activado explícitamente, informando en caso contrario que se redirigirá a la plataforma externa (`Passline`, `Ticketmaster`, etc.).

## Fuera de alcance de esta historia
- Cobros reales en ambiente productivo con certificación comercial bancaria Transbank Webpay Oneclick Mall (queda preparado el patrón para conectar credenciales reales).
- Verificación al Admin del local cuando los cupos llegan a `0` y ocultamiento de la burbuja del mapa (próxima HU).

---

# HU-05 — Publicación, edición y control de reseñas exclusivas para asistentes verificados

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como usuario autenticado que ha asistido presencialmente a una actividad nocturna, quiero dejar una calificación (1 a 5 estrellas) y un comentario de hasta 150 palabras sobre el recinto —persistido en PostgreSQL (`resena`) y embebido en MongoDB (`recintos.resenas[]`)—, mostrando la insignia **«Asistente verificado»** y con un límite de **1 reseña editable (y eliminable) por usuario y recinto**, para construir un ranking confiable libre de spam y de auto-calificaciones.

## Trazabilidad
- **Caso de uso:** CU-04 — Calificar y reseñar recinto nocturno (`RF-09`). Actor principal: Usuario Asistente Verificado (`CLIENTE` autenticado con entrada `ASISTIDA` en el local). Actores externos: ninguno.
- **Requisitos que cubre:**
  - **RF-09:** Emisión, edición y eliminación de reseña única por usuario/recinto solo para asistentes verificados, con recálculo de promedio y conteo en el recinto.
  - **RNF-Integridad-Híbrida:** Escritura parametrizada en PostgreSQL (`resena`) + actualización embebida en MongoDB (`recintos.resenas[]`, `rating`, `reviews_count`).
  - **RNF-Seguridad:** Identificación desde cookie `HttpOnly` JWT verificada en PostgreSQL; SQL parametrizado (`$1, $2...`); bloqueo de auto-calificación por el Host propietario y control anti-spam.
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional ACID):** Tabla `resena` (con restricción única `UNIQUE (id_usuario, id_recinto)`) y verificación obligatoria sobre `reserva` / `entrada_qr` (`estado_uso = 'ASISTIDA'`) y `recinto` (`id_host != id_usuario`).
  - **MongoDB Atlas (NoSQL):** Arreglo embebido `recintos.resenas[]` (incluyendo `es_asistente_verificado: true`, `fecha_edicion`) y recálculo del promedio `rating` y `reviews_count`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Usuario` (PostgreSQL) | lee (desde cookie JWT `HttpOnly`) | `id_usuario`, `nombre`, `rol` | `Usuario 1 – 0..* Resena` |
| `EntradaQR` / `Reserva` (PostgreSQL) | solo lee (guarda obligatoria) | `id_usuario`, `id_evento`, `estado_uso` (`ASISTIDA`) | Habilita escribir reseña únicamente si existe asistencia confirmada en el local |
| `Resena` (PostgreSQL) | crea, lee, actualiza y elimina | `id_resena`, `calificacion` (1–5), `comentario` ($\le 150$ palabras), `es_asistente_verificado`, `fecha_publicacion`, `fecha_edicion`, `id_usuario`, `id_recinto` | Única por `(id_usuario, id_recinto)` |
| `Recinto` (MongoDB + PostgreSQL) | lee y modifica (`resenas[]`, `rating`, `reviews_count`) | `id_recinto`, `estado_validacion`, `id_host`, `rating`, `reviews_count`, `resenas[]` | Embebe `0..* Resena` |

**Datos de ejemplo (semilla):** Reseñas iniciales verificadas sobre recintos aprobados de Valparaíso y Viña del Mar (`Club El Huevo`, `Bar La Playa`, `Cervecería Altamira`, `Club OVO`).

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Exclusividad para «Asistente verificado» (Cero Reseñas Sin Asistencia):**
   - Únicamente pueden escribir reseñas en un recinto los usuarios autenticados que acrediten en **PostgreSQL** (vía SQL parametrizado) al menos una entrada en estado **`ASISTIDA`** en un evento de ese `id_recinto`.
   - Quienes no hayan asistido con entrada validada en puerta no tienen habilitado el envío (el backend rechaza con `HTTP 403 Forbidden` informando: *"Solo asistentes verificados con entrada validada en este local pueden escribir una reseña"*).
   - Toda reseña publicada porta automáticamente la insignia **`✓ Asistente verificado`**.
2. **Bloqueo de Auto-Reseña (Transparencia del Ranking):**
   - El Host dueño del recinto (`recinto.id_host === authUser.id_usuario`) tiene prohibido publicar reseñas sobre sus propios locales (`HTTP 403 Forbidden`), evitando manipulación artificial del ranking.
3. **Unicidad Anti-Spam y Límite de Palabras:**
   - Máximo **1 reseña por usuario y recinto** (`UNIQUE (id_usuario, id_recinto)` en PostgreSQL).
   - Si el asistente verificado ya reseñó el local, el modal carga su opinión existente en modo **«Editar mi reseña»**, actualizando el registro único y su `fecha_edicion`; también puede **eliminar** su propia reseña en cualquier momento.
   - `calificacion` debe ser un entero entre **1 y 5**; el comentario es obligatorio, no vacío y con una extensión **máxima de 150 palabras** (validada tanto en Front-end con contador visible como en Back-end).
4. **Sincronización Híbrida y Recálculo de Ranking:**
   - Solo se admiten reseñas sobre recintos en estado **`APROBADO`**.
   - Cada creación, edición o eliminación en PostgreSQL actualiza el arreglo `resenas[]` en MongoDB Atlas y recalcula de inmediato `rating` (redondeado a 1 decimal) y `reviews_count`.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `Resena` | (sin reseña del usuario en ese local) | Envío de calificación y comentario ($\le 150$ palabras) | Cookie JWT válida, recinto `APROBADO`, usuario $\ne$ `id_host`, posee `EntradaQR` en `ASISTIDA` | Insertar en `resena` (PostgreSQL), embeber en `recintos.resenas[]` (MongoDB) y recalcular `rating` | **Publicada (Asistente Verificado)** |
| `Resena` | `Publicada` | Usuario edita calificación o comentario | Propietario coincide con JWT y texto $\le 150$ palabras | Actualizar registro único en PostgreSQL y subdocumento en MongoDB + recalcular `rating` | **Actualizada** |
| `Resena` | `Publicada` | Usuario elimina su reseña | Propietario coincide con JWT | Eliminar fila en PostgreSQL y quitar subdocumento de `recintos.resenas[]` + recalcular `rating` | **Eliminada** |

## Flujo de interacción
1. El usuario autenticado abre la ficha de un recinto en el mapa (HU-02) y entra a la pestaña **«Reseñas»**.
2. Presiona **«+ Dejar Reseña»** (o **«Editar mi Reseña»** si ya opinó antes en ese local):
   - Si no registra ninguna entrada `ASISTIDA` en ese local, el sistema le indica amablemente que esta función está habilitada únicamente para **Asistentes verificados** tras validar su entrada en puerta.
   - Si es el Host propietario del local, bloquea la acción por conflicto de interés.
3. Si está habilitado, selecciona de **1 a 5 estrellas**, redacta su comentario (viendo el contador hasta **150 palabras**) y presiona **«Publicar Reseña»**.
4. El backend valida mediante SQL parametrizado en PostgreSQL, guarda la reseña, la embebe en MongoDB recalculando el promedio y la muestra inmediatamente en la ficha del local con el distintivo **«✓ Asistente verificado»**.

**Variantes:**
- Si el texto supera las **150 palabras** o está vacío: el botón de envío o el servidor rechaza con `HTTP 400 Bad Request` indicando el exceso de palabras sin perder lo escrito.
- Si el usuario ya había reseñado el recinto y vuelve a comentar: actualiza su reseña única en lugar de duplicarla.
- Si el usuario elimina su reseña: desaparece de la ficha y `reviews_count` / `rating` se recalculan automáticamente.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción |
|---------|----------|------------------------------|
| No aplica | — | Toda validación de asistencia (`ASISTIDA`) y almacenamiento se resuelve internamente entre PostgreSQL y MongoDB Atlas |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Publicación, edición y control de reseñas exclusivas para asistentes verificados

  Escenario: HU-05-ESC-01 Publicación exitosa por un Asistente Verificado
    Dado que soy un usuario autenticado con una entrada en estado "ASISTIDA" en "Club El Huevo"
    Y no soy el Host propietario de ese recinto
    Cuando envío una calificación de 5 estrellas y un comentario de 25 palabras
    Entonces el backend verifica mi estado "ASISTIDA" en PostgreSQL mediante SQL parametrizado
    Y guarda la reseña en la tabla "resena" con es_asistente_verificado = true
    Y embebe la reseña en "recintos.resenas[]" de MongoDB recalculando el rating promedio y reviews_count
    Y la ficha del local exhibe mi comentario junto a la insignia "Asistente verificado"

  Escenario: HU-05-ESC-02 Bloqueo a usuario sin entrada ASISTIDA o al Host propietario
    Dado que soy un usuario autenticado sin entradas en estado "ASISTIDA" para "Bar La Playa" (o soy su Host dueño)
    Cuando intento publicar una reseña en "Bar La Playa"
    Entonces el sistema rechaza la operación con estado HTTP 403 Forbidden
    Y muestra un mensaje claro indicando que solo asistentes verificados (no propietarios) pueden reseñar ese local

  Escenario: HU-05-ESC-03 Edición de la única reseña permitida y eliminación con recálculo
    Dado que ya tengo 1 reseña publicada en "Cervecería Altamira"
    Cuando edito mi nota de 3 a 5 estrellas (o cuando elimino mi propia reseña)
    Entonces el backend actualiza o elimina el registro único en PostgreSQL y en MongoDB sin duplicar reseñas
    Y recalcula automáticamente el rating promedio y total de reseñas del recinto

  Escenario: HU-05-ESC-04 Rechazo por exceder el máximo de 150 palabras o calificación inválida
    Dado que tengo condición de Asistente Verificado en un local aprobado
    Cuando intento enviar un comentario de 165 palabras o una calificación fuera del rango 1 a 5
    Entonces el sistema rechaza el envío con estado HTTP 400 Bad Request informando el límite de 150 palabras
    Y no altera PostgreSQL ni MongoDB
```

## Decisiones tomadas en la validación
- **Reseñas exclusivas para Asistentes Verificados:** Se restringe la publicación únicamente a quienes tengan una entrada confirmada como `ASISTIDA` en el recinto, elevando la confiabilidad del ranking.
- **Tope de 150 palabras y 1 reseña por local:** Mantiene reseñas concisas, legibles en móvil y libres de spam, permitiendo editar o eliminar la propia reseña.
- **Anti-autocalificación:** Ningún Host dueño puede calificar su propio local.

## Fuera de alcance de esta historia
- Reporte o moderación de reseñas ofensivas por parte del Administrador (puede integrarse en el bloque de Admin si se prioriza).
- Respuesta pública del Host debajo de comentarios de clientes.

---

# HU-06 — Registro de Administrador de Local (Host), documentación ligera y modelo de boletería

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como dueño o administrador de un local nocturno (etiquetado en UI como *Administrador de Local*, rol interno `HOST` en base de datos), quiero crear una cuenta comercial usando correo electrónico o número de teléfono para registrar mi local en el mapa, adjuntar en formato ultraligero la documentación legal exigida (permiso para eventos masivos, licencia de alcoholes y medidas de seguridad) y elegir mi modalidad de gestión de entradas (sistema nativo de DondeE, modo híbrido o plataforma externa con redirección), para habilitar posteriormente la creación de eventos y que las compras derivadas a plataformas externas queden registradas para el cliente como **«Asistido (Sin verificación)»**.

## Trazabilidad
- **Caso de uso:** CU-03 — Registrar cuenta comercial, dar de alta recinto con antecedentes legales ligeros y configurar boletería (`RF-06`). Actor principal: Administrador de Local (rol BD `HOST`). Actor secundario: Administrador de Plataforma (`ADMIN`, quien fiscaliza los antecedentes en historia siguiente). Actores externos: Plataformas externas de ticketing (`Passline`, `Ticketmaster`, `Puntoticket`, etc.).
- **Requisitos que cubre:**
  - **RF-06:** Registro de cuenta comercial (`HOST`), alta georreferenciada del local en estado `PENDIENTE`, carga ligera por metadatos + huella de integridad y configuración de `modo_ticketing`.
  - **RNF-Cloud / Vercel:** Carga documental ultraligera ($< 1\,\text{KB}$ por envío sin almacenar binarios pesados en PostgreSQL/MongoDB ni en disco efímero serverless).
  - **RNF-Seguridad:** Cookie `HttpOnly` JWT verificada en PostgreSQL; SQL parametrizado (`$1, $2...`); cero exposición de contraseñas ni tokens en navegador/consola.
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional ACID):** Tablas `usuario` (rol `HOST`), `recinto` (`estado_validacion = 'PENDIENTE'`, `modo_ticketing`, `pago_directo_habilitado`) y `documentacion_recinto` (metadatos, folios y huella SHA-256).
  - **MongoDB Atlas (NoSQL):** Replicación documental del nuevo recinto en colección `recintos` manteniendo la burbuja oculta del mapa público mientras permanezca `PENDIENTE`.

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Usuario` (PostgreSQL) | crea y lee | `id_usuario`, `nombre`, `email`, `telefono`, `password_hash`, `rol` (`HOST`), `fecha_registro` | `Usuario (HOST) 1 – 0..* Recinto` |
| `Recinto` (PostgreSQL + MongoDB) | crea y lee | `id_recinto`, `nombre_local`, `direccion`, `ubicacion` (GeoJSON), `aforo_total`, `estado_validacion` (`PENDIENTE`), `modo_ticketing` (`NATIVO_DONDEE` / `HIBRIDO` / `EXTERNO`), `ticket_provider`, `url_boleteria_externa`, `pago_directo_habilitado`, `id_host` | `Recinto 1 – 1 DocumentacionRecinto`; `1 – 0..* Evento` |
| `DocumentacionRecinto` (PostgreSQL) | crea y lee | `id_doc`, `patente_municipal`, `archivo_masivos_nombre`, `archivo_masivos_hash`, `archivo_alcohol_nombre`, `archivo_alcohol_hash`, `archivo_seguridad_nombre`, `archivo_seguridad_hash`, `archivo_url` (opcional), `fecha_carga`, `id_recinto` | Pertenece a `Recinto`; genera ficha resumen verificable |
| `Reserva` / `EntradaQR` | clasifica origen externo | `estado_uso` (`VIGENTE` / `ASISTIDA` / `ASISTIDO_SIN_VERIFICACION`) | Aplica `ASISTIDO_SIN_VERIFICACION` en modo `EXTERNO` |

**Datos de ejemplo (semilla):** Recintos iniciales asociados a Hosts (`id_host` 10–13) en Valparaíso y Viña del Mar, más soporte para nuevas solicitudes `PENDIENTE` creadas en vivo durante la demostración.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Convención de Roles (Compatibilidad Opción B):**
   - El rol **`HOST`** en PostgreSQL y JWT representa al **Administrador/Dueño de Local** en la interfaz.
   - El rol **`ADMIN`** queda reservado exclusivamente para los **Administradores Globales de DondeE** encargados de fiscalizar y aprobar los locales en la historia siguiente.
2. **Creación de Cuenta Comercial (`HOST`) con Correo o Teléfono:**
   - Exige ingresar al menos **correo electrónico o número de teléfono** único y contraseña segura (`bcrypt`, cookie `HttpOnly` JWT sin exposición en consola ni respuestas JSON).
   - Finalizado el alta de cuenta, habilita el formulario para registrar su primer local en el mapa.
3. **Documentación Ultraligera en Vercel (Metadatos + Huella + Ficha Resumen):**
   - Para no saturar PostgreSQL/MongoDB ni los límites serverless de Vercel, el Front-end lee los archivos seleccionados (`permiso_masivos`, `licencia_alcoholes`, `plan_seguridad`, tamaño máximo sugerido $\le 500\,\text{KB}$ para prevalidación local) y envía al backend **solo sus metadatos ligeros** (`nombre`, `tipo_mime`, `tamano_bytes`, `folio` y **huella SHA-256**) generando una **ficha resumen verificable** ($< 1\,\text{KB}$ de payload total).
   - Los 3 antecedentes legales mínimos son obligatorios para completar el alta del local (admitiendo declaración explícita *"No aplica expendio de alcohol"* si el giro es sin alcohol).
   - Todo recinto nuevo nace en estado **`PENDIENTE`**, permaneciendo invisible en el mapa público y bloqueado para publicar eventos hasta aprobación del `ADMIN` global.
4. **Elección de Sistema de Gestión de Entradas y Categoría «Asistido (Sin verificación)»:**
   - El Administrador de Local marca obligatoriamente una de 3 opciones:
     * **`NATIVO_DONDEE`:** Gestión completa de inventario, pago directo (HU-04) / pasarela, QR individuales (HU-03) y validación en puerta dentro de DondeE.
     * **`HIBRIDO`:** Combina herramientas propias del local con cupos y emisión dentro de DondeE.
     * **`EXTERNO`:** El local opera con sistema propio/externo (`Passline`, `Ticketmaster`, `Puntoticket`, URL propia), definiendo enlace de redirección y confirmación externa.
   - Las compras/derivaciones realizadas en locales con modalidad **`EXTERNO`** se registran en el historial del asistente como **`ASISTIDO_SIN_VERIFICACION` (*"Asistido (Sin verificación)"*)**, por lo que **no** habilitan la insignia ni el permiso de escritura de reseñas verificadas de HU-05.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `Usuario` | (no registrado) | Registro comercial con correo o teléfono + password válida | Unicidad en PostgreSQL (`$1, $2...`) | Crear usuario `HOST` con hash `bcrypt` y emitir cookie `HttpOnly` JWT | **Host Autenticado** |
| `Recinto` | (no existe) | Envío de ubicación, ficha documental ligera y `modo_ticketing` | Los 3 documentos/folios presentes + sesión `HOST` | Insertar `recinto` y `documentacion_recinto` en PostgreSQL + replicar en MongoDB manteniendo oculto del mapa | **PENDIENTE (En Revisión)** |
| `Reserva` (externa) | `Redirección Externa` | Confirmación externa en modo `EXTERNO` | Recinto en modalidad `EXTERNO` | Registrar actividad en historial del usuario como `ASISTIDO_SIN_VERIFICACION` | **Asistido (Sin verificación)** |

## Flujo de interacción
1. El dueño/administrador de un local abre la pestaña de registro comercial (**«Administrador de Local»**), ingresa nombre, correo o teléfono y contraseña, quedando autenticado con cookie `HttpOnly`.
2. Continúa al paso de alta de local: ingresa nombre comercial, dirección, coordenadas/sector en el mapa y capacidad total (`aforo_total`).
3. Adjunta sus 3 documentos legales (permiso de eventos masivos, licencia de alcoholes y plan de seguridad); el sistema calcula en el navegador sus metadatos y huella SHA-256 construyendo la ficha ligera verificable sin subir binarios pesados.
4. Selecciona en la casilla de configuración su modelo de boletería (**Nativo DondeE**, **Híbrido** o **Externo** con URL/plataforma de redirección) y envía la solicitud.
5. El recinto queda guardado en PostgreSQL y MongoDB en estado **`PENDIENTE`** (visible en su panel de gestión con su estado de revisión, pero aún oculto en el mapa público hasta fiscalización).

**Variantes:**
- Si falta alguno de los 3 respaldos documentales o la patente: el formulario/backend rechaza con `HTTP 400 Bad Request` indicando el requisito faltante.
- Si el administrador del local intenta publicar un evento mientras su recinto sigue `PENDIENTE`: el backend bloquea con `HTTP 409 Conflict` (*"El recinto espera validación administrativa"*).
- Si un asistente compra mediante un local configurado en modalidad `EXTERNO`: su historial refleja **`Asistido (Sin verificación)`** y mantiene bloqueada la reseña exclusiva de HU-05.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción / demo |
|---------|----------|-------------------------------------|
| Boleterías Externas (`Passline`, `Ticketmaster`, URL propia) | Redirección con enlace configurado y callback/confirmación externa | En modo `EXTERNO` deriva la compra fuera de DondeE y marca el registro como `ASISTIDO_SIN_VERIFICACION` |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Registro de Administrador de Local (Host), documentación ligera y modelo de boletería

  Escenario: HU-06-ESC-01 Registro comercial con correo o teléfono y carga documental ultraligera en estado PENDIENTE
    Dado que me registro como Administrador de Local (rol interno "HOST") usando correo o número telefónico
    Cuando registro mi local con coordenadas en el mapa y adjunto permiso masivo, licencia de alcoholes y plan de seguridad
    Y elijo la modalidad "NATIVO_DONDEE" para la gestión de entradas
    Entonces el navegador extrae únicamente metadatos y huella SHA-256 generando una ficha ligera sin subir binarios pesados
    Y PostgreSQL guarda el usuario, el recinto en estado "PENDIENTE" y la ficha documental mediante SQL parametrizado
    Y MongoDB replica el documento manteniendo oculta la burbuja del mapa público hasta su aprobación

  Escenario: HU-06-ESC-02 Configuración de sistema Híbrido o Externo con redirección
    Dado que tengo sesión activa como Administrador de Local ("HOST")
    Cuando configuro un recinto con modalidad "HIBRIDO" o "EXTERNO" indicando su plataforma y URL de redirección
    Entonces el sistema almacena la modalidad seleccionada y ajusta la disponibilidad de pago directo (HU-04)

  Escenario: HU-06-ESC-03 Registro de asistencia externa como "Asistido (Sin verificación)"
    Dado que un local aprobado opera en modalidad "EXTERNO" gestionando entradas en su propia plataforma
    Cuando un usuario autenticado es redirigido y se confirma su actividad externa
    Entonces el registro en la cuenta del asistente queda categorizado como "Asistido (Sin verificación)"
    Y no otorga permisos ni insignia de "Asistente verificado" para publicar reseñas (HU-05)

  Escenario: HU-06-ESC-04 Rechazo por documentación incompleta o intento de crear evento en local PENDIENTE
    Dado que intento dar de alta un local sin el plan de seguridad o intento crear un evento mientras el recinto está "PENDIENTE"
    Cuando envío la solicitud al backend
    Entonces el sistema rechaza la petición con HTTP 400 o 409 respectivamente indicando la restricción
```

## Decisiones tomadas en la validación
- **Convención de roles (Opción B):** Se mantiene en BD `HOST` para dueños/administradores de locales (etiquetado en UI como *Administrador de Local*) y `ADMIN` para los administradores globales de DondeE, preservando compatibilidad total con las entregas anteriores.
- **Documentación ultraligera (Metadatos + Huella + Ficha):** No se almacenan archivos binarios en PostgreSQL, MongoDB ni Vercel; se guardan metadatos, folios y hash SHA-256 para construir una ficha ligera verificable.
- **Categoría `Asistido (Sin verificación)`:** Confirmado que las operaciones completamente externas quedan registradas en el historial sin verificación ni permiso de reseña verificada.

## Fuera de alcance de esta historia
- Aprobación o rechazo formal de recintos `PENDIENTE` por parte del Administrador Global de DondeE (`ADMIN`).
- Creación de eventos sobre el recinto ya aprobado, validación presencial de QR en puerta y flujo cuando un local/evento llega a `0` cupos disponibles (siguientes HU).

---

# HU-07 — Gestión de eventos del local, Validador QR en puerta, cierre a 0 cupos y finalización

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como Administrador de Local (rol `HOST` en BD), quiero crear eventos en mi local aprobado (pasando de **Creando** a **Aprobado** tras la verificación de parámetros por el Administrador de plataforma, y finalizando en **Realizado** o **Cancelado**), administrar el flujo de entradas y aforos (ocultando la burbuja cuando confirme el cierre al llegar a `0` cupos), habilitar a personal del local con perfil **Validador** para escanear cada código QR junto a su cantidad de entradas asociadas, y confirmar el cierre del evento, para controlar la captación real de clientes y habilitar las reseñas a los asistentes verificados al finalizar.

## Trazabilidad
- **Casos de uso:** CU-07 — Gestión del ciclo de vida de eventos, control de puerta por `Validador` y notificación de cancelación/cierre (`RF-10`, `RF-11`). Actor principal: Administrador de Local (`HOST`). Actor secundario: Trabajador de Puerta (`VALIDADOR`) y Administrador Global de DondeE (`ADMIN`, quien aprueba parámetros en HU-08). Actores externos: Servicio Cloud de Correo Transaccional (`Resend`).
- **Requisitos que cubre:**
  - **RF-10:** Ciclo de vida del evento (`CREANDO` $\rightarrow$ `APROBADO` $\rightarrow$ `REALIZADO` / `CANCELADO`), verificación al alcanzar `0` cupos disponibles para ocultar burbuja del mapa, y aviso informativo de reembolso externo ante cancelación.
  - **RF-11:** Habilitación de cuentas operativas `VALIDADOR` acotadas al `id_recinto` para escanear QR y confirmar la cantidad de cupos válidos en puerta (`VIGENTE` $\rightarrow$ `ASISTIDA`).
  - **RNF-Integridad-Híbrida / Seguridad:** Sincronización PostgreSQL + MongoDB Atlas; SQL parametrizado (`$1, $2...`); cookie JWT `HttpOnly` con aislamiento estricto por `id_recinto` (el Validador nunca accede a edición financiera ni a otros locales).
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional ACID):** Tablas `evento` (`estado_evento`, `aforo_total`, `aforo_disponible`, `alerta_aforo_cero_confirmada`), `usuario` / `validador_local` (`VALIDADOR` vinculado a `id_recinto`) y `entrada_qr` (`estado_uso`, `cantidad_cupos`, `fecha_validacion`, `validado_por`).
  - **MongoDB Atlas (NoSQL):** Sincronización de visibilidad y estado del evento/recinto en el mapa (`recintos`, `eventos`).

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Recinto` (PostgreSQL + MongoDB) | lee y modifica visibilidad | `id_recinto`, `aforo_total`, `estado_validacion` (`APROBADO`), `visible_en_mapa`, `id_host` | `Recinto 1 – 0..* Evento`; `1 – 0..* ValidadorLocal` |
| `Evento` (PostgreSQL + MongoDB) | crea, lee y modifica | `id_evento`, `titulo`, `fecha_hora`, `precio_entrada`, `aforo_total`, `aforo_disponible`, `estado_evento` (`CREANDO`/`APROBADO`/`REALIZADO`/`CANCELADO`), `motivo_cancelacion`, `instrucciones_reembolso` | Pertenece a `Recinto` (`aforo_total` validado dentro del margen del recinto en HU-08) |
| `ValidadorLocal` (PostgreSQL) | crea y lee | `id_usuario`, `nombre`, `email`, `rol` (`VALIDADOR`), `id_recinto` | Habilitado exclusivamente por el `HOST` dueño del `id_recinto` |
| `EntradaQR` (PostgreSQL) | lee y modifica (`estado_uso`) | `id_entrada`, `codigo_qr`, `cantidad_cupos`, `estado_uso` (`VIGENTE`/`ASISTIDA`/`ANULADA`), `fecha_validacion`, `validado_por` | Pertenece a `Reserva`; habilita reseña (HU-05) al pasar `Evento` a `REALIZADO` |

**Datos de ejemplo (semilla):** Eventos activos con `aforo_total <= recinto.aforo_total`, cuentas `VALIDADOR` de prueba asociadas a un recinto y entradas `VIGENTE` listas para lectura en puerta.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Ciclo de Vida Estricto del Evento:**
   - Todo evento creado por el `HOST` sobre un recinto `APROBADO` nace en estado **`CREANDO`** (oculto del mapa y sin venta abierta) y pasa a **`APROBADO`** una vez que el `ADMIN` global inspecciona y verifica sus parámetros (especialmente que `evento.aforo_total <= recinto.aforo_total`, especificado en **HU-08**).
   - Desde `APROBADO`, el evento finaliza en uno de dos estados terminales:
     * **`REALIZADO`:** Confirmado por el administrador tras terminar la jornada; cierra ventas, registra métricas de captación real y **habilita el acceso a publicar reseñas verificadas (HU-05)** exclusivamente a quienes registraron estado `ASISTIDA`.
     * **`CANCELADO`:** Excepción por inconvenientes operativos; retira de inmediato el evento del mapa, bloquea nuevas ventas y lecturas QR, y dispara una **notificación in-app + correo electrónico vía Resend desde la cuenta/remitente del administrador** explicando cómo operará el reembolso externo (**el reembolso monetario no se gestiona ni procesa dentro de la app**).
2. **Verificación al Alcanzar `0` Cupos Disponibles (Cierre de Burbuja):**
   - Cuando un recinto o evento `APROBADO` llega a `aforo_disponible = 0`, el sistema envía un mensaje de verificación al Administrador del local (`HOST`) solicitando confirmación.
   - Una vez que confirma el cierre por aforo completo, la burbuja **desaparece del mapa público** en MongoDB Atlas y PostgreSQL, conservando sus reportes históricos en el panel.
3. **Rol Operativo «Validador» (Trabajador del Local) y Lectura QR:**
   - El `HOST` puede crear credenciales ligeras de **`VALIDADOR`** vinculadas únicamente a su `id_recinto`. Este perfil solo tiene acceso a la vista de escaneo/validación QR de puerta (bloqueado con `403 Forbidden` para finanzas, alta de locales o edición de eventos).
   - Al presentar el asistente su QR, el Validador recibe desde PostgreSQL (vía SQL parametrizado) la validez, titular, evento y la **cantidad exacta de entradas asociadas a ese QR**.
   - Al confirmar la lectura, la entrada pasa de **`VIGENTE`** a **`ASISTIDA`**, impidiendo reingresos duplicados (`HTTP 409 Conflict` si el QR ya fue utilizado o evento cancelado).

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `Evento` | (no existe) | `HOST` crea evento en su local aprobado | Recinto `APROBADO` y pertenece al `HOST` | Guardar en PostgreSQL y MongoDB como borrador en espera de inspección `ADMIN` (HU-08) | **CREANDO** |
| `Evento` | `CREANDO` | `ADMIN` aprueba parámetros (HU-08) | `evento.aforo_total <= recinto.aforo_total` | Publicar evento en cartelera y mapa en vivo | **APROBADO** |
| `Evento` | `APROBADO` | Stock llega a `0` + confirmación del Admin del local | `aforo_disponible == 0` y confirmación recibida | Ocultar burbuja del mapa público en MongoDB y PostgreSQL | **Aforo Completo (Oculto)** |
| `EntradaQR` | `VIGENTE` | `VALIDADOR` escanea QR y confirma cupos | Evento `APROBADO`, Validador asignado al mismo `id_recinto` | Cambiar `estado_uso` a `ASISTIDA`, guardar timestamp y sumar captación real | **ASISTIDA** |
| `Evento` | `APROBADO` | Confirmación de cierre tras término de jornada | Evento no cancelado | Cambiar a `REALIZADO` y habilitar reseñas (HU-05) a usuarios con `ASISTIDA` | **REALIZADO** |
| `Evento` | `CREANDO` / `APROBADO` | Cancelación excepcional | Motivo e instrucciones de reembolso ingresadas | Cambiar a `CANCELADO`, ocultar del mapa, anular QRs, notificar en app + enviar correo vía Resend desde cuenta administrativa | **CANCELADO** |

## Flujo de interacción
1. El Administrador de Local (`HOST`) ingresa a su panel, crea un evento (`CREANDO`) y opcionalmente habilita las credenciales de su personal de puerta (**Validador**) asociado a ese local.
2. Tras la aprobación de parámetros por el `ADMIN` global (**HU-08**), el evento pasa a **`APROBADO`**, se publica en el mapa y comienza la captación de entradas.
3. Si las ventas agotan los cupos (`aforo_disponible = 0`), el Administrador del local recibe la solicitud de verificación; al confirmarla, la burbuja desaparece del mapa público.
4. La noche del evento, en la puerta, el asistente muestra su QR y el **Validador** lo escanea desde su vista operativa: visualiza el evento y la cantidad de entradas válidas asociadas a ese QR y confirma el ingreso (`VIGENTE` $\rightarrow$ `ASISTIDA`).
5. Al terminar la actividad, el Administrador confirma la finalización (**`REALIZADO`**), momento desde el cual los asistentes con estado **`ASISTIDA`** quedan habilitados para dejar su reseña verificada (HU-05).
6. **Excepción (`CANCELADO`):** Si ocurre un inconveniente, el Administrador cancela el evento ingresando las indicaciones de reembolso; el sistema oculta el evento del mapa, envía notificación en la app y dispara correo vía Resend a los compradores informando el mecanismo externo de reembolso.

**Variantes:**
- Si el Validador intenta escanear un QR ya utilizado (`ASISTIDA`) o perteneciente a otro local: muestra alerta roja inmediata (`409` o `403`) impidiendo el ingreso duplicado.
- Si el Administrador de Local cancela un evento: DondeE **no** procesa transferencias ni devoluciones bancarias dentro de la aplicación; solo comunica el procedimiento externo oficial vía notificación in-app y correo administrativo.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción / demo |
|---------|----------|-------------------------------------|
| Resend API (`IMailProvider`) | Correo informativo de cancelación con remitente/contacto del administrador e instrucciones de reembolso externo | Despacho masivo controlado a los compradores afectados cuando el evento cambia a `CANCELADO` |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Ciclo de vida de eventos, Validador QR en puerta, cierre a 0 cupos y finalización

  Escenario: HU-07-ESC-01 Creación de evento en estado CREANDO y habilitación de Validador del local
    Dado que soy Administrador de un recinto en estado "APROBADO" (rol "HOST")
    Cuando creo un nuevo evento y habilito una cuenta operativa "VALIDADOR" asociada exclusivamente a mi recinto
    Entonces el evento queda guardado en PostgreSQL y MongoDB en estado "CREANDO" oculto del mapa hasta inspección del ADMIN
    Y el "VALIDADOR" cuenta con sesión JWT HttpOnly restringida únicamente al escaneo QR de ese recinto

  Escenario: HU-07-ESC-02 Validación de QR y cantidad de entradas por el Validador en puerta
    Dado que un evento del local se encuentra en estado "APROBADO"
    Y un asistente presenta un código QR en estado "VIGENTE" con 2 entradas asociadas
    Cuando el "VALIDADOR" asignado a ese recinto escanea o ingresa el código QR en su panel
    Entonces el backend verifica mediante SQL parametrizado la validez y muestra "2 entradas válidas"
    Y al confirmar marca la entrada en estado "ASISTIDA" impidiendo que vuelva a utilizarse (HTTP 409 en reintentos)

  Escenario: HU-07-ESC-03 Confirmación de cierre cuando los cupos llegan a 0 y desaparición de burbuja
    Dado que un evento o local activo alcanza 0 cupos disponibles tras completarse el stock
    Cuando el sistema solicita verificación al Administrador del local y este confirma el cierre por aforo completo
    Entonces la burbuja asociada desaparece del mapa público en MongoDB y PostgreSQL conservando las métricas en el panel

  Escenario: HU-07-ESC-04 Finalización a REALIZADO con desbloqueo de reseñas verificadas
    Dado que concluye el evento con entradas marcadas en estado "ASISTIDA"
    Cuando el Administrador confirma el término cambiando el evento a estado "REALIZADO"
    Entonces se cierra el ingreso y se habilita la publicación de reseñas verificadas (HU-05) exclusivamente a esos asistentes

  Escenario: HU-07-ESC-05 Cancelación excepcional con notificación en app y correo informativo de reembolso
    Dado que ocurre un inconveniente y un evento en "CREANDO" o "APROBADO" debe suspenderse
    Cuando el Administrador cambia el evento a "CANCELADO" indicando las instrucciones de reembolso externo
    Entonces el evento se oculta de inmediato del mapa público y bloquea ventas o lecturas QR
    Y dispara una notificación en la app más un correo enviado mediante Resend desde la cuenta del administrador explicando el reembolso sin gestionarlo dentro de la aplicación
```

## Decisiones tomadas en la validación
- **Aprobación de parámetros por `ADMIN` global:** Todo evento en `CREANDO` requiere inspección de parámetros (especialmente verificar que su aforo pertenezca al margen autorizado del local) por el `ADMIN` de DondeE antes de pasar a `APROBADO` (detallado en **HU-08**).
- **Trabajador `VALIDADOR` acotado:** El Administrador del local puede crear accesos ligeros `VALIDADOR` ligados estrictamente a su `id_recinto` para validar el QR y el número de cupos en puerta.
- **Reembolsos fuera de la app:** Ante `CANCELADO`, DondeE no procesa devoluciones monetarias internas; notifica en la app y envía correo desde la cuenta administrativa explicando el canal oficial de reembolso.

## Fuera de alcance de esta historia
- Panel de fiscalización del Administrador Global (`ADMIN`) para aprobar documentos de recintos `PENDIENTE` y verificar márgenes de aforo en eventos `CREANDO` (próxima **HU-08**).
- Procesamiento automático de devoluciones bancarias dentro de DondeE.

---

# HU-08 — Fiscalización de recintos, verificación de parámetros de eventos (`ADMIN`) y monitoreo híbrido

**Estado:** cerrada · **Confirmada por el estudiante:** 2026-11-26  
**Fuente de la historia:** Refinamiento funcional del Proyecto Final (DondeE)

## Historia
Como Administrador Global de la plataforma DondeE (`ADMIN` en BD), quiero inspeccionar y aprobar o rechazar tanto la ficha documental ligera de los recintos en estado `PENDIENTE` como los parámetros operativos de los eventos en estado `CREANDO` (verificando estrictamente que las entradas ofrecidas respeten el margen de aforo autorizado del local), además de recibir alertas operativas (incluida la notificación de **"Evento Cancelado"**) y monitorear las métricas híbridas y de stock crítico, para garantizar la legalidad, seguridad y consistencia de toda la oferta publicada.

## Trazabilidad
- **Casos de uso:** CU-05 / CU-08 — Fiscalización administrativa de recintos, verificación de parámetros de eventos y observabilidad global (`RF-07`). Actor principal: Administrador Global (`ADMIN`). Actores secundarios: Administrador de Local (`HOST`, destinatario de resoluciones). Actores externos: Servicio Cloud de Correo Transaccional (`Resend`).
- **Requisitos que cubre:**
  - **RF-07:** Panel de auditoría exclusiva para `ADMIN` para aprobar/rechazar patentes y fichas documentales ligeras de recintos `PENDIENTE`, y aprobar eventos `CREANDO` $\rightarrow$ `APROBADO`.
  - **RNF-Integridad-Híbrida:** Verificación bloqueante `evento.aforo_total <= recinto.aforo_total` en PostgreSQL + sincronización inmediata a MongoDB Atlas; monitoreo en vivo de conectividad dual (`GET /api/health`), alertas de stock ($\le 20\%$), usuarios sin compras y eventos cancelados.
  - **RNF-Seguridad / Privacidad:** RBAC estricto para `ADMIN` (`403` para `CLIENTE`, `HOST`, `VALIDADOR`); cookie JWT `HttpOnly` verificada en PostgreSQL; SQL parametrizado (`$1, $2...`) y correos electrónicos enmascarados (`va***@gmail.com`).
- **Persistencia involucrada:**
  - **PostgreSQL (Relacional ACID):** Tablas `recinto`, `documentacion_recinto`, `evento` y registro de notificaciones operativas.
  - **MongoDB Atlas (NoSQL):** Sincronización de `estado_validacion` / `estado_evento` y ejecución de Aggregation Pipelines analíticos (`venues-summary`, `top-rated`, `almost-sold-out`, `inactive users`).

## Entidades del modelo de dominio
| Entidad | Operación en esta historia | Atributos usados | Asociaciones y multiplicidades |
|---------|----------------------------|------------------|--------------------------------|
| `Usuario` (PostgreSQL) | lee (cookie JWT + directorio enmascarado) | `id_usuario`, `nombre`, `email` (enmascarado), `rol` (`ADMIN`) | Audita recintos y eventos de `HOST` |
| `Recinto` + `DocumentacionRecinto` (PostgreSQL + MongoDB) | lee y modifica (`estado_validacion`) | `id_recinto`, `patente_municipal`, `aforo_total`, `estado_validacion` (`PENDIENTE`/`APROBADO`/`RECHAZADO`), `observacion_admin`, metadatos y hash SHA-256 | Al aprobarse queda visible en el mapa y habilita creación de eventos |
| `Evento` (PostgreSQL + MongoDB) | lee y modifica (`estado_evento`) | `id_evento`, `titulo`, `fecha_hora`, `precio_entrada`, `aforo_total`, `estado_evento` (`CREANDO`/`APROBADO`/`RECHAZADO`/`CANCELADO`), `observacion_admin` | Debe cumplir `evento.aforo_total <= recinto.aforo_total` |
| `Notificacion` | crea y despacha | `destinatario_rol`, `tipo` (`RESOLUCION` / `EVENTO_CANCELADO`), `titulo`, `mensaje`, `enviado_email` | Alerta en app + correo vía **Resend** |
| `AnaliticaNoSQL` (MongoDB) | solo lee | Resumen por recinto, ranking *Top Rated*, stock crítico ($\le 20\%$), usuarios sin compras | Consultas MQL / Aggregation Pipelines sobre datos sincronizados |

**Datos de ejemplo (semilla):** Cola de fiscalización con recintos `PENDIENTE` (patentes municipales y hashes SHA-256), eventos `CREANDO` para control de aforo, alertas FOMO ($\le 20\%$) y métricas duales PostgreSQL + MongoDB.

## Reglas de Negocio, Seguridad y Márgenes Técnicos
1. **Aislamiento RBAC Estricto (`ADMIN`):**
   - El servidor exige rol **`ADMIN`** extraído de la cookie `HttpOnly` JWT verificada contra **PostgreSQL**. Cualquier acceso desde `CLIENTE`, `HOST` o `VALIDADOR` retorna `HTTP 403 Forbidden`.
   - En listados administrativos de usuarios/hosts los correos se muestran **enmascarados** (`va***@gmail.com`) y nunca se exponen `password_hash` ni tokens JWT.
2. **Inspección Documental de Recintos (Conexión con HU-06):**
   - El `ADMIN` revisa recintos `PENDIENTE`: patente municipal, `aforo_total`, modelo de boletería y la ficha ligera verificable (metadatos + hash SHA-256 de permiso masivo, licencia de alcoholes y plan de seguridad).
   - Al resolver **`APROBADO`** o **`RECHAZADO`** (con observación obligatoria en rechazo), se actualiza PostgreSQL + MongoDB y se dispara **notificación en la app + correo vía Resend al `HOST`** con el detalle de la resolución.
3. **Verificación Bloqueante de Parámetros de Eventos (`CREANDO` $\rightarrow$ `APROBADO`, Conexión con HU-07):**
   - Antes de publicar un evento que el `HOST` creó en **`CREANDO`**, el `ADMIN` inspecciona sus parámetros y el backend impone validaciones bloqueantes en PostgreSQL:
     1. El recinto padre debe estar en estado **`APROBADO`**.
     2. **Margen de aforo obligatorio:** `evento.aforo_total` debe ser $> 0$ y **estrictamente menor o igual al aforo autorizado del recinto** (`evento.aforo_total <= recinto.aforo_total`).
     3. Fecha válida y precio $\ge 0$.
   - Si el evento excede el aforo autorizado del recinto, el backend **bloquea** la aprobación (`HTTP 409 Conflict`), impidiendo su publicación.
   - Al aprobar o rechazar el evento, DondeE dispara **notificación in-app + correo vía Resend al `HOST`** con el resultado u observación.
4. **Alerta de «Evento Cancelado» y Monitoreo Híbrido:**
   - Cuando un Administrador de Local (`HOST`) cancela un evento (`CANCELADO` en HU-07), además de notificar a los asistentes afectados, el sistema **dispara automáticamente la alerta «Evento Cancelado» al `ADMIN` global** (en la app y correo de monitoreo).
   - El panel `ADMIN` exhibe el estado en vivo de **PostgreSQL + MongoDB Atlas**, eventos en alerta FOMO ($\le 20\%$ de stock) y usuarios registrados sin compras.

## Cambios de estado
| Entidad | Estado origen | Evento | Guarda | Acción | Estado destino |
|---------|---------------|--------|--------|--------|----------------|
| `Recinto` | `PENDIENTE` | `ADMIN` aprueba ficha documental | Documentos completos y patente válida | Actualizar `APROBADO` en PostgreSQL y MongoDB; burbuja visible; notificar app + email Resend al `HOST` | **APROBADO** |
| `Recinto` | `PENDIENTE` | `ADMIN` rechaza solicitud | Motivo/observación no vacío | Actualizar `RECHAZADO` con observación; notificar app + email Resend al `HOST` | **RECHAZADO** |
| `Evento` | `CREANDO` | `ADMIN` aprueba publicación | Recinto `APROBADO` y `evento.aforo_total <= recinto.aforo_total` | Pasar a `APROBADO` en PostgreSQL y MongoDB; publicar en mapa; notificar app + email Resend al `HOST` | **APROBADO** |
| `Evento` | `CREANDO` | `ADMIN` observa/rechaza o excede aforo | Exceso de aforo (`409`) o rechazo con motivo | Mantener oculto con observación; notificar app + email Resend al `HOST` | **RECHAZADO / Observado** |
| `NotificacionAdmin` | `APROBADO` (evento) | `HOST` cancela evento (HU-07) | Cambio a `CANCELADO` | Disparar notificación **"Evento Cancelado"** al `ADMIN` en app y correo | **ADMIN Alertado** |

## Flujo de interacción
1. El Administrador Global (`ADMIN`) inicia sesión mediante cookie `HttpOnly` JWT y abre el **Panel Administrador**.
2. En la pestaña de fiscalización visualiza los recintos **`PENDIENTE`** (junto a sus metadatos y huellas SHA-256) y los eventos **`CREANDO`** esperando revisión de parámetros.
3. Revisa un recinto: si cumple con patente y documentación, presiona **«Aprobar»** (publicando la burbuja en el mapa); de lo contrario, ingresa observación y presiona **«Rechazar»**. En ambos casos el `HOST` recibe notificación en la app y correo vía Resend.
4. Revisa un evento en **`CREANDO`**: verifica fecha, precio y que su `aforo_total` esté dentro del margen del recinto (`<= recinto.aforo_total`), y lo pasa a **`APROBADO`** (o lo rechaza con feedback), notificando al `HOST` por app y correo.
5. En la pestaña de monitoreo revisa en tiempo real la salud de **PostgreSQL + MongoDB Atlas**, alertas de stock crítico ($\le 20\%$), usuarios sin compras (con emails enmascarados) y avisos recibidos ante cualquier **«Evento Cancelado»**.

**Variantes:**
- Si un evento en `CREANDO` supera la capacidad física del recinto (`evento.aforo_total > recinto.aforo_total`): el backend rechaza la aprobación con `HTTP 409 Conflict` explicando el exceso de cupos y exige al `HOST` corregirlo.
- Si intenta rechazar un local o evento sin indicar motivo de observación: el sistema retorna `HTTP 400 Bad Request` solicitando retroalimentación formal.

## Sistemas externos
| Sistema | Mensajes | Comportamiento en producción / demo |
|---------|----------|-------------------------------------|
| Resend API (`IMailProvider`) | Correo de resolución administrativa (`APROBADO`/`RECHAZADO`) al `HOST` y alerta de **"Evento Cancelado"** al `ADMIN` | Dispara el mismo mensaje de la notificación in-app al correo correspondiente; modo simulado si falta `RESEND_API_KEY` |

## Escenarios Gherkin (texto íntegro)
```gherkin
# language: es
Característica: Fiscalización administrativa de recintos, parámetros de eventos y monitoreo híbrido

  Escenario: HU-08-ESC-01 Aprobación de recinto PENDIENTE con notificación dual al Host
    Dado que soy un Administrador Global autenticado (rol "ADMIN" en cookie JWT HttpOnly)
    Y existe un recinto "Terraza Mirador" en estado "PENDIENTE" con su ficha de metadatos y hash SHA-256 completa
    Cuando apruebo el recinto desde el panel de fiscalización
    Entonces PostgreSQL actualiza estado_validacion a "APROBADO" mediante SQL parametrizado
    Y MongoDB Atlas sincroniza el estado haciendo visible inmediatamente su burbuja en el mapa público
    Y el sistema dispara una notificación en la app y un correo vía Resend al HOST informando la aprobación

  Escenario: HU-08-ESC-02 Aprobación de evento CREANDO respetando el margen de aforo del local
    Dado que "Terraza Mirador" está en estado "APROBADO" con un aforo máximo autorizado de 200 personas
    Y existe un evento en estado "CREANDO" configurado con aforo_total de 180 entradas
    Cuando verifico sus parámetros y apruebo el evento
    Entonces el backend valida que 180 <= 200 en PostgreSQL y cambia el estado del evento a "APROBADO"
    Y el evento se publica en MongoDB Atlas y notifica al HOST en la app y por correo

  Escenario: HU-08-ESC-03 Bloqueo automático si el evento supera el aforo autorizado del recinto
    Dado que un recinto aprobado tiene aforo_total de 150 personas
    Y un evento en "CREANDO" solicita publicar 250 entradas
    Cuando el ADMIN intenta aprobar dicho evento
    Entonces el backend bloquea la aprobación con estado HTTP 409 informando que excede la capacidad autorizada del local
    Y el evento no se publica en el mapa ni en MongoDB Atlas

  Escenario: HU-08-ESC-04 Alerta automática al ADMIN cuando un evento pasa a CANCELADO y aislamiento RBAC
    Dado que un evento publicado es cancelado por el HOST del recinto (HU-07)
    Y que un usuario no autorizado intenta acceder a endpoints administrativos
    Cuando se registra la cancelación del evento
    Entonces además de informar a los compradores, el sistema dispara al ADMIN la notificación en app y correo de "Evento Cancelado"
    Y cualquier acceso de roles distintos a "ADMIN" a las rutas de fiscalización es rechazado con HTTP 403 Forbidden

  Escenario: HU-08-ESC-05 Monitoreo híbrido y consulta de analíticas con correos enmascarados
    Dado que tengo sesión activa con rol "ADMIN"
    Cuando abro la vista de analítica global y listados de control
    Entonces visualizo el estado de conectividad simultánea de PostgreSQL y MongoDB Atlas, los eventos con stock <= 20% y los usuarios sin compras
    Y todos los correos mostrados en listados administrativos aparecen enmascarados sin exponer contraseñas ni tokens JWT
```

## Decisiones tomadas en la validación
- **Validación dura de margen de aforo:** Se confirma `evento.aforo_total <= recinto.aforo_total` como regla bloqueante en PostgreSQL/backend.
- **Notificación dual (App + Email Resend):** Toda aprobación o rechazo de local/evento envía la misma alerta dentro de la aplicación y por correo al `HOST`.
- **Alerta de «Evento Cancelado» al `ADMIN`:** Cualquier cancelación ejecutada por un local dispara aviso automático al Administrador Global además de informar a los asistentes.

## Fuera de alcance de esta historia
- Auditoría externa de devoluciones financieras (los reembolsos ante cancelación se gestionan fuera de la app según HU-07).






