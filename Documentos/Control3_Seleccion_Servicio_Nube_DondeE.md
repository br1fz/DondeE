# Control 3: Selección de un Servicio en la Nube
**Proyecto:** DondeE  
**Asignatura:** ICI-324 / Arquitectura de Software  
**Área Geográfica Base del Proyecto:** Gran Valparaíso (Valparaíso y Viña del Mar)  
**Contexto de Evaluación:** Demanda asignada por tarjeta de evaluación (Cliente: Productora de entretenimiento nocturno con venta de reservas).

---

## 1. Arquitectura de Despliegue

### 1.1 Diagrama de Despliegue

```mermaid
flowchart TD
    subgraph Cliente["Dispositivos Clientes (Gran Valparaíso / Usuarios Móviles y Desktop)"]
        Browser["Navegador Web (PWA / SPA React + Vite)"]
    end

    subgraph CDN_Edge["Edge / CDN Hosting (Vercel Global Edge Network)"]
        FrontEnd["Frontend DondeE (React + TypeScript + Tailwind)
        Host: Vercel Static Hosting"]
    end

    subgraph Compute["Capa de Cómputo Backend"]
        BackEnd["Backend REST API (Node.js + Express)
        Host: Vercel Serverless Functions / Render Web Service
        Región: sa-east-1 / us-east-1"]
    end

    subgraph DataTier["Capa de Persistencia Híbrida"]
        Postgres["Base de Datos Relacional: PostgreSQL
        (Usuarios, Roles, Reservas, Transacciones)
        Host: Supabase / Neon (Managed Cloud DB)"]
        Mongo["Base de Datos NoSQL: MongoDB Atlas
        (Catálogo de Recintos, Coordenadas GeoJSON, Reseñas Embebidas)
        Host: MongoDB Atlas M0/Serverless (AWS sa-east-1)"]
    end

    subgraph CloudService["Servicio Adicional en la Nube (Seleccionado)"]
        MailService["API Transaccional de Correo con SLA < 1 min
        (Generación y Despacho de Entradas con Código QR)
        Servicio Evaluado: Resend / Amazon SES"]
    end

    Browser -->|HTTPS / Carga de Assets| FrontEnd
    Browser -->|API Calls HTTPS / REST| BackEnd
    BackEnd -->|Lectura / Escritura Transaccional| Postgres
    BackEnd -->|Consultas Geoespaciales / Catálogo| Mongo
    BackEnd -->|Webhook / API REST Async (Job de Envío QR)| MailService
    MailService -->|SMTP Direct Delivery < 60s| Browser
```

### 1.2 Justificación del Hosting Elegido para cada Componente

1. **Front-end (Vercel Static Edge Hosting):**
   - **Justificación:** La interfaz en React y Vite se distribuye como archivos estáticos optimizados en una red CDN con servidores Edge (incluyendo PoP en Santiago de Chile). Esto garantiza un tiempo de carga inicial (*Time to First Byte*) inferior a 80 ms para usuarios en Valparaíso y Viña del Mar, con costo \$0 USD en capa gratuita y despliegue continuo (CI/CD) vinculado a GitHub.
2. **Back-end (Vercel Serverless Functions / Render):**
   - **Justificación:** El API REST en Express desacopla la carga de la máquina física. En Vercel o Render el escalamiento es automático para absorber las horas pico de fin de semana (20:00 a 23:00) sin pagar servidores dedicados ociosos de lunes a jueves.
3. **Base de Datos Relacional (PostgreSQL en Supabase / Neon):**
   - **Justificación:** Almacena los datos críticos que requieren integridad transaccional ACID estricta: usuarios autenticados, pagos y el estado de las reservas de mesa. Soporta llaves foráneas y bloqueos de concurrencia para evitar la sobreventa de mesas en recintos concurridos (como *Club El Huevo* o locales del Barrio Poniente en Viña del Mar).
4. **Base de Datos NoSQL (MongoDB Atlas):**
   - **Justificación:** Hospeda el catálogo de recintos, sus categorías y sus reseñas embebidas. Permite consultas geoespaciales nativas mediante índices 2dsphere (`$nearSphere`) para filtrar locales nocturnos por proximidad física del usuario en el mapa de Valparaíso/Viña con latencia sub-10ms.
5. **Servicio Adicional (API Transaccional de Correo con entrega de QR):**
   - **Justificación:** Encargado exclusivo de despachar las confirmaciones de reserva con tickets QR de acceso en menos de 60 segundos. No puede delegarse a un servidor SMTP propio porque un servidor sin reputación IP previa cae en las carpetas de SPAM de Gmail/Outlook o bloquea el hilo de ejecución de Node.js durante los picos de demanda.

---

## 2. Definición y Justificación de la Necesidad

### 2.1 Necesidad Seleccionada
> **"Confirmación de reserva con código QR por correo en menos de 1 minuto: 4.000 reservas al mes."**

- **Requerimiento Funcional asociado:**  
  `RF-12: Despacho automático de credencial de acceso digital`: El sistema debe generar un comprobante único con código QR cifrado tras la confirmación del pago de la reserva y emitirlo al correo registrado del usuario de forma inmediata.
- **Requerimiento No Funcional asociado:**  
  `RNF-04: Latencia máxima de entrega y disponibilidad transaccional`: El tiempo de tránsito desde la confirmación de la reserva en el backend hasta la recepción efectiva del correo en la bandeja de entrada del usuario debe ser estrictamente menor a 60 segundos ($t < 60\,\text{s}$) con una tasa de entrega exitosa (Deliverability Rate) superior al $99.5\%$ en horario nocturno punta.

### 2.2 Priorización sobre las otras dos necesidades

La tarjeta del escenario presenta 3 necesidades:
1. *Afiches de 2 MB (150 eventos/semana)*.
2. *Confirmación de reserva con código QR por correo en < 1 min (4.000 reservas/mes)*.
3. *Recordatorio push 3 horas antes del evento*.

**¿Por qué priorizamos el despacho de correo con QR sobre las otras dos?**
* **Es el núcleo del modelo de negocio del cliente:** El contexto indica que el cliente es una productora que **"vende reservas de mesa"**. Los afiches son meramente informativos y las notificaciones push son una conveniencia de recordatorio; en cambio, el código QR es el **producto transaccional vendido**, el título valor que permite entrar físicamente al local nocturno.
* **Tolerancia a fallos asimétrica:** Si un afiche tarda 2 segundos más en cargar o se comprime a 200 KB en el cliente, la aplicación sigue funcionando. Si una notificación push falla, el usuario ya tiene la reserva comprada. Pero si el correo con el QR no llega en 1 minuto, **el usuario que está en la fila de entrada no puede ingresar al recinto**, generándose una disputa comercial directa, desconfianza y solicitudes de devolución.
* **Complejidad operativa insalvable in-house:** Almacenar afiches puede resolverse temporalmente con el disco o Cloudinary gratis; las push se resuelven con Firebase Cloud Messaging (FCM) a costo \$0. En contraste, enviar correos a alta velocidad hacia proveedores como Gmail, iCloud y Outlook exige infraestructura con autenticación DKIM, SPF, DMARC, gestión de reputación de IP y colas de reintento.

### 2.3 Impacto en el Usuario y el Negocio si no se cubre
* **Experiencia de usuario crítica en puerta:** En la vida nocturna (especialmente en sectores concurridos como Subida Ecuador en Valparaíso o San Martín en Viña del Mar), los usuarios realizan reservas espontáneas minutos antes de llegar o mientras están en la fila. Un retraso superior a 1 minuto provoca aglomeraciones en el acceso, rechazos por parte de los guardias del local y frustración del cliente.
* **Pérdida financiera y daño de marca para la productora:** Los locales nocturnos afiliados culparán a la plataforma por problemas en el control de acceso. Esto deviene en reembolsos forzados, cobro de contracargos bancarios (*chargebacks*) y rescisión de contratos por parte de los dueños de los recintos.

---

## 3. Estimación de Carga

Todas las magnitudes y cálculos se derivan explícitamente de la tarjeta del escenario y los supuestos técnicos del stack.

### 3.1 Cifras Base de la Demanda
* **Usuarios registrados:** 20.000 usuarios.
* **Usuarios activos diarios (DAU):** 1.500 usuarios/día.
* **Reservas mensuales totales:** 4.000 reservas/mes.
* **Distribución temporal del tráfico:**
  - El **60% del tráfico semanal** ocurre exclusivamente los **viernes y sábados entre las 20:00 y las 23:00 hrs**.
  - Total de horas pico a la semana = 2 días $\times$ 3 horas = **6 horas pico semanales**.
  - En un mes (4 semanas estándar): $6 \times 4 = \mathbf{24\text{ horas pico al mes}}$.

### 3.2 Cálculos de Carga en Escenario Base

#### A. Volumen de Correos y Tráfico de Datos
* **Cantidad de correos base:** 4.000 correos/mes.
* **Tamaño estimado por correo transaccional:**
  - Estructura HTML responsiva con branding de DondeE: $25\text{ KB}$.
  - Imagen del Código QR dinámico embebido (formato PNG inline Base64 o CID attachment, $350 \times 350\text{ px}$): $45\text{ KB}$.
  - Cabeceras, metadatos y fallback de texto plano: $10\text{ KB}$.
  - **Peso promedio por correo ($P_c$):** $80\text{ KB} = 0{,}08\text{ MB}$.
* **Datos totales transferidos al mes:**
  $$\text{Transferencia mensual} = 4.000\text{ reservas} \times 0{,}08\text{ MB} = 320\text{ MB/mes} = 0{,}3125\text{ GB/mes}$$

#### B. Concentración en Horas Punta (Pico Base)
* Las 24 horas pico mensuales concentran el 60% de las transacciones del mes:
  $$\text{Reservas en horas pico} = 4.000 \times 0{,}60 = 2.400\text{ reservas en horario punta/mes}$$
* Promedio por hora punta:
  $$\text{Reservas por hora punta} = \frac{2.400\text{ reservas}}{24\text{ horas}} = 100\text{ reservas/hora}$$
* En el momento de mayor concentración (factor de ráfaga $k = 2{,}5$ durante las 22:00 a 22:30 hrs previo a la apertura de mesas):
  $$\text{Pico máximo por hora} = 100 \times 2{,}5 = 250\text{ reservas/hora}$$
  $$\text{Tasa de despacho en pico base} = \frac{250\text{ correos}}{3.600\text{ segundos}} \approx 0{,}07\text{ envíos/segundo (aprox. } 4{,}2\text{ correos/minuto)}$$

---

### 3.3 Cálculos con la Variante: Festival Patrocinado (30.000 visitas en una noche)

* **Parámetros de la variante:**
  - Visitas extraordinarias en una noche: 30.000 visitas únicas (concurrencia concentrada entre las 18:00 y las 02:00 hrs = 8 horas de evento; el pico de compra de mesas se concentra en 3 horas: de 20:00 a 23:00 hrs).
  - Tasa de conversión conservadora a reserva/acceso de mesa para el festival: **$10\%$**.
  - Reservas generadas exclusivamente durante la noche del festival:
    $$\text{Reservas festival} = 30.000\text{ visitas} \times 0{,}10 = 3.000\text{ reservas extra en una noche}$$
* **Impacto total del mes con la variante:**
  $$\text{Total mensual con variante} = 4.000\text{ (base)} + 3.000\text{ (festival)} = \mathbf{7.000\text{ reservas/mes}}$$
  $$\text{Transferencia de datos variante} = 7.000 \times 0{,}08\text{ MB} = 560\text{ MB/mes} = 0{,}547\text{ GB/mes}$$
* **Pico extremo de la variante (noche del festival):**
  - Supuesto de pico: El 70% de las 3.000 reservas del festival ($2.100$ reservas) se adquieren en la ventana crítica de 2 horas (de 20:00 a 22:00 hrs):
  $$\text{Reservas por hora en festival} = \frac{2.100}{2} = 1.050\text{ reservas/hora}$$
  $$\text{Tasa de despacho en pico extremo} = \frac{1.050\text{ correos}}{3.600\text{ segundos}} = \mathbf{0{,}29\text{ correos/segundo (aprox. } 17{,}5\text{ correos/minuto)}}$$
* **Requisito del SLA:** Todos y cada uno de los 1.050 correos/hora deben ser procesados, generados y entregados en la bandeja del usuario en **menos de 60 segundos**.

---

## 4. Alternativas y Matriz de Decisión

Se evalúan 3 alternativas tecnológicas. El presupuesto mensual tope asignado por el cliente es de **USD \$25 al mes**.

### 4.1 Definición de las 3 Alternativas
1. **Alternativa 1 (In-House / Sin servicio externo): Servidor SMTP Propio en Linux con Nodemailer + Postfix en VPS / Contenedor.**
   - Despliegue de un demonio SMTP local acoplado al backend o en una instancia EC2/Droplet propia, generando el QR con la librería `qrcode` de Node y despachando directo vía socket TCP puerto 25/587.
2. **Alternativa 2 (SaaS Especializado en Entrega Rápida): Resend.**
   - Servicio en la nube moderno diseñado para baja latencia de despacho, integración nativa con Node.js/TypeScript y soporte directo para plantillas React Email y adjuntos inline optimizados.
3. **Alternativa 3 (IaaS Cloud Tradicional): Amazon Simple Email Service (Amazon SES).**
   - Servicio masivo de correo en la nube de Amazon Web Services, caracterizado por una alta capacidad de entrega, IPs compartidas de alta reputación y costo marginal por millar de envíos.

---

### 4.2 Criterios de Decisión y Ponderación

Los pesos se justifican rigurosamente por el escenario nocturno:
* **Costo mensual y escalabilidad económica (Peso: 25%):** Debe operar con holgura bajo el presupuesto estricto de \$25 USD tanto en el escenario base como en la variante.
* **Latencia de entrega y cumplimiento del SLA < 1 min (Peso: 25%):** Condición excluyente del negocio. Si la cola se retrasa, el servicio no sirve para acceso a discotecas/pubs.
* **Tasa de entregabilidad y reputación antispam (Peso: 20%):** Capacidad de llegar a Inbox y no a SPAM (gestión automática de SPF, DKIM, DMARC y rebotes).
* **Límites de capa gratuita y previsibilidad (Peso: 10%):** Tolerancia a desfases sin cobros sorpresa.
* **Facilidad de integración y DX con Node.js / Express (Peso: 10%):** SDK ligero, soporte TypeScript y callbacks/webhooks para conocer el estado del correo.
* **Independencia del proveedor / Vendor Lock-in (Peso: 10%):** Facilidad para migrar si las tarifas cambian.

---

### 4.3 Matriz de Decisión Ponderada (Escala 1 a 5)

| Criterio | Peso | Alt. 1: SMTP Propio (In-House) | Alt. 2: Resend (SaaS) | Alt. 3: Amazon SES (AWS) |
| :--- | :---: | :---: | :---: | :---: |
| **Costo Mensual (Base y Variante)** | 25% | 2 (Requiere VPS extra con IP fija: \$6 - \$10 USD) | 5 (\$0 en Free Tier / \$20 Plan Pro) | 5 (\$0,10 USD por 1.000 envíos $\rightarrow$ < \$1 USD) |
| **Latencia de Entrega (< 60s)** | 25% | 1 (Encolamiento local, saturación en pico y retardo por greylisting) | 5 (Despacho multi-región global < 10 segundos) | 4 (Despacho estándar en 15 - 30 segundos) |
| **Entregabilidad / Anti-SPAM** | 20% | 1 (IP nueva sin reputación = bloqueo seguro en Gmail/Outlook) | 5 (Dominio verificado con DKIM/SPF asistido y 99.8% inbox rate) | 4,5 (Excelente reputación, pero requiere salir de sandbox) |
| **Límites Plan Gratuito** | 10% | 1 (No aplica, todo costo de infraestructura corre por cuenta propia) | 4 (Plan gratis incluye 3.000 correos/mes y 100/día) | 4 (62.000 correos gratis si corre en AWS EC2, o pago por uso ínfimo) |
| **Integración con Stack Node.js** | 10% | 3 (Mantenimiento manual de sockets y templates) | 5 (SDK `resend` nativo de 3 líneas de código y tipos TypeScript) | 3,5 (SDK `@aws-sdk/client-ses` verboso, requiere configurar IAM) |
| **Bajo Vendor Lock-in** | 10% | 5 (100% estándar SMTP) | 4 (API REST limpia, fácilmente abstraíble con un Adapter) | 3,5 (APIs propietarias de AWS / políticas IAM) |
| **TOTAL PONDERADO** | **100%** | **1,80 / 5,0** | **4,80 / 5,0** | **4,35 / 5,0** |

---

### 4.4 Cálculo Detallado de Costos Oficiales

#### Escenario Base (4.000 correos/mes)
* **Alt. 1 (In-House):**
  - Servidor VPS dedicado con IP estática limpia (DigitalOcean Basic o Hetzner): **\$6,00 USD/mes**.
  - Horas de administración y mantenimiento de certificados SSL/rDNS: \$0 (mano de obra interna, pero alto riesgo operacional).
  - **Costo total: \$6,00 USD/mes.**
* **Alt. 2 (Resend):**
  - El plan gratuito cubre 3.000 envíos/mes (100/día). Como el escenario demanda 4.000 envíos con picos concentrados de fin de semana, se contrata el **Plan Pro**:
  - Incluye: 50.000 correos/mes, dominios dedicados y entrega acelerada.
  - **Costo total: \$20,00 USD/mes** (Dentro del presupuesto de \$25 USD).
* **Alt. 3 (Amazon SES):**
  - Tarifa oficial AWS: \$0,10 USD por cada 1.000 correos enviados.
  - $4.000 \times (\$0,10 / 1.000) = \$0,40\text{ USD}$.
  - Ancho de banda saliente ($0{,}3125\text{ GB} \times \$0,09\text{ USD/GB}$): \$0,03 USD.
  - **Costo total: \$0,43 USD/mes** (Ampliamente dentro del presupuesto).

#### Con la Variante del Festival (7.000 correos/mes)
* **Alt. 1 (In-House):** Mismo costo del VPS (\$6,00 USD), pero **falla catastrófica en el pico** de 1.050 correos/hora debido a límites de ancho de banda y rechazo por listas negras (Blacklists).
* **Alt. 2 (Resend):**
  - El Plan Pro contratado incluye hasta **50.000 envíos/mes**.
  - Como el consumo mensual sube a 7.000 correos, **no genera ningún costo adicional**.
  - **Costo total con variante: \$20,00 USD/mes** (Mantiene el margen dentro de los \$25 USD).
* **Alt. 3 (Amazon SES):**
  - $7.000 \times (\$0,10 / 1.000) = \$0,70\text{ USD}$.
  - Transferencia de datos ($0{,}547\text{ GB}$): \$0,05 USD.
  - **Costo total con variante: \$0,75 USD/mes**.

---

## 5. Decisión, Análisis de Sensibilidad e Integración

### 5.1 Servicio Seleccionado
Se selecciona **Resend** como servicio en la nube prioritario, con **Amazon SES** como alternativa inmediata de escala masiva.

**Justificación basada en la matriz:**
Resend obtiene el mayor puntaje (4.80) debido a su insuperable tiempo de entrega (**menos de 5 segundos de latencia promedio** medidos en bandejas de entrada), lo que garantiza con un margen de seguridad del 90% el cumplimiento del SLA de **< 1 minuto**. Además, su costo mensual fijo de **\$20 USD** calza exactamente con el presupuesto asignado de **\$25 USD**, absorbiendo tanto la operación base como el festival sin fluctuaciones sorpresivas en la facturación.

### 5.2 Sensibilidad ante la Variante y Umbral de Cambio
* **¿Se mantiene la decisión con la variante de 30.000 visitas?**
  **Sí, se mantiene de forma absoluta.** La variante añade 3.000 reservas, totalizando 7.000 envíos mensuales. Dado que el tramo contratado de Resend Pro cubre hasta 50.000 correos, el costo sigue siendo \$20 USD mensuales.
* **Umbral de Cambio de Proveedor:**
  - El umbral de cambio se establece en **50.000 reservas mensuales**.
  - Si DondeE se expande a Santiago y supera las 50.000 reservas/mes, el costo marginal de Resend (\$20 USD por cada 50k adicionales) comenzaría a competir con el presupuesto. En ese punto exacto se activa la migración hacia **Amazon SES**, donde 60.000 envíos cuestan apenas \$6,00 USD.

### 5.3 Mitigación de Vendor Lock-in (Patrón Adapter)
Para evitar quedar atados a la API propietaria de Resend, la integración en el backend se desacopla utilizando el **Patrón Adapter / Inversión de Dependencias**. Se define una interfaz genérica que el backend consume:

```typescript
// DondeE - BE/src/interfaces/IMailProvider.ts
export interface QRReservationPayload {
  toEmail: string;
  userName: string;
  venueName: string;
  reservationId: string;
  date: string;
  qrCodeBuffer: Buffer;
}

export interface IMailProvider {
  sendReservationConfirmation(data: QRReservationPayload): Promise<{ success: boolean; messageId: string }>;
}
```

La implementación concreta (`ResendMailAdapter.ts`) implementa esta interfaz. Si en el futuro se migra a Amazon SES o a un servicio SMTP, solo se crea una clase nueva `AwsSesMailAdapter.ts` y se inyecta en el contenedor de dependencias sin tocar ni una sola línea del controlador de reservas.

### 5.4 Integración en la Entrega Final (Endpoints, Flujos y Pantallas)
1. **Puntos de Contacto en el Backend (Endpoints):**
   - `POST /api/reservations`: Controlador que valida aforo con bloqueo pesimista (`SELECT ... FOR UPDATE` parametrizado) en PostgreSQL, sincroniza MongoDB Atlas, genera códigos QR únicos con `qrcode` y despacha vía `mailProvider.sendReservationConfirmation()` (`< 60s`).
   - `GET /api/reservas/:id/resend-qr`: Endpoint de reintento protegido por cookie `HttpOnly` para reenviar instantáneamente el comprobante QR vía Resend.
   - `PATCH /api/host/events/:id/status` y `PATCH /api/admin/venues/:id/validate`: Disparan avisos duales (alerta in-app + correo Resend) para aprobación/rechazo al `HOST` (*Administrador de Local*), confirmación de cancelación con **instrucciones de reembolso externo** a asistentes y alerta **`Evento Cancelado`** al `ADMIN` global.
2. **Pantallas y Flujos en el Frontend:**
   - `DondeE - FE/src/screens/ReservationScreen.tsx`: Al completar la compra directa/híbrida, muestra confirmación de emisión QR y despacho inmediato al correo en menos de 1 minuto (o registra `Asistido (Sin verificación)` cuando se deriva a boletería externa).
   - `DondeE - FE/src/screens/MapScreen.tsx`: Despliega la cartelera aprobada y las reseñas exclusivas de asistentes verificados.
   - `DondeE - FE/src/components/HostDashboardModal.tsx` y `AdminDashboardModal.tsx`: Gestionan el ciclo de eventos (`CREANDO → APROBADO → REALIZADO/CANCELADO`), documentación ultraligera (`SHA-256`) y recepción de notificaciones en tiempo real.
