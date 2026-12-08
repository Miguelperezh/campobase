# Manual de Agente — CampoBase (`agente.md`)

Este documento reúne toda la información técnica, arquitectónica y operativa sobre CampoBase: qué se ha hecho, dónde está cada archivo en el proyecto y cómo debe funcionar la aplicación para mantenerla rápida, estable y alineada con las necesidades de los entrenadores.

---

## 1. Resumen de Mejoras Recientes

### 1.0.0 Sincronización de Convocatorias, Desplegables Limpios, Selector de WhatsApp y Caché (v82 - SDD 038)
- **Causas anteriores:**
  1. *Desplegables de partidos en convocatorias:* Al crear una convocatoria (`callupBuilder`), el desplegable `<select name="matchId">` no filtraba partidos con fecha pasada anterior a hoy ni partidos que ya tenían convocatoria asociada cuando estaban emparejados por rival y fecha en lugar de por ID directo. Además, en el desplegable de WhatsApp (`#wa-event-select`) se mezclaban partidos pasados ya jugados y no se vinculaba la convocatoria si no compartían ID idéntico.
  2. *Convocatoria creada en móvil no visible o perdida:* Al guardar una convocatoria en móvil, `callup` no inicializaba `completed: false` explícitamente, lo que podía provocar que se clasificara como jugada si existía coincidencia de nombre con un partido anterior. Además, durante `syncFromCloud` en `js/db.js` y `reconcileCloudSnapshot` en `js/sync-core.js`, cualquier registro local ausente en el snapshot descargado de Supabase era eliminado de IndexedDB por no estar en la nube, destruyendo convocatorias creadas localmente en el móvil.
  3. *Error de campo "Mundial 82" y lista de convocados vacía en WhatsApp:* En `populateWhatsAppEvents`, la creación de elementos `<option>` para partidos omitía la asignación de `opt.value = match:${m.id}`. Como consecuencia, el DOM devolvía como valor del select el texto completo de la opción, fallando la búsqueda en `state.matches` y recurriendo a un fallback indebido a `state.matches[0]`, el cual correspondía a un partido histórico en "Mundial 82" y sin la convocatoria del partido seleccionado.
  4. *Textos de WhatsApp no actualizados en ordenador:* El import de `whatsapp-suite.js` en `js/app.js` no disponía de parámetro de versión (`?v=...`), provocando que la caché en memoria del navegador y la caché del Service Worker sirvieran la versión previa sin las directrices obligatorias de vestimenta y la sección `Descansan`.
- **Solución implementada y validada (100% en verde):**
  - **Selector y resolución fiel de eventos en WhatsApp (`js/app.js`):**
    - Asignación estricta de `opt.value = match:${m.id}` en `populateWhatsAppEvents`.
    - Búsqueda y emparejamiento de convocatorias bidireccional por ID directo (`m.callupId`, `c.matchId`) y por coincidencia de rival normalizado y fecha (`normalizeOpponentName`).
    - Sincronización de campo (`fieldName`), enlace de Google Maps y hora de citación (45 min antes de la hora del partido) respetando estrictamente los datos del partido seleccionado por el usuario, sin sobreescrituras ni fallbacks espurios.
  - **Filtrado estricto en selector de convocatorias (`js/app.js`):**
    - `callupBuilder` filtra partidos jugados (`isMatchPlayed` o `match.completed === true`).
    - Excluye partidos con fecha anterior a hoy (`matchDay < todayKey`).
    - Excluye partidos con convocatoria existente (`matchHasCallup`), comparando IDs directos, `callupId` y la combinación de rival normalizado y fecha.
  - **Preservación Local-First de convocatorias y subida automática (`js/sync-core.js` y `js/db.js`):**
    - En `reconcileCloudSnapshot`, los registros locales ausentes en el snapshot remoto se conservan en IndexedDB salvo que exista una mutación `delete` pendiente.
    - En `syncFromCloud`, los registros locales no presentes en Supabase se detectan y encolan automáticamente (`queueInitialRecords`) para subirse con `flushSyncQueue()`, asegurando sincronización bidireccional inmediata.
    - En `saveCallup`, se inicializa explícitamente `completed: existing?.completed ?? false` y `closedAt: existing?.closedAt ?? null` para garantizar que toda convocatoria nueva se mantenga en la vista activa de pendientes.
  - **Textos obligatorios y formato de WhatsApp (`js/whatsapp-suite.js`):**
    - Sección de convocados enumerada con dorsal y nombre.
    - Sección obligatoria `*Descansan:*` en negrita con viñetas `- Dorsal X, Nombre y Apellidos` sin indicar motivos en el mensaje grupal.
    - Instrucciones de ropa completa: dos equipaciones oficiales completas en mochila, pantalón de paseo de este año y polo, camiseta roja de calentamiento (la de entrenamiento), espinilleras y agua individual.
  - **Actualización inmediata de WhatsApp en ordenador y móvil (`js/app.js`, `sw.js`, `index.html`):**
    - Import versionado: `from './whatsapp-suite.js?v=20261008-fix-convocatorias-whatsapp-sync-v6'`.
    - Renovación de `CACHE` y `ASSETS` en `sw.js` y `window.__CAMPOBASE_BUILD` a `20261008-fix-convocatorias-whatsapp-sync-v6`.

### 1.0 Personalización Cromática Total e Independiente por Pantalla y Archivo de Entrenamientos Realizados (v81 - SDD 015)
- **Causa anterior:**
  1. Los ajustes cromáticos alteraban de forma global todas las pantallas de la aplicación.
  2. En varias pantallas persistían textos negros o contrastes deficientes sobre fondos oscuros o banners rojos (por ejemplo, en el marcador de *Tu Día*, cabeceras de *Convocatorias*, tarjetas de *Preparación* y *Partido en Vivo*).
  3. Los títulos de entrenamientos y enlaces de ejercicios heredaban fondos y bordes de botones globales (`button:not(...)`), desvirtuando su aspecto textual.
  4. En *Sesiones*, faltaba un flujo para marcar entrenamientos completados («✓ Realizado») y archivarlos limpiamente sin borrarlos.
  5. En *Tácticas*, la caja informativa verde y los banners no disponían de personalización cromática independiente.
  6. El acceso al diálogo de colores requería un icono discreto y sin fondo para no sobrecargar la barra superior.
- **Solución implementada:**
  - **Tuerca de configuración discreta y minimalista:** Botón de cabecera `#topbar-quick-color-btn` con clase `.topbar-gear-btn`, color gris neutro `#94a3b8`, fondo 100% transparente y sin sombras ni bordes invasivos.
  - **Aislamiento cromático absoluto (`views` en tema):** Cada pantalla (`plantilla`, `cuerpo-tecnico`, `convocatorias`, `partido`, `tacticas`, `preparacion`, `calendario`, `asistencia`, `ejercicios`, `sesiones`, `hoy`, `ajustes`) y sus subpestañas operativas (`general`, `specialists`, `live`, `tactic-board`) disponen de su propia configuración independiente en `state.settings.theme.views[viewId]`. Modificar una pantalla no afecta en absoluto a las demás («sin que afecten al resto»).
  - **Contraste y elementos aislados por pantalla:**
    - **Tu Día (`#hoy`):** Tarjeta de marcador de partido `.cbx-today-match-score` con variables dedicadas `--today-match-bg` (fondo) y `--today-match-ink` (texto, nombres de equipos, resultado, metadata y asistencia).
    - **Convocatorias (`#convocatorias`):** Cabecera de partido con `--callup-header-bg` y `--callup-header-ink`; píldora de convocados ("14 convocados") con `--callup-badge-bg` y `--callup-badge-ink`; píldora de no convocados contigua ("0 fuera") con `--callup-out-bg` y `--callup-out-ink`.
    - **Preparación (`#preparacion`):** Cabeceras de tarjetas de partido ("UD. Jinámar", etc.) con `--prep-header-bg` y `--prep-header-ink`; botones de acción ("Preparar partido", "Convocar y preparar", "Imprimir plan") con estilos desacoplados.
    - **Partido en Vivo (`#partido`):** Cabecera con `.cbx-banner` unificada; botones «+ Gol Nuestro» (`gfBg`, `gfInk`) y «+ Gol Rival» (`gaBg`, `gaInk`); pizarra táctica en vivo independiente.
    - **Tácticas (`#tacticas`):** Hero banner, eyebrow, título y caja informativa ("la pestaña verde") `.cbx-tactics-callout` vinculada a `--callout-bg` y `--callout-ink`.
  - **Sesiones de entrenamiento — 5 Botones y Archivo de Realizados:**
    - **Limpieza visual:** Títulos `.view-session.link-button` y enlaces de ejercicios `.session-exercise-link` libres de fondos o bordes de botones.
    - **5 botones de acción por sesión:**
      1. ⏱️ Silbato (`.cbx-btn-whistle`, variables `--whistle-bg` y `--whistle-ink`).
      2. 📱 WhatsApp (`.cbx-btn-wa`, variables `--waBg` y `--waInk`).
      3. 🖨️ Imprimir (`.print-session.cbx-btn-sub`, variables `--print-bg` y `--print-ink`).
      4. ✏️ Editar (`.edit-session.cbx-btn-sub`, variables `--edit-bg` y `--edit-ink`).
      5. ✓ Realizado / Pendiente (`.cbx-btn-completed`, variables `--completed-bg` y `--completed-ink`).
    - **Acordeón colapsable inferior:** Las sesiones marcadas como realizadas se archivan automáticamente en `<details class="cbx-completed-sessions-accordion">` al final del listado, permitiendo desplegarlas o plegarlas cómodamente y desmarcar su estado cuando sea necesario.
    - **Persistencia en modelo:** `js/exercise-planning.js` (`buildFlexibleTrainingSession`) conserva la bandera `completed: Boolean(values.completed)`.
  - **Modal unificado con previsualización en vivo (`openQuickColorDialog`):**
    - Selector horizontal de las 12 pantallas y subpestañas.
    - Previsualizaciones interactivas fieles en tiempo real para todas las vistas.
    - Controles de color especializados según la pantalla activa.
    - Botón «↺ Restablecer esta pestaña» y botón «🌐 Copiar a todas».
  - **Blindaje de impresión de plan:** El motor de impresión en PDF (`js/print-match-plan.js`, `#cb-print-root`, `.cb-print-sheet`) permanece 100% aislado y blindado.

### 1.0.1 Estabilidad de Acceso tras PIN, Blindaje de Tema en Sincronización Cloud y Tuercas por Pestaña
- **Causas resueltas:**
  1. *Bloqueo / expulsión tras introducir PIN:* En entornos donde conviven sesión SaaS y acceso local por PIN, el polling de verificación de sesión remota volvía a abrir el diálogo o forzar el bloqueo tras 2–3 segundos al no detectar inmediatamente el rol autenticado.
  2. *Pérdida de colores validados tras sincronización:* Durante la sincronización periódica con Supabase (`sync-core.js`), si el registro remoto de `settings` no contenía la estructura de `theme` (o sus `views` por pestaña), el `mergeCloudRecord` sobreescribía la configuración local borrando los colores configurados por el usuario.
  3. *Tuercas contextuales por pestaña:* Se habían retirado u ocultado las tuercas discretas en las cabeceras individuales de cada pestaña y subpestaña.
- **Solución implementada:**
  - **Detección robusta de autenticación en `js/saas-auth-ui-v2.js`:** Se implementó `isUserAlreadyAuthenticated()` evaluando `window.__campobaseRole`, `window.__campobaseState?.role`, `document.body.dataset.userRole`, `sessionStorage` y `localStorage`. Dentro del bucle de sondeo de `handlePersistentSession`, si el usuario ya está autenticado o tiene rol activo, el bucle finaliza inmediatamente, cierra `#auth-dialog`, retira `auth-locked` y nunca vuelve a solicitar credenciales.
  - **Blindaje y reconciliación de tema en `js/sync-core.js`:** En `mergeCloudRecord`, se protegen y fusionan explícitamente `localRecord.theme` (con deep-merge de `views` por pestaña), `localRecord.presets`, `localRecord.matchPreset` y `localRecord.sem`, garantizando que ninguna sincronización con la nube destruya los colores personalizados.
  - **Restauración de botones de tuerca discretos (`.cbx-context-gear-btn`):**
    - Se mantuvieron visibles y estilizados como un icono de tuerca gris minimalista (`#94a3b8`), 26px, fondo 100% transparente y sin bordes en todas las cabeceras de vistas (`data-gear-target`): `#hoy`, `#plantilla`, `#cuerpo-tecnico`, `#convocatorias`, `#partido`, `#preparacion`, `#calendario`, `#asistencia`, `#ejercicios`, `#sesiones`, `#tacticas` (cabecera y barra de acciones de pizarra). Al pulsarlos abren directamente el configurador enfocado en esa sección.

### 1.1 Rendimiento Inmediato y Eliminación de Lentitud al Entrar y Poner PIN (v20)
- **Causa anterior:** Al arrancar o introducir el PIN se encadenaban múltiples llamadas bloqueantes a la nube (Supabase), recargas forzadas (`location.reload()`) y sincronizaciones redundantes que congelaban el hilo de JavaScript y la respuesta de la pantalla táctil.
- **Solución implementada:**
  - **Local-First estricto:** La aplicación carga inmediatamente desde IndexedDB (`js/db.js`). La pantalla se renderiza en milisegundos sin esperar a la red.
  - La sincronización con Supabase se despacha en segundo plano (*non-blocking*) sin bloquear la interfaz ni los botones.
  - Se eliminaron recargas innecesarias de página y bucles en la validación del PIN (`js/saas-auth-ui-v2.js` y `js/supabase-client.js`).
  - Los clics en pestañas, píldoras y botones reaccionan de inmediato (< 50ms).

### 1.2 Goles en Propia Puerta («Gol P.P.») (v21)
- **Causa anterior:** Al registrar o editar incidencias de partido (en vivo o desde el Calendario), el sistema obligaba siempre a seleccionar un jugador de la plantilla. Si el gol era en propia puerta del rival o autogol fortuito, obligaba a asignar a un jugador indebido.
- **Solución implementada:**
  - Se introdujo la opción canónica **«Gol P.P.»** (identificador `__pp__`).
  - Permite sumar el gol al marcador del partido sin obligar a seleccionar un jugador de la plantilla y sin alterar las estadísticas individuales de ningún jugador.
  - En la lista de incidencias y tarjetas se visualiza claramente como **«Gol P.P.»**.

### 1.3 Marcador Actualizado en Tiempo Real en Calendario (v21)
- **Causa anterior:** Al añadir o corregir goles desde el editor de incidencias del partido en el Calendario, el marcador de la tarjeta del partido no se actualizaba en pantalla hasta que se recargaba toda la web.
- **Solución implementada:**
  - El recuento de `goalsFor` y `goalsAgainst` se actualiza de forma atómica en IndexedDB y se propaga inmediatamente al DOM de la tarjeta en `js/match-calendar-sync.js` y `js/completed-events-ui.js`.

### 1.4 Guardado y Sincronización de Minutos y Puntuaciones con la Ficha de Jugador (v21)
- **Causa anterior:** El botón «Guardar y sincronizar» en la pantalla de minutos y puntuaciones sufría retrasos o bloqueos, y las puntuaciones no se reflejaban de inmediato en la ficha del jugador dentro de la pestaña Plantilla.
- **Solución implementada:**
  - Delegación de eventos directa y segura para el botón de guardado en `js/app.js`.
  - Los minutos y valoraciones se guardan inmediatamente en el partido (`matches`) y se recalculan las estadísticas individuales en `players` a través de `js/plantilla-stats-sync.js`.
  - Se muestra notificación toast inmediata: *«Minutos y puntuaciones guardados y sincronizados con la ficha del jugador»*.
  - Las medias y estadísticas de la ficha de Plantilla se actualizan en el acto sin necesidad de recargar la aplicación.

### 1.5 Orden de Partidos Jugados en Calendario: Último Jugado Arriba (v22)
- **Causa anterior:** Al desplegar el acordeón de «Partidos jugados» en Calendario, los partidos se mostraban en orden ascendente (el más antiguo arriba), obligando al entrenador a desplazarse hasta el final para consultar el resultado más reciente.
- **Solución implementada:**
  - En `js/match-calendar-sync.js` (`partitionAndSortMatches`) los partidos jugados se ordenan en orden **descendente por fecha** (`b.date` antes que `a.date`). El último partido jugado aparece en la parte superior del acordeón.
  - En `js/completed-events-ui.js` (`groupPlayedMatchesFallback`) se aplica idéntica ordenación descendente.
  - Los partidos próximos (*upcoming*) se mantienen ordenados cronológicamente de más cercano a más lejano (el siguiente partido a jugar queda siempre arriba).

### 1.6 Guardado de Sesiones de Entrenamiento y Planificación Flexible (v23)
- **Causa anterior:**
  - No permitía guardar sesiones sin ejercicios (el botón aparecía deshabilitado y el dominio arrojaba una excepción), impidiendo guardar con antelación la fecha, hora y campo para enviar las convocatorias a los padres por WhatsApp.
  - Si se excedía el tiempo objetivo o se editaban tiempos, ciertas condiciones de validación o excepciones en listeners bloqueaban el guardado.
  - En `js/session-reorder-ui.js`, al añadir 2 o más ejercicios, un fallo en `insertBefore` provocaba un bucle de excepciones continuas en el MutationObserver.
- **Solución implementada:**
  - **Guardado sin ejercicios permitido:** Se puede guardar una sesión solo con fecha, hora, campo y observaciones. Se muestra el estado de tiempo restante y la sesión queda lista para añadirle ejercicios más tarde o enviar el mensaje a las familias.
  - **Avisos sin bloqueo:** Se conservan todos los avisos de minutos faltantes o sobrantes («Sobran X min» o «Quedan X min») sin impedir que el entrenador guarde la sesión.
  - **Edición libre de duraciones:** Permite ajustar tanto el tiempo total de la sesión como la duración individual de cada ejercicio (de 1 a 240 minutos).
  - Se corrigió `js/session-reorder-ui.js` para insertar las ayudas en el contenedor correcto sin provocar errores de DOM.
  - El formulario cuenta con `novalidate` y respaldo de envío en las acciones superiores para garantizar que el botón «Guardar» responda siempre al instante.

### 1.7 Actualización Automática Sin Botón «Actualizar» y Planificación Semanal WhatsApp para la Próxima Semana (v24)
- **Actualización reactiva automática sin botón «Actualizar»:**
  - Se eliminó `document.querySelector('details[open]')` de `isUserInteracting()` en `js/app.js`: las etiquetas `<details open>` estáticas en plantillas (diagramas, bitácora de partido, guías tácticas) provocaban que `isUserInteracting()` devolviera siempre `true`, impidiendo que `refresh()` ejecutara `renderAll()`.
  - `refresh()` admite ahora parámetro de fuerza (`arguments[0] === true`) para repintar garantizado tras operaciones de guardado y eliminación, despachando el evento `campobase:data-updated`.
  - Todas las operaciones de guardado y borrado (jugadores, estadísticas, convocatorias, partidos, entrenamientos, sesiones, ejercicios y tácticas) ejecutan `await refresh(true)` y repintan sus vistas de forma instantánea y automática sin requerir pulsar «Actualizar».
  - Se preserva el estado desplegado (`open`) de las fichas de rendimiento y estadísticas de jugadores en Plantilla para evitar colapsos visuales molestos.
- **Planificación semanal por WhatsApp orientada a la próxima semana y múltiples partidos:**
  - Cuando el entrenador abre el diálogo de WhatsApp en fin de semana (sábado o domingo), el sistema detecta mediante `isWeekend()` que se va a enviar la planificación de la siguiente semana y selecciona automáticamente el rango de lunes a domingo siguiente (ej. del 21 al 27 de septiembre).
  - Se omiten los entrenamientos de días pasados de la semana que termina (ej. 14 y 17 de septiembre).
  - Se añade un selector de semana (`#wa-week-select`) dentro de la interfaz de WhatsApp para permitir al entrenador conmutar libremente entre la «Próxima semana» y «Esta semana».
  - **Soporte para múltiples partidos en la misma semana:** Si en la misma semana hay dos o más partidos programados (ej. sábado y domingo, o dos partidos el sábado), el sistema los incluye todos automáticamente por orden cronológico con sus horarios, rivales y campos correspondientes (ej. `⚡ Automático: Incluir los 2 partidos`), y permite al entrenador conmutar en el selector para incluir todos o elegir solo uno si así lo prefiere.

### 1.8 Desbloqueo del Visor de Ejercicios y Regla Oficial de Roles y Colores (v25)
- **Eliminación del bloqueo al entrar en un ejercicio:**
  - **Causa anterior:**
    - En `styles-redesign.css` (antigua línea 5683), una regla `display: none !important` sobre `.sheet-top-close-btn` y `.dialog-head button[data-close]` eliminaba por completo el botón superior de cierre ('✕').
    - El modal nativo `<dialog id="exercise-detail-dialog">` no disponía de escucha de eventos para cerrar al hacer clic en el fondo oscurecido exterior (backdrop).
    - En `js/redesign-nav.js`, la inyección del pie sticky global `.cb-global-close-footer` insertaba un segundo botón inferior duplicado que colisionaba con la barra de acciones propia de la ficha (`.sheet-bottom-bar`), ocultando los botones de «+ Añadir a sesión» y «✕ Cerrar Ejercicio».
    - En consecuencia, al abrir cualquier ejercicio, el usuario quedaba atrapado dentro del modal sin forma accesible de salir, reportándolo como un bloqueo completo de la app.
  - **Solución implementada:**
    - Se restauró el botón de cierre superior (`.sheet-top-close-btn`) con `display: flex !important; visibility: visible !important; pointer-events: auto !important; z-index: 50;` garantizando un botón circular de 44×44px siempre visible arriba a la derecha.
    - Se excluyó `'exercise-detail-dialog'` de `BOTTOM_CLOSE_EXCLUDED_DIALOGS` en `js/redesign-nav.js` para erradicar el footer secundario duplicado que tapaba la barra de acciones.
    - Se añadió `ensureExerciseDialogBackdropClose()` en `js/app.js` para cerrar el diálogo al hacer clic en cualquier área del fondo exterior (backdrop).
    - Se protegió `dialog.showModal()` con comprobación `!dialog.open` para prevenir excepciones `InvalidStateError`.

- **Regla Oficial de Roles y Códigos de Color en Ejercicios:**
  - **Convención canónica dictada por el usuario:**
    - **Portero:** `P` — **NEGRO** (`#111827`, texto `#FFFFFF`)
    - **Defensa:** `D1`, `D2`, `D3`… — **ROJO** (`#DC2626`, texto `#FFFFFF`)
    - **Atacante:** `A1`, `A2`, `A3`… — **AZUL** (`#2563EB`, texto `#FFFFFF`)
    - **Neutro / Apoyo:** `N` (o `N1`, `N2`…) — **AMARILLO** (`#FACC15`, texto `#000000`)
    - **Entrenador:** `E` (o `E1`, `E2`…) — **GRIS CLARO** (`#CBD5E1`, texto `#0F172A`)
  - **Integración en la interfaz (`js/ejercicio-viewer.js` y `styles-redesign.css`):**
    - Se implementó la función exportada `roleVisualMeta(roleItemOrId)` que normaliza y colorea cada rol según la regla oficial.
    - Se incorporó la sección `👥 Organización y roles` (`#section-organizacion`) en el cuerpo de la ficha (visible en vista rápida y vista completa), con tarjetas individuales que muestran la ficha circular con el color oficial, la abreviatura, el nombre del rol y la función táctica.
    - Para los ejercicios que no disponían del bloque `organizacion` explícito, el visor deriva inteligentemente los roles tácticos a partir de la categoría y contenidos.
    - La sección de `Leyenda visual` renderiza los tokens de jugadores usando exactamente esta misma paleta y códigos.

- **Aclaración sobre Vídeos de Muestra con Humanos:**
  - No todos los ejercicios disponen de vídeo grabado con personas reales.
  - El encabezado de la sección multimedia se titula explícitamente:
    `🎥 Vídeo de muestra con humanos (en caso de disponer de él)`
  - Si un ejercicio no cuenta con `realVideo`, la sección de vídeo humano se omite limpiamente en el DOM sin dejar espacios vacíos ni reproductores rotos.

- **Alojamiento y Gestión de Ejercicios, Portadas y Vídeos (0 € de Coste):**
  - **NUNCA en Supabase:** Ni las portadas (`preview.png`), ni los MP4 gráficos (`ejercicio.mp4`), ni los vídeos de humanos (`video_muestra_humanos.mp4`) se alojan en Supabase Storage. Supabase solo gestiona datos relacionales / JSON.
  - **Portadas / Previews:** Son imágenes estáticas limpias recortadas al campo de juego (sin cabeceras legacy). Se sirven como archivos estáticos en el repositorio / GitHub Pages (`library-v2/...`). Si una tarea no tiene `preview.png`, se genera del primer frame del **MP4 gráfico**, **NUNCA del vídeo humano**.
  - **Vídeos pesados (MP4 gráfico y humano):** Se alojan como assets en los **Releases de GitHub** (`https://github.com/miguelperezp/campobase/releases/...`) con transferencia ilimitada y coste cero, resueltos mediante `scripts/github-release-video-manifest.json`.
  - **Orden estricto de medios en la ficha:**
    1. Portada / Preview estática
    2. Vídeo de la tarea (MP4 gráfico)
    3. Vídeo de muestra con humanos (*en caso de disponer de él*)

### 1.9 Resolución Definitiva: MP4 Íntegro Sin Recortes, Textos Duales (Vista Rápida / Completa), Roles Oficiales, Desbloqueo al Salir y Regla F7/F11 (v26 — v27)
- **Corrección del Reproductor MP4 (Vídeo íntegro al 100% sin recortar porterías ni desbordar):**
  - **Causa anterior:** `normalizeNewExercise` en `js/ejercicios-nuevo-formato.js` asignaba el recorte gráfico a `media_crop`. En `js/ejercicio-viewer.js`, ese recorte aplicaba traslaciones CSS destructivas (`top: -38.9%`), desplazando el vídeo hacia arriba, recortando la portería superior y dejando bandas negras vacías abajo.
  - **Solución implementada:**
    - `media_crop: null` para todos los ejercicios: los MP4 tácticos se reproducen íntegros al 100% con `object-fit: contain` tanto en modo normal como en modo teatro a pantalla completa.
    - `preview_crop` se conserva exclusivamente para la portada estática (`<canvas>` o `<img>`) para encuadrar la miniatura en las tarjetas de la biblioteca sin tocar el vídeo.
- **Textos Estructurados Duales (⚡ Vista Rápida vs 📋 Vista Completa):**
  - **Vista Rápida (`view-mode-reduced`):** Pensada para consulta ágil a pie de campo. Muestra:
    - Previsualización / Vídeo gráfico interactivo de la tarea.
    - `#section-datos-rapidos`: Duración estimada, número de jugadores y espacio.
    - `#section-como-se-hace`: Introducción con `⚡ Clave rápida` y lista numerada de pasos esenciales directos.
    - `#section-carga`: Series, repeticiones y tiempos de descanso.
    - Oculta automáticamente los bloques extensos de teoría (montaje detallado, materiales, qué observar, consignas, errores, variantes).
  - **Vista Completa (`view-mode-full`):** Muestra las 17 secciones exhaustivas con metodología profesional:
    - Organización y roles con tokens oficiales de color.
    - Montaje y dimensiones espaciales con croquis y distancias métricas.
    - Material operativo catalogado con cantidades y funciones.
    - Cómo se hace paso a paso (admitiendo arrays, desglose por fases/variantes o texto).
    - Fases de la tarea con posesión de balón y transiciones.
    - Carga física (series, repeticiones y dinámica de ciclo para F7 y F11).
    - Rotación de jugadores y reglas de relevo.
    - Qué observar tácticamente.
    - Consignas verbales del entrenador para corregir a pie de campo.
    - Errores comunes y correcciones técnicas específicas (sin campos vacíos).
    - Variantes pedagógicas (Simplificación y Progresión).
    - Vídeo de muestra con humanos (*en caso de disponer de él*).
  - **Auditoría e integridad de los 12 ejercicios:** Se completaron al 100% todos los textos de los 12 ejercicios autorizados (`01` al `12`), eliminando cualquier campo vacío en `como_se_hace`, `montaje`, `rotacion`, `consignas`, `errores_correcciones` o `duracion`.
- **Eliminación del Bloqueo al Salir de un Ejercicio («entro en 1 ejercicio, salgo y se bloquea la app»):**
  - **Causas identificadas:**
    1. Retención de elementos `<video>` cargando en segundo plano al cerrar el modal, agotando los decodificadores hardware en Safari móvil (iOS) y Chrome (Android).
    2. Fuga de listeners en `window` (`mousemove`, `mouseup`, `keydown`).
    3. Colisión de botones inferiores duplicados (`dialog-sticky-footer` vs `sheet-bottom-bar`).
  - **Solución implementada:**
    - **Teardown total en `wireExerciseDialogLifecycle` (`js/app.js`):** Al cerrar, se pausan todos los vídeos (`video.pause()`), se remueve el atributo `src`, se ejecuta `video.load()`, se vacía el contenedor `#exercise-detail-body.innerHTML = ''` y se restablecen `overflow` y `pointerEvents` en `document.body`.
    - **Control de eventos con `AbortController` en `js/ejercicio-viewer.js`:** Todos los listeners globales de arrastre y zoom se destruyen al cerrar el modal.
    - **Cierre automático en navegación de pestañas (`showView` en `js/app.js`):** Al cambiar de pestaña en la barra inferior (Hoy, Plantilla, Calendario, etc.), cualquier diálogo abierto se cierra de forma segura.
    - **Escucha directa en `[data-close]`:** Tanto `.sheet-top-close-btn` como `.modal-bottom-close-btn` y el fondo exterior (backdrop) responden de inmediato ante eventos `click` y `pointerup`.
- **Regla Oficial de Roles y Códigos de Color:**
  - **Portero:** `P` — **NEGRO** (`#111827`, texto `#FFFFFF`)
  - **Defensa:** `D1`, `D2`, `D3`… — **ROJO** (`#DC2626`, texto `#FFFFFF`)
  - **Atacante:** `A1`, `A2`, `A3`… — **AZUL** (`#2563EB`, texto `#FFFFFF`)
  - **Neutro / Apoyo:** `N` (o `N1`, `N2`…) — **AMARILLO** (`#FACC15`, texto `#000000`)
  - **Entrenador:** `E` (o `E1`, `E2`…) — **GRIS CLARO** (`#CBD5E1`, texto `#0F172A`)
  - Implementado de forma unificada mediante `roleVisualMeta(roleItemOrId)` en `js/ejercicio-viewer.js`.
- **Aclaración sobre Vídeos de Muestra con Humanos:**
  - No todos los ejercicios disponen de vídeo grabado con personas reales.
  - El encabezado multimedia se titula: `🎥 Vídeo de muestra con humanos (en caso de disponer de él)`.
  - Si un ejercicio no tiene vídeo humano, la sección se omite limpiamente del DOM sin dejar huecos vacíos.
- **Regla Oficial de Formato para Nuevos Ejercicios (F7 / F11):**
  - Si el ejercicio indica expresamente la regla de **Fútbol 7** -> asignar exclusivamente a Fútbol 7 (`formato_juego: 'futbol_7'`).
  - Si **no indica regla específica** -> asignar simultáneamente a **Fútbol 7 y Fútbol 11** (`formato_juego: ['futbol_7', 'futbol_11']`).
- **Análisis de Archivos ZIP / Lotes de Ejercicios:**
  - Ante paquetes zip o nombres de ejercicios enviados por el usuario, el agente debe:
    1. Comprobar si ya existen o están subidos en el catálogo (`catalog.json`, `js/ejercicios-validados.js`, `js/ejercicios-nuevo-formato.js`).
    2. Analizar tácticamente qué se trabaja (físico, técnico, táctico, cognitivo) si el archivo o ficha original no lo especifica.
    3. Redactar las dos versiones: Vista Rápida y Vista Completa.
    4. Aplicar la regla F7/F11 y asignar los roles oficiales con sus colores.
- **Auditoría de Supabase y Almacenamiento a Coste Cero (0 €):**
  - Supabase Storage no almacena ningún vídeo pesado (bucket `ejercicio-videos` a 0 bytes).
  - Todos los vídeos se sirven desde **GitHub Releases** sin coste ni límite de transferencia.

---

## 2. Mapa de Archivos: Dónde está Todo

| Archivo / Ruta | Responsabilidad Principal |
|---|---|
| `index.html` | Estructura base de la SPA/PWA, enlaces a hojas de estilo, modales HTML, navegación principal y registro inicial del Service Worker con cache-busting. |
| `sw.js` | Service Worker PWA. Control de caché offline (`CACHE_NAME`), estrategias de red stale-while-revalidate y sincronización sin conexión. |
| `styles-redesign.css` | Hoja de estilos global, temas de color, diseño responsivo adaptado a móvil y ordenador, tipografías e indicadores visuales. |
| `js/app.js` | Controlador central de la aplicación. Gestión del enrutador de vistas (Hoy, Plantilla, Calendario, Ejercicios, Sesiones, Tácticas, Ajustes), delegación global de eventos (`wireEvents`), listeners directos en subpestañas y modales. |
| `js/db.js` | Capa de persistencia local-first mediante IndexedDB (`campobase_db`). Tiendas de datos: `players`, `matches`, `trainings`, `sessions`, `exercises`, `tactics`, `settings`, `syncQueue`. |
| `js/domain.js` | Lógica pura de negocio de fútbol: cálculo de convocatorias, minutos jugados, valoraciones medias, estados de partido (planeado, preparado, en juego, finalizado) y cálculo de estadísticas. |
| `js/match-calendar-sync.js` | Lógica de la vista de Calendario: partición de partidos (próximos arriba, jugados abajo con el más reciente arriba), incidencias (goles, tarjetas, lesiones, cambios), y cálculo de marcadores. |
| `js/completed-events-ui.js` | Renderizado y agrupación de partidos jugados y entrenamientos completados en acordeones plegables. |
| `js/match-postgame-editor.js` | Modal y formulario de edición post-partido para corrección de minutos jugados y puntuaciones (1 a 10) de los jugadores. |
| `js/plantilla-stats-sync.js` | Sincronización bidireccional entre los datos de partidos y las fichas de los jugadores (minutos totales, goles, tarjetas, media de valoraciones). |
| `js/supabase-client.js` | Cliente Supabase. Sincronización en segundo plano con la nube, recuperación de sesión por PIN o SaaS, y enlace de cuenta de equipo sin bloqueos. |
| `js/sync-core.js` | Cola de sincronización (`syncQueue`) para almacenar mutaciones locales cuando no hay cobertura y enviarlas al servidor al restablecer conexión. |
| `js/saas-auth-ui-v2.js` | Diálogo de login y entrada de PIN con teclado numérico en pantalla, validación local inmediata y respaldo en Supabase. |
| `js/whatsapp-suite.js` | Generador de mensajes inteligentes de WhatsApp para convocatorias individuales, de grupo, entrenamientos semanales y avisos de partido. |
| `js/tactic-board-controller.js` | Pizarra táctica interactiva con animaciones, jugadores arrastrables, balón, líneas tácticas y diferentes formaciones F7/F11. |
| `js/session-planner-ui.js` | Planificador visual de entrenamientos por bloques temporales (calentamiento, parte principal, juego final). |
| `js/ejercicio-viewer.js` | Visor interactivo y modal detallado de ejercicios: renderizado de portadas, vídeos gráficos, vídeos humanos, organización con roles oficiales (`roleVisualMeta`), montajes, material y consignas tácticas. |
| `js/ejercicios-validados.js` | Catálogo canónico de ejercicios validados de CampoBase con diagramas de pizarra, roles y consignas. |
| `js/ejercicios-nuevo-formato.js` | Catálogo de ejercicios de formato moderno con integración multimedia y mapeo de vídeos de GitHub Releases. |
| `js/real-exercises.js` | Definición y vinculación de ejercicios reales con vídeos tácticos y de humanos. |
| `scripts/github-release-video-manifest.json` | Manifiesto de mapeo a URLs públicas de vídeos pesados en GitHub Releases (almacenamiento a 0€ sin tocar Supabase). |
| `tests/` | Suite automatizada de pruebas con Node.js runner nativo (`npm test`). Verifica sincronización, caché, UI, formatos, roles tácticos y persistencia. |

---

## 3. Arquitectura y Cómo Debe Funcionar

### 3.1 Principio Local-First
1. **La base de datos local (IndexedDB) es la verdad inmediata.** La app nunca debe mostrar una pantalla en blanco esperando una respuesta HTTP de Supabase.
2. Al pulsar «Guardar», «Añadir» o cambiar un valor:
   - Se guarda de inmediato en IndexedDB.
   - Se actualiza el elemento visual en el DOM.
   - Se encola la operación en `syncQueue` para enviarse a Supabase en segundo plano sin interrumpir al usuario.
3. Si el usuario pierde conexión a internet o viaja a un campo sin cobertura, CampoBase sigue funcionando al 100%.

### 3.2 Navegación y Eventos en Pantallas Táctiles y Móviles
1. Para evitar botones "muertos" causados por renderizados dinámicos, la aplicación utiliza **delegación de eventos con `.closest()`** en el contenedor raíz o listeners directos acotados.
2. Nunca se deben usar llamadas destructivas como `stopImmediatePropagation()` sobre selectores genéricos.
3. Al consultar múltiples elementos del DOM, usar siempre `$$()` (`querySelectorAll`) y nunca iterar con `.forEach()` sobre el resultado de `$()` (`querySelector`).

### 3.3 Calendario y Gestión de Partidos
1. **Partidos Próximos:**
   - Se muestran al inicio de la pestaña Calendario.
   - Orden: Cronológico ascendente por fecha (el partido más cercano a disputarse aparece arriba).
2. **Partidos Jugados:**
   - Se agrupan bajo el desplegable / acordeón «Partidos jugados».
   - Orden: **Cronológico descendente por fecha** (el último partido que se ha jugado aparece en la punta superior nada más abrir el acordeón).
3. **Edición de Incidencias y Marcador:**
   - Cada gol registrado (de jugador o «Gol P.P.») actualiza al instante el marcador visible en la tarjeta del partido.
4. **Puntuaciones y Minutos:**
   - Al pulsar «Guardar y sincronizar», los minutos jugados y la nota del partido impactan de inmediato en la ficha individual del jugador en Plantilla (calculando su nueva media de temporada).

### 3.4 Actualizaciones PWA y Service Worker
- Las versiones de caché se gestionan en `sw.js` mediante la variable global de build (`20260920-prod-current-v30`).
- Para forzar la actualización en los teléfonos de los entrenadores:
  - Se incrementa la versión en `sw.js`, `index.html`, `js/app.js`, `js/supabase-client.js` y `js/demo-session.js`.
  - El Service Worker detecta la nueva versión, la descarga en segundo plano y avisa o activa la versión nueva en la siguiente visita sin desloguear ni borrar datos locales.

### 3.5 Ejercicios, Roles Oficiales y Gestión Multimedia (0 € de Coste)
1. **Regla Oficial de Roles y Colores:**
   - **Portero:** `P`, `P1`… — **NEGRO** (`#111827`, texto `#FFFFFF`)
   - **Defensa:** `D1`, `D2`, `D3`… — **ROJO** (`#DC2626`, texto `#FFFFFF`)
   - **Atacante:** `A1`, `A2`, `A3`… — **AZUL** (`#2563EB`, texto `#FFFFFF`)
   - **Neutro / Apoyo:** `N`, `N1`… — **AMARILLO** (`#FACC15`, texto `#000000`)
   - **Entrenador:** `E`, `E1`… — **GRIS CLARO** (`#CBD5E1`, texto `#0F172A`)
2. **Alojamiento y Coste Cero (NUNCA en Supabase):**
   - **Supabase:** Exclusivamente para tablas relacionales de datos y sincronización de equipo. Ningún archivo multimedia (ni portadas ni vídeos) se sube a Supabase Storage.
   - **Portadas (previews):** Servidas localmente / GitHub Pages (`library-v2/...`). Imagen estática del campo limpio. Si falta `preview.png`, se genera únicamente a partir del primer frame del MP4 gráfico, **nunca del vídeo humano**.
   - **Vídeos pesados:** Alojados en **GitHub Releases** mediante el archivo `scripts/github-release-video-manifest.json` para ancho de banda gratuito y sin límite.
3. **Vídeo de Muestra con Humanos:**
   - No todos los ejercicios tienen vídeo con personas reales.
   - Debe aclararse en el título: `🎥 Vídeo de muestra con humanos (en caso de disponer de él)`.
   - Si no existe archivo de vídeo humano, la sección se omite por completo del DOM.
4. **Desbloqueo y Cierre del Visor:**
   - Botón superior de cierre '✕' visible en todo momento (`.sheet-top-close-btn` a 44×44px).
   - Diálogo cerrable mediante clic en el fondo oscurecido exterior (backdrop).
   - Sin footer duplicado que tape la barra de acciones inferior.

### 3.6 Reglas Oficiales de Nuevos Lotes de Ejercicios y Formato F7/F11
1. **Orden en Biblioteca («en la punta de arriba»):**
   - Los últimos ejercicios introducidos en la app (`EJERCICIOS_NUEVOS_LOTES`) deben figurar siempre al inicio absoluto del catálogo (`EJERCICIOS_VALIDADOS`) para aparecer los primeros al entrar a la biblioteca.
2. **Regla de Formato F7 / Alevín / F8 vs F11:**
   - Si la tarea indica expresamente **Fútbol 7**, **Alevín** o **Fútbol 8** -> asignación exclusiva a Fútbol 7 (`['futbol_7']`).
   - Si la tarea es específica de **Fútbol 11** (ej. 8x8 + porteros) -> asignación exclusiva a Fútbol 11 (`['futbol_11']`).
   - Si la tarea **no indica regla específica** (General / Adaptable) -> asignación simultánea a **Fútbol 7 y Fútbol 11** (`['futbol_7', 'futbol_11']`, `formato_juego: 'todos'`), visible en ambos filtros y pestañas.
3. **Vista Rápida y Vista Completa:**
   - Todo ejercicio dispone de una versión de texto de **Vista Rápida** (`vista_rapida` con clave rápida `explicacion_breve`, material, jugadores, duración) y la **Vista Completa** con las 17 secciones oficiales normalizadas.

---

## 4. Guía de Buenas Prácticas para Futuros Agentes
- **No borrar datos existentes:** Nunca reiniciar tablas ni modificar identificadores de jugadores o partidos existentes en producción.
- **Mantener los tests pasando:** Antes de dar por terminado un cambio, ejecutar siempre:
  ```bash
  npm run check && npm test
  ```
  Todos los 480 tests deben pasar en verde sin errores.
- **Acumular en `AGENTS.md`:** No sustituir ni reordenar las secciones históricas de `AGENTS.md`. Añadir siempre una nueva sección explicativa al final del archivo.
- **Verificar en navegador real:** Validar siempre visualmente o mediante scripts automatizados que los botones responden, los modales abren/cierran y los datos persisten tras recargar.


---

## 5. Auditoría real de vídeos y Supabase — 21/09/2026

Esta sección corrige y prevalece sobre cualquier afirmación anterior de este documento que diga que el bucket `ejercicio-videos` está vacío o que ningún flujo de vídeo toca Supabase.

### Estado verificado

- Proyecto Supabase: `campobase` (`mdzpygfwugawlmknywxa`).
- El bucket `ejercicio-videos` conserva **323 MP4 históricos**, con **316.509.123 bytes** en total.
- El release de GitHub `campobase-videos-v1` contiene **423 MP4**.
- Los **323 objetos que existen en Supabase tienen copia correspondiente en GitHub Releases**.
- Verificación realizada por nombre de asset y tamaño:
  - faltantes en GitHub: **0**;
  - diferencias de tamaño: **0**;
  - assets del release en estado distinto de `uploaded`: **0**.
- GitHub contiene además **100 MP4** que no forman parte de esos 323 objetos históricos de Supabase.
- La biblioteca validada utiliza `resolveHostedVideoUrl()` para transformar referencias históricas de Supabase al asset equivalente de GitHub Releases antes de reproducir el MP4.
- El registro `pdf150-022` era la última referencia activa encontrada en datos de producción con URL completa de Supabase; el 21/09/2026 se migra a la URL equivalente de GitHub Releases.
- En la auditoría había **0 registros activos `recordType: exerciseVideo`**, por lo que ningún vídeo manual existente dependía en ese momento de Supabase Storage.

### Regla de seguridad

- **No borrar todavía los 323 objetos históricos de Supabase** solo porque exista copia en GitHub.
- Antes de borrar Storage deben cumplirse conjuntamente:
  1. no quedar referencias activas de producción a esos objetos;
  2. comprobar reproducción real desde GitHub;
  3. disponer de una estrategia segura para futuras subidas;
  4. mantener una copia de respaldo recuperable.
- El botón **«Añadir vídeo»** conserva por ahora su flujo legacy de Supabase para no romper una función existente.
- No migrar esa subida directamente desde el navegador a GitHub usando un PAT/token: **un secreto de GitHub nunca debe estar en JavaScript cliente**.
- La migración futura de «Añadir vídeo» a GitHub Releases debe hacerse mediante backend autenticado/servidor, y solo después de probar subida, reproducción, borrado y sincronización en ordenador y móvil.
- Hasta entonces, los MP4 del catálogo validado deben servirse desde GitHub Releases y el flujo manual legacy debe considerarse deuda técnica controlada.

### Cuota

La causa principal del egress no era el tamaño almacenado (unos 302 MiB), sino la descarga repetida de archivos y la sincronización completa periódica de datos. Tener los objetos almacenados no equivale por sí mismo a consumir esa cantidad de egress. La reducción de cuota depende de que la reproducción siga saliendo por GitHub y de corregir por separado el polling completo de Supabase.


### Estado del borrado histórico de Storage — 21/09/2026

- Miguel confirma que conserva respaldo local completo de estos ejercicios y vídeos y autoriza eliminar las copias históricas de Supabase Storage.
- Antes de borrar se volvió a verificar el inventario:
  - Supabase Storage: **323 objetos**, **316.509.123 bytes**.
  - GitHub Release `campobase-videos-v1`: copia correspondiente de los **323/323**.
  - Faltantes en GitHub: **0**.
  - Diferencias de tamaño: **0**.
  - Referencias activas en datos a `/storage/v1/object/public/ejercicio-videos/`: **0**.
- **No se ha borrado ningún archivo todavía** porque la API oficial de Storage responde **HTTP 402**: el proyecto está restringido por exceso de egress/cached egress.
- No borrar mediante SQL: Supabase indica expresamente que eliminar filas de `storage.objects` por SQL deja los blobs huérfanos.
- Cuando Storage vuelva a estar operativo, el borrado debe hacerse con la **Storage API** (`remove` / `emptyBucket`) y después comprobar:
  1. bucket `ejercicio-videos` con 0 objetos;
  2. biblioteca y ejercicios siguen presentes;
  3. reproducción desde GitHub Releases;
  4. 0 referencias activas a Supabase Storage.
- El intento de soporte temporal con la extensión PostgreSQL `http` se retiró completamente tras detectar el 402; el proyecto quedó sin esa extensión instalada.


---

## 6. Realtime en modo sombra — 21/09/2026

Primera fase de sustitución segura del polling intensivo, diseñada para no repetir los problemas previos de sincronización entre ordenador y móvil.

### Estado implementado

- Se mantienen **sin cambios**:
  - el polling cloud existente cada **10 segundos**;
  - el reloj/local polling del Partido en vivo cada **1 segundo**;
  - la cola offline, IndexedDB y el proceso `syncFromCloud()` existente.
- Se añade Supabase Postgres Changes como **segunda vía paralela**:
  - `jugadores`;
  - `convocatorias`;
  - `partidos`;
  - `asistencias`;
  - `configuracion`.
- Las cinco tablas están añadidas a la publicación `supabase_realtime`.
- Un evento Realtime **no escribe directamente ni sustituye datos locales**. Solo dispara, con debounce de 250 ms, la misma sincronización `synchronizeCloud() -> syncFromCloud()` ya utilizada por CampoBase.
- Si el canal Realtime falla, se cierra o agota tiempo, CampoBase conserva el polling de 10 s como respaldo.
- No se han modificado fórmulas de minutos, sustituciones, goles, tarjetas, convocatorias ni lógica del partido.

### Regla obligatoria antes de la fase 2

**NO retirar ni espaciar el polling de 10 segundos todavía.**

Solo puede reducirse después de verificar en condiciones reales, con Supabase operativo y al menos ordenador + móvil:

1. editar/guardar jugador en un dispositivo y verlo en el otro;
2. crear/editar convocatoria y partido;
3. cambios de asistencia;
4. preparar e iniciar Partido en vivo;
5. reloj avanzando segundo a segundo localmente en ambos;
6. sustitución, gol, tarjeta/incidencia, descanso, segunda parte y final;
7. pérdida y recuperación de conexión;
8. cierre/reapertura de PWA y reconciliación correcta.

El reloj del partido sigue avanzando localmente cada segundo; Realtime solo debe transportar cambios reales de estado. No enviar un write a Supabase por cada segundo.

### QA realizado

- Sintaxis y batería completa de tests: **correctos** en el PR de esta fase.
- Smoke de navegador: bloqueado únicamente por respuestas HTTP 402 del proyecto Supabase debido a la cuota de egress ya excedida. Este 402 era preexistente y no procede del código Realtime.
- Mientras Supabase siga restringido por cuota, no puede certificarse una prueba end-to-end real de WebSocket entre dos dispositivos. Por ello se conserva el sistema anterior como fallback.


---

## 7. Incidente de sincronización por cuota 402 — 21/09/2026

### Síntoma observado

El usuario abrió CampoBase en un dispositivo y no veía datos que sí estaban guardados:
- sesión del 21/09/2026 a las 16:30 en Alfonso Silva;
- 5 bloques / 75 minutos;
- ejercicio personal `mine-1789931776588-ijet2` (“Pared- Profunidad y Centro”);
- partidos próximos del 24/09 y 26/09.

### Causa verificada

La información **no había desaparecido de Supabase**. Se verificó directamente en Postgres que seguía activa.

La API pública que usa CampoBase estaba bloqueada por cuota:
- REST: **HTTP 402**;
- Auth: **HTTP 402**;
- Realtime: intento real de WebSocket terminó en **TIMED_OUT**.

Mensaje de Supabase:
`Service for this project is restricted due to ... exceed_cached_egress_quota, exceed_egress_quota`.

Por tanto, un móvil/ordenador que no tuviera ya esos registros en su IndexedDB local no podía descargarlos aunque existieran en servidor.

### Salvaguarda añadida

Cuando `syncFromCloud()` detecta una restricción 402:
- nunca limpia ni sustituye los stores locales;
- intenta recuperar registros desde la base local heredada `campobase` hacia `campobase_<userId>` **solo cuando el almacén nuevo está vacío**;
- en `settings`, solo recupera contenido personal operativo si todavía no existe contenido personal/sesiones en la base nueva;
- nunca sobrescribe un ID que ya exista en la base del usuario;
- nunca ejecuta `clear()` ni `delete()` durante esa recuperación;
- repinta la interfaz si recupera registros;
- muestra que Supabase está temporalmente restringido y que CampoBase mantiene los datos locales.

Se mantienen:
- polling cloud de 10 s como respaldo;
- reloj/estado local del partido cada 1 s;
- cola offline;
- IndexedDB local-first.

### Regla permanente

Un error remoto (402, caída de Supabase, Auth no disponible, Realtime caído) **jamás puede interpretarse como “servidor vacío”** ni provocar que CampoBase borre, sustituya o esconda datos locales existentes.

No restaurar tombstones a ciegas. Dos IDs de `configuracion` aparecieron eliminados recientemente (`e38a3ac3-...` y `8e0481a6-...`), pero su payload ya era null y no pudo demostrarse qué contenido representaban.

### Estado conocido de la semana 21–27/09/2026 en Supabase

Sesiones activas verificadas:
- 21/09/2026 · 16:30 · Alfonso Silva · 5 bloques · 75 min.
- 22/09/2026 · 17:30 · Alfonso Silva · 1 bloque · 15/60 min.

El usuario esperaba tres sesiones esa semana. La tercera no puede reconstruirse de forma fiable solo desde los tombstones actuales y no debe inventarse.

Partidos activos próximos verificados:
- 24/09/2026 · 17:45 · Alevín Inter/Pilar · Campo del Pilar.
- 26/09/2026 · 09:30 · El Calero Alevín B · Campo El Calero.

## Diagnóstico vídeo móvil — 22/09/2026

- No borrar todavía los MP4 de Supabase hasta cerrar la validación móvil.
- Los 323 vídeos históricos ya tienen copia verificada en GitHub Releases con tamaño coincidente; GitHub es el destino actual de lectura para las rutas históricas transformadas.
- El caso `f7-126` reproduce correctamente desde GitHub Releases en Chrome de escritorio y en pruebas automatizadas WebKit/iPhone, incluida la PWA publicada con Service Worker v32.
- GitHub Releases responde a rangos HTTP correctamente (`206 Partial Content`, `Accept-Ranges: bytes`), aunque entrega los MP4 como `application/octet-stream` y `Content-Disposition: attachment`.
- Los MP4 nuevos muestreados (`f7-120`, `f7-126`, `f7-127`, `f7-135`) usan H.264 High / yuv420p y son compatibles; su átomo `moov` está al final, no en fast-start. Es un posible factor de robustez móvil, pero no explica por sí solo el fallo porque las pruebas limpias reproducen.
- La instalación móvil real puede estar conservando una mezcla/caché antigua. Se prepara `20260922-mobile-video-cache-v33` únicamente para invalidar caché y cargar un conjunto coherente de HTML/JS/SW, sin modificar datos, sesiones, Realtime, ejercicios ni vídeos.
- Si v33 no resuelve el móvil físico, la siguiente prueba debe ser comparar el mismo vídeo en navegador normal vs PWA instalada en ese dispositivo antes de cambiar alojamiento o recodificar en masa.

### Prueba aislada f7-126 en GitHub Pages — 22/09/2026

- El móvil físico del usuario sigue sin reproducir varios MP4 del catálogo.
- Las pruebas válidas con Google Chrome real (con soporte H.264) reproducen `f7-126` desde GitHub Releases; las pruebas con Chromium de Playwright sin códecs propietarios no son válidas para diagnosticar H.264.
- `f7-126` forma parte de los 100 assets extra del release (`f7-051` a `f7-150`, 42,50 MiB en total) y no existe en Supabase Storage; por tanto Supabase no puede actuar como fallback para ese grupo.
- Se publica de forma aislada `assets/video-mobile/f7-126.mp4`, reempaquetado con `faststart` sin recodificar, y solo ese ejercicio se resuelve temporalmente a GitHub Pages.
- Objetivo: comprobar en el móvil físico si una respuesta `video/mp4` de Pages elimina el fallo observado con GitHub Releases (`application/octet-stream` + attachment).
- No ampliar esta migración a los otros 99 vídeos hasta validar `f7-126` en el dispositivo real.

### Build v34 para prueba física de vídeo — 22/09/2026

- Se fuerza el build `20260922-pages-video-test-v34` para que móvil y PWA no reutilicen JavaScript/cache de v33.
- Cambio funcional deliberadamente mínimo: solo `f7-126` se sirve desde `./assets/video-mobile/f7-126.mp4` en GitHub Pages.
- El MP4 se reempaquetó con `faststart` sin recodificar; el contenido visual no cambia.
- Los otros vídeos siguen exactamente en sus rutas anteriores.
- No se modifica Supabase, Realtime, sesiones, jugadores, convocatorias, partido en vivo ni datos locales.
- Antes de ampliar el cambio a `f7-051`–`f7-150`, hay que validar `f7-126` en el teléfono físico.

### Activación Pages f7-082 y f7-084 — 22/09/2026

- La sesión del 22/09/2026 usa `f7-082` y `f7-084`, ambos del grupo `f7-051`–`f7-150`.
- Se prepararon copias no destructivas en `assets/video-mobile/f7-082.mp4` y `assets/video-mobile/f7-084.mp4`.
- Ambos conservan el vídeo original H.264 High 1440×900/24 fps, pero con `moov` al principio mediante `faststart`.
- CampoBase resuelve temporalmente `f7-082`, `f7-084` y `f7-126` desde GitHub Pages; el resto de vídeos continúa sin cambios.
- Build de caché: `20260922-pages-video-today-v35`.
- No se modifican IDs de ejercicios, sesiones, Supabase, Realtime, jugadores ni partido en vivo.
- Validar reproducción física en el teléfono antes de extender Pages a más vídeos.

### Corrección definitiva de arquitectura de vídeo móvil — 22/09/2026

- Se mantiene **GitHub Releases** como origen de reproducción de los MP4 pesados. No usar GitHub Pages ni Supabase como destino de reproducción para la biblioteca.
- La activación temporal de `assets/video-mobile/f7-082.mp4`, `f7-084.mp4` y `f7-126.mp4` en Pages queda **anulada/superseded** por esta corrección.
- `f7-082` y `f7-084` vuelven a sus assets originales del Release `campobase-videos-v1`.
- `f7-126` conserva el original en Releases para escritorio y usa en móvil una variante compatible también almacenada en el mismo Release: `library-v2-preview__f7-126__ejercicio-mobile.mp4`.
- La variante móvil de `f7-126` es H.264 Constrained Baseline, 1152×720, 30 fps, level 3.1, yuv420p, fast-start; el original no se reemplaza.
- Build de invalidación de caché: `20260922-releases-mobile-v36`.
- No se modifican IDs de ejercicios, sesiones, jugadores, convocatorias, Supabase, Realtime ni partido en vivo.
- No borrar todavía las copias históricas de Supabase hasta validar reproducción física en el móvil y completar la estrategia para el resto de vídeos.

### Biblioteca móvil completa en GitHub Releases — 22/09/2026

- El Release `campobase-videos-v1` contiene 423 MP4 originales y 423 variantes móviles compatibles; faltan 0.
- Las variantes móviles usan el mismo nombre que el original con sufijo `-mobile.mp4`.
- Perfil de compatibilidad: H.264 Constrained Baseline, máximo aproximado 1152×720, 30 fps, yuv420p y fast-start; se conserva audio en AAC cuando existe.
- Los originales de Releases no se borran ni se reemplazan.
- En escritorio CampoBase usa el MP4 original; en móvil, cualquier MP4 del Release usa automáticamente su variante `-mobile.mp4`.
- Esta regla sustituye la excepción temporal exclusiva de `f7-126`.
- GitHub Releases sigue siendo el origen de los vídeos; Pages y Supabase no son el destino de reproducción de la biblioteca.
- Build de invalidación: `20260922-releases-mobile-all-v37`.
- No se modifican IDs de ejercicios, sesiones, jugadores, convocatorias, Realtime ni partido en vivo.

## Corrección vídeo móvil — 22/09/2026

- Causa confirmada del fallo móvil: `main` estaba resolviendo todos los MP4 de GitHub Releases a un nombre con sufijo `-mobile.mp4`, aunque esas variantes no existían para todos los assets. En móvil esto provocaba URLs inexistentes y vídeos que no arrancaban.
- Corrección aplicada: solo `library-v2-preview__f7-126__ejercicio.mp4` usa de momento la variante validada `library-v2-preview__f7-126__ejercicio-mobile.mp4`.
- Todos los demás vídeos conservan su asset original de GitHub Releases.
- La variante móvil de `f7-126` está validada como H.264 Constrained Baseline, 1152×720, 30 fps, nivel 3.1, yuv420p, fast-start.
- No se han borrado vídeos de Supabase en esta corrección y no se han modificado sesiones, jugadores, partidos, Realtime ni datos de usuario.
- Mantener esta regla: no generalizar sufijos `-mobile` a todo el catálogo hasta que existan y se validen realmente esas variantes.

## Vídeos móviles — resolución general v39 (23/09/2026)

- Se verificó el Release `campobase-videos-v1`: contiene **846 assets MP4**, formados por **423 originales + 423 variantes `-mobile.mp4`**.
- Verificación de integridad de nombres: **0 originales sin variante móvil** y **0 variantes móviles huérfanas**.
- Las variantes móviles están destinadas a compatibilidad de reproducción en teléfono; el ordenador conserva el MP4 original.
- Causa funcional detectada: el resolver de producción solo activaba la variante móvil para `f7-126`, aunque ya existían variantes móviles para todos los MP4.
- Corrección v39: cualquier asset `*.mp4` del Release se resuelve en móvil como `*-mobile.mp4`; si ya es `-mobile.mp4`, no se vuelve a transformar.
- El Service Worker revalida explícitamente `/js/ejercicio-videos.js` y usa una caché nueva v39 para impedir que la PWA conserve la regla antigua.
- Esta corrección no modifica ejercicios, IDs, sesiones, partidos, jugadores, Supabase ni Realtime. Tampoco borra los vídeos originales.

## Vídeo móvil — validación final v40 (23/09/2026)

- Producción activa: `20260923-pwa-force-refresh-v40`.
- GitHub Pages y `CampoBase verify` están en verde para el commit de producción `b6de98d2903c0ffa2fade708c6c922a2c954cbee`.
- Release `campobase-videos-v1`: **423 MP4 originales + 423 variantes `-mobile.mp4` = 846 assets**, con **0 parejas ausentes**.
- En móvil, CampoBase resuelve automáticamente cada MP4 del Release a su pareja `-mobile.mp4`; en escritorio conserva el original.
- Prueba real contra la PWA pública con Google Chrome + perfil móvil y soporte H.264:
  - `f7-120`: reproduce y avanza a 2,326 s, `readyState=4`, sin error.
  - `f7-126`: reproduce y avanza a 2,394 s, `readyState=4`, sin error.
  - `f7-127`: reproduce y avanza a 2,392 s, `readyState=4`, sin error.
  - `f7-135`: reproduce y avanza a 2,350 s, `readyState=4`, sin error.
- El Service Worker activo en la prueba fue `sw.js?v=20260923-pwa-force-refresh-v40`.
- No se modificaron ejercicios, sesiones, jugadores, convocatorias, Realtime, partido en vivo ni datos de usuario para esta validación.
- Si un teléfono físico siguiera mostrando el fallo después de v40, tratarlo como estado local de esa instalación/PWA y verificar que haya cargado v40 antes de cambiar de nuevo la arquitectura de vídeo.

## Estadísticas equitativas, Clasificaciones, Balón Parado y Fix Modo Campo — v43 (23/09/2026)

### 1. Cálculo equitativo de minutos por convocatorias
- **Problema detectado**: Anteriormente, el porcentaje de minutos disputados en la ficha del jugador calculaba los minutos posibles a partir del tiempo cronometrado del partido (`match.playedSeconds`). En partidos que duraban 53 minutos cronometrados, si un jugador jugaba los 53 minutos se le asignaba un 100% de minutos, lo cual distorsionaba la realidad competitiva respecto al tiempo reglamentario completo.
- **Lógica implementada**:
  - El total de minutos posibles se basa exclusivamente en los **partidos en los que el jugador ha entrado en convocatoria** (`availableIds` o minutos registrados) multiplicado por la **duración reglamentaria de la categoría**:
    - Fútbol 7 (F7): **70 minutos** por partido.
    - Fútbol 11 (F11): **90 minutos** por partido.
  - **Fórmula**:
    $$\text{Minutos posibles} = \sum_{\text{partidos conv.}} \text{Duración reglamentaria}$$
    $$\text{\% Minutos} = \min\left(100, \operatorname{round}\left(\frac{\text{Minutos jugados}}{\text{Minutos posibles}} \times 100\right)\right)$$
    $$\text{Media min/partido} = \operatorname{round}\left(\frac{\text{Minutos jugados}}{\text{Total convocatorias}}\right)$$
  - **Casos reales validados**:
    - **Pablo Díaz**: Convocado a 1 partido de F7 (70 min reglamentarios), disputó 53 minutos. Minutos posibles: 70 min. Porcentaje: **76%** (nunca 100%).
    - **Alejandro Pedrós / Pelayo**: Convocado a 2 partidos de F7 (140 min posibles), disputó 60 minutos en total. Porcentaje: **43%**, con una media de **30 min/partido convocado**.
  - **Representación visual**: Tanto en la ficha individual de Plantilla como en los tooltips y resúmenes se muestra de forma explícita: `<strong>X de Y min</strong> (Z%) · N partidos conv.`.

### 2. Tablas clasificatorias de plantilla (`#squad-leaderboards`)
- Se implementó un panel modular e intuitivo en la vista de Plantilla con 5 clasificaciones y selector de ámbito (**Todo el curso**, **Liga**, **Pretemporada**):
  1. **Goleadores (Pichichi)**: Jugadores ordenados por número total de goles.
  2. **Asistencias**: Jugadores ordenados por pases de gol. Se añadió soporte para registrar al asistente (`assistantId`) en goles tanto en directo (En vivo / Delegado) como en el detalle del partido y estadísticas manuales.
  3. **Trofeo Zamora**: Ranking de porteros (jugadores con rol o posición de Portero con minutos jugados), calculado con el coeficiente oficial: $\frac{\text{Goles encajados}}{\text{Partidos jugados}}$.
  4. **Reparto equitativo de minutos**: Ordenado de **menor a mayor** promedio de minutos jugados por partido convocado. Permite al entrenador detectar inmediatamente qué jugadores tienen déficit de minutos y deben ser compensados y priorizados en las siguientes convocatorias y alineaciones.
  5. **Fair Play**: Ranking de tarjetas amarillas y rojas recibidas.
- Interfaz con diseño de podio (oro 🥇, plata 🥈, bronce 🥉), etiquetas de rol y cambio reactivo de pestañas sin recargar.

### 3. Especialistas a balón parado y capitanes
- Se añadió el botón `🎯 Balón parado y Capitanes` en la cabecera de Plantilla junto con el modal `#set-pieces-dialog`.
- Permite configurar y persistir en `settings/setPieces`:
  - **Penaltis**: 1.er y 2.º lanzador.
  - **Faltas perfil izquierdo**: 1.er lanzador (preferente diestro) y 2.º lanzador.
  - **Faltas perfil derecho**: 1.er lanzador (preferente zurdo) y 2.º lanzador.
  - **Córners banda izquierda**: 1.er y 2.º lanzador.
  - **Córners banda derecha**: 1.er y 2.º lanzador.
  - **Capitanes**: 1.er, 2.º y 3.er capitán.
- **Visualización integrada**:
  - Resumen rápido destacado en la parte superior de la sección Plantilla (`#plantilla-specialists-bar`).
  - Badges/insignias visuales en la tarjeta de cada jugador (`🎯 1.er Penalti`, `⚡ 1.ª Falta Izq.`, `©️ 1.er Capitán`, etc.).
  - Banner de consulta rápida accesible durante los partidos en directo en las vistas En vivo y Modo Delegado.

### 4. Corrección de Modo Campo Directo (Pantalla sin carga / Error 401 RLS)
- **Diagnóstico**: `modo-campo-directo.html` fallaba al cargar datos de Supabase, quedando en blanco o con spinner indefinido.
- **Causa raíz**: Los módulos `js/modo-campo-directo.js`, `js/modo-campo-actions.js` y `js/modo-campo-identity-exercises.js` instanciaban el cliente de Supabase con `auth: { persistSession: false }`. Al tener Supabase habilitado Row Level Security (RLS) en las tablas (`jugadores`, `convocatorias`, `partidos`, `asistencias`, `configuracion`), las consultas sin token de sesión arrojaban errores HTTP 401 / código PostgreSQL `42501 permission denied for table`.
- **Solución implementada**:
  - Se configuró el cliente Supabase de Modo Campo con `auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }`.
  - De esta forma, el SDK de Supabase aprovecha automáticamente la sesión segura existente del usuario iniciada en CampoBase sin necesidad de almacenamiento intermedio manual.
  - Se implementó un manejo de errores claro y amigable en la interfaz de Modo Campo que orienta al usuario si no existe una sesión activa en lugar de quedarse congelado.

### 5. Bump de versión PWA y sincronización v43
- Versión unificada: `20260923-stats-setpieces-modocampo-v43`.
- Sincronizados de forma atómica:
  - `sw.js` (nombre de clave de caché `CACHE` y array `ASSETS`).
  - `index.html` (queries de assets, registro de Service Worker y `window.__CAMPOBASE_BUILD`).
  - `js/app.js`, `js/supabase-client.js`, `js/demo-session.js`, `js/ejercicio-viewer.js`.
  - Suite de tests de integración (`tests/pwa-current-build.test.js`, `tests/auth-recovery-controls.test.js`, etc.).
  - Nuevo archivo de tests: `tests/squad-stats-and-set-pieces.test.js`.
- Batería de pruebas: **501/501 tests unitarios y de integración superados en verde** y chequeo de sintaxis (`npm run check`) 100% verificado.

### 6. Diagnóstico de reproducción de vídeo en iPhone físico (`?videoDebug=1` y botón en Ajustes)
- **Objetivo**: Proporcionar al usuario una herramienta visual e inmediata en su teléfono real para diagnosticar el estado del reproductor en `f7-126` y otros ejercicios sin depender exclusivamente de emuladores ni Playwright.
- **Activación flexible (apta para PWA standalone sin barra de direcciones)**:
  1. **Mediante parámetro URL**: Entrando con `?videoDebug=1` (guarda persistencia en `localStorage.setItem('campobase.videoDebug', '1')`).
  2. **Mediante botón en Ajustes**: En la sección *Sesión y sistema* se añadió el botón `🐞 Diagnóstico de vídeo móvil`, que permite conmutar la herramienta directamente desde la PWA instalada en la pantalla de inicio del iPhone.
- **Métricas registradas en pantalla en tiempo real**:
  - `window.__CAMPOBASE_BUILD` (versión del código ejecutándose).
  - `navigator.serviceWorker.controller` (Service Worker que controla activamente la página).
  - `navigator.userAgent`.
  - `navigator.standalone` y `(display-mode: standalone)`.
  - `video.dataset.src` vs `video.currentSrc` (para verificar si cargó la variante `-mobile.mp4` correcta).
  - `readyState` (0 a 4) y `networkState` (0 a 3).
  - `paused`, `currentTime` y `duration`.
  - `video.error` (código y mensaje en caso de fallo).
  - **Historial reactivo de eventos**: Registra con timestamp los últimos eventos del elemento de vídeo: `loadstart`, `loadedmetadata`, `loadeddata`, `canplay`, `play`, `playing`, `waiting`, `stalled`, `suspend`, `pause`, `error`, `ended`.
  - Botón **Copiar** para exportar todo el registro de diagnóstico y pegarlo cómodamente.

---

## 2. Resumen de Mejoras y Auditoría v44 (`20260923-stats-setpieces-modocampo-v44`)

### 1. Eliminación Definitiva del Símbolo `#` en Dorsales de Jugadores
- **Causa anterior:** En selectores de lanzadores de balón parado, capitanes, tablas clasificatorias y el banner rápido de especialistas, se mostraba el dorsal precedido por el carácter `#` (ej. `#7`, `#10`), lo cual contravenía la regla de estilo del usuario (`Alejandro Pedrós Goncalves 7`).
- **Solución implementada:**
  - Se sustituyeron todas las interpolaciones `#${cleanPlayerNumber...}` y etiquetas de dorsal en `js/app.js`.
  - Ahora en toda la interfaz (formulario de especialistas, banners tácticos en vivo y clasificaciones) el dorsal aparece limpio como número (`7`, `10`, etc.) o en una píldora visual estilizada `.lb-dorsal-tag`.

### 2. Botón Reactivo de Despliegue de Tablas Clasificatorias
- **Causa anterior:** El acordeón de tablas clasificatorias no indicaba con claridad la acción al estar abierto o cerrado, ni cambiaba el texto dinámicamente.
- **Solución implementada:**
  - Se añadió la etiqueta interactiva `<span class="badge secondary lb-toggle-text">Desplegar tablas clasificatorias ▾</span>` / `Cerrar tablas clasificatorias ▴`.
  - Se conectó un listener sobre el evento `toggle` de `details.squad-leaderboards-card` que actualiza el texto y la flecha en tiempo real según el estado desplegado/colapsado.

### 3. Convocatorias y Minutos Reales (Caso Aitor y Jugadores de Plantilla)
- **Causa anterior:**
  - Si un jugador disputaba minutos en un partido (`minuteTotals > 0`) pero el partido no tenía vinculada formalmente una convocatoria previa (o se había creado el partido directamente sin documento previo de convocatoria), la estadística de convocatorias del jugador omitía ese partido.
  - Esto generaba discrepancias donde jugadores como Aitor contaban con minutos reales jugados pero una sola convocatoria formal registrada.
- **Solución implementada:**
  - En `js/domain.js` (`buildPlayerSummary`), se flexibilizó el enlace bidireccional entre convocatoria y partido:
    `(c.matchId && c.matchId === match.id) || (match.callupId && match.callupId === c.id) || match.id === c.id`.
  - Se incorporó el cómputo de partidos jugados con minutos donde no existía documento de convocatoria previo: se suman como convocatorias efectivas reales (`totalCallups`).
  - En `calculatePlayerCallupMinutes`, se garantiza que `effectiveCallups` nunca sea inferior a la cantidad de partidos disputados computados (`Math.max(totalCallups, countedMatchIds.size)`).
  - De este modo, todas las estadísticas y porcentajes de participación reflejan la realidad deportiva exacta.

### 4. Nuevos Eventos de Balón Parado en Partido en Vivo y Modo Delegado
- **Causa anterior:** Solo se podían registrar goles estándar, tarjetas, lesiones e incidencias genéricas. Faltaban eventos específicos de penaltis y balón parado esenciales para el seguimiento minucioso del entrenador y del delegado.
- **Solución implementada:**
  - Se incorporaron en `js/domain.js` (`addPlayerMatchEvent`) y en la interfaz de `js/app.js` (tanto para En Vivo como Modo Delegado y edición a posteriori en Calendario):
    1. **Gol de penalti** (`penalty_goal`): Suma un gol a nuestro favor en el marcador (`goalsFor + 1`), guarda la propiedad `isPenalty: true` en el array de goles y muestra el icono `🎯⚽`.
    2. **Penalti fallado** (`penalty_miss`): Registra la incidencia del lanzador con etiqueta `❌🎯 Penalti fallado` sin alterar el marcador.
    3. **Penalti parado por el portero** (`penalty_saved`): Registra la incidencia de mérito del guardameta con etiqueta `🧤🎯 Penalti parado` sin variar el marcador.
    4. **Penalti encajado** (`penalty_conceded`): Registra la incidencia sobre el portero con etiqueta `⚠️🎯 Penalti encajado` y suma un gol al rival en el marcador (`goalsAgainst + 1`).
    5. **Gol en propia puerta** (`own_goal` / `__pp__`): Registra el gol sin asignar a ningún jugador de campo indebidamente.
    6. **Asistencias vinculadas a goles**: Selector de asistente en vivo y en diferido, computándose de inmediato en la tabla de Asistencias de plantilla.

### 5. Tablas Clasificatorias Más Visuales y Elegantes
- **Mejoras de estilo (`styles-redesign.css`):**
  - **Podio deportivo**: Las 3 primeras posiciones cuentan con acabados metálicos distintivos:
    - 🥇 **1.º clasificado (`.lb-podium-1`)**: Borde y fondo sutil en degradado dorado (`rgba(234, 179, 8, 0.12)`).
    - 🥈 **2.º clasificado (`.lb-podium-2`)**: Borde y fondo en degradado plateado (`rgba(148, 163, 184, 0.12)`).
    - 🥉 **3.er clasificado (`.lb-podium-3`)**: Borde y fondo en degradado bronce (`rgba(217, 119, 6, 0.12)`).
  - **Píldora de dorsal (`.lb-dorsal-tag`)**: Dorsal resaltado en cápsula compacta de alto contraste sin el símbolo `#`.
  - Celdas con tipografía tabular (`tabular-nums`) y avatar con iniciales o foto optimizada.

### 6. Reproducción de Vídeo MP4 en iPhone Físico (PWA Standalone)
- **Diagnóstico del problema:**
  - En ordenadores y Safari estándar el vídeo reproducía correctamente.
  - En la PWA instalada en la pantalla de inicio del iPhone, al pulsar el botón ▶ el vídeo se quedaba en pausa a 0:00 o no arrancaba.
  - **Causa raíz:** En `js/ejercicio-viewer.js`, dentro de la función `togglePlay()`, existía una lógica que ante un estado `readyState === 0` o red vacía forzaba `video.load()` con un parámetro URL dinámico en iOS standalone. En el motor WebKit de iOS, invocar `video.load()` de forma síncrona dentro o antes del gesto táctil de usuario aborta el pipeline de medios, cancela la promesa de reproducción (`AbortError`) y fuerza al elemento a pausarse en 0:00.
- **Solución implementada:**
  - Se eliminó el reseteo destructivo `video.load()` de `togglePlay()`.
  - Se añadieron los atributos nativos obligatorios de WebKit: `webkit-playsinline`, `playsinline`, y la propiedad imperativa `video.playsInline = true`.
  - Asignación limpia de `video.src = video.dataset.src` sin recargas intermedias, permitiendo que `video.play()` arranque limpiamente en el primer toque del usuario en la PWA.

### 7. Auditoría Técnica: ¿Se pueden borrar los vídeos MP4 de Supabase?
- **Pregunta del usuario:** *«Comprueba si se puede borrar de supabase ya los mp4 si no hacen nada ahí ni rompe nada, yo tengo copia local de esos videos pero creo que está en github»*.
- **Dictamen y comprobación técnica:**
  - **SÍ, los 323 vídeos históricos del catálogo precargado SE PUEDEN BORRAR del almacenamiento (Storage) de Supabase.**
  - **Fundamento técnico:** El módulo `js/ejercicio-videos.js` contiene la función central `resolveHostedVideoUrl(url)`. Todas las URLs de vídeos del catálogo con patrón `library-v2-preview/*` o `CAMPOBASE-VIDEO-*` son interceptadas y redirigidas al CDN de **GitHub Releases** (`campobase-videos-v1`). Los navegadores y la PWA descargan y reproducen los vídeos directamente desde GitHub Releases a coste 0, sin realizar ninguna petición a Supabase Storage para estos vídeos.
  - **⚠️ ADVERTENCIA CRÍTICA DE SEGURIDAD:**
    - **NO se debe borrar el bucket `ejercicio-videos` de Supabase**.
    - La funcionalidad «Añadir vídeo propio» en ejercicios personalizados (función `uploadVideo()` en `js/supabase-client.js`) sube los vídeos nuevos directamente a ese bucket de Supabase Storage.
    - **Acción recomendada:** Se pueden borrar con total seguridad los 323 archivos `.mp4` del catálogo que estén dentro del bucket para liberar espacio en la cuota gratuita, pero manteniendo el bucket `ejercicio-videos` intacto con sus políticas de acceso.

### 8. Comprobación Técnica: ¿El polling de 10 segundos sobra o es necesario teniendo Realtime?
- **Pregunta del usuario:** *«Añade que hay que comprobar el realtime por si el ploit de 10 seg si sobre es necesario»*.
- **Dictamen y comprobación técnica:**
  - **NO SOBRA. El polling de 10 segundos es ESTRICTAMENTE NECESARIO como mecanismo de salvaguarda y respaldo (fallback).**
  - **Fundamento técnico:**
    1. **Suspensión de WebSockets en iOS PWA:** Cuando el entrenador o el delegado apagan la pantalla del iPhone, contestan un mensaje o cambian de aplicación, iOS WebKit suspende de inmediato la ejecución de JavaScript y corta o congela la conexión WebSocket de Supabase Realtime. Al volver a la app, los WebSockets con frecuencia no se enteran de la desconexión hasta pasados varios minutos o no reconectan automáticamente sin una señal activa.
    2. **Límites e inactividad en Supabase:** Las conexiones WebSocket en la capa gratuita de Supabase sufren cortes por inactividad o cuotas de sockets concurrentes.
    3. **Respaldo auditado por tests de arquitectura:** El test `tests/realtime-shadow-sync.test.js` («Realtime se añade como segunda vía sin retirar los respaldos actuales») exige explícitamente `setInterval(() => synchronizeCloud().catch(handleError), 10000)`.
    - **Conclusión:** Realtime proporciona la inmediatez milimétrica en vivo cuando la pantalla está activa, mientras que el polling de 10 segundos garantiza que jamás se pierda una sincronización de partido o convocatoria por un corte silencioso de conexión.

### 9. Verificación y Batería de Pruebas
- Sincronización completa de la versión `20260923-stats-setpieces-modocampo-v44` en Service Worker, aplicación cliente y suites de tests.
- **506/506 tests unitarios y de integración superados con éxito** (`npm test`).
- Sintaxis y tipado validados con `npm run check` al 100%.

### 10. Actualización Crítica: Protección de Datos, Rendimiento, Marcador en Vivo y Móvil (2026-09-23)
1. **Protección Absoluta de Datos del Usuario (INMUTABLES):**
   - **Jugadores y lanzadores:** Actualizados directamente por el usuario. PROHIBIDO modificarlos, reiniciarlos, sobrescribirlos o borrarlos en cualquier sincronización o migración.
   - **Convocatoria contra El Pilar:** Actualizada por el usuario de forma provisional. PROHIBIDO modificarla o alterarla; se preserva íntegramente.
2. **Borrado 100% de MP4 en Supabase Storage:**
   - Se eliminaron con éxito los **323 archivos MP4** alojados en el bucket `ejercicio-videos` de Supabase (25 en `CAMPOBASE-VIDEO-.../video.mp4` y 298 en `library-v2-preview/.../ejercicio.mp4`).
   - El bucket `ejercicio-videos` se conserva limpio para futuras subidas sin consumir almacenamiento en la cuota gratuita de Supabase, ya que los vídeos del catálogo se sirven desde GitHub Releases (`campobase-videos-v1`).
3. **Anulación de Goles e Incidencias en Partido en Vivo:**
   - Implementada la función `removePlayerMatchEvent(details, eventId)` en `js/domain.js` y `removeLiveEvent(prefix, eventId)` en `js/app.js`.
   - Permite al entrenador o delegado anular cualquier gol (propio, de penalti o en propia puerta), penalti encajado, tarjeta, lesión o incidencia desde la lista de eventos en vivo mediante un botón individual «✕ Anular».
   - Al anular un gol, el marcador (`goalsFor` o `goalsAgainst`) se recalcula y decrementa inmediatamente, persistiendo en el timer y refrescando la pantalla del míster y del delegado al instante.
4. **Rediseño del Marcador en Vivo y Corrección Móvil:**
   - Se eliminó el fondo verde oscuro `#0f2d20` y los números negros forzados que no habían sido configurados por el usuario.
   - Marcador rediseñado con estilo tarjeta limpia (`var(--cb-surface-card)`), nombres de equipos en texto de alto contraste (`--cb-slate-800`), números en verde corporativo (`--cb-brand`), y botones contenidos de 38×38 px que nunca se desbordan en pantallas móviles (pantallazo 2 solucionado).
   - Se corrigió el colapso visual de los botones de la pizarra táctica en móvil (`.tactic-tool` y `.tactic-tool-label` con `white-space: nowrap; word-break: normal`), impidiendo que las letras se apilen verticalmente una a una (pantallazo 1 solucionado).
5. **Solución a la Lentitud Extrema y Falta de Sincronización:**
   - **Causa identificada:** En `js/db.js`, `localJson !== cloudJson` comparaba arrays no ordenados por ID devueltos por PostgREST, resultando en `true` constantemente y forzando a vaciar y repoblar IndexedDB cada 10 segundos, destruyendo y recreando todo el DOM con `refresh()`. Además, las peticiones sin timeout saturaban el pool de conexiones de Supabase (error 503/504 `PGRST002/PGRST003`).
   - **Solución aplicada:**
     - En `js/db.js`, comparación de registros ordenada por ID (`areEquivalent`). Cuando no hay cambios reales, no se tocan los almacenes locales ni se re-renderiza la interfaz.
     - En `js/supabase-client.js`, incorporación de `AbortSignal.timeout(6000)` en consultas `getSnapshot` y mutaciones para evitar bloqueos del navegador.
6. **Reproductor de Ejercicios en Móvil:**
   - Solucionado el problema por el cual el vídeo se quedaba en pausa a 0:00: al pulsar sobre el overlay de reproducción en móvil, la ocultación instantánea de este causaba un segundo evento de clic fantasma sobre la etiqueta `<video>` subyacente, pausándolo inmediatamente. Se añadió debounce de 350 ms y `stopPropagation()`.
   - Añadida etiqueta hija explícita `<source src="..." type="video/mp4">` para que el motor AVPlayer de iOS WebKit reconozca el stream MP4 de forma nativa sin depender del `Content-Type` de GitHub Releases.
7. **Modo Campo:**
   - Incorporado timeout de seguridad en `readTable` y mensaje informativo con botón de reintento automático si el servidor Supabase se encuentra despertando tras una pausa.

### 11. Resolución de Incidencias Críticas en Móvil, Estadísticas y Sincronización (2026-09-23)
1. **Desplegables de Cambios en Vivo en Pantalla Móvil:**
   - **Problema:** En el móvil los nombres de los jugadores en los selectores de cambios tácticos (`.live-tactics-slots .slot` y `#prep-slots .slot`) se recortaban severamente (ej. `1 Ma`, `11 Ai`, `7 Al`) al compartir fila estrecha con la etiqueta de posición y dorsal.
   - **Solución implementada:**
     - Reestructurado el layout de cada ranura táctica en dos filas independientes:
       - **Fila 1 (`.slot-head`):** Posición en verde negrita a la izquierda y dorsal a la derecha.
       - **Fila 2:** `<select>` a ancho completo (100% / min-width: 0) con `font-size: 0.95rem; font-weight: 700;`.
     - Todos los nombres de la plantilla (ej. `1 Mateo Moyano Santana`, `11 Aitor Rodríguez`) disponen ahora del ancho completo de la pantalla móvil y se leen de forma íntegra sin cortes.
2. **Solución a la Sincronización Móvil y Lanzadores Ausentes:**
   - **Causa identificada:** En el PC, el usuario configuró los especialistas y jugadores en local, pero la subida a Supabase quedó bloqueada debido a que el servidor de Supabase devuelve un error `503 PGRST002: Could not query the database for the schema cache. Retrying.` (causado por la pausa del servicio o reinicio pendiente en Supabase). En consecuencia, los lanzadores nunca llegaron a la nube ni pudieron descargarse en el móvil. Además, en `js/sync-core.js`, una sincronización remota con ajustes incompletos podía sobrescribir `setPieces`.
   - **Solución implementada:**
     - **Preservación estricta de lanzadores:** En `js/sync-core.js` (`mergeCloudRecord`), si el registro local contiene `setPieces` y la nube devuelve uno nulo o vacío, se conservan intactos los lanzadores locales.
     - **Transferencia directa al móvil (sin depender de Supabase):**
       - Se añadió la función `shareDatabaseToMobile()` en `js/app.js` y botones de acceso directo:
         - En la tarjeta rápida de Plantilla: `🎯 Lanzadores y Capitanes` > `📲 Pasar al móvil`.
         - En Ajustes > `Copia de seguridad` > `📲 Pasar datos al móvil`.
       - Emplea la API nativa `navigator.share` para compartir en 1 clic el archivo `.json` de la base de datos (con todos los jugadores, lanzadores y partidos) directamente a WhatsApp, AirDrop, Telegram o email.
       - Si el navegador no soporta Web Share de archivos, descarga el archivo `.json` e instruye al usuario a cargarlo en el móvil mediante Ajustes > "Importar JSON".
3. **Corrección Completa de Estadísticas y Tablas de Clasificación:**
   - **Problema:** Jugadores sin ningún partido jugado aparecían con 2 convocatorias; jugadores con 3 partidos aparecían con 6 partidos; goles y estadísticas desajustadas.
   - **Causa identificada:**
     1. Convocatorias de partidos planificados/futuros (como la convocatoria provisional contra El Pilar) se computaban como convocatorias y partidos completados.
     2. En `buildPlayerSummary` se sumaba `explicitCallupCount` con `playedMatchesWithoutCallup`, lo que provocaba un doble recuento (+3 y +3 = 6) cuando los identificadores de convocatoria no estaban formalmente enlazados en el partido.
   - **Solución implementada en `js/domain.js`:**
     - Se añadió la comprobación `isMatchCompleted(m)`: los partidos con estado `planned` o sin minutos jugados **NO computan** en las estadísticas históricas de partidos disputados ni convocatorias pasadas.
     - Se implementó la desduplicación canónica de convocatorias (`byMatchCallups`), garantizando que cada partido completado compute como máximo una única convocatoria por jugador.
     - Se corrigió el cálculo de convocatorias: ahora se evalúa cada partido completado una sola vez (si el jugador jugó minutos > 0 o estaba disponible en la convocatoria).
     - Resultado verificado: el jugador con 3 partidos pasa exactamente a 3 convocatorias (no 6), y el jugador que no ha debutado pasa a 0 convocatorias (no 2).
4. **Reproductor de Ejercicios en Chrome Móvil / iOS:**
   - **Problema:** En Chrome móvil y Safari, al pulsar Play dos veces o interactuar con el vídeo, este se quedaba en pausa o bloqueado por una excepción `AbortError: The play() request was interrupted by a call to pause()`.
   - **Solución implementada en `js/ejercicio-viewer.js`:**
     - Se asigna directamente el atributo `src="${esc(videoSrc)}"` y `preload="metadata"` en la etiqueta HTML `<video>`, evitando que el elemento se reinicialice en frío al pulsar Play.
     - Se asignan explícitamente en JavaScript las propiedades `video.muted = true; video.defaultMuted = true; video.playsInline = true;` requeridas por las políticas de autoplay de Chrome móvil y iOS WebKit.
     - Se incorporó un cerrojo de promesa (`playPromise`) en `togglePlay()`: si una solicitud de `video.play()` está resolviendo la redirección de red, los toques sucesivos no interrumpen con `pause()`, previniendo el bloqueo y garantizando una reproducción fluida.
5. **Modo Campo Directo frente a Error 503:**
   - **Problema:** En el móvil, al abrir Modo Campo, se mostraba una pantalla roja de error `convocatorias: Could not query the database for the schema cache. Retrying.` sin alternativa para acceder a los datos.
   - **Solución implementada en `js/modo-campo-directo.js`:**
     - Se añadió un botón destacado para abrir inmediatamente la versión principal de CampoBase (`./index.html`), la cual opera 100% offline desde el almacenamiento local del dispositivo sin depender de la nube.
     - Se incluyó la instrucción clara para reactivar Supabase: entrar en el panel de control de Supabase > *Project Settings* > *General* > *Restart Project*.
6. **Compromisos y Protección de Datos:**
   - **Jugadores y lanzadores del usuario:** No se han modificado ni alterado.
   - **Convocatoria provisional contra El Pilar:** Conservada íntegra y protegida.

---

### 12. Despliegue Crítico v45: Modo Campo Local-First, Ancho Completo en Móvil, Reproductores Táctiles y Sincronización Directa (2026-09-23)

1. **Investigación y Causa Raíz de los 4 Problemas Reportados:**
   - **Causa raíz de la falta de cambios en el móvil:** Las modificaciones se habían preparado en local pero no se habían consolidado en el build de producción ni desplegado a GitHub Pages. Además, el Service Worker de la PWA mantenía en caché la versión `v44`. Con el incremento a `20260923-stats-setpieces-modocampo-v45` y la recarga en `controllerchange`, todos los navegadores móviles renuevan sus archivos inmediatamente al conectar.
   - **Causa raíz del bloqueo en Modo Campo:** `modo-campo-directo.html` dependía exclusivamente de una consulta remota a Supabase en frío. Al encontrarse el servidor de Supabase en error `503 PGRST002` (PostgREST sin conexión con el esquema Postgres), la pantalla fallaba tras 8 segundos sin mostrar ningún dato.
   - **Causa raíz de los nombres estrechos en goles y asistencias:** En pantallas táctiles, el editor de eventos (`.event-editor`) utilizaba un grid de 4 columnas de 140px que comprimía los `<select>` de Jugador y Asistencia. Asimismo, en las tablas clasificatorias (`.lb-table`), la cabecera `<th>` de Jugador carecía de clase `.col-player` y su ancho mínimo de 180px era insuficiente para nombres largos con dorsal.
   - **Causa raíz de los botones Reproducir en móvil:**
     1. El overlay de reproducción era un `<div>` genérico sin semántica de botón nativo, lo que provocaba que WebKit en iOS omitiera el evento sintético `click` bajo ciertas condiciones táctiles.
     2. En `togglePickerVideo` de `js/session-visual-planner.js`, la llamada síncrona a `video.load()` dentro del evento del usuario cancelaba el gesto de activación (*transient activation*), haciendo que el navegador rechazara la reproducción por política de autoplay.
     3. Los toques en la superficie del reproductor se solapaban con eventos táctiles y pausaban el vídeo de forma accidental.

2. **Soluciones Implementadas:**
   - **Modo Campo 100% Resiliente y Local-First Inmediato:**
     - En `modo-campo-directo.html`, un script recupera inmediatamente la base local de IndexedDB (probando tanto el identificador de usuario `campobase_<id>` como la base por defecto `campobase`) y el volcado en `localStorage.getItem('campobase.directFieldCache')`.
     - En `js/modo-campo-directo.js`, `load()` aplica la caché local de inmediato en 0 ms: la interfaz muestra la plantilla, sesiones y partidos sin esperar a la red. La petición a Supabase se ejecuta en segundo plano: si tiene éxito actualiza los datos; si falla (503) mantiene los datos locales sin mostrar ningún error.
     - Añadido un botón visible `📥 Cargar copia JSON de datos` en Modo Campo para cargar copias de seguridad directamente desde el móvil sin depender de la nube.
     - Escucha reactiva del evento `campobase:cache-ready` para actualizar la vista en cuanto IndexedDB esté listo.
   - **Nombres a Ancho Completo en Goles, Asistencias y Tablas Clasificatorias:**
     - En `styles-redesign.css` y `styles.css`: En dispositivos móviles (`max-width: 900px`), `.event-editor` pasa a disposición en columna vertical completa (`100% !important;`), garantizando que los desplegables de **Jugador** y **Asistencia** tengan una altura táctil de 48px y muestren el nombre completo de cualquier jugador sin truncar.
     - En `js/app.js`: Añadida la clase `.col-player` a las cabeceras `<th>` de las 5 tablas clasificatorias (Goleadores, Asistencias, Zamora, Reparto de Minutos y Fair Play).
     - En `styles-redesign.css`: Fijado `min-width: 220px !important; white-space: nowrap !important;` tanto en `th.col-player` como en `td.col-player`, con scroll horizontal fluido (`-webkit-overflow-scrolling: touch`) en `.lb-table-wrapper`.
   - **Reproductores de Vídeo Táctiles y Blindados:**
     - En `js/ejercicio-viewer.js`:
       - `.video-overlay-play` transformado en `<button type="button">` nativo accesible con `border: none; padding: 0; outline: none;`.
       - Incorporados listeners de `touchend` con `e.preventDefault()` y debounce de 350ms, eliminando la latencia táctil de 300ms de iOS/Android y erradicando los clics fantasma.
       - En `togglePlay()`: se fuerza `video.muted = true; video.defaultMuted = true; video.playsInline = true;` antes de `play()`. Si el navegador bloquea la reproducción, activa de inmediato `video.controls = true` como mecanismo nativo infalible.
       - Eliminado el listener `video.addEventListener('click')` sobre la superficie del vídeo para impedir pausas no deseadas durante gestos táctiles de desplazamiento o zoom.
       - Botón `.v-btn-play` ampliado en móvil a `min-width: 44px; min-height: 40px; font-size: 1.15rem` cumpliendo las pautas de accesibilidad táctil de Apple y Google.
     - En `js/session-visual-planner.js`: Eliminado `video.load()` síncrono en `togglePickerVideo` para no cancelar la activación de usuario en WebKit.
     - En `js/app.js`: Protegidos los botones de reproducción de la pizarra táctica (`.lb-play`) con `muted = true`, `playsInline = true` y captura de promesas.
   - **Sincronización Directa PC ↔ Móvil en 1 Clic (Sin Depender del 503 de Supabase):**
     - Botones **«📥 Cargar datos del PC»** añadidos en las cabeceras de **Hoy**, de **Plantilla** y en **Ajustes**.
     - Botones **«📲 Pasar al móvil»** en **Plantilla** (`Lanzadores y Capitanes`) y en **Ajustes** (`Copia de seguridad`), que permiten enviar la base de datos completa con 1 toque por WhatsApp (al chat personal del entrenador) o AirDrop.
     - En `js/db.js`, `importDatabase()` escribe en IndexedDB y guarda de forma simultánea un volcado directo en `campobase.directFieldCache`, sincronizando al mismo tiempo CampoBase normal y Modo Campo.
   - **Cache-Busting Total del Service Worker:**
     - Versión global actualizada a `20260923-stats-setpieces-modocampo-v45` en `index.html`, `sw.js` y ficheros de prueba, forzando la renovación de caché en todos los clientes móviles.

2. **Entrega v46 (23/09/2026) — Corrección de Vídeo Móvil, Limpieza de Copias Locales y Soporte Supabase Pro:**
   - **Retirada de botones de importación local:** Eliminados los botones de «Cargar datos del PC» en las cabeceras de Hoy y Plantilla y en Modo Campo. CampoBase opera 100% en la nube a través de Supabase y GitHub Releases según la preferencia de Migue.
   - **Reproducción de vídeo en móvil iOS/Android:**
     - En `js/ejercicio-viewer.js`: Retirado el atributo directo `src` de la etiqueta `<video>`, dejando exclusivamente `<source src="..." type="video/mp4">`. Esto permite a WebKit en iOS identificar el tipo MIME correcto (`video/mp4`) y eludir el `application/octet-stream` de GitHub Releases.
     - En `togglePlay()`: Eliminado el cerrojo de promesa que bloqueaba toques repetidos y retirada la asignación destructiva de `video.src = src` que invalidaba el elemento `<source>`.
     - Añadido soporte táctil en el botón `▶ Reproducir` del visor de pizarra en `js/exercise-viewer-layout.js` (`touchend` y `pointerup`).
   - **Diagnóstico y activación de Supabase Pro:** La actualización a plan de pago Pro elimina las pausas para siempre. Para desbloquear el estado transitorio `503 PGRST002`, se proporcionan los pasos exactos de reinicio de PostgREST (`NOTIFY pgrst, 'reload schema';`).
   - **Cache versioning:** Incrementada la versión a `20260923-v46-videomobile-syncpro-cleanup`.

3. **Validación Final Definitiva en Producción (v46+) — Blindaje de Arquitectura y Sincronización Supabase Pro:**
   - ⚠️ **REGLA ESTRICTA DE NO MODIFICACIÓN / NO REVERSIÓN:**
     Todos los puntos siguientes han sido **validados expresamente por el usuario en sus dispositivos móviles y en el servidor de producción**. Ningún agente ni modificación futura debe alterar, revertir o eliminar estos patrones.
   
   - **A. Sincronización Cloud Supabase Pro (Validada 100% en Móvil):**
     - **Causa raíz descubierta del 503 / 521 y CPU 100%:** Al pasar de Free a Pro, Supabase conservó la instancia en `t3.nano` (512 MB RAM). Un bucle interno de réplica/introspección generó más de 7,4 millones de errores en PostgreSQL en 24 horas, consumiendo todos los créditos de ráfaga de CPU de AWS y dejando la base de datos en estado `Unhealthy`.
     - **Solución definitiva aplicada:** Upgrade del cómputo a tamaño **`MICRO` (`t3a.micro`)** en Supabase Dashboard. Este tamaño está cubierto al 100% por los 10 $/mes de crédito de computación incluidos en el plan Pro de Supabase.
     - **Resultado verificado:**
       - Estado del proyecto: **`Healthy`** (verde).
       - Memoria RAM y CPU desahogadas.
       - Endpoints de API REST (`/jugadores`, `/partidos`, `/configuracion`, `/asistencias`, `/convocatorias`) respondiendo con **HTTP 200 OK en ~200ms**.
       - Los datos de plantilla (54 jugadores), lanzadores (`setPieces` de penaltis, faltas, córners y capitanes) y partidos (goleadores y actas) se sincronizan de inmediato en el móvil.
     - **Aviso de CPU alta en el panel:** El banner de *"High CPU usage"* en Supabase Dashboard es un cálculo de la media móvil de la última hora en AWS; no refleja el estado en tiempo real tras la migración a Micro y se disipa automáticamente cuando la ventana temporal expira.
     - **Comando SQL de recarga de esquema:** PostgREST en PostgreSQL únicamente reconoce `'reload schema'` (con espacio) o `'reload config'` (con espacio). **Nunca** usar guion (`'reload-schema'`), ya que PostgREST lo ignora de forma silenciosa.

   - **B. Reproducción de Vídeo en Móvil iOS / Android (Validada 100% en Móvil):**
     - Las etiquetas `<video>` **nunca** deben incluir el atributo `src="..."` directo cuando el origen devuelva `application/octet-stream`. Deben utilizar siempre el hijo `<source src="..." type="video/mp4">` para que WebKit/Blink decodifique nativamente el contenedor MP4.
     - En `togglePlay()` jamás debe hacerse `video.src = src` destructivo.
     - Interacción táctil asegurada mediante eventos `pointerup` y `touchend` en `.v-btn-play`, `.video-stage`, `.video-overlay-play` y el visor de ejercicios tácticos.

   - **C. Interfaz y Experiencia Móvil (Validada 100%):**
     - Nombres a ancho completo en selectores tácticos, editor de goles/asistencias en columna y tablas estadísticas sin recortes.
     - Supresión total de opciones o botones de importación manual / copia local. La arquitectura es 100% Cloud-First con Supabase y GitHub Releases.

4. **Entrega v47 (23/09/2026) — Exportación e Impresión Compacta de Sesiones y Ejercicios (Fichas de Campo A4):**
   - **Reglas Mandatorias de Compacidad:**
     - **Ejercicio individual:** Estrictamente **1 sola página A4** (cabecera con equipo, título y badges de categoría/duración/espacio/jugadores; gráfico del campo superior; materiales, organización, dinámica de la tarea, reglas de provocación y consignas del entrenador en 2 columnas equilibradas).
     - **Sesión completa:** Formato ultra-compacto de **2 ejercicios por cara**. Una sesión típica de 4 tareas ocupa 2 páginas; una de 5 tareas ocupa ~2.5 páginas (1 o 2 hojas físicas si el usuario activa impresión a doble cara). Jamás 2 páginas por ejercicio ni 10 páginas por sesión.
     - **Configuración de impresión:** El usuario configura en el diálogo nativo de su sistema si imprime a 1 o 2 caras (dúplex).
   - **Implementación Técnica:**
     - `js/print-session-export.js`: Módulo con funciones `resolveExerciseData`, `buildSingleExerciseHtml`, `buildTrainingSessionHtml`, `printSingleExercise` y `printTrainingSession`. Carga previa de imágenes con timeout de seguridad antes de `window.print()` y auto-limpieza en `afterprint`.
     - `styles-redesign.css`: Reglas `@media print` con tamaño `@page { size: A4 portrait; margin: 8mm 10mm; }`, aislamiento absoluto (`body > *:not(#cb-print-root) { display: none !important; }`), estilo Eco-Tinta (fondos blancos, texto negro `#111827`, bordes finos `#cbd5e1`), y control de saltos de página con `break-inside: avoid`. Oculto en pantalla con `#cb-print-root { display: none !important; }`.
     - Integración UI:
       - Botón `🖨️ Imprimir` en cada tarjeta de sesión en la pestaña **Sesiones**.
       - Botón `🖨️ Imprimir Ficha de Sesión` en el detalle modal de la sesión.
       - Botón `🖨️ Imprimir Ficha` en la barra de acciones inferior del visor de ejercicio individual (`js/ejercicio-viewer.js`).
     - Delegación de eventos en `js/app.js` y métodos expuestos en `window.__campobase`.
   - **Tests y Calidad:**
     - Añadido `tests/print-session-export.test.js` con 9 pruebas de resolución de datos, generación HTML, diagrama de pizarra CSS de respaldo, integración en UI y DOM de impresión.
     - 518 tests unitarios pasando al 100%.
   - **Cache versioning:** PWA y Service Worker sincronizados a `20260923-v48-clean-print-isolation`.

5. **Entrega v48 (23/09/2026) — Aislamiento Intocable de Impresión, Botón Guardar en Móvil, Modo Campo Local-First y Vista Delegado Funcional:**

   - ⚠️ **REGLA DE ORO INTOCABLE DE IMPRESIÓN (AISLAMIENTO ABSOLUTO Y CERO ELEMENTOS PARÁSITOS):**
     - En el documento impreso o exportado a PDF **NUNCA** deben aparecer elementos propios de la interfaz web o PWA de CampoBase:
       - Ni la barra de búsqueda superior (`.search-bar`, `.search-bar::before`, `#global-search`).
       - Ni la barra de subnavegación (`#cb-sub-nav`) ni la barra de navegación inferior (`#cb-bottom-nav`, `.bottom-nav`).
       - Ni cabeceras de la aplicación, ni modales o diálogos abiertos.
     - La hoja generada es **estrictamente una Ficha Técnica de Campo**:
       - Fondo blanco limpio (estilo Eco-Tinta para ahorro en impresora).
       - Cabecera con datos del equipo, fecha, hora, campo, tiempo total y observaciones.
       - Cuadro resumen de material total necesario para el entrenamiento.
       - Cada tarea incluye: insignia de fase, título y duración; preview gráfico del campo o diagrama de pizarra; espacio métrico y jugadores; objetivo de la tarea; materiales; **explicación y dinámica de la tarea paso a paso**; reglas de provocación; rotación de jugadores; consignas del entrenador y notas específicas de la sesión.
     - **Compacidad estricta de páginas:**
       - Ejercicio individual: exactamente **1 página A4**.
       - Sesión completa: exactamente **2 tareas por cara A4**. Para una sesión estándar de 4-5 ejercicios, el documento tiene 2-3 páginas (solo 2 hojas físicas si el usuario activa impresión a doble cara). Jamás 2 páginas por ejercicio ni 10 páginas por sesión.

   - **Botón Imprimir en Móvil (Guardar en el Móvil / PDF):**
     - **Causa raíz:** En iOS Safari y Chrome para Android, `window.print()` requiere activación de usuario transitoria (*transient user activation*). Al ejecutarse dentro de un callback asíncrono de carga de imágenes o temporizador (`setTimeout`), el navegador móvil revoca el gesto táctil y bloquea silenciosamente la apertura del cuadro de diálogo.
     - **Solución implementada en `js/print-session-export.js`:**
       1. Disparo de `window.print()` de forma **100% síncrona** en el mismo hilo de ejecución del evento de clic del usuario.
       2. Inyección en `#cb-print-root` de una barra flotante táctil superior (`.cb-print-floating-bar`, oculta al 100% en `@media print`) con:
          - `🖨️ Guardar PDF / Imprimir`: dispara `window.print()` de forma directa.
          - `📲 Abrir para Compartir`: genera un documento Blob HTML completo y lo abre en una pestaña limpia, permitiendo a los usuarios de iPhone / Android usar el menú nativo de Compartir -> *Guardar en Archivos* o enviar como PDF por WhatsApp.
          - `✕ Volver`: cierra la vista y restaura la aplicación inmediatamente.

   - **Pantalla Delegado Visible y 100% Funcional:**
     - **Causas anteriores:** No estaba enlazada en la subnavegación de Partidos, no se ejecutaba `renderDelegate()` al cambiar de vista (`showView`), y si no había partido en curso mostraba un mensaje vacío bloqueante (*«Migue debe prepararlo primero»*) sin dar opciones.
     - **Solución implementada:**
       - Subpestaña **Delegado** visible en el módulo **Partidos** (`js/redesign-nav.js` y `js/team-access.js`).
       - En `showView('delegado')`: ejecución reactiva inmediata de `renderDelegate()`.
       - En `renderDelegate()`: si no hay un partido activo, se muestra un selector de partidos convocados con el botón destacado `▶ Iniciar control de partido (Delegado)`, permitiendo arrancar cronómetro y cambios en 1 toque.
       - Interfaz completa maquetada en `styles-redesign.css`: reloj digital grande, aviso de auto-pausa a 38:00 y 74:00, tarjeta destacada con sugerencia táctica (*«¿Quién ha jugado menos?»*), listas con checkbox para jugadores en campo y suplentes con dorsal y minutos disputados, y botones de cambios operativos (manual 1–7, automático 1–3 y proponer reparto).
       - Desbloqueo total para el entrenador (`roleCanUseOwnerFeatures`) y comprobación horaria segura sin bloqueos.

   - **Modo Campo Resiliente y Local-First:**
     - En `js/app.js`: actualización automática de `campobase.directFieldCache` en `localStorage` en cada renderizado y sincronización (`renderAll()`), asegurando que Modo Campo cuente siempre con datos locales frescos (plantilla, partidos, convocatorias, sesiones y partidos en vivo).
     - En `js/modo-campo-directo.js`: carga inmediata y segura desde la caché local sin mostrar jamás la pantalla roja de error si Supabase no responde o no hay conexión.
     - Desbloqueo de controles de cambios y enlaces directos al partido en curso.

   - **Batería de Pruebas y Cache Versioning:**
     - Versión global incrementada a `20260923-v49-delegate-pin-mobile-print-fix`.
     - 523 tests unitarios pasando al 100% (`npm test`).
     - Verificación de sintaxis completa pasando al 100% (`npm run check`).

14. **REGLAS INTOCABLES DE NAVEGACIÓN DE PARTIDOS, DELEGADO (PIN 0000) Y GUARDAR EN MÓVIL (v49):**
   - **Navegación de Partidos estricta de 4 pestañas:**
     - La navegación superior de Partidos (`MODULE_CONFIG.partidos.subTabs`) tiene única y exclusivamente 4 pestañas: Convocatoria (`convocatorias`), Alineación (`preparacion`), En Vivo (`partido`) y Calendario (`calendario`).
     - **JAMÁS** añadir una subpestaña "Delegado" en la barra superior de Partidos.
   - **Botón "Mostrar al Delegado" / "Ocultar al Delegado" accesible:**
     - En **Partido en Vivo** (`#unlock-delegate`): siempre visible para el entrenador (`roleCanUseOwnerFeatures`). Conmuta entre `Mostrar al Delegado` y `Ocultar al Delegado` sin desaparecer al activarse, sincronizándose automáticamente con la preparación guardada y con `state.timer.delegateUnlocked`.
     - En **Alineación** (lista de preparaciones): cada tarjeta de partido preparado dispone del botón directo `.prep-toggle-delegate` para permitir a Migue mostrar el partido al delegado días u horas antes sin tener que entrar al editor.
     - En el editor de alineación: se conserva el botón `#prep-delegate`.
   - **El Delegado (PIN 0000) y su Aislamiento Exclusivo a Partido en Vivo:**
     - El PIN `0000` autentica siempre de forma directa y universal como `delegate` en `submitAuth`.
     - El delegado **SOLO DEBE VER PARTIDO EN VIVO**: en `body.delegate-mode` se ocultan con `!important` la barra de navegación inferior, la subnavegación superior, la barra de búsqueda, ajustes y la cabecera general. Solo se muestra la vista `#delegado`.
     - En la vista del delegado se muestra **TODO lo relativo al partido en vivo**: marcador con botones de sumar y restar goles a ambos equipos, registro y anulación de incidencias (goles, tarjetas, lesiones, penaltis), cronómetro con avance de fases, pizarra táctica, titulares en campo y suplentes con sus minutos jugados, sugerencia táctica de menos minutos y botones de cambios (manual 1–7, automático 1–3 y proponer reparto).
     - Si no hay partido activo o preparado, el delegado ve una pantalla limpia y amigable de espera con botón para comprobar y botón de cerrar sesión.
   - **Guardar en el Móvil y Exportación Imprimible:**
     - En iOS (Safari / PWA) y Android (Chrome / PWA), `window.print()` suele estar bloqueado o no permitir guardar el PDF fácilmente.
     - `shareOrDownloadPrintDoc` integra la Web Share API (`navigator.share`) para compartir o guardar directamente en "Archivos" de iOS / descargas de Android o enviar por WhatsApp.
     - Descarga directa de archivo `.html` auto-contenido para visualización o impresión sin conexión.
     - En dispositivos móviles, la vista previa no se destruye automáticamente si el usuario cancela AirPrint, permitiéndole elegir "Guardar / Compartir".

15. **Entrega v50 (24/09/2026) — Corrección Crítica Partido Inter Pilar (ReferenceError) y Exportación PDF Real (.pdf) en Móvil:**
   - **Corrección Crítica Partido Inter Pilar y Restauración Automática en Vivo:**
     - **Causa raíz del partido "desaparecido":** El partido contra El Pilar (Alevín Inter/Pilar, 24/09/2026) y su preparación nunca fueron borrados. En el commit `9f8f6559`, al refactorizar el botón `unlockBtn` en `js/app.js`, se omitió accidentalmente `const fieldIds = state.timer.onField;`. Al intentar evaluar `${fieldBenchMarkup(fieldIds, callup, config)}`, JavaScript lanzaba un `ReferenceError: fieldIds is not defined`. Este error abortaba la ejecución completa de `renderLive()`, dejando la vista en blanco y bloqueando el acceso al partido y al botón de delegado.
     - **Solución implementada:**
       - Restaurado `const fieldIds = state.timer.onField || [];` en `renderLive()` de `js/app.js`.
       - Se implementó la auto-restauración de preparaciones: si `!state.timer`, busca automáticamente la preparación del próximo partido no finalizado (`state.preparaciones?.find(...)`) y ejecuta `applyPreparacionToLive(savedPrep)`. Garantiza que el partido preparado de Inter Pilar esté siempre cargado y visible en vivo con su alineación, pizarra, cronómetro y botón de delegado.
   - **Exportación a PDF Real Binario (`.pdf`) en Móvil (WhatsApp y Archivos de iOS):**
     - **Problema previo:** El botón de compartir enviaba un documento `.html`. Ni WhatsApp ni la app Archivos de iOS lo reconocían como documento PDF imprimible o almacenable.
     - **Solución local-first (0 dependencias externas / 100% offline):**
       - Integradas localmente en `vendor/` las librerías `vendor/html2canvas.min.js` y `vendor/jspdf.umd.min.js`, cacheadas por el Service Worker.
       - En `js/print-session-export.js`, implementadas `ensurePdfLibraries()` y `generatePdfBlob()`: renderizan la hoja con `html2canvas` (escala 2, nitidez Retina) y la ensamblan en un documento A4 real vía `jsPDF`.
       - En `shareOrDownloadPrintDoc()`: genera un Blob `application/pdf` binario y lo comparte con `navigator.share({ files: [new File([pdfBlob], `${cleanTitle}.pdf`, { type: 'application/pdf' })] })`. En iOS y Android, abre el menú nativo con icono de PDF para compartir directamente por WhatsApp o «Guardar en Archivos». Como fallback, descarga directa de `.pdf`.
   - **Contención Visual de Diagramas y Barra Flotante Compacta en Móviles:**
     - En `styles-redesign.css`: los diagramas de campo (`.cb-print-field-img` y `.cb-print-stage-box`) se acotan estrictamente a `max-height: 230px !important; object-fit: contain !important; margin: 0 auto; display: block;` evitando que se desborden de la pantalla.
     - La barra flotante táctil superior en móviles (`max-width: 650px`) se redujo a una rejilla compacta de ~80px de alto (ocupa menos del 15% de la pantalla en lugar del 50%), manteniendo visibles los botones con indicador de progreso (`⏳ Generando PDF...`) y botón `✕ Volver`.
   - **Cache Versioning y Calidad:**
     - Versión actualizada a `20260924-v50-inter-pilar-live-mobile-pdf-export`.
     - 525/525 tests unitarios y de integración pasando al 100% (`npm test`).

16. **Entrega v51 (24/09/2026) — Aislamiento Total Delegado (PIN 0000), Minutos Objetivo Visibles, Nombres Cortos con Primer Apellido y Exportación PDF Móvil Sin Bloqueos:**
    - **Aislamiento Total del Delegado (PIN 0000):**
      - Acceso directo a la vista exclusiva `#delegado`: Al validar el PIN 0000 o PIN de delegado, la interfaz aplica `body.delegate-mode`. Se ocultan con `!important` el menú inferior (`#cb-bottom-nav`), submenús, selector de temas, buscador global, ajustes y Modo Campo (`#open-field-mode`, `#return-to-field-mode`, `[id*="field-mode"]`).
      - Blindaje de navegación en `showView()`: Se restringe el cambio de pestaña impidiendo que el delegado salga de su vista de control de partido en vivo.
      - Sincronización en segundo plano al login: Al ingresar con PIN 0000, `submitAuth()` lanza inmediatamente `synchronizeCloud()` y `refresh(true)` para traer el partido preparado más reciente desde Supabase.
    - **Corrección en Nombres Cortos (`nombreCorto`):**
      - **Problema previo:** En nombres españoles con dos apellidos (ej. "Alejandro Pedrós González"), la función extraía la inicial del último apellido generando "Alejandro G." en lugar del primer apellido.
      - **Solución implementada:** En `js/live-tactics.js`, `nombreCorto()` extrae el primer apellido respetando nombres compuestos frecuentes (`Juan Carlos P.`, `Miguel Ángel P.`, `Alejandro P.`), verificando nombres como "Alejandro Pedros Gonzalez" -> "Alejandro P.".
    - **Minutos Objetivo Visibles en Vivo (`Obj: X min`):**
      - Cada fila de jugador en campo y banquillo (tanto para Migue como para el delegado) muestra una píldora visual verde con el tiempo objetivo asignado (`Obj: 40 min`) junto a su cronómetro acumulado en tiempo real.
      - Se añadió la tarjeta superior moderna `.live-target-card` con chips individuales por jugador para una lectura rápida y clara del reparto de minutos del partido.
    - **Preservación Fiel de la Alineación Preparada por Migue:**
      - **Causa raíz:** `syncLiveTacticFromTimer()` y `ensureLiveTactic()` aplicaban `applyLineupToLiveTeam()`, que reordenaba arbitrariamente los jugadores por orden de lista, ignorando las posiciones tácticas exactas guardadas en `prep.team`.
      - **Solución:** En fase `ready`, si existe `prep.team`, tanto `applyPreparacionToLive` como `syncLiveTacticFromTimer` y `ensureLiveTactic` clonan fielmente las posiciones tácticas (`x`, `y`, `pos`) elegidas por Migue.
    - **Visibilidad Inmediata del Partido al pulsar «Mostrar al Delegado»:**
      - `togglePrepDelegateForMatch(matchId)` aplica de inmediato la preparación al motor en vivo (`state.timer`) si estaba vacía o en otro partido, desbloqueando `state.timer.delegateUnlocked = true`.
      - `renderDelegate()` auto-detecta preparaciones marcadas con `delegateShown` y las monta instantáneamente sin esperas.
    - **Exportación PDF Móvil Sin Bloqueo de Safari/iOS WebKit:**
      - **Problema previo:** En iPhone / Safari PWA standalone, invocar `window.print()` congelaba el hilo principal de WebKit dejando la app inutilizable. Además, la barra flotante quedaba oculta bajo el notch/dynamic island.
      - **Solución:**
        - En `styles-redesign.css`, `.cb-print-floating-bar` incluye `padding-top: max(16px, env(safe-area-inset-top, 24px)) !important;` y oculta el botón de imprimir (`.cb-print-btn-print`) en móviles (`max-width: 650px`).
        - En `js/print-session-export.js`, en móviles y PWA standalone no se invoca `window.print()`, redirigiendo cualquier acción a `shareOrDownloadPrintDoc()`, que genera el PDF real mediante `html2canvas` + `jsPDF` y abre el menú nativo de compartir (`navigator.share`) para WhatsApp o Archivos sin ningún bloqueo.
    - **Cache Versioning y Calidad:**
      - Versión actualizada a `20260924-v51-delegate-live-realtime-pdf-mobile`.
      - 525+ tests unitarios y de integración pasando al 100% (`npm test`).
      - Verificación de sintaxis de todos los módulos limpia (`npm run check`).

17. **Entrega v52–v55 (24/09/2026) — Gestión de Permisos Granulares del Delegado, Invitación WhatsApp y Privacidad del PIN:**
    - **Gestión de Permisos Granulares en Ajustes (`#delegate-account-panel`):**
      - El entrenador puede seleccionar qué secciones puede ver el delegado: Partido en vivo (`partido`), Plantilla (`plantilla`), Modo Campo (`modo-campo`), Convocatorias (`convocatorias`), Asistencia (`asistencia`), Calendario (`calendario`), Cuerpo Técnico (`cuerpo-tecnico`), Preparación y alineación previa (`preparacion`), Sesiones de entrenamiento (`sesiones`), Ejercicios tácticos (`ejercicios`), Pizarra táctica (`tacticas`), Resumen del día (`hoy`).
      - Al entrar por primera vez o al editar, si el delegado ya tiene cuenta o ya está invitado, el botón conmuta a **«Guardar permisos del delegado»** (`#save-delegate-account-btn`), permitiendo a Migue modificar los permisos cuantas veces quiera y guardarlos en el acto.
      - Botón **«Compartir acceso por WhatsApp»** que genera un texto listo para enviar con el enlace directo, el PIN del delegado y la lista detallada con viñetas de las funciones que tiene activadas.
    - **Privacidad y Seguridad del PIN de Migue:**
      - Se eliminó del formulario de autenticación (`#auth-form`) el texto donde se indicaban los PINs predeterminados o de demo para evitar que cualquier persona que mire la pantalla conozca los accesos. El texto queda limpio: *"Introduce tu PIN de acceso"*.
    - **Limpieza de Inyecciones de Navegación Huérfanas:**
      - Erradicada la inyección de botones huérfanos o duplicados (`#cb-nav-tab-convocatorias` y `#cb-nav-tab-modo-campo`) en la barra inferior (`#cb-bottom-nav`), asegurando que solo existan los 5 módulos canónicos y que la subnavegación (`#cb-sub-nav`) controle las subvistas.

18. **Entrega v56–v58 (24/09/2026) — Persistencia Robusta de Permisos en Supabase / IndexedDB y Navegación Dinámica Sin Redirecciones Forzadas:**
    - **Causa raíz de la reversión de permisos:**
      - Al guardar permisos localmente, `mergeCloudRecord` en `js/sync-core.js` comparaba marcas de tiempo. Si la nube tenía un registro anterior sin fecha o con timestamp desfasado, la sincronización en segundo plano sobreescribía los cambios locales de Migue con los datos antiguos de Supabase.
    - **Solución implementada:**
      - Se actualizó `saveDelegateAccountSettings` y `persistDelegatePermissions` para fijar `updatedAt: Date.now()`, guardando simultáneamente en `state.settings`, IndexedDB (`put('settings')`), `localStorage` y ejecutando la llamada RPC `set_delegate_permissions`.
      - `mergeCloudRecord` respeta siempre la mutación local más reciente si su `updatedAt` es posterior al de la nube.
    - **Navegación Dinámica en `js/redesign-nav.js`:**
      - Se eliminaron las redirecciones forzadas a `delegado` o `plantilla` cuando el usuario pulsa un módulo; ahora se evalúan dinámicamente las subvistas permitidas para ese módulo según los permisos del delegado.

19. **Entrega v59 (24/09/2026) — Corrección Crítica Pestañas Vacías del Delegado (CSS Specificity + View Renderers) y Unificación de Repositorios:**
    - **Causa raíz de «Pestañas Vacías en Vista Delegado»:**
      1. **Conflicto de especificidad CSS (`styles.css` vs `styles-redesign.css`):**
         - En `styles.css`: `.delegate-mode .view:not(#delegado) { display: none !important; }`. La presencia del ID `#delegado` dentro del pseudo-selector `:not()` otorgaba una especificidad `(1, 1, 0)`.
         - En `styles-redesign.css`: La regla genérica de multi-vista para vistas activas era `.delegate-mode.delegate-multi-view .view.active`, con especificidad `(0, 4, 1)`. Al no contener un ID, `(1, 1, 0) > (0, 4, 1)`, por lo que el navegador forzaba `display: none !important;` en cualquier vista activa que no fuera `#delegado`, `#plantilla` o `#convocatorias` (las únicas que tenían ID explícito). En consecuencia, Asistencia, Calendario, Cuerpo Técnico, Preparación, Sesiones, Ejercicios, Tácticas y Hoy quedaban completamente invisibles (pantalla en blanco).
      2. **Omisión de llamadas a renderizado en `showView(viewId)` (`js/app.js`):**
         - Al navegar a `calendario`, `cuerpo-tecnico`, `preparacion` o `hoy`, `showView` no llamaba a `renderMatches()`, `refreshStaffView()`, `renderPreparaciones()` ni `renderTodayDashboard()`.
    - **Solución implementada:**
      - En `styles.css`: se acotó la regla a `.delegate-mode:not(.delegate-multi-view) .view:not(#delegado){display:none!important}`.
      - En `styles-redesign.css`: se añadieron reglas explícitas con ID para cada una de las 12 vistas (`#hoy.view.active`, `#plantilla.view.active`, `#cuerpo-tecnico.view.active`, `#convocatorias.view.active`, `#partido.view.active`, `#delegado.view.active`, `#preparacion.view.active`, `#calendario.view.active`, `#asistencia.view.active`, `#ejercicios.view.active`, `#sesiones.view.active`, `#tacticas.view.active`), garantizando máxima especificidad `(1, 4, 1)` para que la vista activa siempre sea visible.
      - En `js/app.js` (`showView`) y `js/redesign-nav.js` (`triggerStandardView`): se añadieron las llamadas a los renderers respectivos de cada vista y se exportó `renderPreparaciones` en `window.__campobase`.
      - Nueva suite `tests/delegate-all-views-render-visible.test.js` que verifica que ninguna vista del delegado quede oculta por CSS y que todas invoquen su renderer.
    - **Saneamiento y Unificación del Repositorio:**
      - Se diagnosticó el error `fatal: bad object refs/heads/main 2` en el repositorio del Escritorio (`/Users/miguelperez/Desktop/HERMES/PrograMARIO/01_PROYECTOS/campobase`) debido a un archivo duplicado por macOS dentro de `.git/refs/heads/`.
      - Se eliminó la referencia corrupta y se sincronizó el repositorio del Escritorio con `origin/main`.
      - Integrada la lógica de **Fase 1** (`js/reparto-plan.js`, `tests/reparto-plan.test.js`, `preview-fase1.html`, `INSTRUCCIONES.md`).
      - **573 tests en verde (100%)** y `npm run check` limpio en ambos workspaces.

20. **Entrega v60 (24/09/2026) — Despliegue de Maqueta y Prueba Aislada Oficial (Diseño Fiel Campo Esmeralda):**
    - **Origen:** Migue indicó que el diseño de `preview-fase1.html` anterior (un formulario plano de pruebas) no correspondía con el diseño de la aplicación y aportó el paquete oficial de GitHub (`CampoBase app en GitHub.zip`).
    - **Análisis del paquete de diseño:**
      - Contenía: `campobase-diseno.css` (sistema de diseño con variables `--cbx-*`, tipografía Barlow Condensed 800-900 en mayúsculas, tarjetas `.cbx-card`, marcador `.cbx-live`, pizarra táctica `.cbx-pitch`, anillos de minutos `.cbx-token-ring`, hojas modales `.cbx-sheet`), capturas de referencia (`capturas/`) y la maqueta interactiva completa (`maqueta/CampoBase Prueba Aislada v2.dc.html`, `maqueta/CampoBase App.dc.html`, `maqueta/cb-store.js`, `maqueta/support.js`).
    - **Implementación de la Prueba Aislada Oficial:**
      - Creado `prueba-aislada.html` y actualizado `preview-fase1.html` con una interfaz de control y navegación fluida:
        1. **Barra de navegación interactiva:** Permite conmutar con un solo clic entre Lienzo Multipantalla (`canvas`), Móvil En Vivo (`#1b`), Ordenador 3 Columnas (`#2a`), Convocatoria y Reparto (`#2b`), Delegado PIN 5678 (`#1c`), Modo Campo (`#1d`), Ajustes (`#2c`) y Verificador de Fórmulas Matemáticas de Fase 1 (`fase1`).
        2. **Controles rápidos de simulación:** Botones directos para avanzar al 17′ (aviso de cambio previsto), al 61′ (aviso de 10 minutos para suplentes) y reiniciar partido al 0′, comunicados directamente con el store en memoria (`window.CB.A`).
        3. **Servicio y aliases locales:** Accesibles a través del servidor local en el puerto 8766:
           - `http://localhost:8766/prueba-aislada.html`
           - `http://localhost:8766/preview-fase1.html`
           - `http://localhost:8766/maqueta/index.html` (o `http://localhost:8766/maqueta/`)
    - **Suite de pruebas:** Los 573 tests continúan pasando al 100% y `npm run check` limpio en ambos repositorios.

21. **Entrega v61 (24/09/2026) — Perfeccionamiento de Prueba Aislada Oficial (Aro Concéntrico CSS Puro, Reloj Prominente, Asistencias, Tarjetas y Lesión):**
    - **Aro verde concéntrico 100% alineado:**
      - Se sustituyó el SVG flotante de posición fija por el borde concéntrico CSS canónico con doble capa (`padding-box` + `border-box` con `conic-gradient`), garantizando alineación geométrica milimétrica en cualquier resolución o dispositivo.
    - **Reloj gigante y botón «Iniciar Reloj» prominente:**
      - Tipografía de reloj en números gigantes (`clamp(3.2rem, 8vw, 4.6rem)`) en amarillo oro (`--accent: #ffd700`) con botón de acción primario blanco/rojo destacado bajo el marcador.
    - **Flujo de Gol Completo con Asistencia y Celebración:**
      - Selector de tipo de gol (jugada, penalti, falta, propia puerta).
      - Selector de goleador con fichas tácticas grandes de los jugadores en campo.
      - Selector opcional de asistente entre el resto de jugadores de campo o «— Sin asistencia».
      - Nombre del goleador y asistente destacados en tipografía mayúscula grande tanto en el marcador bajo el escudo como en el banner de celebración.
    - **Flujo de Tarjetas (Amarilla / Roja con Dorsal):**
      - Modal para elegir tipo de tarjeta (amarilla o roja) y selector táctico de a quién se le aplica.
      - Insignia visual visible sobre la ficha del jugador en la pizarra (`🟨` o `🟥`) y registro en la cronología con opción de deshacer.
    - **Protocolo de Lesión con Sustituto Propuesto:**
      - Selector táctico de quién se lesiona con colocación de insignia `🩹` sobre la ficha en la pizarra.
      - Tarjeta de aviso persistente con cálculo automático del suplente con menos minutos para cambio inmediato y botón «Hacer cambio».
    - **Sincronización y Servidor:**
      - Servidor activo en puerto 8766 (`http://localhost:8766/prueba-aislada.html`).
      - Archivos sincronizados en scratch y Desktop. 573 tests pasando al 100%.

## Claude — Shell + Hoy real, pendiente de validación visual

Rama `implement/claude-hoy-real` creada desde origin/main `e9dfac33`. Se descarta el experimento Sites/local como base. El controlador y los renderizadores de CampoBase permanecen; los nuevos estilos están en css/campobase-diseno.css (fuente Claude), claude-shell.css y claude-hoy.css. Datos, Auth y tablas Supabase sin sustitución. No seguir con Equipo sin validación de Miguel.

La URL /campobase-preview/ en GitHub Pages activa preview-readonly.js: se preservan las lecturas y el acceso existente, se bloquean mutaciones remotas y las funciones de escritura de db.js. La reconciliación usa el adaptador y almacenes existentes sin enviar ni añadir syncQueue; no hay stores alternativos. No registrar otro service worker de preview ni borrar cachés globales. El alojamiento solo publica la rama real; no almacena exportaciones de datos. Producción fuera de ese path conserva su flujo.

Validación acotada: tests de Hoy, Liga, fechas, repintado de sesiones y barrera de red; capturas 390×844 y 1440×960 con lecturas reales en perfil temporal, nunca exportadas al repositorio. Ajustes personales de fuente/tamaño siguen vigentes, por lo que las capturas pueden diferir tipográficamente del ejemplo de Claude.

### 20. Entrega v60 (01/10/2026) — Validaciones Tácticas F7, Dossier A4 Claude, Corrección de Flechas y Sincronización Vista Previa = Impresión

1. **Pizarra Táctica Única Interactiva y Sistemas F7 del Manual:**
   - Se unificó la pizarra táctica para que sea una sola pizarra dinámica en `js/tactics.js` y `js/tactic-board-controller.js`. Al cambiar el sistema de juego (1-3-2-1, 1-2-3-1, 1-2-2-2, 1-3-1-2, 1-1-3-2, 1-3-3, 1-4-1-1, 1-2-1-3, 1-1-3-1-1, 1-1-4-1, 1-2-2-1-1) o la fase (con balón, sin balón, basculación, pérdida), las fichas y flechas se actualizan en la misma pizarra sin generar pizarras duplicadas.
   - **Toggle Rival en todas las pizarras:** El rival se oculta por defecto (`showOpponent = false`) y el entrenador dispone del botón conmutable `«Mostrar rival / Ocultar rival»` tanto en la pestaña Tácticas como en Preparar Partido y Partido en Vivo.
   - Normalización de proporciones de campo `100x100` en todas las pantallas.

2. **Catálogo de 1060 Ejercicios con Filtrado Multidimensional F7:**
   - Integración completa de los ejercicios del catálogo con normalización de taxonomía F7.
   - La función `matchesDimension` evalúa tanto categorías como contenidos, objetivos y descripciones, permitiendo filtrar fielmente por cualquier dimensión metodológica de Fútbol 7.

3. **Corrección Definitiva de Flechas Tácticas y Leyenda Autocontenida (Eliminación de bultos y desbordamientos):**
   - **Causa raíz de la deformación colosal en la leyenda (`media_1790844885292.png`):**
     - En `styles.css:18`, la regla `.tactic-board svg { display: block; width: 100%; aspect-ratio: 1; }` aplicaba a **todos** los elementos `<svg>` contenidos dentro de `<figure class="tactic-board">`.
     - Al estar la leyenda `<p class="board-legend">` dentro de `<figure class="tactic-board">`, cada icono de flecha recibía `width: 100%`, expandiéndose a más de 400px de ancho y creando flechas monstruosas.
   - **Solución implementada («Otra Forma» radical y autocontenida):**
     - En `js/tactics.js`: Se desacopló la leyenda de los markers SVG con la nueva función `renderLegendArrow(kind)`. Esta función renderiza un SVG puro de `28×14px` con punta directa `<polygon points="18,3.5 26,7 18,10.5" fill="...">`, sin `<marker>`, sin `<defs>`, con estilos inline `!important` inmutables y colores canónicos (`#2563eb` Pase, `#4b5563` Movimiento, `#8b5cf6` Conducción, `#dc2626` Disparo, `#f59e0b` Sprint).
     - En `styles.css`: Se restringió la regla al SVG del campo táctico exclusivamente con `.tactic-board > svg:first-child`, y se añadieron selectores estrictos para `.board-legend svg` y `svg.tactic-legend-arrow` fijando `width: 28px !important; height: 14px !important;`.
     - En `css/claude-entreno.css`: Se reforzaron las reglas de la leyenda con máxima especificidad.
     - En `tests/tactics.test.js`: Se blindó la renderización verificando la clase `tactic-legend-arrow`, el polígono directo y las dimensiones exactas.

4. **Sincronización Exacta entre Vista Previa en Pantalla e Impresión A4:**
   - **Causa anterior:** Los estilos de la hoja (`.cb-print-columns-grid`, `.cb-print-col`, `.cb-print-card`, `.cbx-print-step-item`, etc.) estaban encerrados exclusivamente dentro de `@media print` en `styles-redesign.css`. Al abrir la vista previa en pantalla dentro de CampoBase (`#cb-print-root`), el navegador no aplicaba el grid y el contenido se colapsaba en una sola columna vertical continua con textos desproporcionados.
   - **Solución implementada:**
     - En `css/claude-entreno.css`: Se definieron todas las reglas de la hoja `.cb-print-sheet` tanto para pantalla como para impresión. En pantalla se muestra como una hoja física A4 blanca de `794px × 1123px` centrada con sombra, con la maquetación a 2 columnas (`display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 12px;`), tarjetas de métricas, diagrama de campo con leyenda y sección de notas pautadas exactamente idéntica al PDF final.
     - **Dossier de Sesión A4:** La portada de sesión (`.cbx-print-cover-page`) con tarjetas de objetivo/material, barra temporal de fases, lista de tareas, checklist de asistencia y notas, seguida de una hoja A4 individual para cada ejercicio de la sesión.

5. **Corrección del Botón de Impresión y Apertura Fiable (`window.print()`):**
   - **Causa anterior:** `isMobileDevice()` clasificaba erróneamente cualquier pantalla con `window.innerHeight <= 900` como móvil. En ordenadores portátiles (MacBook Air / Pro) donde el alto de ventana suele ser de 700–850px, la app bloqueaba `window.print()` y ejecutaba un fallback de exportación que no abría el diálogo del navegador.
   - **Solución:** Se corrigió `isMobileDevice()` para detectar únicamente dispositivos táctiles móviles reales (teléfonos iOS/Android). Al pulsar `«🖨️ Imprimir / Guardar PDF»`, se ejecuta `window.print()` directamente sin bloqueos.
   - Se independizó el botón `«📄 Abrir Ficha A4»` con fondo azul `#2563eb` y texto blanco nítido, eliminando el conflicto de clases `.primary` con colores personalizados.
   - Se desvinculó el cierre prematuro en `afterprint`: cerrar o cancelar el diálogo de impresión del navegador mantiene la vista previa en pantalla, permitiendo al usuario revisarla y pulsar `✕ Salir` o presionar la tecla `Escape` cuando desee salir.

6. **Adopción Metodológica de Spec-Driven Development (SDD):**
   - Implementación de la jerarquía de especificaciones solicitada por el usuario:
     - `docs/constitution.md`: Principios fundacionales inmutables (Local-First IndexedDB, 0 € coste de almacenamiento, cero dependencias runtime pesadas, 100% tests en verde, diseño Claude A4 intacto).
     - `specs/001-tacticas-leyenda-impresion-a4/`:
       - `spec.md`: Especificación formal de requisitos funcionales y criterios de aceptación.
       - `plan.md`: Plan de arquitectura técnica, aislamiento y control de regresión.
       - `tasks.md`: Desglose atómico de tareas con trazabilidad y verificación.
      - `specs/002-partido-en-vivo-pizarra-preparacion/`:
        - `spec.md`: Unificación de pizarra única en Partido en Vivo y Preparación, conmutador de rival por defecto oculto y blindaje de leyenda.
        - `plan.md`: Arquitectura técnica de actualización sobre el mismo SVG y persistencia en IndexedDB.
        - `tasks.md`: Verificación de tareas y paso de tests al 100%.
      - `specs/003-catalogo-tarjetas-filtros-ejercicios-f7/`:
        - `spec.md`: Tarjeta en rejilla Claude con acciones rápidas, filtros multidimensionales F7 y biblioteca local-first.
        - `plan.md`: Diseño de componentes de tarjeta, delegación de eventos e integración con el planificador de sesiones.
        - `tasks.md`: Verificación de tareas y paso de tests al 100%.

### 21. Entrega v61 (01/10/2026) — Desbloqueo y Flujo Integral de Preparar Partido (Spec 004)

1. **Desbloqueo Total de la Interfaz en Preparación (`#preparacion`):**
   - **Diagnóstico de la Causa Raíz:** En `js/app.js`, la función `openPreparacionEditor(matchId)` contenía la condición invertida `if (!document.body.classList.contains('cb-redesign-active')) $('#preparacion-list').classList.add('hidden');`. Bajo el modo rediseño Claude (`cb-redesign-active`), la lista de partidos `#preparacion-list` nunca recibía la clase `hidden`, manteniéndose en el DOM con `display: grid` y empujando el editor `#preparacion-editor` varios cientos de píxeles por debajo del fold visible. Parecía que el botón "Preparar" no hacía nada.
   - **Solución Implementada:**
     - `openPreparacionEditor` ahora oculta incondicionalmente `#preparacion-list` (`$('#preparacion-list').classList.add('hidden')`), muestra `#preparacion-editor` (`$('#preparacion-editor').classList.remove('hidden')`), añade la clase `.is-editing` al contenedor `#preparacion` y ejecuta `window.scrollTo({ top: 0, behavior: 'instant' })`.
     - En `css/claude-partido.css` se agregaron reglas de alta especificidad con `!important` para que `#preparacion-list` quede oculto bajo cualquier circunstancia cuando el editor esté activo (`body.cb-redesign-active #preparacion #preparacion-list.hidden`, `body.cb-redesign-active #preparacion.is-editing #preparacion-list`, y el selector de árbol `:has(#preparacion-editor:not(.hidden)) #preparacion-list`).

2. **Acceso Inmediato a Preparar sin Fricción de Convocatoria Previa:**
   - Anteriormente, los partidos sin convocatoria manual solo ofrecían `[Convocar y preparar]`, lo cual expulsaba al entrenador fuera de la pestaña hacia el módulo Convocatorias.
   - Se añadió el botón directo `[Preparar partido]` en las tarjetas de partidos sin convocatoria en `renderPreparaciones()`.
   - Se implementó la función `ensureCallupForMatch(match)`: si el partido no dispone de convocatoria en IndexedDB, la crea automáticamente con todos los jugadores disponibles de la plantilla activa y continúa directamente a la apertura del editor táctico en milisegundos.

3. **Auto-población Inteligente del 7 Inicial (`prepBuildTeam`):**
   - Anteriormente, al abrir un partido nuevo sin preparación previa, los 6 puestos de campo quedaban vacíos (`playerId: ''`), obligando al usuario a desplegar 6 selects o imposibilitando guardar la alineación.
   - `prepBuildTeam(formation, keeperId)` ahora auto-asigna de forma inteligente al portero y a los 6 jugadores de campo según compatibilidad posicional y disponibilidad, entregando una pizarra táctica lista para usar, modificar o guardar de inmediato.

4. **Navegación Fluida, Botones de Retorno y Cierre de Popups:**
   - Se añadió el botón `[← Volver a partidos]` (`#prep-back-head`) en la cabecera superior de `#preparacion-editor`, además del botón `#prep-back` en las acciones inferiores.
   - Ambos botones invocan `closeEditor()`, que retira `.is-editing`, repinta la lista de partidos con los estados actualizados (`✓ Preparado` / `Sin preparar`) y hace scroll suave al inicio.
   - Se blindó el popup táctico flotante `#prep-popup` con eventos de cierre seguro mediante clic exterior y tecla `Escape`.
   - Se añadió un botón directo `[Ir a Preparación de partido]` en el estado vacío de Partido en vivo (`#partido`) y botones `[Preparar]` directos en el Calendario.

5. **Especificación SDD y Tests:**
   - Carpeta de especificación formal `specs/004-preparar-partido-flujo-y-editor/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de tests en `tests/preparacion-flujo.test.js` verificando la eliminación de la condición limitante, auto-creación de convocatoria, auto-asignación de 7 jugadores, presencia de botones de retorno y exportación de API.
   - Batería de 610 tests pasando al 100% y `npm run check` verificado sin errores.

### 22. Entrega v62 (01/10/2026) — Ampliación de Pizarra Táctica de Cambios y Corrección de Desplegables de Nombres (Spec 005)

1. **Ampliación de la Pizarra Táctica en el Plan de Cambios (`#prep-board`):**
   - **Diagnóstico:** En la vista de preparación (`#preparacion`), la cuadrícula `.cbx-prep-editor-layout` reservaba `1.15fr` a los controles y solo `0.95fr` al campo, imponiendo además un tope rígido de `max-width: 420px;` en `.board-wrap` y `max-width: 440px;` en `#prep-board`. En pantallas de escritorio y portátiles, la pizarra se apreciaba diminuta respecto al espacio disponible.
   - **Solución Implementada:**
     - En `css/claude-partido.css`, la cuadrícula se reestructuró a `grid-template-columns: minmax(300px, 360px) minmax(0, 1fr); gap: 24px;`, dando prioridad y protagonismo completo a la pizarra táctica.
     - `.board-wrap` y `#prep-board` se ampliaron a `max-width: 640px;` con `padding: 12px` y `border-radius: 20px;`, ganando más de un 120% en superficie visual y permitiendo que fichas, dorsales y nombres tácticos se lean con máxima claridad.
     - En `Partido en vivo` (`#partido`), se amplió asimismo `.board-wrap` a `max-width: 600px;`.
     - **Botón de Ampliación de Pizarra (`#prep-full-btn`):** Se añadió el botón `⛶ Ampliar pizarra` en la barra táctica de preparación. Al pulsarlo, abre `#prep-lightbox` con el visor de alta resolución `#prep-board-full` a escala completa (`min(92vw, calc(100dvh - 10rem))`).

2. **Corrección de Nombres Cortados en Desplegables de Cambios y Puestos:**
   - **Ajuste de Puestos (`#prep-slots`):** Anteriormente en `.cbx-prep-slots-details .live-tactics-slots` se empleaba `grid-template-columns: repeat(2, minmax(0, 1fr))`, lo que dejaba apenas ~180px por selector y provocaba que nombres con suplencia (`12 Alejandro Pedrós (Suplente)`) aparecieran cortados. Se transformó a `grid-template-columns: 1fr;` con selectores a ancho completo (>580px útiles), tipografía aumentada a `13.5px`, `font-weight: 600`, `min-height: 42px`, `text-overflow: ellipsis` y formateo `${dorsal} · ${nombre}`.
   - **Popup Táctico Flotante (`#prep-popup`):** Se amplió el ancho calculado en JavaScript de `240px` a `Math.min(340, window.innerWidth - 24)`, con `min-width: 320px !important;` y selectores cómodos de 44px de altura.
   - **Modal de Cambios de Calendario (`#calendar-substitutions-v2-dialog`):** Se amplió la ventana modal de `560px` a `min(820px, calc(100% - 2rem))` y se maquetaron las filas de sustitución (`Quién sale`, `Quién entra`, cambios de posición y observaciones) a doble columna ancha de ~360px útiles cada una con fuente de `13.5px`, garantizando que todos los nombres y dorsales quepan completos.

3. **Especificación SDD 005 y Tests Automatizados:**
   - Carpeta formal en `specs/005-pizarra-cambios-tamano-desplegables/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas en `tests/cambios-pizarra-desplegables.test.js` verificando el límite de 640px en la pizarra, maquetación a 1 columna de `#prep-slots`, dimensiones de popup a 340px y modal de calendario a 820px.
   - Batería de **614/614 tests pasando al 100%** y `npm run check` totalmente limpio.

### 23. Entrega v63 (01/10/2026) — Pizarra Hero de 640px en Pantallas Estándar y Desplegables de Puestos Siempre Visibles (Spec 006)

1. **Pizarra Hero de 640px en Pantallas Portátiles y Estándar (1024px):**
   - **Diagnóstico de Causa Raíz (`media_1790858964644.png`):** En portátiles MacBook (resolución viewport 1024×886px), con la barra lateral de 220px, el ancho disponible en `#preparacion` es de ~768px. Al estar el breakpoint en `@media(max-width: 900px)`, la pantalla de 1024px activaba la maquetación de 2 columnas (`minmax(300px, 360px) minmax(0, 1fr)`). La columna de controles consumía 360px a la izquierda, forzando a la columna de la pizarra a reducirse a escasos ~330px-360px y haciendo que el campo se viese comprimido.
   - **Solución Implementada:**
     - En `css/claude-partido.css`, `.cbx-prep-editor-layout` se estableció por defecto (< 1280px) a una sola columna centrada con ancho máximo de 720px (`grid-template-columns: 1fr; max-width: 720px; margin: 0 auto;`).
     - Esto permite que `.cbx-prep-pitch .board-wrap` y `#prep-board` alcancen su tamaño hero completo de **640px × 640px** en cualquier portátil, tablet o pantalla estándar, multiplicando por más de 3.1 su superficie visual útil respecto a los 360px anteriores.
     - En pantallas ultra-anchas (`@media(min-width: 1280px)`), se activa la doble columna con `grid-template-columns: minmax(560px, 640px) minmax(360px, 1fr); max-width: 1180px;`, garantizando que la pizarra nunca descienda de 560px-640px.
     - En `js/app.js` (`arrangeClaudePrepEditor`), se antepuso la pizarra en el orden del DOM (`layout.append(pitch, controls)`), de modo que el campo táctico se presenta de inmediato como elemento estelar.

2. **Desplegables de Puestos Permanentemente Visibles («los desplegables ya no salen»):**
   - **Diagnóstico de Causa Raíz:** En la versión anterior, los 7 selectores de puesto (`#prep-slots`) se envolvieron dentro de un `<details class="cbx-prep-slots-details">` con `details.open = prepDraft.some(pos => !pos.playerId)`. Debido a que el sistema auto-asigna a los 7 titulares de inicio, `details.open` evaluaba a `false`. El acordeón aparecía cerrado por defecto (`▶ Elegir jugadores y cambiar posiciones`), ocultando totalmente los 7 desplegables de la vista del usuario.
   - **Solución Implementada:**
     - Se eliminó el elemento `<details>` plegable y su atributo `open` condicional.
     - Los desplegables se alojan en un contenedor abierto y permanente `<section class="cbx-prep-slots-details cbx-prep-slots-panel panel">` con encabezado claro (`<h4>Elegir jugadores y cambiar posiciones</h4><p>...</p>`), antepuesto en `controls` (`controls.prepend(slotsPanel)`).
     - Los 7 selectores quedan siempre desplegados, accesibles e inmediatamente visibles sin requerir clics previos.
     - Se maquetó `.live-tactics-slots` con cuadrícula adaptativa `grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px;`. En el contenedor de 640px forma 2 columnas holgadas de ~300px por selector, permitiendo leer dorsales y nombres completos sin solapamientos ni truncamientos, y adaptándose a 1 columna en pantallas móviles (<580px). Los suplentes se expanden a ancho completo (`grid-column: 1 / -1`).

3. **Especificación SDD 006 y Validación de Calidad:**
   - Carpeta formal en `specs/006-pizarra-hero-640px-desplegables-visibles/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas actualizada en `tests/cambios-pizarra-desplegables.test.js` verificando el layout de 1 columna por defecto, dimensiones de 640px, ausencia de `<details>` plegables y orden `pitch` antes de `controls`.
   - **614/614 tests pasando al 100%** y `npm run check` con cero errores.

### 24. Entrega v64 (01/10/2026) — Partido en Vivo: Pizarra Táctica Hero de 640px y Controles Homogeneizados (Spec 007)

1. **Pizarra Táctica Hero de 640px en Partido en Vivo y Vista Delegado (`#live-tactics` y `#delegate-tactics`):**
   - **Diagnóstico de Causa Raíz:** En `#partido`, `.cbx-live-main` imponía una cuadrícula fija de 3 columnas (`grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr)`). En ordenadores portátiles estándar (pantallas de 1024px MacBook con sidebar de 220px), cada columna quedaba constreñida a escasos ~230px. Además, `@media(max-width: 1100px)` forzaba 2 columnas, impidiendo que la pizarra alcanzase el protagonismo visual y operativo de 640px validado en Preparación.
   - **Solución Implementada:**
     - En `css/claude-partido.css`, `.cbx-live-main` se estableció por defecto (< 1280px) a 1 sola columna centrada de hasta 720px (`grid-template-columns: 1fr; gap: 18px; align-items: start; max-width: 720px; margin: 0 auto;`), eliminando la regla limitante de 1100px.
     - En pantallas ultra-anchas (`@media(min-width: 1280px)`), se organiza en 3 columnas holgadas con la pizarra reservada en `minmax(560px, 640px)` y los cambios/dashboard en `minmax(340px, 1fr)` y `minmax(280px, 1fr)`.
     - `#live-tactics .board-wrap` y `#delegate-tactics .board-wrap` se ampliaron a `max-width: 640px`, padding generoso de `12px`, border-radius de `20px` y fondo unificado `#155438`.
     - Los estilos del campo `.tac-field` (`fill: #205f43;`), aros de fichas (`stroke: #cbd5e1; stroke-width: .6;`) y dorsales (`fill: #0b2d20;`) quedaron 100% homogeneizados con la experiencia de Preparación.

2. **Herramientas Tácticas y Desplegables de Puestos Siempre Visibles en Directo:**
   - **Diagnóstico de Causa Raíz:** En `arrangeClaudeLiveBoard`, las herramientas interactivas (`#live-tactics-tools`) y los 7 puestos por posición (`#live-tactics-slots`) se envolvían dentro de un acordeón `<details class="cbx-live-board-options">` cerrado por defecto (`▶ Herramientas y asignación por puestos`), forzando al entrenador y al delegado a desplegarlo manualmente en cada refresco.
   - **Solución Implementada:**
     - Se reemplazó el contenedor `<details>` por un panel abierto permanente `<section class="cbx-live-board-options cbx-live-slots-panel panel">` con encabezado descriptivo claro.
     - La barra de herramientas tácticas (`.live-tactics-tools`: selección, balón, 5 tipos de flecha, goma y limpiar) queda permanentemente visible e interactiva inmediatamente debajo de la pizarra táctica.
     - Los 7 selectores de puesto (`#live-tactics-slots`) se organizan mediante la cuadrícula adaptativa `grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px;`, garantizando ~300px por selector para que nombres y dorsales nunca se recorten. Los suplentes se expanden a ancho completo (`grid-column: 1 / -1`).

3. **Popup Táctico Ampliado y Formateo Limpio (`openTacticsPopup`):**
   - Se actualizó `openTacticsPopup` en `js/app.js` para calcular ancho de hasta `Math.min(340, window.innerWidth - 24)` y altura de `130px`.
   - Se formatearon las opciones de titulares y suplentes con el separador canónico `${escapeHtml(x.number ? x.number + ' · ' : '')}${escapeHtml(x.name)}` sin truncamientos ni solapamientos.

4. **Especificación SDD 007 y Validación de Calidad:**
   - Carpeta formal de especificación en `specs/007-partido-en-vivo-pizarra-hero-y-controles/` (`spec.md`, `plan.md`, `tasks.md`).
   - Nueva suite de pruebas en `tests/partido-en-vivo-pizarra-hero.test.js` verificando el layout hero de 640px, ausencia de `<details>` cerrados, dimensiones de popup a 340px y colores tácticos.
   - **618/618 tests en verde al 100%** y `npm run check` con 0 errores de sintaxis.

### 25. Entrega v65 (01/10/2026) — Plan de Partido: Impresión Profesional en Ficha A4 y Explicación Detallada (Spec 008)

1. **Ficha Oficial A4 y Explicación Didáctica del Plan de Partido (`js/print-match-plan.js`):**
   - **Módulo Dedicado de Impresión:** Se implementó `buildMatchPlanHtml(matchOrId, state, options)` y `printMatchPlan(matchOrId, state, options)` integrándose de forma limpia con la infraestructura de impresión `executePrint(html)` de `js/print-session-export.js`.
   - **Cabecera Oficial:** Escudo oficial del club (`state.settings.crest` o `icons/escudo.png`), nombre del equipo (`Unión Viera`), rival (`vs [Rival]`), condición (`Local / Visitante`), jornada / competición, fecha formateada en lenguaje natural, hora de inicio, campo de juego y datos del cuerpo técnico (entrenador y delegado).
   - **Alineación Inicial (0′):** Formación táctica de partida (ej. 1-3-2-1), cuadrícula de los 7 titulares con posición asignada, dorsal en distintivo circular y nombre completo (resaltando el portero con clase e icono `.is-gk`), acompañado de la lista visible de suplentes de inicio en banquillo con dorsal y nombre.
   - **Cronograma Didáctico y Detallado de Sustituciones ("muy bien explicado"):**
     - Desglose cronológico momento a momento (ej. minuto 12′, descanso 25′, minuto 38′...).
     - 🟢 **ENTRA:** Dorsal + Nombre del convocado que ingresa + Posición táctica donde va a jugar.
     - 🔴 **SALE:** Dorsal + Nombre del jugador que descansa al banquillo.
     - 🔄 **REUBICACIÓN:** Jugadores en el campo que rotan de posición interna (ej. central a lateral, mediocentro a punta).
     - 🧤 **PORTERÍA:** Detección y destaque automático del relevo de portero en descanso o tiempo programado.
     - **Foto fija de la ventana:** Resumen explícito de los 7 jugadores que quedan en el césped con su puesto y los suplentes que descansan en el banquillo durante esa fase.
   - **Tabla de Reparto de Minutos Formativos:**
     - Tabla ordenada por dorsal con todos los convocados: dorsal, nombre, posición habitual, rol inicial (titular 0′ / suplente inicio), minutos totales previstos, barra de porcentaje visual del partido y **tramos exactos en el césped** calculados (ej. `0′–12′, 25′–50′`), garantizando transparencia y equidad formativa.
   - **Pautas de Banquillo y Acta para Bolígrafo:**
     - Pautas clave del cuerpo técnico: regla del portero (un tiempo cada uno si hay 2 porteros), gestión de imprevistos / golpes (reemplazo hombre por hombre) y auto-pausa de reloj.
     - Acta de campo con casillas recuadradas para anotar a mano con bolígrafo: resultado final, goleadores / asistencias, incidencias y notas técnicas de Migue.
   - **Soporte de Borradores en Vivo:** Si el entrenador está ajustando momentos en `#preparacion-editor`, el botón de impresión captura el borrador activo (`momentsDraft`, `teamDraft`, `formacionDraft`) sin obligar a guardar previamente.

2. **Puntos de Acceso Omnipresentes en la Interfaz (`js/app.js`, `index.html`):**
   - **En Lista de Preparación (`#preparacion-list`):** Botón `🖨️ Imprimir plan` en **todas** las tarjetas de partidos (tanto preparados como pendientes o sin convocatoria previa con fallback inteligente).
   - **En Banner Principal de Preparación (`#prep-print-banner`):** Botón de acceso directo en la cabecera general de la sección Preparación.
   - **En Cabecera Superior del Editor (`#prep-print-head`):** Botón prominente en la barra superior junto al botón de retorno (`← Volver a partidos`).
   - **En Barra de Acciones del Editor (`#prep-print-current`):** Botón `🖨️ Imprimir plan` junto al botón principal de Guardar.
   - **En Pestaña de Momentos (`#prep-moments`):** Botón `🖨️ Imprimir plan de partido` ubicado junto a «Copiar cambios del reparto automático».
   - **En Calendario (`#calendario`):** Botón `🖨️ Imprimir plan` en cada tarjeta de partido programado.
   - **En Partido en Vivo (`#partido`):** Botón `🖨️ Imprimir plan` en la botonera de acciones del cronómetro en vivo y en la cabecera `.cbx-live-plan`.
   - **Exposición Global:** Registrado en `window.__campobase.printMatchPlan`.

3. **Estilos de Pantalla e Impresión A4 (`css/claude-partido.css`):**
   - Reglas completas para `.cb-print-match-plan-root` y `.cb-print-sheet.cbx-pmp-sheet` (794px × auto, padding 28px 34px).
   - **Overlay de Previsualización en Pantalla:** Configurado con `position: fixed; inset: 0; z-index: 999999; padding: 95px 20px 60px 20px; backdrop-filter: blur(6px);` para que la barra flotante de acciones («Imprimir», «Descargar PDF», «Cerrar») nunca tape ni solape la cabecera del documento.
   - Estilizado de tarjetas de titulares, etiquetas cromáticas para entradas/salidas/reubicaciones/portería, tabla de minutos y cajas de notas para bolígrafo.
   - Configuración `@media print`: fondo blanco eco-ink, eliminación de sombras, márgenes limpios y evitación de saltos de página huérfanos (`page-break-inside: avoid`).

4. **Sincronización PWA y Service Worker (`sw.js`, `index.html`):**
   - Inclusión de `js/print-match-plan.js` y `css/claude-partido.css` en `ASSETS` y en `REVALIDATE_PATHS` con cache-busting para garantizar que los navegadores cliente en GitHub Pages reciban siempre los recursos actualizados sin bloqueos de caché.

5. **Especificación SDD 008 y Validación:**
   - Carpeta formal en `specs/008-plan-partido-impresion-explicada/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas en `tests/print-match-plan.test.js` (6 tests pasando).
   - **624/624 tests pasando al 100%** en `npm test` y verificación sintáctica `npm run check` con 0 errores.

### 26. Entrega v66 (01/10/2026) — Partido en Vivo: Goles por Tipo, Penaltis con Especialistas, Asistencias, Celebraciones y Cronología en Vivo (Spec 009)

1. **Goles por Tipo y Asistencias (`js/app.js`):**
   - **Tipos de gol propio:** Registro asistido con diferenciación explícita entre `De jugada` (`us-play`), `De penalti` (`us-penalty`), `De falta directa` (`us-free`) y `En propia puerta del rival` (`us-own`).
   - **Goles rivales:** Desglose entre `De jugada`, `De penalti`, `De falta` y `En propia puerta nuestra` (`rival-own`), solicitando qué jugador propio cometió la acción fortuita para reflejarlo en el acta sin distorsionar el casillero rival.
   - **Asistencias opcionales:** Selector dinámico de asistentes en goles propios (excluyendo automáticamente al anotador) para alimentar las estadísticas de la plantilla.

2. **Penaltis con Doctrina Táctica y Regla del Portero (`js/app.js`):**
   - **Penaltis a favor con Especialistas Prioritarios:** Lectura en tiempo real de `state.settings.setPieces.penalties`. El lanzador primario y secundario encabezan la lista con insignia visual `🎯 1.º Especialista` y `🎯 2.º Especialista`.
   - **Faltas directas:** Lectura de especialistas de falta (`freeKicksLeft` y `freeKicksRight`) con insignia `⚡ Falta`.
   - **Penaltis en contra con Regla del Portero:** Identificación y aviso automático del portero activo bajo palos (`🧤 Portero bajo palos: [Nombre] [Dorsal]`) según la formación táctica y los cambios en el césped.
   - **Desenlaces de penalti:** Opciones `Gol`, `Parado`, `Fuera` y `Al palo`. Los penaltis fallados (fuera o poste) no incrementan el marcador.

3. **Celebraciones Visuales Enriquecidas (`js/app.js`, `css/claude-partido.css`):**
   - **Celebración `¡GOOOL!`:** Pantalla completa inmersiva con fondo esmeralda semitransparente (`rgba(5, 44, 32, 0.94)`), tipografía heroica Barlow/Outfit, nombre del anotador, marcador actualizado (`X : Y`) y minuto de juego en tiempo real.
   - **Celebración `¡PARADÓN!`:** Pantalla en tono dorado/ámbar (`rgba(120, 53, 15, 0.94)`) reconociendo la parada del meta en penaltis o intervenciones clave.
   - Cierre táctil inmediato al tocar la pantalla o tras 2,8 segundos automáticos.

4. **Cronología Enriquecida y Reversión Inmediata (Deshacer):**
   - Filas de evento con iconos específicos (`⚽`, `🎯⚽`, `⚡⚽`, `🥅`, `❌🎯`, `🧤🚫`, `🧤⚽`, `🟨`, `🟥`, `🩹`, `📋`).
   - Botón directo `✕ Anular` conectado a `removeLiveEvent`: descuenta inmediatamente el gol del marcador (`goalsFor` o `goalsAgainst`), persiste en IndexedDB (`put('timers', state.timer)`) y repinta la vista sin efectos secundarios.

5. **Especificación SDD 009 y Validación:**
   - Carpeta formal en `specs/009-partido-en-vivo-goles-penaltis-eventos-cronologia/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas en `tests/partido-en-vivo-eventos.test.js` (3 tests pasando).
   - **627/627 tests pasando al 100%** en `npm test` y verificación sintáctica `npm run check` con 0 errores.

### 27. Entrega v67 (01/10/2026) — Finalización de Partido, Puntuaciones 1–5 y Resumen para Familias (Spec 010)

1. **Flujo Completo de Finalización de Partido (`finishMatch`, `renderPostMatchSummary`):**
   - **Eliminación del estado vacío abrupto:** Al pulsar «Final del partido» en el 2.º tiempo, el sistema ya no expulsa al entrenador a una pantalla vacía. Se consolida el resultado, se persisten los minutos y asistencias y se activa la vista inmediata de post-partido (`renderPostMatchSummary`) vinculada a `state.recentFinishedMatchId`.
   - **Cabecera Oficial:** Marcador final con distintivo `✓ Partido Finalizado`, resultado `${miEquipo} X : Y ${rival}`, fecha en lenguaje natural, condición (Local/Visitante) y duración total del partido.
   - **Prevención de doble conteo y reversibilidad:** Al finalizar, el recálculo atómico de minutos y asistencia se ejecuta una sola vez. Con `reopenLiveMatch(matchId)`, el entrenador puede restaurar el partido al 2.º tiempo en vivo para corregir incidencias sin duplicar minutos acumulados en las fichas de los jugadores.

2. **Resumen para las Familias y Generador WhatsApp (`js/whatsapp-suite.js`):**
   - **Tarjeta Visual Claude:** Fondo con gradiente esmeralda profundo (`linear-gradient(160deg, #053b24, #124c36)`), textos en blanco puro (`#ffffff !important`) inmunes a personalizaciones de fuente, subtítulo en mayúsculas `RESUMEN PARA LAS FAMILIAS`, marcador hero y lista de goleadores a favor.
   - **Minutos formativos:** Desglose completo de todos los convocados ordenados por dorsal con sus minutos jugados (`1 · Mario Rodríguez (35′) · 9 · Hugo Santana (40′) ...`).
   - **Botón `📲 Enviar resumen por WhatsApp`:**
     - Genera automáticamente el mensaje deportivo mediante `buildWhatsAppMatchFamilySummary()`.
     - Abre WhatsApp (`wa.me/?text=...`) y copia el texto al portapapeles.
     - **Filtro estricto de privacidad:** NUNCA incluye puntuaciones 1–5, notas disciplinarias ni valoraciones técnicas privadas del cuerpo técnico. Incluye mensaje cálido de agradecimiento y deportividad hacia las familias.

3. **Puntuar Convocados (Puntuaciones 1–5):**
   - **Tarjeta con Borde Ámbar Claude:** Maquetada con `border: 2px solid #f59e0b; border-radius: 18px; background: #fff;`.
   - **Aislamiento de permisos:** Disponible exclusivamente para el entrenador (`roleCanUseOwnerFeatures`); el delegado en su vista no puede calificar ni modificar notas.
   - **Botones interactivos de nota 1 a 5 (`.cbx-star-btn`):** Cada convocado dispone de 5 botones táctiles de 34×34px (`1` a `5`). Al pulsar una nota, se resalta en ámbar brillante con sombra.
   - **Guardado y sincronización inmediata:** `Guardar puntuaciones` actualiza `match.ratings`, registra en `player.ratingHistory` y recalcula de inmediato la media individual de temporada de cada jugador.
   - **Opcionalidad sin bloqueo:** Botón `Puntuar más tarde` permite cerrar la vista sin forzar la calificación inmediata, pudiendo calificar más adelante desde el Calendario.

4. **Acciones Operativas Post-Partido:**
   - Botón directo `🖨️ Imprimir plan y acta` para generar el documento oficial en A4.
   - Botón `📅 Ver en Calendario`.
   - Botón `🔄 Reabrir partido` para corregir detalles del acta en vivo si fuera necesario.

5. **Especificación SDD 010 y Validación:**
   - Carpeta formal en `specs/010-finalizacion-partido-puntuaciones-resumen-familias/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas en `tests/partido-finalizacion-resumen-puntuaciones.test.js` (4 tests pasando).
   - **631/631 tests pasando al 100%** en `npm test` y verificación sintáctica `npm run check` con 0 errores.

### 28. Entrega v68 (01/10/2026) — Calendario: Vista Mensual, Puntos Múltiples, Filtros y Lista Integrada (Spec 011)

1. **Vista Mensual con Puntos Simultáneos (`renderClaudeCalendar`):**
   - **Puntos dobles independientes (`.cbx-cal-dots`):** Solucionada la limitación donde un partido y un entrenamiento en el mismo día se anulaban mutuamente. Ahora se renderizan ambos puntos de forma simultánea e independiente: punto rojo (`#c8102e`, `.has-match`) y punto verde (`#10b981`, `.has-training`).
   - **Navegación mensual reactiva:** Botones de mes anterior, mes siguiente y «Hoy» para saltar rápidamente al mes actual sin perder filtros.
   - **Selección de día táctil:** Al pulsar un día del mes, se activa `.is-selected`, mostrando un banner informativo superior (`📅 Eventos del AAAA-MM-DD`) y un botón para volver a «Ver todo el mes».

2. **Barra de Filtros Reactiva (`renderCalendarFilterBar`):**
   - **Chips de filtro:** `Todos`, `Liga`, `Amistosos`, `Torneos` y `Entrenos` con recuentos dinámicos en tiempo real entre paréntesis.
   - **Filtrado instantáneo:** Actualización reactiva sin recargas de página ni pérdida del mes que se está explorando.

3. **Partidos en Directo y Lista Cronológica:**
   - **Partido en juego destacado:** Si un partido está en disputa (`status === 'in_progress'` o fase de partido activa), se resalta en la parte superior con borde rojo brillante, fondo rosado tenue, distintivo animado `🔴 EN DIRECTO` y marcador en vivo.
   - **Próximos eventos ordenados:** Próximos partidos y entrenamientos ordenados cronológicamente (el más cercano arriba).
   - **Historial de jugados y completados:** Agrupados bajo el acordeón desplegable `Jugados y completados`, ordenados en orden cronológico descendente (el más reciente arriba), con marcadores coloreados según victoria (`.win`), empate (`.draw`) o derrota (`.loss`).

4. **Tarjetas de Entrenamientos Integradas (`renderTrainingCalendarCard`):**
   - Tarjetas con franja lateral verde (`border-left: 4px solid #10b981`), fecha desglosada, hora, campo, nombre de sesión y objetivos.
   - Acciones directas integradas: `🖨️ Imprimir sesión`, `📱 WhatsApp` y `Ver sesión`.

5. **Aislamiento de Permisos del Delegado:**
   - El botón `+ Partido` de la cabecera y los botones `Editar` y `Borrar` de las tarjetas de partido se ocultan automáticamente si el usuario tiene rol de delegado (`state.role === 'delegate'`), reservándolos para el entrenador (Migue).

6. **Especificación SDD 011 y Validación:**
   - Carpeta formal en `specs/011-calendario-vista-mensual-filtros-y-navegacion/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas en `tests/calendario-filtros-vista-mensual.test.js` (6 tests pasando).
   - **637/637 tests pasando al 100%** en `npm test` y verificación sintáctica `npm run check` con 0 errores.

### 29. Entrega v69 (01/10/2026) — Ajustes: Personalización Visual Completa, Colores, Fuentes y Presets Fiel a Claude (Spec 012)

1. **Vista Previa del Tema en Directo (`#theme-preview-card`):**
   - Marcador demo interactivo con escudo de muestra, nombres de equipo y rival, resultado demo, lista de convocados y botón de muestra con insignias reactivas.
   - Refleja instantáneamente cualquier ajuste sobre la paleta de colores, tipografía de títulos, fondos o tarjetas sin necesidad de recargar la página ni abandonar la pantalla.

2. **Temas Guardados (Presets) y Asignación Exclusiva para el Partido en Vivo (`#saved-themes-card`):**
   - Colección de presets predefinidos y creados por el usuario con dot de gradiente cromático.
   - Botón directo para aplicar preset al club (`applyThemePreset`).
   - Botón exclusivo `⚡ Usar en vivo` (`setMatchThemePreset`) para asignar un tema específico al partido en directo (`partido` y `delegado`), destacado con insignia roja `#c8102e`.
   - Guardado del tema actual como nuevo preset (`saveCurrentThemePreset`) y eliminación de presets personalizados (`deleteThemePreset`).
   - **Reversión automática:** En `showView`, al entrar a `partido` o `delegado` se activa automáticamente el preset de partido; al regresar a cualquier otra vista se restaura el tema general del club.

3. **Fuente de Títulos y Marcadores (`#title-font-card`):**
   - Tipografía independiente del texto del cuerpo: `Auto`, `Barlow`, `Oswald`, `Bebas Neue`, `Inter`, `Outfit`, `System`, `Technical` y `Classic`.
   - Carga desde Google Fonts e inyección dinámica en `--font-title` y `--title-font`, gobernando marcadores de partidos, cabeceras de paneles y títulos principales.

4. **Colores con Significado (Semáforos) (`#semantic-colors-card`):**
   - Selectores cromáticos individuales para demarcaciones tácticas: Porteros (`gk`), Defensas (`def`), Medios (`mid`), Delanteros (`fw`).
   - Selectores cromáticos individuales para desenlaces de partidos: Victoria (`win`), Empate (`draw`), Derrota (`loss`).
   - Inyección en variables CSS `--sem-gk`, `--sem-def`, `--sem-mid`, `--sem-fw`, `--sem-win`, `--sem-draw`, `--sem-loss`.

5. **Fondos, Tarjetas y Botones Secundarios (`#surfaces-buttons-card`):**
   - Swatches de acceso rápido + color picker libre + sliders de intensidad (0–100%) para fondo general (`appBgHue`, `appBgPct`) y tarjetas (`cardHue`, `cardPct`).
   - Cálculo dinámico de tonalidad mediante `color-mix(in srgb, ${hue} ${pct}%, #ffffff)`.
   - Selectores para títulos de tarjetas (`cardTitle`), fondo y texto de botones secundarios (`btn2Bg`, `btn2Ink`), enlaces de WhatsApp (`waInk`), resultados de temporada (`resInk`), y goles a favor / en contra (barras, fondo y texto con badges interactivos).
   - Botón directo «Restablecer estos colores» (`resetExtendedColors`) para restaurar las superficies recomendadas.

6. **Cabeceras y Botones Principales (`#banners-buttons-card`):**
   - Selectores independientes de fondo y texto de cabeceras (`bannerBg`, `bannerInk`) inyectados en `--bn` y `--bnInk`.
   - Selectores independientes de fondo y texto de botones principales (`btnBg`, `btnInk`) inyectados en `--btn` y `--btnInk`.
   - Detección reactiva de luminancia: si el color de texto elegido es claro, la app adapta automáticamente el fondo y las tarjetas a tonos oscuros para salvaguardar la legibilidad y el contraste.

7. **Especificación SDD 012 y Validación:**
### 30. Entrega v70 (02/10/2026) — Ajustes: Pizarra Táctica Compacta, Personalización de Barra Lateral, Bloques Sólidos y Contraste de Botones (Spec 013)

1. **Pizarra Táctica de Previsualización Compacta y Personalización de Colores (`#tactic-board-colors-card`):**
   - Mini campo SVG interactivo y compacto (280px máx.) orientado exclusivamente a la previsualización cromática en tiempo real (sin menús tácticos innecesarios de formaciones o sistemas).
   - Muestra césped, líneas reglamentarias, 3 fichas de equipo propio (1, 4, 9), 2 fichas de rival (R), balón y flecha táctica discontinua.
   - Controles cromáticos reactivos para Césped (`tbPitch`), Líneas de campo (`tbLines`), Fichas de equipo (`tbTeam`), Fichas de rival (`tbRival`) y Flechas tácticas (`tbArrow`).
   - Botón directo «Restablecer colores de pizarra» (`resetTacticBoardColors`) para volver a los valores estándar de campo.
   - Propagación automática de variables `--tb-pitch`, `--tb-lines`, `--tb-team`, `--tb-rival` y `--tb-arrow` a todas las pizarras del sistema (`#cbx-tactics-pitch-board`, `.live-tactics svg`, `.board-wrap svg`).

2. **Personalización del Menú y Barra Lateral Izquierda (`#sidebar-colors-card`):**
   - Selectores dedicados de fondo de barra lateral (`sidebarBg`) y texto/iconos (`sidebarInk`).
   - Caja de previsualización en directo `#cbx-sidebar-preview-box` que refleja inmediatamente la estética del menú de navegación.
   - Inyección dinámica en `--sidebar-bg`, `--sidebar-ink` y `--sidebar-sub`, desacoplando completamente el lateral del color general de la cabecera.

3. **Corrección de Contraste en Botón «Guardar» y Botones Primarios:**
   - Corrección de la regla CSS destructiva en `styles-redesign.css` que forzaba el texto a negro en elementos `span` bajo `data-has-custom-font-color="true"`.
   - Modificación del botón de muestra en cabecera a `<button class="primary cbx-preview-banner-btn">` con regla de contraste `color: var(--btnInk, #ffffff) !important;`.
   - Garantía de tipografía siempre blanca y brillante en botones primarios y de guardado independientemente del tema activo.

4. **Personalización Directa e Intuitiva de Bloques/Tarjetas:**
   - Swatches con colores sólidos directos (`#ffffff` blanco puro, `#f8fafc` gris suave, `#fef9ee` crema, `#11221b` esmeralda oscuro, `#18181b` grafito) además del color picker libre.
   - Previsualización en tiempo real de bloque/tarjeta dentro de la tarjeta demo de tema (`#preview-card-demo-wrap`).

5. **Especificación SDD 013 y Validación Automatizada:**
   - Documentación completa en `specs/013-ajustes-personalizacion-pizarra-lateral-bloques-botones/` (`spec.md`, `plan.md`, `tasks.md`).
   - Suite de pruebas en `tests/ajustes-pizarra-lateral-bloques.test.js` (7 tests específicos pasando).
   - **649/649 tests pasando al 100%** en `npm test` y verificación sintáctica `npm run check` con 0 errores.

---

### 31. Entrega v71 (02/10/2026) — Corrección de Fuga de Pizarra en Ajustes, Fondo Reactivo Sólido, Previsualización Rica con Marcadores/Botones/Semáforos y Propagación Global de Pizarras

1. **Corrección de Fuga Visual de `#tacticas` (`css/claude-entreno.css`):**
   - **Causa anterior:** En `css/claude-entreno.css` la regla `body.cb-redesign-active #tacticas { display: flex; ... }` no tenía la pseudoclase `:not(.active)`. Al poseer un selector con ID `#tacticas`, anulaba la regla global `.view { display: none; }` de `styles.css`. Por ello, la pizarra táctica completa de sistemas de juego permanecía permanentemente visible sobre la pantalla de Ajustes.
   - **Solución implementada:** Reglas estrictas:
     - `body.cb-redesign-active #tacticas:not(.active) { display: none !important; }`
     - `body.cb-redesign-active #tacticas.active { display: flex; flex-direction: column; ... }`
   - La pantalla de Ajustes solo muestra su propia mini pizarra de previsualización cromática compacta, libre de sistemas de juego y formaciones ajenas.

2. **Fondo de la App Reactivo, Inmediato y Sólido (`css/claude-shell.css`, `styles-redesign.css`, `js/app.js`):**
   - **Causa anterior:** `html:not([data-theme-bg]):has(body.cb-redesign-active) { background: #f4f6f5 !important; }` fijaba el fondo a gris claro e impedía que los selectores de `appBgHue` se vieran. Además, la función `calculatedAppBg` diluía los colores al 12% con blanco, haciendo imperceptibles los colores oscuros seleccionados por el usuario.
   - **Solución implementada:**
     - En `css/claude-shell.css` y `styles-redesign.css` se sincronizó a `var(--bg, var(--cb-surface-bg, #f4f6f5)) !important;`.
     - `applyCustomTheme` aplica directamente el color sólido seleccionado en `appBgHue` (sin dilución artificial innecesaria) y lo inyecta forzosamente en `document.body.style.backgroundColor`, `document.documentElement.style.backgroundColor`, `--bg`, `--app-bg` y `--cb-surface-bg`.
     - Los swatches de `EXTENDED_SWATCH_CONFIGS.appBgHue` se dotaron de colores sólidos y elegantes (`#0a251b`, `#040806`, `#021e12`, `#061021`, `#111827`, `#f4f6f5`, `#ffffff`).
     - El cambio de fondo reacciona al instante sin recarga ni retrasos.

3. **Previsualización Rica e Interactiva en Ajustes (`index.html`, `js/app.js`):**
   - **Marcador en directo con goles a favor y en contra:** Se incorporó un marcador de muestra con contadores numéricos independientes (`#preview-gf-num` y `#preview-ga-num`), barras de progreso cromáticas (`#preview-gf-bar`, `#preview-ga-bar`) y badges estilizados (`#preview-card-gf-badge`, `#preview-card-ga-badge`). Al cambiar los colores de GF o GA, la previsualización refleja exactamente el impacto en el marcador.
   - **Botones de muestra completos:** La tarjeta demo exhibe Botón Primario (`#preview-sample-btn`), Botón Secundario (`#preview-sample-btn2`), Botón WhatsApp (`#preview-sample-wa`) y Resultado de partido (`#preview-sample-res`).
   - **Semáforos de demarcación y desenlaces:** Previsualizadores en tiempo real de Porteros (`gk`), Defensas (`def`), Medios (`mid`), Delanteros (`fw`) y Resultados (Victoria `win`, Empate `draw`, Derrota `loss`).
   - La función `updateThemePreviewBox` sincroniza todos estos elementos en tiempo real según los inputs o el tema guardado.

4. **Propagación Cromática Global a Todas las Pizarras del Sistema (`css/claude-partido.css`):**
   - Se vincularon las clases estándar `.tac-field` (`var(--tb-pitch)`), `.tac-line` y `.tac-area` (`var(--tb-lines)`), `.tac-player circle` (`var(--tb-team)`), `.tac-opponent circle` (`var(--tb-rival)`), `.tac-arrow` (`var(--tb-arrow)`) y `.tac-legend-*` en `css/claude-partido.css`.
   - Modificar los colores en la mini pizarra de Ajustes traslada los cambios armónicamente a las pizarras de entrenamiento, visor de tácticas, tácticas interactivas y partido en vivo.

5. **Integridad de Ejercicios y Batería de Pruebas:**
   - La biblioteca de ejercicios («Mis ejercicios», «+ Ejercicios») se mantiene intacta y completamente validada.
   - 4 nuevos tests añadidos en `tests/ajustes-pizarra-lateral-bloques.test.js` cubriendo:
     - Reglas de visibilidad estricta de `#tacticas:not(.active)`.
     - Fondo reactivo en CSS y soporte sólido en `applyCustomTheme`.
     - Componentes del marcador y semáforos en la previsualización.
     - Selectores de propagación de variables `--tb-*` a `.tac-*`.
   - Total: **653/653 tests pasando al 100%** en `npm test` y 0 errores en `npm run check`.
   - Service Worker actualizado a `-20261002-v71-ajustes-preview-rico-bg-tacticas-fix`.

---

### 32. Entrega v72 (02/10/2026) — Desacoplamiento Total de Botones, Selector de 6 Paneles de Previsualización en Vivo, Eliminación de Verdes Hardcodeados y Sincronización Global de Ajustes

1. **Desacoplamiento Estricto de Tipografía en Botones (`styles-redesign.css`):**
   - **Causa resuelta:** La regla `body.cb-redesign-active[data-has-custom-font-color="true"] span:not(...)` forzaba el texto a oscuro (`--cb-font-custom-color`, `#0f172a`) en botones que contenían texto o spans interiores (como `#manual-refresh` en cabecera o botones primarios y de guardado en formularios), provocando texto negro sobre fondos de botón rojos o esmeralda.
   - **Solución implementada:**
     - Exclusiones estrictas para `:not(button):not(button *):not(.secondary):not(.secondary *):not(#manual-refresh):not(#open-field-mode)` en la regla de fuentes personalizadas del cuerpo.
     - Reglas prioritarias con `!important` para `.primary`, `button.primary`, `button[type="submit"]:not(.secondary)`, `#manual-refresh` y `#cbx-preview-banner-btn` usando `var(--btnInk, #ffffff) !important;`.
     - `#manual-refresh` garantizado con fondo rojo `#c8102e` y texto blanco puro `#ffffff !important;` en `css/claude-hoy.css`.

2. **Selector de 6 Paneles de Previsualización en Vivo en Ajustes (`index.html`, `js/app.js`):**
   - **Causa resuelta:** El usuario debía navegar continuamente entre diferentes pestañas (Hoy, Convocatorias, Plantilla, Partido) para verificar cómo quedaban sus cambios de tema y colores, lo cual no era intuitivo ni ágil.
   - **Solución implementada:**
     - Selector interactivo de pestañas integradas en la tarjeta superior `#theme-preview-card`:
       `[ Marcador & Botones | ⚽ Hoy | 📋 Convocatoria | 🎯 Lanzadores | 👥 Cuerpo Técnico | 📌 Pizarra Táctica ]`
     - 6 paneles fidedignos con visualización inmediata:
       1. `#preview-pane-scoreboard`: Marcador con goles a favor y en contra, botones primarios/secundarios/WhatsApp, tarjeta de muestra y semáforos.
       2. `#preview-pane-hoy`: Banner hero de Hoy con fecha, contadores y bloque de actividades diarias.
       3. `#preview-pane-convocatoria`: Banner de convocatoria, botón «+ Convocatoria», cabecera de partido con hora/rival y fila con dorsal y estado del jugador.
       4. `#preview-pane-lanzadores`: Tarjetas de especialistas de balón parado (Penaltis, Faltas), iconos, badges de 1.er/2.º lanzador y botón de configuración.
       5. `#preview-pane-staff`: Banner de equipo técnico, botón «+ Nuevo», tarjeta con franja de acento, avatar de iniciales y botones de acción.
       6. `#preview-pane-pizarra`: Campo SVG compacto con líneas, fichas de equipo, rivales, balón y flechas tácticas sincronizadas.
     - Delegación de clics en `.cbx-preview-tab-btn` que conmuta instantáneamente el panel visible y resalta la pestaña activa con los colores del botón primario (`var(--btn)` y `var(--btnInk)`).
     - La función `updateThemePreviewBox` y `updateTacticBoardPreviewBox` actualizan los 6 paneles en vivo al mover cualquier control o swatch de Ajustes.

3. **Eliminación Definitiva de Verdes Hardcodeados en Toda la Aplicación:**
   - **Causa resuelta:** Módulos clave contenían gradientes y colores fijos (`#297053`, `#116847`, `#092b21`, `#155438`, `#1a4d34`) que no se adaptaban al elegir temas azules, rojos, oscuros o claros.
   - **Solución implementada:**
     - `css/claude-hoy.css`: Banner `#hoy .today-hero` migrado a `var(--bn, var(--cbx-hero))` y `color-mix(..., #000000)` dinámico. Paneles `.panel` migrados de `#fff` fijo a `var(--cardBg, var(--card, #fff))`.
     - `css/claude-plantilla.css`: Lanzadores y Cuerpo Técnico migrados de `#092b21` / `#116847` a variables dinámicas `--cardBg`, `--btn`, `--bn` y `--ink`.
     - `css/claude-partido.css`: Convocatorias y preparaciones migradas de verdes estáticos a `var(--bn)`, `var(--cardBg)` y `var(--bnInk)`.
     - `css/claude-entreno.css`: Contenedores tácticos `.cbx-tactics-pitch-container` migrados de `#1a4d34` a `var(--tb-pitch)`.
     - `styles-redesign.css`: Paneles y tarjetas `.panel` y `.card` enlazados a `var(--cardBg)` y `var(--cardBorder)`.

4. **Sincronización Global de Fondos de App, Bloques y Pizarra Táctica:**
   - Al seleccionar un color de fondo (`appBgHue`) o bloque (`cardHue`), se activa al 100% de intensidad visible para que el usuario perciba el cambio de inmediato, manteniendo el slider disponible para ajustar la opacidad deseada.
   - Al pulsar un chip de tono predeterminado (Azul Marino, Noche OLED, Rojo Burdeos, etc.), se limpia automáticamente cualquier `appBgHue` residual para aplicar el tema de inmediato.
   - La barra lateral izquierda se adapta por defecto al banner o al color de fondo seleccionado con contraste automático en tipografía (`sidebarInk`).
   - Las pizarras tácticas de toda la app (en vivo, preparación, visor de tácticas, modales y previsualización) adoptan unificadamente `--tb-pitch`, `--tb-lines`, `--tb-team`, `--tb-rival` y `--tb-arrow`.

5. **Pruebas y Validación:**
   - 2 nuevos tests añadidos en `tests/ajustes-pizarra-lateral-bloques.test.js` para las 6 pestañas de previsualización y la eliminación de verdes fijos.
   - **655/655 tests pasando al 100%** en `npm test` y 0 errores en `npm run check`.
   - Service worker actualizado a `campobase-v2.44.0-...-20261002-v72-ajustes-live-preview-completo`.

### 33. Entrega v73 (02/10/2026) — Previsualización Principal al Inicio de Ajustes, Mini-Previsualización Inline en Tarjetas y Reparación Integral de Botones de Hoy y Accesos Rápidos
1. **Reubicación de la Previsualización Principal al Inicio de Ajustes (`#theme-preview-card`):**
   - Se trasladó `#theme-preview-card` a la posición **#1 de Ajustes** (`grid-column: 1 / -1;`), situándose inmediatamente visible antes de cualquier otro panel en cuanto el usuario entra a la pantalla.
   - La tarjeta de previsualización cuenta con 6 pestañas interactivas en vivo (Marcador & Botones, Hoy, Convocatoria, Lanzadores, Cuerpo Técnico, Pizarra Táctica).
   - Se enriqueció la pestaña demo de **«Hoy»** con los bloques de **«Pendiente de hacer»** (con "Falta convocatoria" y "Asistencia pendiente" y sus botones [Abrir]) y **«Accesos Rápidos»** (con los 4 botones: Sesiones, Asistencia, Calendario, Convocatoria), permitiendo comprobar cómo lucen todas las áreas de la pantalla de inicio con los colores configurados.

2. **Mini-Previsualización Inmediata en «Fondos, tarjetas y botones» (`#surfaces-buttons-card`):**
   - En la tarjeta donde se personalizan los fondos, tarjetas y botones secundarios, se integró una caja de vista previa en directo (`#cbx-surfaces-preview-box`) situada justo bajo los selectores de botones secundarios.
   - Ofrece retroalimentación visual al instante sobre cómo cambia una tarjeta con su título, un botón secundario de acción («Abrir»), los botones de accesos rápidos («⚡ Sesiones», «📋 Convocatoria»), el botón de WhatsApp y la píldora de resultados (J1 · 3-1).

3. **Reparación Integral de Botones de Hoy y Accesos Rápidos:**
   - En `css/claude-hoy.css`, `.today-quick button` forzaba `background: var(--cbx-soft) !important;` impidiendo aplicar la personalización de botones secundarios y provocando texto blanco invisible sobre fondo blanco. Se reconfiguró para usar `background: var(--btn2, #ffffff) !important;` y `color: var(--btn2Ink, #0f172a) !important;` con borde `1px solid var(--cardBorder, var(--cbx-line, #cbd5e1))`.
   - `.today-pending button` y `.today-pending .cbx-btn-secondary` adoptan `var(--btn2)` y `var(--btn2Ink)` con tipografía destacada y borde coordinado con la tarjeta.
   - En `css/claude-hoy.css`, se blindó el botón `#logout` («Salir») con `::after` para evitar que aparezca como un cuadro en blanco.

4. **Salvaguarda Automática de Contraste:**
   - En `js/app.js` (`applyTheme` y `updateThemePreview`), se introdujo una comprobación de luminancia relativa (YIQ) que detecta si el fondo y el texto de los botones secundarios tienen contraste insuficiente (< 45). En caso de conflicto (como blanco sobre blanco o negro sobre negro), ajusta automáticamente la tinta a `#0f172a` o `#ffffff` para impedir que el texto quede ilegible o invisible.

5. **Pruebas y Verificación:**
   - Nuevo test añadido en `tests/ajustes-personalizacion-temas-colores.test.js` para asegurar la posición de la previsualización al inicio de Ajustes, la presencia de pendientes y accesos rápidos en la preview de Hoy, la mini-previsualización en `surfaces-buttons-card` y las reglas de `var(--btn2)` en `css/claude-hoy.css`.
   - **656/656 tests pasando al 100%** en `npm test` y 0 errores en `npm run check`.
   - Service worker actualizado a `campobase-v2.44.0-...-20261002-v73-preview-top-hoy-quick-buttons-fix`.

### 34. Entrega v74 (02/10/2026) — Blindaje Responsivo y Fluidez en Vista Móvil (< 760px / iPhone / Android)
1. **Ajustes y Rejilla a Columna Única en Móviles (`styles-redesign.css`):**
   - **Diagnóstico:** La regla `body.cb-redesign-active .settings-grid` forzaba `grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)) !important;` fuera de media queries. En pantallas móviles estrechas (< 380px, como iPhone de 375px/390px o Android de 360px), el ancho mínimo de 380px provocaba un ligero desbordamiento horizontal.
   - **Solución:** Se aplicó `@media (max-width: 760px) { body.cb-redesign-active .settings-grid { grid-template-columns: 1fr !important; gap: 1rem !important; } }`, garantizando una lectura vertical holgada, sin recortes y perfectamente adaptada al 100% del viewport móvil.

2. **Desplazamiento Táctil en Píldoras de Previsualización (`.cbx-preview-tabs`):**
   - Se añadió `flex-shrink: 0 !important;` a `.cbx-preview-tab-btn` y `-webkit-overflow-scrolling: touch !important;` a `.cbx-preview-tabs`, asegurando que las 6 pestañas de previsualización (Marcador, Hoy, Convocatoria, Lanzadores, Staff, Pizarra) se desplacen con suavidad táctil sin comprimir su texto en pantallas pequeñas.

3. **Adaptación de Cabecera de Marcador en Teléfonos (< 480px):**
   - En pantallas ultracompactas, `#preview-scoreboard-header` ajusta sus paddings a `10px 8px` y las píldoras de «A favor» / «En contra» a `padding: 3px 7px; font-size: 11px;`, evitando solapamientos entre escudos, nombres y marcadores.

4. **Pruebas y Verificación:**
   - Test añadido en `tests/ajustes-personalizacion-temas-colores.test.js` para asegurar las reglas móviles de `.settings-grid`, `.cbx-preview-tab-btn` y scroll táctil.
   - **657/657 tests pasando al 100%** en `npm test` y 0 errores en `npm run check`.
   - Service worker actualizado a `campobase-v2.44.0-...-20261002-v74-mobile-settings-grid-responsive-fix`.

### 35. Entrega v75 (02/10/2026) — Eliminación de Tácticas Ficticias / Presets de Prueba en Producción
1. **Eliminación de Tácticas de Prueba Ficticias (`js/app.js`):**
   - **Diagnóstico:** En la sección «Tácticas guardadas» de la Pizarra Táctica, cuando el usuario no tenía tácticas creadas aún, se inyectaban tres tácticas fijas de prueba («Salida ante presión alta vs UD Lomo Verde», «Córner a favor · bloqueo», «Bloqueo bajo con ventaja»), procedentes de una maqueta estática previa, lo cual daba la impresión de datos inventados / prueba aislada.
   - **Solución:** Se eliminó la inyección de `defaultPresets` en `renderClaudeTactics()`. Ahora, si el usuario no tiene tácticas guardadas, se muestra un mensaje limpio de estado vacío indicando que puede diseñar su pizarra y pulsar «Guardar táctica» para verla allí. Si existen tácticas creadas por el usuario, se listan única y exclusivamente sus tácticas reales.
2. **Pruebas y Verificación:**
   - Test añadido en `tests/ajustes-personalizacion-temas-colores.test.js` comprobando que `UD Lomo Verde` ya no aparece y que existe el contenedor de estado vacío limpio.

### 36. Entrega v76 (02/10/2026) — Corrección Cromática de Especialistas (Sin Tinte Rosáceo) y Experiencia de Impresión / PDF en Móvil
1. **Desvinculación Cromática de Especialistas respecto al Botón Principal (`css/claude-plantilla.css`, `index.html`, `js/app.js`):**
   - **Diagnóstico:** En Plantilla -> Especialistas a balón parado (y capitanes), las tarjetas de cada rol («Penaltis», «Faltas», «Córners», «Capitanes») tenían forzado un estilo `background: color-mix(in srgb, var(--cardBg, #ffffff) 92%, var(--btn, #10b981))`. Cuando el usuario configuraba botones rojos o burdeos, las tarjetas se teñían de un color rosáceo/salmón inmutable que ignoraba el color de tarjeta configurado en Ajustes. Asimismo, los badges de 2.º y 3.er lanzador sufrían el mismo tinte.
   - **Solución:** Se eliminó el `color-mix(..., var(--btn))` de `.specialist-item` y de los badges secundarios. Ahora las tarjetas de especialistas usan directamente `var(--cardBg, #ffffff) !important` y su borde `var(--cardBorder, var(--cbx-line, #e2e8f0)) !important`, reflejando exactamente el color de tarjeta elegido por el usuario. Los badges secundarios usan un fondo neutro coordinado `color-mix(in srgb, var(--cardBg, #ffffff) 85%, var(--cardBorder, #e2e8f0))` con el texto en `var(--cardTitle)`.
   - **Previsualización en Directo:** En el panel de previsualización de Ajustes (pestaña «🎯 Lanzadores»), se actualizaron `#preview-sp-card-1` y `#preview-sp-card-2` tanto en su marcado inline como en la reactividad JavaScript de `updateThemePreview()`, mostrando en tiempo real los cambios de color de tarjetas y bordes.
2. **Corrección Integral de la Vista de Impresión y PDF en Móvil (`css/claude-entreno.css`, `css/claude-partido.css`, `js/print-session-export.js`):**
   - **Diagnóstico:** Al abrir la vista de impresión o exportación a PDF (ficha de sesión, ejercicio o plan de partido) en iPhone/Android, el contenedor A4 (`.cb-print-sheet` y `.cbx-pmp-sheet`) tenía un ancho fijo de `794px`, cortando la mitad derecha de la pantalla y desplazando el campo táctico. Además, la barra de acciones flotante colocaba 5 botones en una sola fila horizontal, haciendo que el botón «✕ Salir» desbordara hacia la derecha y quedara completamente fuera del viewport móvil, dejando al usuario bloqueado sin poder cerrar la vista previa.
   - **Solución:**
     - Se añadieron reglas `@media screen and (max-width: 850px)` en `css/claude-entreno.css` y `css/claude-partido.css`.
     - La barra flotante `.cb-print-floating-bar` en móvil se fija en la parte superior (`top: 0; left: 0; right: 0; width: 100%`) con fondo oscuro contrastado (`#0b1e16`) y z-index prioritario (`1000002`).
     - El botón de cierre `.cb-print-btn-close` se colocó arriba del todo (`order: -1; grid-column: 1 / -1; min-height: 44px;`) en rojo llamativo (`#dc2626`) con texto «✕ Salir de la Ficha», siendo 100% visible, accesible y táctilmente cómodo.
     - Se ocultó el botón nativo `🖨️ Imprimir` en móvil (que suele fallar o congelarse en Safari/Chrome móvil) y se dispusieron los botones operativos («📄 Abrir Ficha A4», «📥 Descargar PDF», «📲 Compartir») en una rejilla fluida de 2 columnas.
     - Tanto `.cb-print-sheet` como `.cbx-pmp-sheet` adoptan `width: 100% !important; max-width: 100% !important; min-height: auto !important; height: auto !important; padding: 16px 12px;` con adaptación automática a 1 columna en todas las rejillas internas, diagramas y tablas con desplazamiento táctil horizontal.
3. **Pruebas y Verificación:**
   - **660/660 tests pasando al 100%** en `npm test` y 0 errores en `npm run check`.
   - Service worker actualizado a `campobase-v2.44.0-...-20261002-v76-mobile-print-pdf-specialists-theme-fix`.

### 37. Entrega v77 (03/10/2026) — Corrección de Colores Inmutables, Plan de Partido 2 Páginas, Cálculo 70 min F7, Convocatorias y FAB Móvil
1. **Textos y Dorsales Inmutables en Especialistas y Convocatoria (`css/claude-plantilla.css`, `css/claude-partido.css`, `js/app.js`):**
   - **Diagnóstico:** En Plantilla -> Especialistas y en Convocatoria (jugadores, reparto por puestos y tramos), los textos y dorsales no respetaban el color de fuente (`fontColor`), color de títulos (`cardTitle`) ni los bordes/fondos configurados en Ajustes, mostrándose como textos negros rígidos dentro de casillas blancas.
   - **Solución:**
     - En `js/app.js`, `applyCustomTheme(theme)` ahora inyecta automáticamente `--cbx-ink` a partir de `fontColor` / `cardTitle`, y `--cbx-line` a partir de `cardBorder`.
     - En `css/claude-plantilla.css`, `.specialist-rank-row strong`, `.specialist-item h4` y `.specialist-number` quedan vinculados a `var(--cardTitle, var(--cbx-ink))` y su fondo/borde a `var(--cardBg)` y `var(--cardBorder)`.
     - En `css/claude-partido.css`, `.cbx-callup-person strong`, `.cbx-plan-row > span`, `.cbx-plan-row > b` y `.cbx-plan-change` respetan los colores configurados. En `.cbx-callup-metrics > div` se erradicó el verde `#f0f8f3` fijo, adoptando `var(--cardBg)` y `var(--bg)` adaptables.

2. **Cronograma y Visibilidad de Minutos en Plan de Partido (`styles-redesign.css`, `css/claude-partido.css`):**
   - **Diagnóstico:** Una regla CSS de alta especificidad en `styles-redesign.css` (`body.cb-redesign-active[data-has-custom-font-color="true"] span:not(...)`) forzaba texto negro (`#000000`) sobre todos los spans, provocando que las píldoras oscuras de minutos («MINUTO 17'», «MINUTO 35'», «CRONOGRAMA») quedaran ilegibles (texto negro sobre fondo oscuro).
   - **Solución:** Se protegieron las píldoras y badges en la regla de exclusión de `styles-redesign.css` para `.cbx-pmp-min-pill`, `.cbx-pmp-badge-accent`, `.cbx-pmp-tag-in`, `.cbx-pmp-tag-out`, `.cbx-pmp-tag-move`, `.cbx-pmp-tag-gk`, `.cb-print-floating-bar *` y `.cb-print-sheet *`. En `css/claude-partido.css`, `.cbx-pmp-min-pill` y `.cbx-pmp-badge-accent` adoptan `var(--bn, var(--cbx-hero))` con texto blanco forzado (`#ffffff !important`).

3. **Descarga de PDF de 2 Páginas Completas (`js/print-match-plan.js`, `js/print-session-export.js`):**
   - **Diagnóstico:** El generador de PDF solo guardaba 1 página porque el documento no estaba dividido en elementos de página `.cb-print-page`. `generatePdfBlob` renderizaba el contenedor completo y lo recortaba a los 297mm de la primera página, perdiendo la tabla de minutos y el acta de campo.
   - **Solución:** `buildMatchPlanHtml` divide la ficha en 2 hojas A4 independientes con clases `cb-print-sheet cbx-pmp-sheet cb-print-page cbx-pmp-page-1` y `cb-print-sheet cbx-pmp-sheet cb-print-page cbx-pmp-page-2`. `generatePdfBlob` itera por todos los elementos con `.cb-print-page` y crea páginas secuenciales con `doc.addPage('a4', 'portrait')`, generando un PDF limpio y completo de 2 páginas.

4. **Cálculo de Minutos en F7 y Tramo hasta los 70 Minutos Oficiales (`js/print-match-plan.js`):**
   - **Diagnóstico:** La duración estaba fijada estáticamente a `totalDuration = 50; halfDuration = 25;` en F7. En partidos reales de Alevines con cambios al minuto 50, los cambios sumaban 0 min (50'-50') y el cómputo totalizaba sobre `/ 50'` dejando a los jugadores sin sus minutos reglamentarios.
   - **Solución:** Se implementó detección dinámica de duración y descanso. Si el partido cuenta con tramos superiores a 25 min (como 35' o 50'), `totalDuration` se establece en 70 minutos oficiales (descanso a los 35 min). Los jugadores que entran al minuto 50 disputan el tramo final 50'–70' (20 min) y los porcentajes y sumas reflejan con exactitud los 70 minutos.

5. **Eliminación de Rival Duplicado en Convocatorias ("Huracán A") (`js/app.js`):**
   - **Diagnóstico:** Al guardar una convocatoria desde el formulario (`saveCallup`), si el usuario no tenía el id en el campo hidden del form, se generaba un nuevo `uid()`, duplicando la tarjeta del rival en el listado.
   - **Solución:** `saveCallup` ahora busca previamente si ya existe una convocatoria registrada para ese partido (`state.callups.find(c => c.matchId === match.id)`) y reutiliza su identificador (`existingForMatch.id`). Además, `nextCallups` filtra por `mId !== match.id` y `renderCallups()` ejecuta `deduplicateCallups(callups)` asegurando que nunca se muestre más de una convocatoria por partido.

6. **Sincronización del Plan por Tramos en Convocatoria con la Preparación (`js/app.js`):**
   - **Diagnóstico:** La vista de convocatoria generaba su plan por tramos llamando siempre al algoritmo automático `buildAutoPlan()`, ignorando las sustituciones reales configuradas manualmente por el entrenador en Preparación de partido.
   - **Solución:** En `renderClaudeCallup`, se obtiene la preparación guardada para ese encuentro mediante `prepForMatch(matchId)` y se derivan los tramos, segmentos y rotaciones directamente a partir de sus momentos planificados (`normalizeMoments(prep)`), reflejando con total fidelidad los cambios definidos por el entrenador.

7. **Botón FAB Flotante Independiente en Móvil (`js/print-session-export.js`, `css/claude-entreno.css`):**
   - Se añadió un botón flotante persistente `.cb-print-fab-close` con z-index ultra-prioritario (`2147483647`) fijado en la pantalla que permite salir de cualquier ficha A4 o vista de impresión en dispositivos táctiles en cualquier momento sin depender del scroll.
   - Se verificaron 666/666 tests unitarios y de integración pasando al 100%.


### 38. Entrega v78 (04/10/2026) — Corrección de PDF de Plan de Partido, Rotación Masiva en Alevines (1 a 7 Cambios), Edición de Tramos en Convocatoria y Personalización Visual En Vivo (Especialistas, Dorsales y WhatsApp)

1. **Corrección Definitiva del PDF de Plan de Partido y Motor de Paginación (`js/print-match-plan.js`, `js/print-session-export.js`, `css/claude-partido.css`):**
   - **Diagnóstico:** El PDF de plan de partido se cortaba físicamente a la mitad del minuto 50′ (en la caja de «Relevo bajo palos»). El motivo era doble: en `generatePdfBlob` se aplicaba un recorte rígido `Math.min(imgHeight, 297)` que amputaba cualquier exceso vertical; y la Hoja 1 (`cbx-pmp-page-1`) desbordaba los 297 mm estándar cuando existían 4 o más momentos con múltiples sustituciones apiladas verticalmente.
   - **Solución implementada:**
     - **Paginación dinámica de 2 o 3 hojas:** Si el plan cuenta con `<= 3` ventanas de cambio, se maqueta en 2 páginas (`cbx-pmp-page-1` y `cbx-pmp-page-2`). Si cuenta con `> 3` ventanas, el motor pagina automáticamente a 3 hojas A4 limpias (`cbx-pmp-page-1`, `cbx-pmp-page-1b` y `cbx-pmp-page-2`), repartiendo los momentos y actualizando la numeración del pie a `(Página 1 de 3)`, `(Página 2 de 3)` y `(Página 3 de 3)`.
     - **Soporte de rotación masiva en Alevines (de 1 a todos los jugadores):** En fútbol 7 / Alevines las sustituciones son volantes y reglamentariamente un entrenador puede sustituir desde 1 jugador hasta el bloque completo de 7 a la vez. Cuando un momento tiene 4 o más cambios simultáneos, se asigna la clase `.is-multi-changes`, maquetando los pares de sustitución en una rejilla fluida de 2 columnas para no desbordar la hoja.
     - **Escalado proporcional preventivo en `generatePdfBlob`:** Se eliminó el truncado forzado por un escalado matemático `if (imgHeight > 297) { const scaleFactor = 297 / imgHeight; ... }`, garantizando que ningún texto, caja ni milímetro de contenido sea recortado al generar el PDF.

2. **Cálculo de Minutos Reales y Edición Interactiva de Tramos en Convocatoria (`js/app.js`, `js/match-moments.js`):**
   - **Diagnóstico:** En la vista de Convocatoria, la tarjeta «Plan por tramos» mostraba «No hay cambios previstos» con barras estáticas de 0′ y 70′ si no se había configurado previamente en Preparación, y no permitía generar o ajustar la rotación desde la propia convocatoria.
   - **Solución implementada:**
     - En `js/app.js`, se implementó `generateAndSaveCallupRotation(callupId, matchId)`, que calcula la rotación equitativa con `buildAutoPlan()`, normaliza y guarda los momentos en la colección `preparaciones`, refresca el estado y actualiza Convocatoria en un solo clic.
     - En la tarjeta `cbx-callup-plan` se incorporó el botón `⚡ Generar rotación equitativa` cuando no hay cambios, y el botón `✏️ Ajustar cambios en Preparación` cuando ya existen, permitiendo una transición fluida sin bloqueos.
     - En `js/match-moments.js`, `normalizeMoments()` se fortaleció para extraer la alineación inicial tanto de `prep.team` como de `prep.moments[0].team`, asegurando coherencia matemática exacta sobre los 70′ en F7 (490 minutos-jugador repartidos equitativamente).

3. **Personalización Cromática Completa y Previsualizaciones En Vivo WYSIWYG (`index.html`, `js/app.js`, `css/claude-plantilla.css`, `css/claude-partido.css`, `css/claude-hoy.css`, `css/claude-entreno.css`):**
   - **Diagnóstico:** El usuario no disponía de previsualizaciones inmediatas para ver cómo cambiaba cada elemento en directo mientras ajustaba colores. Los textos y fondo de 1.er lanzador eran fijos e inmutables, los colores de los dorsales de los jugadores no tenían controles propios, y el botón de WhatsApp tenía colores fijos con `!important` en el CSS que impedían personalizarlo.
   - **Solución implementada:**
     - **Nueva tarjeta de Especialistas y Balón Parado (`#specialists-colors-card`):** Controles independientes para Fondo de 1.er lanzador y capitanes (`--sp-lead-bg`), Texto de 1.er lanzador (`--sp-lead-ink`), Fondo de 2.º / 3.er lanzador (`--sp-sub-bg`) y Texto de 2.º / 3.er lanzador (`--sp-sub-ink`), con su botón de restablecimiento `#cbx-reset-specialists-btn`.
     - **Previsualización en vivo (WYSIWYG) de Especialistas (`#cbx-specialists-preview-box`):** Muestra reactiva instantánea que dibuja una tarjeta de Penaltis con 1.er lanzador (Mateo Moyano, dorsal 7) y 2.º lanzador (Lucas Santana, dorsal 10), reaccionando a cada movimiento del selector de color en tiempo real.
     - **Personalización y Previsualización de Dorsales:** Controles de fondo (`--dorsal-bg`) y texto/número (`--dorsal-ink`), acompañados de la caja `#cbx-preview-dorsal-box` con insignia de muestra en vivo, conectando las insignias de dorsal de Plantilla, Convocatoria y Asistencia a estas variables.
     - **Personalización y Previsualización de WhatsApp:** Controles de Fondo (`--wa-bg`) y Texto (`--wa-ink`) con muestra en vivo reactiva (`#cbx-preview-wa-sample`). Se eliminaron los valores `#053b1d` / `#25d366` fijos con `!important` en `css/claude-hoy.css`, `css/claude-partido.css`, `css/claude-plantilla.css` y `css/claude-entreno.css`, enlazando todos los botones de WhatsApp de la app a las variables configurables.
     - **Integración en `EXTENDED_SWATCH_CONFIGS` y `applyCustomTheme`:** Registro completo con paletas armonizadas, sincronización bidireccional y actualización reactiva inmediata en el DOM.

4. **Verificación y Pruebas Automatizadas:**
   - Creada suite de pruebas unitarias y de integración `tests/pdf-plan-and-live-preview.test.js` con 11 tests cubriendo paginación dinámica (2 y 3 hojas), rotación masiva en 2 columnas, cálculo de minutos reales, botones de tramos en convocatoria, controles en index.html, variables de tema y reglas CSS.
   - **677/677 tests pasando al 100% en `npm test`** y **0 errores en `npm run check`**.


### 39. Entrega v79 (04/10/2026) — Visibilidad de Rival en Pizarras, Desacoplamiento de Color de Fuente sobre Botones con Previsualización En Vivo y Perfeccionamiento del Plan de Partido A4

1. **Visibilidad Inmediata del Rival («Mostrar rival») en Tácticas, Partido en Vivo y Preparación (`js/tactics.js`, `js/app.js`, `css/claude-partido.css`):**
   - **Diagnóstico:** Al alternar el interruptor «Mostrar rival» en la pestaña Tácticas, en Partido en vivo o en Preparación de partido, las piezas del rival no se mostraban o quedaban invisibles debido a drafts inicializados con arreglos `opponent: []` vacíos, SVG sin atributos de contraste explícitos sobre el césped verde oscuro y variables de color sin trazado.
   - **Solución implementada:**
     - En `js/tactics.js` (`renderTacticBoard`), cuando `showOpponent` es activo, si `t.opponent` no está definido o está vacío, se aplica automáticamente la plantilla de adversario oficial (`F11_OPPONENT` o `F7_OPPONENT`), renderizando cada pieza con atributos SVG explícitos: `fill="var(--tb-rival, #1e293b)" stroke="#ffffff" stroke-width="0.9"` y número con `fill="#ffffff" font-weight="900"`.
     - En `js/app.js`, en `renderClaudeTactics()`, si `claudeTacticShowRival` está activo y `claudeTacticDraft.opponent` está vacío, se puebla de inmediato desde `getAspectBoardData(..., true).opponent`.
     - En `js/app.js`, al pulsar `#cbx-toggle-rival-btn`, se conmuta el estado y se asegura que `claudeTacticDraft.opponent` contenga las 7 fichas rivales.
     - En `js/app.js` (`renderTacticsBoardSvg` para Partido en vivo), se incorporó el fallback `oppList = (t.opponent && t.opponent.length) ? t.opponent : LIVE_OPPONENT` con stroke y texto `#ffffff` de alta nitidez.
     - En `js/app.js` (`renderPrepBoard` y `wirePrepEditor` para Preparación de partido), se conectó `prepShowRival` con botones `#prep-toggle-rival-btn` y `#prep-toggle-rival-pill`, sincronizando `aria-pressed`, clases `.active` y repintado de piezas con `stroke="#ffffff"`.
     - En `css/claude-partido.css`, se blindaron selectores para `.tac-opponent circle`, `.live-tactics .tac-opponent circle`, `#cbx-tactics-pitch-board .tac-opponent circle` y `#prep-board .tac-opponent circle`, garantizando visibilidad bajo cualquier tema.

2. **Desacoplamiento del Color de Fuente de la App sobre Botones y Previsualización En Vivo (`styles-redesign.css`, `index.html`, `js/app.js`):**
   - **Diagnóstico:** Al seleccionar un color de texto general de la aplicación (`[data-has-custom-font-color="true"]`), las reglas globales de CSS sobre `span`, `strong`, `h1`-`h6` invadían los botones de la interfaz, sobrescribiendo el color del texto y provocando que botones primarios, secundarios o de WhatsApp quedaran ilegibles. Asimismo, no existía una caja de previsualización en vivo justo al lado o debajo del selector de color de fuente general ni de los botones secundarios.
   - **Solución implementada:**
     - En `styles-redesign.css`, se excluyeron explícitamente todos los botones y sus descendientes de las reglas de fuente personalizada: `:not(button):not(button *):not(.secondary):not(.secondary *):not(.primary):not(.primary *):not(#cb-print-root *):not(.cb-print-sheet *)`.
     - Se reforzaron reglas con máxima especificidad para que los botones primarios utilicen estrictamente `--btnInk`, los secundarios `--btn2Ink` y los botones de WhatsApp `var(--wa-ink, #053b1d)` con fondo `var(--wa-bg, #25d366)`.
     - En `index.html`, se incorporó la caja `#cbx-font-preview-box` justo debajo de los swatches de «Color de fuente / Texto de la app», con muestra tipográfica `#cbx-font-preview-sample` y valor hexadecimal `#cbx-font-preview-val`.
     - En `index.html` (`#banners-buttons-card`), se incorporó la muestra `#cbx-preview-banner-btn2` para previsualizar botones secundarios en vivo.
     - En `js/app.js` (`updateThemePreviewBox`), se conectó la reactividad instantánea para que tanto `#cbx-font-preview-box` como `#cbx-preview-banner-btn2` actualicen sus colores en tiempo real ante cualquier interacción del usuario.

3. **Perfeccionamiento del Plan de Partido A4 Impreso (`js/print-match-plan.js`, `css/claude-partido.css`):**
   - **Diagnóstico:** Los minutos de los jugadores se calculaban erróneamente porque una regla arbitraria reducía la duración a 50′ cuando había cambios antes del minuto 25. En las tarjetas de los 7 titulares iniciales, los nombres se recortaban con puntos suspensivos («Carlos Campil...») debido a `white-space: nowrap; text-overflow: ellipsis`. Además, si se imprimía el plan sin haber guardado cambios en la preparación, los 7 titulares figuraban con 70′ y los suplentes con 0′.
   - **Solución implementada:**
     - En `js/print-match-plan.js`, se eliminó el truncado arbitrario a 50′ o 60′: en Alevines F7 la duración oficial de 70′ (2 x 35′) y en F11 de 90′ (2 x 45′) se preservan íntegramente. Solo se asigna descanso a 25′ si explícitamente existe un cambio al descanso en el minuto 25 exacto y ningún cambio posterior.
     - Si se imprime una ficha sin preparación previa guardada pero habiendo suplentes disponibles, el sistema deriva automáticamente una rotación equitativa mediante `buildAutoPlan()`, garantizando que todos los jugadores convocados figuren con minutos reales y justos en la tabla y en el cronograma.
     - Si existe una preparación guardada por el entrenador con 0 sustituciones, se respeta fielmente su decisión indicando con claridad en el cronograma que los titulares disputarán el partido completo.
     - En `css/claude-partido.css` (`.cbx-pmp-starter-name`), se eliminó `white-space: nowrap; text-overflow: ellipsis;` y se configuró `-webkit-line-clamp: 2` con salto de línea limpio y altura mínima asegurada, permitiendo que nombres completos como «Carlos Campillo» o «Alejandro Pedrós» se lean íntegramente en 2 líneas sin recortar ni un solo carácter.
     - En `js/print-match-plan.js`, se implementó la función auxiliar `getPrevMoment(m)` para calcular sin desfases de índice las diferencias de cada ventana entre la Hoja 1 y la Hoja 2.

4. **Verificación y Regresiones Cero:**
   - **677/677 tests unitarios y de integración pasando al 100%** en la suite de Node.js (`npm test`).
   - **0 errores de sintaxis** en `npm run check`.
   - Cero regresiones en cronómetro de partido en vivo, marcador, goles, incidencias, actas ni valoraciones.


### 40. Entrega v80 (04/10/2026) — Sistema de Personalización Cromática Contextual (Tuerca ⚙️ In-Context), Visibilidad Completa de Rival en Pizarra en Vivo y Tácticas, y Blindaje de Contrastes en Dorsales y Botones de WhatsApp

1. **Ajuste de Colores In-Context con Botón de Tuerca ⚙️ («en absolutamente todo») (`index.html`, `js/app.js`, `css/claude-partido.css`):**
   - **Solicitud del usuario:** *"Creo que es mejor que cada cosa tenga su botón de ajustar colores de fondo y fuentes con un botón de tuerca de ajustes al lado, así mientras cambio lo veo, pero en absolutamente todo"*.
   - **Solución implementada:**
     - En `index.html`, se incorporó el diálogo nativo accesible `<dialog id="cbx-quick-color-dialog">` con cabecera dinámica, cuerpo interactivo de ajuste, botón de restablecimiento contextual y botón de cierre («✓ Listo»).
     - Se crearon e integraron botones de tuerca `.cbx-context-gear-btn` en las cabeceras y tarjetas operativas de todas las pantallas de la aplicación:
       - **Hoy:** Cabecera principal (`data-gear-target="banners"`).
       - **Plantilla:** Cabecera de plantilla para dorsales (`data-gear-target="dorsales"`).
       - **Lanzadores y Especialistas:** Encabezado de la tarjeta de lanzadores y capitanes (`data-gear-target="specialists"`).
       - **Cuerpo Técnico:** Tarjeta de cuerpo técnico (`data-gear-target="whatsapp"`).
       - **Convocatorias:** Cabecera de sección y cada tarjeta de convocatoria individual junto al contador y botón de WhatsApp (`data-gear-target="dorsales"` y `data-gear-target="whatsapp"`).
       - **Partido en Vivo:** Cabecera de partido (`data-gear-target="live"`) y cabecera de la pizarra táctica en vivo (`data-gear-target="tactic-board"`).
       - **Tácticas:** Encabezado de la pizarra táctica de Claude (`data-gear-target="tactic-board"`).
       - **Preparación, Calendario, Asistencia, Ejercicios y Sesiones:** Cabeceras de sección para banners y botones de acción (`data-gear-target="banners"`).
     - En `js/app.js`, se implementó `openQuickColorDialog(targetKind)` con soporte completo para:
       - `dorsales`: Fondos de círculo (`dorsalBg`) y números (`dorsalInk`) con swatches de clubes y previsualización en vivo de dorsales 7 y 10.
       - `whatsapp`: Fondo (`waBg`) y texto/icono (`waInk`) con muestra interactiva de botón de WhatsApp a técnico y convocatoria.
       - `specialists`: Distintivos de 1.er lanzador/capitán (`spLeadBg`, `spLeadInk`), 2.º lanzador/suplente (`spSubBg`, `spSubInk`) y dorsal.
       - `tactic-board`: Césped (`tbPitch`), líneas (`tbLines`), fichas de tu equipo (`tbTeam`), rival (`tbRival`) y flechas (`tbArrow`) con muestra de mini-campo táctico.
       - `live`: Botones de gol a favor (`gfBg`, `gfInk`) y gol en contra (`gaBg`, `gaInk`).
       - `banners`: Fondos y textos de cabecera (`bannerBg`, `bannerInk`), botones primarios (`btnBg`, `btnInk`) y secundarios (`btn2Bg`, `btn2Ink`).
     - **Reactividad instantánea sin recarga ni cierre del selector:** Los cambios sobre los `<input type="color">` y swatches disparan inmediatamente `updateThemeProperty()`, actualizando las variables CSS en `:root` y `body`, la vista que se encuentra abierta de fondo y la previsualización dentro del modal en tiempo real.

2. **Visibilidad Total y Alternancia del Rival en Partido en Vivo y en Tácticas (`js/app.js`, `js/tactics.js`, `css/claude-partido.css`):**
   - **Diagnóstico:** En la pizarra de Partido en vivo faltaba el botón visible de «Mostrar rival» en cabecera y el intento de renderizarlo lanzaba un error de referencia `LIVE_OPPONENT is not defined`. En Tácticas, el draft no sincronizaba el oponente al alternar el botón.
   - **Solución implementada:**
     - En `js/app.js`, se importó `LIVE_OPPONENT` desde `./live-tactics.js`.
     - En la pizarra de Partido en vivo, se ubicaron botones destacados `.live-rival-btn` tanto en el encabezado principal (junto a «⛶ Ampliar») como en la barra de selección de sistema y selector de táctica (`#${sc.p}-toggle-rival-head-btn` y `#${sc.p}-toggle-rival-btn`), sincronizados automáticamente con el estado `liveTacticsShowOpponent` y con etiquetas reactivas («👥 Mostrar rival» / «👥 Ocultar rival»).
     - En `wireTacticsBoard(sc)`, se conectó la escucha y refresco inmediato del SVG tanto en la vista estándar como en la ampliada.
     - En Tácticas (`wireEvents`), se corrigió el evento `#cbx-toggle-rival-btn` para inicializar el draft completo si aún no existía y poblar `claudeTacticDraft.opponent` desde `getAspectBoardData(..., true).opponent`.
     - En `css/claude-partido.css`, se blindaron las fichas rivales `.tac-opponent circle` con borde blanco nítido (`stroke-width: 1.1px`) y filtro `drop-shadow(0 1px 2px rgba(0,0,0,0.45))` para que resalten con alto contraste sobre cualquier tono de césped.

3. **Protección de Contraste en Dorsales y Botones de WhatsApp (`styles-redesign.css`, `css/claude-partido.css`, `css/claude-plantilla.css`):**
   - **Diagnóstico:** Los números de los dorsales en Convocatoria y Plantilla se volvían negros sobre fondos oscuros debido a reglas de `data-has-custom-font-color="true"` sobre etiquetas `span`, y el botón de WhatsApp de Cuerpo técnico forzaba texto en rojo oscuro (`var(--cbx-hero)`) sobre fondo verde.
   - **Solución implementada:**
     - En `styles-redesign.css`, se excluyeron explícitamente de las reglas globales de tipografía: `.cbx-callup-number`, `[data-sp-dorsal]`, `.preview-sp-dorsal-circle`, `.dorsal-badge`, `.player-dorsal`, `.specialist-rank`, `.specialist-number`, `.staff-wa-btn`, `[class*="open-whatsapp"]`, `.cbx-context-gear-btn` y fichas tácticas.
     - En `css/claude-partido.css`, se garantizó `color: var(--dorsal-ink, var(--bnInk, #ffffff)) !important;` y `background: var(--dorsal-bg, var(--bn, var(--cbx-hero, #0a251b))) !important;` para `.cbx-callup-number`.
     - En `css/claude-plantilla.css`, `.staff-wa-btn` utiliza estrictamente `color: var(--wa-ink, #053b1d) !important;` y `background: var(--wa-bg, #25d366) !important;`.

4. **Preservación Rigurosa y Verificación Automatizada:**
   - Se mantuvo íntegro y sin alteraciones el motor de impresión de Plan de Partido A4, confirmado como óptimo por el usuario (*"la impresión está bien"*).
   - Se preservó el cronómetro en directo, silbato, cálculo de minutos, goles, eventos y sustituciones sin ninguna alteración ni riesgo de regresión.
   - **680/680 tests unitarios y de integración pasando al 100% en `npm test`**.
   - **0 errores de sintaxis en `npm run check`**.

### Sesión 04/10/2026 (13:50) - Tuerca Superior Discreta, Blindaje de Textos en Banners y Configurador Global Multi-Pantalla

1. **Tuerca Superior Discreta en la Barra de Navegación (`index.html`, `css/claude-partido.css`, `js/app.js`):**
   - **Requerimiento del usuario:** Sustituir las tuercas grandes con fondo blanco dentro de los banners por una única tuerca gris arriba sin fondo que configure los colores de absolutamente todo lo que se ve en cada pestaña y subpestaña y lo guarde permanentemente.
   - **Solución implementada:**
     - En `index.html`, se ubicó el botón `<button type="button" id="topbar-quick-color-btn" class="topbar-gear-btn" title="Personalizar colores de la aplicación" aria-label="Personalizar colores">⚙️</button>` en la barra superior `#cbx-header-actions` junto al botón de cierre de sesión.
     - En `css/claude-partido.css`, se definió `.topbar-gear-btn` como icono minimalista gris (`color: #94a3b8; background: transparent; border: 0; font-size: 21px; padding: 4px 6px;`) con animación sutil al hover (`transform: rotate(30deg) scale(1.15)`).
     - Se eliminaron todos los botones de tuerca invasivos dentro de los banners (`.cbx-context-gear-btn`), y se forzó `display: none !important;` en CSS para evitar cualquier visualización residual.
     - En `js/app.js`, se conectó la delegación de eventos al hacer clic sobre `#topbar-quick-color-btn`.

2. **Blindaje Definitivo de Textos en Cabeceras y Banners (`styles-redesign.css`, `css/claude-plantilla.css`, `css/campobase-diseno.css`):**
   - **Diagnóstico:** Los textos y títulos dentro del banner rojo de Plantilla ("EQUIPO", "PLANTILLA") y la barra superior de cuerpo técnico se teñían de negro cuando el usuario seleccionaba tipografía negra personalizada en los ajustes de la aplicación, porque las reglas de `[data-has-custom-font-color="true"]` sobreescribían los encabezados.
   - **Solución implementada:**
     - En `styles-redesign.css`, se añadieron exclusiones de alta especificidad `:not(.cbx-banner *):not(.cbx-banner):not(.plantilla-staff-bar *):not(#plantilla-staff-top *):not(.cbx-plantilla-staff *)` sobre las reglas globales de `body.cb-redesign-active[data-has-custom-font-color="true"]`.
     - Se agregaron reglas explícitas garantizando que `.cbx-banner`, `.cbx-banner h2`, `.cbx-banner .cbx-eyebrow`, `.plantilla-staff-bar`, `.plantilla-staff-title` hereden siempre `var(--bnInk, #ffffff) !important` y `color-mix(in srgb, var(--bnInk, #ffffff) 80%, transparent) !important;`.
     - En `css/claude-plantilla.css` y `css/campobase-diseno.css`, se eliminaron los colores fijos (`#fff` y `rgba(255,255,255,.72)`) y se enlazaron a las variables dinámicas `var(--bnInk, #ffffff)`, `var(--btn)`, `var(--btn2)` y `var(--bn)`.
     - En móviles (`@media (max-width: 700px)`), se cambió `#plantilla .cbx-banner .button-row` de cuadrícula forzada `grid-template-columns: 1fr 1fr;` a `display: flex; flex-wrap: wrap; gap: 8px;`, impidiendo que los botones se deformen en pastillas gigantes.

3. **Configurador Global de Colores Multi-Pantalla con Guardado Persistente (`js/app.js`, `index.html`):**
   - **Navegación por Pestañas:** El diálogo `#cbx-quick-color-dialog` cuenta con selector horizontal de pantallas (`📑 Cabeceras & Botones`, `👥 Plantilla & Dorsales`, `💬 WhatsApp & Equipo`, `📋 Convocatorias`, `⚽ Partido en Vivo`, `📐 Pizarra Táctica`, `🎨 Textos & Tarjetas`).
   - **Detección Automática:** Al pulsar la tuerca gris superior, el diálogo detecta la vista en la que se encuentra el usuario (Plantilla, Convocatorias, Partido, etc.) y abre directamente la sección correspondiente. El usuario puede alternar entre pestañas en el mismo modal sin salir.
   - **Ajustes de Absolutamente Todo:**
     - Banners: fondo y color de texto.
     - Botones: principal y secundario (fondo y texto).
     - Dorsales de jugadores: círculo y número.
     - Lanzadores y capitanes: 1.er especialista y 2.º especialista (fondo y texto).
     - WhatsApp: fondo de botones y color de texto/icono.
     - Partido en vivo: botones de goles (+ Gol Nuestro y + Gol Rival) y marcador.
     - Pizarra táctica: césped, líneas, fichas de tu equipo, fichas del rival y flechas/trazos.
     - General: color general de texto de la app, fondo de tarjetas, títulos de tarjetas y fondo global.
   - **Guardado Permanente:** Botón «💾 Guardar colores» que llama a `put('settings', state.settings)` para persistencia inmediata en almacenamiento local y sincronización en la nube, con feedback visual vía `toast`.

4. **Verificación Automatizada:**
   - 680/680 tests unitarios y de integración pasando con éxito en `npm test`.
   - 0 errores en `npm run check`.
   - Sin alteraciones en el motor de impresión de planes de partido ni en el temporizador/silbato de partido en vivo.




### Sesión 05/10/2026 — Personalización detallada validada y presentación visual de ajustes

- Miguel valida la prueba aislada y autoriza explícitamente fusionar en main y publicar en producción.
- SDD: `specs/016-controles-colores-por-componente/` y `specs/017-ajustes-visuales-publicacion/`.
- Controles de colores efectivos por componente, con nombres y explicaciones, búsqueda, bordes, campos, SVG, restauración individual y compatibilidad con preferencias anteriores. Menús lateral, inferior y subpestañas independientes.
- La mejora final afecta únicamente al diálogo de ajustes: navegación visual en tarjetas, filas agrupadas, foco visible, tamaños táctiles y pie accesible. Se mantienen contenido, opciones, valores, listeners, guardado y restauración.
- PWA: build `20261005-ajustes-visuales-detallados`; recursos del configurador precacheados con su versión. Los tests verifican correspondencia entre recursos del HTML y cache sin depender de una fecha histórica.
- Validación: 690 tests pasan, sintaxis correcta; browser smoke de navegación de Equipo, Preparación, Preparar partido persistente y ejercicios pasa. Prueba específica de colores y persistencia en navegador aislado sin escrituras remotas superada.
- No se modifican tablas, RLS, datos reales, bibliotecas, estadísticas, impresión ni motores de partido. La protección de preview sigue limitada a `/campobase-preview/`; producción mantiene su funcionamiento normal.

- Publicación confirmada: PR #92 fusionado (13c8ad5e), CI de PR y main correctos, GitHub Pages completado; producción sirve HTML, CSS y módulo nuevos comprobados. URL: https://miguelperezh.github.io/campobase/.


## 2026-10-05 · Corrección acotada de colores locales y sugerencias
SDD: specs/018-ajustes-locales-rotaciones. Rama fix/ajustes-locales-colores-rotaciones. Controles de cada pantalla sin selector de otras pantallas; navegación compartida accesible desde Ajustes. Selectores por acción evitan recolorear varios botones que comparten ID. Barras GF/GC y capitanes 1/2/3 independientes; banner Tácticas efectivo. Reutiliza buildAutoPlan en memoria para sugerencias, sin sustituir planes ni escribir en un almacén inexistente. Pruebas: sintaxis, 690 tests y navegadores crítico/específico con Supabase bloqueado. Sin cambios de backend, RLS ni datos de producción.


## 2026-10-05 · Elecciones de menú y fichas comunes
SDD019: segundo lanzador responde a fondo/texto de menú y limpia solo los overrides conflictivos cuando el usuario elige un color; no se imponen colores nuevos. Controles antiguos de especialistas escriben en Plantilla. Fichas y clasificación usan selectores comunes en vez de controles por jugador. Hoy muestra únicamente sus elementos y etiquetas. Prueba con overrides anteriores, persistencia y todas las fichas: correcta. Suite 690/690. Entrega únicamente en preview aislada.


## 2026-10-05 · Guardado, impresión y cierre de acceso
SDD020: Guardar recoge la selección final del selector nativo; preview conserva tema local frente a snapshots antiguos. Limpieza acotada de prioridades de color solo para el componente elegido. Impresión de sesiones: portada más dos ejercicios por A4, conserva textos y usa boardPreview vigente de Mis ejercicios. Cierre de sesión limpia marcadores redundantes y muestra acceso sin esperar a la red; SaaS usa cierre local. Validación: 692 tests, sintaxis, navegador aislado y PDF real. Cambios solo en rama fix/ajustes-locales-colores-rotaciones y preview separada; sin cambios de datos, main original ni Supabase.

## 2026-10-05 · Mandato acumulativo de Miguel: personalización y planes
Referencia SDD: specs/016-controles-colores-por-componente, 017-ajustes-visuales-publicacion, 018-ajustes-locales-rotaciones, 019-colores-compartidos-plantilla, 020-guardar-tema-imprimir-sesiones y 021-plan-visual-sesiones-reproductor. Conservar íntegros los bloques validados y las funciones existentes; no imponer colores manualmente para tapar fallos del menú. Cada pestaña y subpestaña configura exclusivamente sus elementos, fondos, fuentes, botones, acentos y estados. Navegación lateral y navegación inferior tienen textos/iconos independientes. Segundo lanzador y segundo/tercer capitán, insignias, Convocatoria y rival, pills del reparto, gráficos GF/GC, banner Tácticas, comunicador y cerrar ejercicio deben responder a sus controles. Fichas comunes: elegir colores una vez afecta a todos los jugadores, sin opciones por jugador. Guardar y recargar conserva elecciones.
Media liga dentro del recuadro. Plan por tramos visual e intuitivo en Convocatorias y Preparación: propuestas según convocados/reparto, parejas exactas entra por sale, cambios simultáneos y movimientos de posición; elegir jugador/barra y recorrer minutos muestra acumulados y total. Propuestas editables y aplicadas solo por acción explícita; conservar titulares y poder recuperar borrador anterior. No guardar automáticamente ni alterar planes existentes.
Sesiones impresas: portada y dos ejercicios por página, portada/frame propio elegido incluido si está guardado como SVG. No añadir tareas a sesiones antiguas arbitrariamente para una prueba; proporcionar selección de ejercicios propios vigentes. Desde sesión preparada, Ver abre el ejercicio y vuelve a la sesión sin romper sus desplegables. Play de MP4 fiable por gesto único en móvil/escritorio; no silenciar fallos ni afirmar que se probaron todos los archivos.
Continuar solo en rama de implementación y preview separada; no publicar nuevos cambios en main original ni escribir producción sin autorización para esa versión. Validación real relacionada, SDD spec/plan/tasks/validation y URL clickable en cada entrega. No volver a auditar Fase 0 ni 2.487 requisitos. Seguridad multiusuario aplazada; sin proyectos de pago ni instalaciones de entorno largo.


### Resultado de SDD021
Visualizador compartido en Convocatorias/Preparación, propuestas remapeadas a titulares elegidos y cambios simultáneos (incluye trece jugadores y redondeo). Selección de barras y minuto con acumulado/total; uso explícito y recuperación del borrador anterior. SVG de portada propia convertido a URL de imagen para PDF; impresión seleccionable de Mis ejercicios vigentes sin tocar sesiones antiguas. Suspender modal de sesión mientras se abre visor propio o catálogo y restaurar DOM/scroll/desplegable al cerrar. Reproductores reciben solo click, no triple touch/pointer/click; Play/pausa sin debounce que ignore gestos, sin toggles desde controles de velocidad. Promesas de carga liberadas tras error/timeout y reintento con fuente compatible cuando procede. Evento close antiguo no vacía un visor recién abierto. Media liga ajustado con geometría y texto multilínea, sin cambiar colores. Validación 697 tests y navegador táctil aislado con MP4/PDF reales; no se afirma validación global de todos los vídeos ni de iPhone físico.

Entrega SDD021: fuente 7c9fed13 y preview abd15e2 subidos a sus repositorios aislados. Paquete exacto probado; GitHub Pages 37365255624 en cola, URL pública aún sirve 2c6bf0a7. No declarar visibles los cambios hasta confirmar despliegue y archivos. Main original verificado 360b2b2dce3cc454a644b5d8fe428ccdc2df8557, sin escrituras Supabase.

## SDD022 · Plan copiable, portada propia y ajustes visuales
Miguel exige copiar el plan visible a Preparación sin regenerarlo, editar jugadores/posiciones/minutos e imprimirlo. Mostrar límites y duración exacta de cada tramo, acumulados y total. Copiar conserva borrador anterior y solo Guardar persiste. Media liga debe caber, con colores del usuario. Portadas propias actuales e históricas no se descartan por directorio ni por ausencia de customBoard. Ajustes: vista previa separada, grupos visuales con nombres y cantidad, muestras de color grandes; conservar todas las opciones, valores y guardado, solo elementos propios de la pantalla. Validación SDD022: 42 tests relacionados y navegador con SVG obtenido del creador real, PDF, copia/edición/impresión y cero escrituras remotas.

### Publicación aislada: comprobar versión real, no parámetros del enlace
Un parámetro revision no selecciona un commit en GitHub Pages. Antes de pedir validación, comprobar workflow exitoso y contenido real de source-commit.txt y archivos corregidos. No afirmar que los cambios están visibles porque se hayan subido al repositorio. Fallo de asignación de runner en deploy legacy: solución preparada con un job que empaqueta y publica en el mismo runner, solo campobase-preview; original y Supabase intactos. La conexión GitHub existente aceptó el archivo sin renovar permisos.


## 2026-10-05 · Plan por tramos y ajustes intuitivos (SDD 023)
Preservar todos los bloques validados y valores de personalización. Dar acceso visible a Plan por tramos desde Preparación, con propuesta, revisión y uso del borrador explicados; consultas rápidas de inicio/descanso/final. La rueda del plan ajusta solo el plan de su propia pantalla. Los menús de colores y fuentes deben mostrar una muestra inmediata junto a cada control y separar ajustes generales de elementos concretos sin eliminar opciones. No publicar estos cambios en main ni producción antes de validación.


## 2026-10-06 · Ventanas de cambios editables (SDD 024)
Mantener los ajustes validados. Permitir intervalos repetidos arbitrarios por jugador, con un relevo que cubre descansos; sumar exactamente 0–5, 10–15 y 20–30 = 20 min. Ventana modal de borrador con selección de todas las alineaciones por tramo, intercambios de posición y recomendaciones según convocados/objetivos. Convertir siempre a los momentos completos existentes para guardar, imprimir y Partido en vivo; no crear persistencia paralela ni sobrescribir planes sin aplicar/guardar explícitamente. Preservar jugadores/posiciones restantes, impedir duplicados y solapamientos, admitir deshacer/cancelar. No alterar ajustes, main ni producción en esta fase.

- Plan por tramos: seleccionar una fila debe abrir edición de ese jugador; consultar el minuto no altera los totales previstos del resto. Edición de intervalos cambia únicamente jugador/relevo y conserva otros tramos. Mostrar consulta y edición con acciones distintas.

## 2026-10-06 · Publicación autorizada preservando datos (SDD025)
Usuario autoriza main/producción para versión validada SDD018–024. Publicación exclusiva de código/documentación y actualización de recursos PWA; datos, sesiones nuevas, ejercicios propios, colores/preferencias y registros de Supabase quedan intactos. Sin importación de fixtures/preview, seeds, reset ni migraciones. AGENTS.md se amplía de forma acumulativa. Guardado de cambios del plan sigue siendo explícito por el usuario.

SDD025: PR93 integrado e5e7517d con 707 pruebas y browser CI correctos. Pages legacy esperando runner: usar production-pages.yml con un solo runner, mismo patrón probado en preview. Cambiar solo método de publicación, sin código funcional adicional ni datos.

## 6/10/2026 · Ajustes por sección SDD026
Usuario autoriza publicación en main/producción. Cada sección tiene rueda propia y menú visual del mismo formato, sin controles ajenos. Goles GF/GC, filas completas de lanzadores/capitanes, indicadores y clasificación personalizables. Fichas comunes a todos los jugadores, incluyendo textos, botones y teléfonos de padre/madre. No imponer paletas ni sobrescribir datos actuales; conflictos antiguos se limpian solo para el elemento/propiedad que el usuario elige. Selectores de otra pestaña se ignoran sin borrar almacenamiento. Mantener SDD y validar colores efectivos/guardado/móvil antes de publicar.

## 6/10/2026 · Ajustes claros SDD027
Los controles de clasificación deben nombrar su cabecera y columna exactas. Los especialistas usan el mismo esquema de fila completa/nombre/función/dorsal para cada rango. La elección de fondo completo incluye las etiquetas y dorsales interiores. Las píldoras de especialidad de fichas comparten ajuste entre jugadores. La vista previa usa el texto real y empareja fondo/texto al instante. Las elecciones explícitas GF/GC tienen prioridad sobre selectores gráficos históricos. No imponer colores ni reescribir datos.

## 6/10/2026 · Gráfico de goles con HTML anterior
No validar cambios de gráfico solo con navegador limpio. Las barras GF/GC deben identificarse también por su posición semántica (primera/segunda barra), para funcionar con HTML anterior sin clases nuevas. El CSS debe usar las mismas variables de color que el menú; no el acento genérico rojo. Respetar los colores GF/GC guardados. Versionar también el módulo de Hoy y su CSS al cambiar este vínculo. Validar tema guardado, selector rojo histórico y HTML antiguo, sin escrituras reales.

## 6/10/2026 · Menús sencillos
Una rueda por sección, sin repetir por jugador, tarjeta interior ni rango de lanzador. El menú usa un selector «Qué quieres cambiar», muestra solo el elemento elegido con Fondo/Texto/Borde y una muestra real. Los detalles adicionales quedan plegados; no borrar controles ni valores guardados. Fichas comunes, indicadores agrupados y especialistas agrupados.

## 6/10/2026 · SDD029 propuesta Claude con datos reales
Integrar el panel lateral de personalización y el editor de tiempos de CampoBase Propuesta Ajustes y Plan usando DOM y datos actuales, sin cargar CBP.PL ni registros ficticios. Controles uiParts con prioridad final y valores actuales como base, vista previa en memoria y persistencia explícita theme.views. Plan de intervalos independientes: validación de cobertura, conversión a momentos canónicos y exportador/guardado existentes. Publicación autorizada por Miguel para main/producción; sin seeds, migraciones, borrado ni escrituras remotas de pruebas.

## Estilos comunes SDD030
Ajustes estándar de ejercicios compartidos por todas las tarjetas. Clasificación: botones/filtros por nombre y aviso explicativo ajustable. Mantener el resto validado y datos actuales. Ver specs/030-estilos-compartidos.

## 2026-10-07 · Corrección de gestión y guardado de permisos del delegado (SDD031)
- Identificado y resuelto el bloqueo por el cual las casillas de verificación de permisos del delegado aparecían desactivadas o no guardaban cambios al acceder como Entrenador / Owner con PIN.
- En `js/team-access.js`:
  - `renderDelegatePanel` reconoce el rol `owner` del entrenador independientemente de la presencia de sesión multi-inquilino de Supabase. El panel muestra el formulario de permisos editable (`#cb-delegate-permissions-form`) con casillas habilitadas para todas las vistas (salvo `delegado` como base).
  - Integración del campo PIN del delegado y botones directos de invitación por WhatsApp y Email en el formulario de gestión.
  - `applyTeamAccessContext` salvaguarda los permisos permitidos del delegado (`window.__campobaseAllowedViews`) ante llamadas tardías de comprobación de contexto sin sobreescribir a `null`.
- En `js/app.js`:
  - `syncDelegateModeDom` y `applyDelegateNavFilters` calculan `onlyPartido` de forma estricta comprobando la existencia de permisos ajenos a partido/delegado.
  - Sincronización bidireccional y actualización reactiva de las casillas en la interfaz al guardar desde cualquier panel.
  - Al abrir Ajustes (`showView('ajustes')`), se invoca reactivamente el refresco del panel de delegado.



## SDD 039 — Contexto de WhatsApp y cola (08/10/2026)
- Mantener diseño y datos reales; no escribir semillas ni modificar Supabase/RLS.
- Resolver IDs explícitos; nunca sustituir partido/sesión desconocidos por el primero ni inventar campos/horarios.
- Selector genérico solo pendientes sin convocatoria; envío directo ofrece únicamente su convocatoria.
- Citación 45 minutos antes. Descansos sin motivos en grupo; motivos privados solo al excluido.
- Guardado local durable primero; confirmaciones antiguas no borran ediciones nuevas. Respetar base de origen y tombstones remotos.
- Conservar varias sesiones diarias y el domingo en el resumen semanal.
- Versionar todos los módulos cambiados. Ver specs/039-whatsapp-contexto-cola.
- Distinguir prueba de IndexedDB real con nube simulada de validación en móvil físico y autenticación real. No afirmar que un error de autenticación es un simple fallo de conexión.


## SDD040 — Colores del plan sin bloqueo (09/10/2026)
Conservar el estilo validado en la prueba time-plan-colors. Cada apartado del plan tiene su rueda, partes con nombres concretos y controles solo aplicables al elemento elegido; mismo estilo para filas equivalentes. Los eventos de colores no reconstruyen el plan ni arrastran minutos. Escape cierra solo ajustes; vista previa/Cancelar/Guardar sin alterar intervalos. No anunciar sincronización correcta si falla la nube; distinguir autenticación pendiente. Publicar código/docs sin tocar datos, PIN, permisos ni Supabase. Ver specs/040-plan-colores-sin-bloqueo. Las pruebas locales no validan por sí solas móvil físico ni acceso remoto delegado.


## SDD041 — Convocados y tramos repetidos (09/10/2026)
Mostrar todos los convocados con selector y conteo; no omitir suplentes de 0 minutos ni fichas ausentes. Nueva entrada y salida mediante minutos explícitos; no fusionar los cortes del borrador ni cambiar los minutos ajenos. Mantener estilo/ajustes validados, validación de cobertura, imprimir/copiar y guardado explícito. Probar 14 convocados y 0–5,10–15,20–30=20 minutos en navegador antes de publicar código en main/producción sin tocar datos. Ver specs/041-convocados-tramos-multiples.


## SDD042 — Desplazamiento y propuesta visible (09/10/2026)
La ventana de tiempos debe desplazar todo su contenido y permitir alcanzar cada convocado. Probar usando todas las hojas de estilos reales: la regla legacy overflow:hidden no debe recortar el plan nuevo. Propuesta muestra tramos/minutos de todos, sin modificar el borrador hasta Aceptar. Mantener tramos múltiples validados. WhatsApp Descansan usa número y nombre sin Dorsal ni coma, resto igual. Publicar solo código/docs, conservar datos. Ver specs/042-plan-desplazamiento-propuesta.


## SDD043 — Posiciones en cada ventana del plan (09/10/2026)
Mantener Entra X por Y y describir intercambios entre titulares con nombres y destinos, una vez por pareja. Las recolocaciones simples/cadenas indican origen, destino y ocupante anterior. Compartir presentación en ventanas, resumen, vivo e impresión; no alterar alineaciones, parejas, minutos ni registros. Ver specs/043-descripciones-posiciones-plan.


## SDD044 — Reparto en vivo sin recortes (09/10/2026)
Distribuir las columnas por el ancho real disponible tras la barra lateral. La tarjeta Reparto y balance debe caber completa para entrenador/delegado y móvil, ajustando textos y columnas internas. No ocultar el desbordamiento para disimular recortes. Cambios solo de distribución, conservar colores, planes, datos y acciones. Ver specs/044-reparto-vivo-sin-recorte.


## SDD045 — Vivo según plan y colores sincronizados (09/10/2026)
Automático/reparto con plan aplican siguiente ventana guardada completa y confirmada, nunca redistribuyen fuera del plan ni adelantan automáticamente. Hecho/aplazado no bloquea avisos posteriores. Mantener manual explícito, gol/paradón, posiciones, aplicar/aplazar y preparación. Colores persistidos prevalecen sobre caché antigua; delegado no abre editor. Conservar diseño Claude móvil y permisos reactivos. No escribir datos de pruebas ni compartir sesión owner. Distinguir nube simulada de dos móviles reales. Auditoría de lectura confirma pin-login v3 solo propietario y 0 cuentas delegado: acceso remoto propio pendiente de activar, no prometer piloto sincronizado. Ver specs/045-vivo-plan-colores-sincronizacion.


## SDD046 — Delegado PIN remoto, autorización expresa 09/10/2026
Miguel autoriza adaptar autenticación del servidor para su PIN delegado existente, identidad propia y permisos actuales. Esta autorización concreta permite desplegar pin-login/delegate-sync y las reglas restrictivas necesarias; no autoriza seeds, reset, cambios de PIN ni permisos manuales ni editar datos deportivos/colores. Ambos roles usan el mismo owner_user_id canónico remoto, con IndexedDB separado por identidad autenticada. Delegado recibe colores/permisos del titular y escribe solo vivo/asistencia autorizados; comprobar permisos en cada operación. Nunca entregar JWT owner con PIN delegado. Colas denegadas conservan borrador bloqueado y no reviven al conceder permiso después. La lectura filtrada no se sube como semilla ni se mezcla con secretos/colores locales. Conservar datos y formato móvil Claude. Registrar pruebas reales de lectura/auth y límites de las pruebas simuladas de escritura; no afirmar móvil físico validado. Ver specs/046-delegado-pin-remoto.


## SDD047 — Colores efectivos en vivo (09/10/2026)
Los colores guardados de Partido en vivo deben pintar el DOM real por encima del CSS fijo del rediseño. Catálogo y preferencias históricas resuelven marcador/reloj/goles/filas reales. Proyectar a componentes equivalentes del delegado solo en memoria, conservando ajustes explícitos de Modo Campo y datos originales. Versionar importaciones internas del editor además del HTML. Probar ambos anchos y regeneración sin escrituras reales. Ver specs/047-colores-vivo-efectivos.


## SDD048 — Tema canónico entre dispositivos (09/10/2026)
Tema del equipo descargado completo prevalece sobre caché de dispositivo, incluidas eliminaciones/tema vacío. No resucitar colores/presets por fecha de otros ajustes ni mezclarlos en main durante lectura. Conservar ediciones pendientes en cola y fallback solo para registros históricos sin tema. Validar caché contradictoria y tema real en prueba aislada sin escrituras, versionando DB/sync y editor/PWA. Ver specs/048-colores-movil-canonicos.


## SDD049 — Componentes de Vivo compartidos con delegado (09/10/2026)
Los ajustes estructurales guardados del titular deben encontrar marcador, reloj, estado y acciones equivalentes en delegado. Compartir presentación Claude sobre nodos originales, conservando IDs y selección propios, acciones/permisos existentes y datos. Proyectar IDs históricos de secciones solo en memoria. refresh no recupera matchPreset nulo ni presets vacíos explícitos de caché. Probar con rol delegado activo y valores reales copiados, no solo DOM oculto; abrir/cerrar acciones sin registrar pruebas deportivas. Ver specs/049-delegado-colores-estructura.

## SDD050 — Postpartido y Zamora sin duplicación (09/10/2026)
Unificar apertura y guardado: plantilla-stats-sync abría un editor anterior y player-data-sync interceptaba submit ignorando campos. Editor canónico añade marcador, goleador/asistente/tipo y goles encajados por cada portero, conservando campos originales y deltas manuales; conflicto remoto deja borrador abierto. Helper compartido en clasificación y estadísticas extendidas: reparto explícito, evidencia de incidentes o portero único; dos porteros sin desglose quedan pendientes y sin coeficiente, nunca 15+15. Reanudar móvil por visibilitychange/focus/pageshow, render diferido y confirmación honesta con pendientes. Versionar módulos/PWA para evitar interceptores cacheados. Consultas remotas solo lectura; 1–15 y 6–2 carecen de keeperGoalsAgainst, sin reparación manual. Publicación código/docs autorizada; conservar datos, colores y planes. Ver specs/050-postpartido-zamora-sincronizacion.

SDD050, prueba repetida: lote nuevo durante envío quedaba pendiente hasta siguiente intervalo. Continuación agrupada hasta tres ciclos para nuevas solicitudes, sin repetir inmediatamente errores; sync espera continuación. Mantener guardia de confirmación para conservar versión posterior.

Publicación SDD050 verificada 10/10: PR134 fusionada en main 7a986890; CI 38002317452 y deploy 38002317450 correctos. Build público 20261009-postgame-sync-1, 14 archivos idénticos por SHA256. 813 tests; navegador 1440/390 confirma ida/vuelta, carrera de segunda edición en vuelo y fallo de red. Datos reales intactos; no afirmar móvil físico validado.

## SDD051 — Aprendizaje integrado (10/10/2026)
Integración del laboratorio validado en Entreno → Aprendizaje: Postpartido (seis fases), Jugadores (diez competencias e historial real) y Próximas semanas (objetivos/variantes/evidencia). Accesos desde fichas y calendario terminado. Editor Claude habitual por apartado, nombres concretos y vista previa; tarjetas equivalentes comparten ajustes.
Guardado explícito independiente en settings learning; consulta previa bloquea conflictos, conserva borradores durante refrescos y diferencia nuevas ediciones mientras se guarda. Sin datos de ejemplo ni cambios a información deportiva, permisos o autenticación. Se corrigió el identificador del botón de foco individual que bloqueaba la recuperación posterior de objetivos. Nuevos assets/importaciones/PWA versionados.
Validación: npm run check y 818/818 tests. Navegador aislado 1440/390 confirma guardado/recarga de evaluaciones, objetivos y colores/fuentes, alcance del menú, borradores, conflicto y conservación de partido/campo/plan. App completa en demo con jugador temporal en base demo aislada confirma navegación/menús y ausencia de recortes. No valida móvil físico ni sincronización remota real de las nuevas evaluaciones.

Publicación SDD051 verificada 11/10/2026: PR135, main 66ba9334, CI 38138316368 y Pages 38138316357 correctos. Diez archivos públicos idénticos por SHA256 a los validados; build 20261010-learning-1. Conservados datos reales, colores ajenos y permisos.

## SDD052 — Impresión visual del plan (17/10/2026)
Modelo sustituido exclusivamente para imprimir/descargar, siguiendo el PDF validado: campo/once, banco, ventanas por partes con minuto relativo y total, sustituciones y recolocaciones diferenciadas, resumen de minutos y barras con todos los intervalos por parte. Identidad desde ajustes del equipo; settings.clubCrest corrige el campo histórico incorrecto del exportador. Nombre neutral si falta configuración y contraste legible del color elegido. No se copian jugadores ni ventanas del PDF a datos reales.
Selección/normalización/duración del exportador conservadas; presentación pura separada. CSS encapsulado e incrustado, compartido por impresión y descarga. Contenedores div evitan reglas legacy que ocultaban header/main en papel. Continuaciones de ventanas y reparto según longitud de nombres/posiciones; no truncar ni ocultar desbordamientos. App solo cambia importación del exportador y versión PWA, sin tocar pantalla, base, permisos, sync ni otros formatos de impresión.
Validación: check y 824 tests correctos. Navegador con estilos reales a 1440/390, botón real de descarga .pdf, impresión nativa, escudo/cambio de identidad/colores, cierre con estado intacto y F11 de 25 convocados sin recortes. Cuatro PDF de tres páginas verificados; seis páginas renderizadas revisadas visualmente (papel y descarga móvil). Decoradores ajenos de sesiones simulados solo en fixture mínima. No escrituras deportivas reales ni validación de dispositivo móvil físico.

Publicación SDD052 verificada 17/10/2026: PR136, main 840d2806, CI 39031532526 y Pages 39031532451 correctos. Nueve archivos públicos idénticos a la copia validada por SHA256; build 20261016-print-visual-1. Se preservan datos, planes, colores guardados y pantalla de la app.


## SDD053 — Registro posterior sin cronómetro (18/10/2026)
- Calendario incorpora «Registrar partido sin directo» para partidos sin cierre explícito. Editor canónico de postpartido añade «He seguido el plan · cargar minutos» también en partidos ya terminados. Solo carga un borrador; guardar confirma minutos y marcador. No requiere comienzo, descanso ni fin.
- `js/postgame-plan.js` valida las ventanas/convocatoria y deriva minutos en segundos, titulares, sustituciones, porteros y movimientos de la preparación exacta; 0 minutos y reentradas incluidos. No genera otro reparto ni escribe planes. Plan inválido queda deshabilitado con motivo, edición manual sigue disponible.
- `js/match-postgame-editor.js` muestra los dos porteros de la convocatoria/preparación sin exigir minutos previos. Reparto desconocido queda pendiente. Conserva goles/asistencias/tipos, puntuaciones, comentarios, IDs y ajustes manuales como deltas; protección por partido/plan/convocatoria/cuenta y doble envío.
- Guardado en lote de partido, estadísticas derivadas, convocatorias y cierre de su live. Nunca detiene otro partido. Filtros y guardia de preparación en entrenador/delegado descartan todas las marcas terminales; un gol/minutos en un directo activo ya no lo finalizan. Reabrir explícitamente retira marcas terminales. Mantener el resumen validado del cierre por directo.
- Menú de acciones del calendario conserva apertura al repintar. Sin cambios en ajustes, colores, permisos, impresión/PDF, sesiones, ejercicios ni datos reales. Caché de código actualizada; no se borra IndexedDB/localStorage.
- Pruebas y publicación se registran en `specs/053-postpartido-sin-directo/validation.md`.


## SDD054 — Restaurar edición de todos los datos del partido (18/10/2026)
Causa de acceso inconsistente: botón añadido por el enriquecedor asíncrono de Plantilla solo con status finished; otros estados terminales no lo recibían. Las tarjetas y el detalle ahora incluyen directamente el botón canónico «Editar goles, puntuaciones y minutos» para propietario/demo. Se conserva Editar datos generales, carga voluntaria del plan y registro sin directo. El enriquecedor existente detecta el botón y no duplica. Apertura desde detalle cierra ese modal; no se apilan dos ventanas. Sin cambios en lógica de guardado, permisos, campos, planes, colores, impresión, DB/sync ni datos reales. Pruebas/documentación/publicación: specs/054-restaurar-edicion-partidos/validation.md.


## SDD055 y SDD056 — Sesiones accesibles, búsqueda y reutilización (20/10/2026)
El borrado existente estaba oculto; además el renderizador visual de la ficha sustituía el acceso añadido en app.js. Se integra en ambos renderizadores, tarjetas y calendario con confirmación de nombre/fecha y cancelación sin escritura. Helper de asociaciones mantiene otras sesiones, biblioteca, partidos y asistencia histórica ambigua. Guardias de cuenta/PIN/rol se comprueban dentro de remove antes de transacción; opción waitForCloud:false conserva la cola/tombstone sin bloquear la acción en espera de red. Cierres de ficha/borrador solo de la sesión eliminada; apertura de archivos realizados y acciones del calendario conservada.
Mejoras autorizadas concretadas en búsqueda por sesión y filtros pendientes/realizadas con contador, y Reutilizar sesión como borrador nuevo con guardado explícito. Fuente y asistencia no se copian ni alteran, faltas de biblioteca no generan sustituciones silenciosas. Conservados diseño, colores, planes, permisos y datos reales. Pruebas y publicación en specs/055-borrar-sesiones/validation.md y specs/056-buscar-reutilizar-sesiones/validation.md.

Publicación verificada: PR139 fusionada en main 3782ca70525fa9072d847d7dbbb06ff4469a0f39; CI de PR 39505320479/39505326077 y main 39505525388 correctos. Pages 39505525340 correcto. Build público 20261020-sessions-1: 21 recursos públicos idénticos por SHA256, incluidos sesiones, DB, impresión y colores. Publicación exclusiva de código/documentación; datos reales intactos.


## SDD057 — Registro completo posterior al partido (21/10/2026)
Causa: callupBuilder excluía jugados y fechas anteriores a hoy; tarjeta calendario ocultaba Convocar. Se retiran esos bloqueos solo del flujo de convocatorias, con Crear/Editar en tarjeta y detalle. Selección retrospectiva explícita sin rotación ficticia, archivo realizado y preservación de campos ajenos/bajas antiguas. Guardado histórico omite toda aplicación a preparación/directo y conserva marcador, minutos, notas y plan. Editor postpartido existente sigue siendo único para todos los datos.
Revisión detectó relación difusa que podía escoger otra convocatoria del mismo rival/día y pérdida de exclusiones de jugadores ausentes: helper de relación inequívoca y roster con referencias históricas corrigen ambos. Estado original comprobado antes de escribir; guardias de base/usuario/PIN/rol en controlador y putBatch. Detalles de pruebas y publicación en specs/057-convocatorias-postpartido/validation.md. Sin escrituras deportivas reales.

## SDD058 — Bloqueos reales al guardar (21/10/2026)
Incidencia posterior: selector obligatorio vacío en convocatorias sin matchId, pese a vínculo legado válido; marcador required vacío impedía ejecutar el guardado de minutos/puntos/comentarios. Resolver el vínculo inverso seguro y mostrar partido seleccionado. Controles inactivos deshabilitados, formulario bien cerrado, errores propios visibles y restricciones nativas comprobadas al pulsar Guardar. Marcador vacío se conserva null (nunca Number('')=0); detalles parciales de goles/porteros sobreviven a reentrada. Tarjetas/Hoy/detalle distinguen resultado pendiente. Guardado captura cuenta/PIN y token de apertura para que cancelación/reapertura no mezcle partidos ni cuentas. Sin cambios a datos reales, temas, preparación ni permisos. Pruebas, límites y publicación se registran en specs/058-guardado-convocatoria-postpartido/validation.md.

Publicación SDD058: PR142 integrado en main e0761f30; CI y Pages correctos. Build 20261021-save-postmatch-1 comprobada públicamente: 16 archivos con SHA-256 idéntico al código probado. 868 pruebas y navegadores aislados 1440/390 correctos; no se prueba ni altera una cuenta deportiva real.

## SDD059 — Preparación del piloto (23/10/2026)
Modelo confirmado: un equipo por cuenta. La auditoría reprodujo respuestas/colas de A que podían terminar en B, recuperación legacy sin procedencia, importación sin comprobar titular, URLs con sesión completa y delegado por correo tratado como titular. Se añaden contexto por operación/vista, cachés por cuenta, lectura sin reparaciones deportivas, candidatos PIN acotados, enlaces sin tokens, restauración confirmada con respaldo local atómico y revisión nueva de perfiles. Esquema local3 aditivo; respaldo fuera de settings sincronizados.
Servidor: RPC owner con actor esperado y versión atómica; delegado correo/PIN por Edge filtrado, control transaccional de membresía/permisos/suscripción/PIN; gestión de permisos/invitación con cuenta esperada. Políticas restrictivas de datos propios y vídeos propios, lectura biblioteca conservada. No seeds, cambios manuales de permisos/PIN, migración de filas ni borrado deportivo. Modo Campo comparte adaptador sin inyectar ayudas de otra pantalla, conserva interfaz y liga formularios a su apertura. Pruebas, secuencia de publicación, huellas de integridad y límites en specs/059-piloto-aislamiento-recuperacion/validation.md.


## SDD060 — Hora de citación editable en WhatsApp (23/10/2026)
Causa doble: updateWhatsAppPreview calculaba siempre inicio menos 45 minutos e ignoraba wa-call-time; buildWhatsAppMatchConvocatoria volvía a anteponer el cálculo a la hora recibida. Se lee el campo editable y se da prioridad a la elección explícita, conservando el cálculo por defecto y el resto del comunicado. El formulario distingue la citación automática de la editada: un cambio de inicio recalcula solo la automática; elegir otro evento o volver a Convocatoria reinicia sus datos propios. Sin escrituras de datos ni cambios de formato. Pruebas y publicación en specs/060-whatsapp-hora-citacion/validation.md.


## SDD059 — Servidor final verificado (24/10/2026)
Frontend PR143 y WhatsApp PR144 publicados. Políticas finales aplicadas por ALTER/CREATE en fases cortas tras confirmar que el lote con requestState expirado no había cambiado nada. Separación authenticated/anon evita exigir permiso de helper privado a anon. Probes reales READ ONLY: titular54 propios/0 ajenos, delegado0 por REST y contexto disponible, anon0; RPC antiguo revocado, v2 solo servidor. Biblioteca conserva lectura. Nueve conteos/huellas idénticos en la ventana final; sin DML deportivo, PIN ni permisos manuales. Registro completo y límites en SDD059/validation.md.


## SDD061 — Flujos claros y seguros del piloto (24/10/2026)
Sincronización comparte estados conservadores y un informe de soporte con siete campos permitidos; botón manual corregido y respuestas ligadas a cuenta/PIN/rol. Actualizar conserva formularios y selecciones. Asistencia retira limpieza automática de históricos y guarda local sin esperar nube, comparando fuentes, asistencia y plantilla en la misma transacción de registro/cola. Se corrigió la asociación por fecha que podía reutilizar una asistencia de otra sesión del mismo día; legado solo inequívoco y sin vínculos. Conflictos, denegación y cancelación conservan el borrador y registros anteriores.
Hoy usa actividades exactas, contexto por lectura/render/acción y nombre/escudo del mismo snapshot; sin configuración muestra Equipo sin imagen. Reconoce todos los cierres explícitos, conserva asistencia histórica y no finaliza directos parciales. Calendario distingue hora pendiente y sesión realizada. Sin cambios al backend, datos reales, PIN, permisos, colores ni planes.
Validación registrada: sintaxis correcta y 959/959 pruebas; Hoy 15/15 específicas; Chrome 1440/390 con diagnóstico IndexedDB 18 comprobaciones por ancho, feedback de sincronización 25, asistencia/actualización 26 y recorrido completo de Hoy. Datos sintéticos, peticiones externas bloqueadas y ninguna escritura remota. El smoke general v19 tuvo timeout inicial móvil de 20 segundos; diagnóstico posterior correcto, investigación y repetición general aún pendientes. Main/producción no declarados publicados para esta entrega. Detalles y límites en specs/061-piloto-flujos-seguros/validation.md.

## SDD062 — Descansos de Liga en calendario (17/11/2026)
Tras cotejar los dos PDF, los 16 partidos remotos mantienen los datos completos originales. A petición expresa se representan J6 (24/01/2027) y J15 (18/04/2027) como dos anotaciones independientes calendarRest en configuracion, sin hora, rival ni datos deportivos. El cliente las deriva del snapshot de la cuenta actual y las limita al calendario; no entran en matches, sesiones, convocatorias, preparación, directo ni estadísticas. Tarjetas/mes/filtros reutilizan la presentación actual y los descansos pasados quedan fuera de jugados.
El delegado recibe solo lectura bajo su permiso Calendario ya vigente; no se conceden permisos ni se amplía canWriteMutation. No se cambian colores, planes, registros anteriores o PIN. Inserción únicamente de IDs ausentes, con guardias de equipo y preservación de configuracion/partidos por contenido y otros almacenes por versiones MVCC; sin leer el historial multimedia completo para huellas. Pruebas, publicación y comprobación de los datos en specs/062-calendario-descansos/validation.md.


## SDD063 — Arranque con cobertura móvil (18/11/2026)
Mostrar copia autorizada sin esperar fuentes, PDF, actualización de código o renovación de sesión. Código offline exclusivamente de la caché de la versión activa y completa; instalar cada archivo físico una vez, con concurrencia limitada y URLs históricas conservadas. Un fallo no activa media versión ni borra medios propios o cachés ajenas. Actualizar después del primer render y no recargar primera instalación o usuario con formularios/directo activos.
El PIN titular local exige hash actual, cuenta explícita, base y snapshot actuales; delegado/legacy/copia ausente mantienen autorización remota. Revalidar cuenta/revisión tras cada espera, incluida la cadena guard→init SaaS. No rebind desde sesiones inesperadas ni ampliar permisos. Fuentes configurables no bloquean apertura; PDF bajo demanda conserva modelo y espera fuentes solo al exportar. Pruebas con red retenida, offline y A/B no sustituyen móviles físicos. Ver specs/063-arranque-cobertura-movil para evidencia, límites y publicación. Sin DML, borrados de IndexedDB ni cambios de preferencias.


## SDD064 — Baja individual desde Plantilla

El titular confirma la baja por ficha, nombre y dorsal. Validar identidad de equipo, rol, revisión del PIN y valor de la ficha dentro de la operación de borrado. Conservar los registros de partidos, convocatorias y asistencias. La baja local y su envío pendiente comparten transacción. Un recálculo o una descarga iniciados antes de la baja deben respetarla incluso si ya se confirmó en la nube. Probar con datos ficticios y comprobar la entrega pública sin borrar jugadores reales.

## SDD065 — Retirada de las pruebas aisladas

Las antiguas rutas de maqueta y validación se retiraron del sitio oficial. Sus versiones se pueden recuperar del historial. Antes de retirar una vista previa, comprobar si se usa como portada de ejercicio, recurso sin conexión o prueba de regresión. El piloto de familias se gestiona por separado.


## SDD066 — Acceso y sincronización tras migrar a Firebase

La identidad que autoriza Firebase se distingue del identificador local del titular. Conservar su base original tras verificar equipo, rol y vínculo. El delegado tiene base independiente y su réplica se limita a los permisos vigentes. La demo conserva su ámbito temporal. Guardar primero en IndexedDB, conservar los borrados confirmados y fusionar cambios sin reemplazar los del otro dispositivo. Vincular Modo Campo al mismo adaptador. Consultar specs/066-firebase-pin-sincronizacion antes de publicar. La prueba aislada usa datos ficticios. La verificación con el Firebase real y la suite completa son condiciones de publicación.

### SDD066 — Recuperación de cobertura

Un aviso recibido durante una descarga requiere una nueva comprobación cuando termina la lectura anterior. Agrupar avisos y comprobar la misma cuenta, base, PIN y rol después de esperar. Al recuperar cobertura o volver al primer plano, sincronizar con la cola local intacta. Reintentar en primer plano si falla la conexión o quedan cambios por enviar. Mantener el proyecto en Spark. Verificar con dos perfiles ficticios, una descarga retenida y reapertura sin red. Detalles en specs/066-firebase-pin-sincronizacion.
