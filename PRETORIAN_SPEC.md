# PRETORIAN --- Especificación del producto y plan de desarrollo

> **Estado:** Fase 4 implementada y validada localmente; Fase 5 implementada
> localmente y pendiente de aceptación E2E en Windows/Linux, con asuntos registrados en la documentación\
> **Fecha:** 15 de diciembre de 2026\
> **Producto:** Pretorian Desktop\
> **Objetivo:** construir un gestor de contraseñas de escritorio, local
> y offline, con seguridad como prioridad principal.

------------------------------------------------------------------------

## 1. Resumen ejecutivo

Pretorian es un gestor de contraseñas para escritorio que permite crear,
almacenar, organizar y recuperar credenciales dentro de una bóveda
cifrada protegida por una contraseña maestra.

Su compromiso central es que los secretos permanezcan bajo el control
del usuario y en su propio equipo. Pretorian no necesita cuentas,
servidores, sincronización, servicios externos ni conexión a Internet
para funcionar.

### 1.1. Principios innegociables

1.  **Offline por diseño:** las funciones principales deben funcionar
    sin conexión a Internet.
2.  **Local-first:** los datos pertenecen al usuario y permanecen en sus
    dispositivos.
3.  **Sin cuentas ni servidores:** no hay autenticación remota, backend
    en la nube ni sincronización.
4.  **Sin telemetría:** no se recopilan estadísticas de uso ni datos
    personales.
5.  **Cifrado por defecto:** ningún secreto se almacena en texto plano
    en la bóveda.
6.  **Seguridad verificable:** las afirmaciones de seguridad deben estar
    respaldadas por pruebas y documentación.
7.  **Simplicidad operativa:** la aplicación debe ser fácil de instalar,
    utilizar, respaldar y restaurar.
8.  **Coste cero:** el objetivo es desarrollar, compilar y distribuir
    sin gastos obligatorios.

### 1.2. Fuera de alcance

-   Aplicación móvil.
-   Versión web.
-   Sincronización entre dispositivos.
-   Cuentas de usuario.
-   Servidores propios.
-   Recuperación de contraseña mediante correo electrónico.
-   Integraciones con navegadores en la primera versión.
-   Distribución para macOS.
-   Funcionalidades colaborativas o multiusuario.

------------------------------------------------------------------------

## 2. Plataformas y distribución

### 2.1. Sistemas operativos objetivo

-   Windows 10 y Windows 11.
-   Linux, priorizando inicialmente distribuciones basadas en
    Debian/Ubuntu y Linux Mint.

La compatibilidad Linux deberá concretarse mediante una matriz de
distribuciones y versiones probadas. No se debe afirmar compatibilidad
universal sin pruebas.

### 2.2. Artefactos de distribución

**Windows** - Instalador `.exe` (NSIS). - Evaluar MSI como formato
adicional si aporta valor.

**Linux** - AppImage. - Paquete `.deb`.

### 2.3. Distribución gratuita

-   Repositorio público de GitHub.
-   GitHub Actions para compilaciones automatizadas.
-   GitHub Releases para publicar binarios y notas de versión.
-   SHA-256 de los artefactos publicados para comprobar integridad.
-   Instrucciones de instalación y verificación para cada sistema
    operativo.

No se dependerá de una tienda de aplicaciones ni de infraestructura
propia.

**Limitación:** los binarios no firmados pueden generar advertencias del
sistema operativo. En Windows, la reputación del editor y SmartScreen
pueden afectar a la experiencia. En Linux, los requisitos de
dependencias varían según distribución y formato. No se prometerá una
instalación sin advertencias en todos los equipos.

### 2.4. Matriz de pruebas de plataforma

Cada versión candidata deberá probarse, como mínimo, en: - Windows 10. -
Windows 11. - Linux Mint o Ubuntu LTS.

Se comprobarán instalación, primer inicio, creación de bóveda,
desbloqueo, operaciones CRUD, bloqueo, backup, restauración y
desinstalación sin pérdida accidental de datos.

------------------------------------------------------------------------

## 3. Stack tecnológico propuesto

  -----------------------------------------------------------------------
  Capa                    Tecnología              Responsabilidad
  ----------------------- ----------------------- -----------------------
  Framework de escritorio Tauri 2                 Ventana, empaquetado y
                                                  puente controlado

  Backend                 Rust                    Lógica sensible, reglas
                                                  de negocio y seguridad

  Frontend                React                   Interfaz de usuario

  Lenguaje frontend       TypeScript              Tipado y mantenibilidad

  Estilos/componentes     Tailwind CSS +          Interfaz minimalista
                          shadcn/ui               

  Persistencia            SQLite (`rusqlite`,     Metadatos técnicos y
                          SQLite incluido)        ciphertext local

  KDF                     Argon2id                Derivación de claves
                                                  desde la contraseña
                                                  maestra

  Cifrado autenticado     XChaCha20-Poly1305      Confidencialidad e
                                                  integridad

  Pruebas frontend        Vitest                  Pruebas unitarias de
                                                  interfaz y lógica no
                                                  sensible

  Pruebas Rust            `cargo test`            Pruebas unitarias y de
                                                  integración

  E2E                     Playwright o            Flujos completos de
                          alternativa compatible  usuario
                          con Tauri               

  CI/CD                   GitHub Actions          Lint, tests y builds
  -----------------------------------------------------------------------

### 3.1. Separación de responsabilidades

**React / TypeScript** - Renderizar la interfaz. - Gestionar navegación
y estado visual. - Validar entradas para mejorar la experiencia, sin
sustituir la validación del backend. - Invocar comandos Tauri
explícitos.

**Rust** - Gestionar la bóveda. - Derivar claves. - Cifrar y
descifrar. - Validar todas las operaciones. - Controlar el ciclo de vida
de las claves. - Gestionar SQLite. - Aplicar políticas de bloqueo y
seguridad.

**Regla fundamental:** React no implementará criptografía ni tendrá
acceso directo a la base de datos. El frontend no recibirá la DEK ni
claves derivadas. El backend devolverá únicamente los datos necesarios
para la vista, durante el tiempo imprescindible.

### 3.2. Puente Tauri

-   Exponer comandos explícitos y de alcance reducido.
-   Validar argumentos en Rust aunque ya se hayan validado en React.
-   Configurar capacidades mínimas.
-   No habilitar APIs o plugins que no sean necesarios.
-   No crear un servidor HTTP local para comunicar frontend y backend.
-   No permitir que el frontend ejecute comandos arbitrarios del
    sistema.

------------------------------------------------------------------------

## 4. Modelo de amenazas y objetivos de seguridad

Pretorian prioriza dos escenarios.

### 4.1. Prioridad A --- Robo del archivo de bóveda

**Escenario:** un atacante obtiene una copia de `pretorian.vault`, por
ejemplo mediante acceso a un disco, backup o dispositivo externo.

**Objetivo:** que no pueda recuperar los secretos sin conocer la
contraseña maestra o una clave de recuperación válida.

Controles: - KDF resistente a ataques de fuerza bruta. - Salt aleatorio
y único por bóveda. - Cifrado autenticado de todos los campos
sensibles. - DEK aleatoria protegida por la clave derivada. - Parámetros
criptográficos almacenados y validados. - Ausencia de secretos en texto
plano en la base de datos. - Límites de parámetros para evitar archivos
maliciosos que provoquen consumo excesivo de recursos. - Formato
versionado.

### 4.2. Prioridad B --- Acceso físico al equipo con la bóveda bloqueada

**Escenario:** una persona consigue utilizar el ordenador o acceder al
archivo mientras Pretorian está bloqueado.

**Objetivo:** impedir que el acceso al equipo o al archivo permita leer
los secretos almacenados.

Controles: - Bóveda bloqueada por defecto al iniciar la aplicación. -
Desbloqueo explícito mediante contraseña maestra. - Bloqueo manual. -
Bloqueo automático por inactividad. - Bloqueo al suspender o bloquear la
sesión del sistema, cuando sea viable y verificable. - No persistir
claves de sesión en disco. - Reducir el tiempo de exposición de secretos
descifrados. - No dejar secretos en logs, mensajes de error, archivos
temporales ni datos de depuración.

### 4.3. Prioridad C --- Aprendizaje y pruebas avanzadas

El proyecto podrá incorporar pruebas de seguridad más avanzadas como
actividad de aprendizaje: - Manipulación de la bóveda. - Alteración,
truncamiento y sustitución de ciphertext. - Análisis de dependencias. -
Fuzzing de parsers y formatos. - Revisión de permisos y capacidades
Tauri. - Inspección de logs y archivos temporales. - Análisis de memoria
y comportamiento de bloqueo. - Pruebas de resistencia ante entradas
malformadas.

Estas pruebas se realizarán sobre equipos, cuentas y archivos propios o
con autorización expresa.

### 4.4. Límites de seguridad que deben documentarse

Pretorian no puede garantizar protección si: - El equipo está
comprometido por malware con capacidad de capturar teclado o pantalla. -
Un atacante obtiene control de la sesión mientras la bóveda está
desbloqueada. - El sistema operativo o el hardware están
comprometidos. - El usuario utiliza una contraseña maestra débil. - El
usuario pierde tanto la contraseña maestra como cualquier mecanismo de
recuperación. - Existen copias de secretos en mecanismos externos del
sistema operativo, como historial del portapapeles o volcados de
memoria.

No se utilizarán expresiones como "imposible de hackear" o "seguridad
absoluta".

------------------------------------------------------------------------

## 5. Diseño criptográfico

> Esta sección define la arquitectura objetivo. Antes de considerarla
> implementada, deberá revisarse con documentación de las bibliotecas
> elegidas y pruebas específicas. No se deben inventar algoritmos
> propios.

### 5.1. Jerarquía de claves

Se propone una arquitectura con dos niveles:

-   **KEK (Key Encryption Key):** clave derivada de la contraseña
    maestra mediante Argon2id.
-   **DEK (Data Encryption Key):** clave aleatoria de alta entropía que
    cifra los datos de la bóveda.

Flujo conceptual:

1.  Al crear la bóveda, generar una DEK aleatoria mediante un CSPRNG del
    sistema.
2.  Generar un salt aleatorio.
3.  Derivar la KEK con Argon2id a partir de la contraseña maestra y el
    salt.
4.  Cifrar la DEK con la KEK mediante cifrado autenticado.
5.  Guardar el salt, los parámetros KDF, el nonce y el ciphertext de la
    DEK.
6.  Cifrar los datos de la bóveda con la DEK.
7.  Al desbloquear, derivar de nuevo la KEK y tratar de descifrar la
    DEK.
8.  Si la autenticación falla, no aceptar la clave ni mostrar datos.

La contraseña maestra no se almacena. Tampoco se almacena la KEK en
disco.

### 5.2. Algoritmos propuestos

**Argon2id** - Función: derivación de claves desde la contraseña
maestra. - Usar una implementación mantenida y reconocida. - Ajustar
memoria, iteraciones y paralelismo mediante pruebas en hardware
modesto. - Almacenar los parámetros junto con la bóveda. - Definir
límites mínimos y máximos para evitar downgrade y ataques de agotamiento
de recursos. - No copiar parámetros de ejemplo sin medirlos.

**XChaCha20-Poly1305** - Función: cifrado autenticado. - Usar una
biblioteca mantenida y una API de alto nivel. - Nonce único por
operación de cifrado bajo una misma clave. - Generar nonces con un
CSPRNG adecuado. - Verificar autenticación antes de utilizar el
plaintext. - No reutilizar nonces. - No implementar primitivas
criptográficas manualmente.

**Biblioteca:** evaluar `libsodium` y bindings Rust mantenidos, o una
biblioteca Rust consolidada que implemente correctamente los algoritmos
elegidos. La selección final debe considerar mantenimiento, auditorías,
API segura, compatibilidad de compilación y facilidad de empaquetado en
Windows y Linux.

### 5.3. Datos asociados autenticados (AAD)

Cuando proceda, asociar datos no secretos al ciphertext como datos
autenticados adicionales, por ejemplo: - Identificador de registro. -
Versión del formato. - Tipo de objeto. - Identificador de bóveda.

Esto ayuda a impedir que un ciphertext válido se mueva silenciosamente a
otro contexto.

### 5.4. Cambio de contraseña maestra

Gracias a la separación KEK/DEK: 1. Desbloquear la bóveda. 2. Verificar
la contraseña actual. 3. Generar un nuevo salt. 4. Derivar una nueva KEK
desde la nueva contraseña. 5. Volver a cifrar la DEK con la nueva KEK.
6. Guardar el nuevo envoltorio de clave de forma atómica.

No es necesario volver a cifrar todos los registros si la DEK no cambia.

### 5.5. Gestión de memoria

-   Mantener claves en memoria solo mientras sea necesario.
-   Evitar copias innecesarias de secretos.
-   Utilizar tipos y bibliotecas de Rust adecuados para secretos.
-   Limpiar buffers sensibles cuando sea posible.
-   Evaluar crates como `zeroize` y `secrecy`.
-   No asumir que limpiar una variable garantiza borrar todas las
    copias.
-   Documentar limitaciones de swapping, hibernación, volcados, copias
    internas y optimizaciones del compilador.
-   No registrar nunca claves, contraseñas ni plaintext.

------------------------------------------------------------------------

## 6. Formato de bóveda y persistencia

### 6.1. Archivo portable

El archivo principal será:

`pretorian.vault`

El usuario podrá copiarlo a otro ordenador y abrirlo con Pretorian,
siempre que disponga de la contraseña maestra y de cualquier clave de
recuperación necesaria.

La portabilidad no significa sincronización automática ni edición
concurrente desde varios equipos.

### 6.2. SQLite

SQLite será el formato interno de persistencia. El archivo `.vault`
podrá ser una base SQLite con una extensión propia.

Ventajas: - Sin servidor. - Transacciones. - Portabilidad. -
Herramientas maduras. - Fácil backup. - Buen soporte multiplataforma.

### 6.3. Datos almacenados

Los valores sensibles deben cifrarse antes de persistirse.

  Dato                        Tratamiento
  --------------------------- -----------------------------------------------
  ID técnico del registro     Puede permanecer en claro
  Versión de esquema          En claro
  Parámetros KDF              En claro, validados
  Salt                        En claro
  Nonce y ciphertext de DEK   En claro como envoltorio cifrado
  Nombre del servicio         Cifrado
  Usuario                     Cifrado
  Contraseña                  Cifrado
  URL                         Cifrado
  Notas                       Cifrado
  Categorías y etiquetas      Cifradas
  Fechas                      Cifradas

Decisión acordada: solo quedan visibles metadatos técnicos necesarios para
abrir y versionar la bóveda. Fechas, categorías y etiquetas se cifran para
minimizar metadatos que revelen hábitos o servicios utilizados.

### 6.4. Integridad y corrupción

-   Usar transacciones SQLite.
-   Realizar escrituras atómicas cuando sea posible.
-   Validar autenticación de cada ciphertext.
-   Rechazar datos truncados o manipulados.
-   No sobrescribir una bóveda válida con una operación fallida.
-   Definir recuperación ante cierre inesperado.
-   Probar interrupciones durante escrituras y cambios de contraseña.

### 6.5. Formato versionado

La bóveda debe incluir: - Identificador de formato. - Versión de
formato. - Versión de esquema. - Parámetros criptográficos. -
Información necesaria para futuras migraciones.

Las migraciones deben ser explícitas, comprobables y respaldadas por
tests. Nunca se modificará una bóveda sin una estrategia de recuperación
ante fallo.

La Fase 3 incorpora el esquema v2. La migración desde el esquema v1 de
Fase 2 se ejecuta en una única transacción y solo después de autenticar
correctamente el envoltorio de la DEK; las versiones desconocidas o los
esquemas inesperados se rechazan sin modificarlos.

------------------------------------------------------------------------

## 7. Recuperación de la bóveda

### 7.1. Principio

No habrá recuperación por parte del desarrollador, correo electrónico ni
servidor. La pérdida de la contraseña maestra implica pérdida de acceso,
salvo que el usuario haya preparado un mecanismo de recuperación.

### 7.2. Clave de recuperación

Se prevé incorporar una clave de recuperación independiente de la
contraseña maestra.

**Requisito de seguridad:** la única copia útil de la clave de
recuperación no puede guardarse exclusivamente dentro de
`pretorian.vault`, porque la bóveda es precisamente lo que se necesita
abrir para obtenerla.

Diseño propuesto para una fase posterior: - Generar una clave de
recuperación aleatoria. - Mostrarla una sola vez durante la creación o
configuración. - Permitir copiarla o exportarla en un archivo de
recuperación protegido por el usuario. - Explicar que debe guardarse
fuera del equipo o de la bóveda. - Utilizarla para proteger un
envoltorio alternativo de la DEK. - No enviar ni almacenar la clave en
ningún servidor.

La bóveda puede guardar el envoltorio cifrado de la DEK asociado a la
clave de recuperación, pero no la única copia de la propia clave.

### 7.3. Decisión pendiente para MVP

Se debe decidir si: - MVP 1 incorpora recuperación desde el principio,
o - MVP 1 se publica sin recuperación y la incorpora antes de una
versión estable.

Recomendación: diseñar el formato para admitirla desde el principio y no
declarar Pretorian estable para usuarios reales hasta que la estrategia
de recuperación y backup esté implementada y probada.

------------------------------------------------------------------------

## 8. Funcionalidades del producto

### 8.1. Gestión de bóveda

-   Crear bóveda.
-   Desbloquear bóveda.
-   Bloquear manualmente.
-   Bloqueo automático por inactividad.
-   Cambiar contraseña maestra.
-   Mostrar estado bloqueado/desbloqueado.
-   Cerrar la aplicación de forma segura.
-   Validar integridad y versión del archivo.

### 8.2. Gestión de credenciales

Cada credencial podrá contener: - Nombre o título. - Servicio o
dominio. - Nombre de usuario. - Contraseña. - URL. - Notas. -
Categoría. - Etiquetas. - Fecha de creación. - Fecha de modificación.

Operaciones: - Crear. - Consultar. - Editar. - Eliminar con
confirmación. - Buscar. - Filtrar. - Marcar como favorito. - Copiar
usuario. - Copiar contraseña.

### 8.3. Generador de contraseñas

-   Longitud configurable.
-   Mayúsculas.
-   Minúsculas.
-   Números.
-   Símbolos.
-   Exclusión de caracteres ambiguos.
-   Generación de frases de contraseña (passphrases) en una fase
    posterior.
-   Copiar resultado.
-   Estimación de fortaleza explicable.
-   Generación mediante CSPRNG del sistema.

No utilizar `Math.random()` para generar secretos. Evitar algoritmos de
selección con sesgo; utilizar muestreo adecuado y rechazo cuando sea
necesario.

### 8.4. Portapapeles

-   Copiar una credencial a petición del usuario.
-   Temporizador configurable para intentar limpiar el portapapeles.
-   Antes de limpiar, comprobar que el contenido sigue siendo el que
    Pretorian copió, para no borrar contenido posterior del usuario.
-   Informar de las limitaciones de los gestores de historial del
    portapapeles y del sistema operativo.

No prometer borrado absoluto del historial del portapapeles.

### 8.5. Organización y búsqueda

-   Búsqueda local.
-   Categorías.
-   Etiquetas.
-   Favoritos.
-   Ordenación por nombre y fecha.
-   Minimizar filtraciones de metadatos mediante índices o búsquedas que
    requieran descifrado controlado.

### 8.6. Backups

-   Backup cifrado.
-   Restauración.
-   Validación de formato e integridad.
-   Versionado.
-   Confirmación antes de sobrescribir datos.
-   Documentación de backup y restauración.

La exportación en texto plano no será el comportamiento predeterminado.
Si alguna vez se incorpora, deberá ser una acción explícita con
advertencias claras.

### 8.7. Funcionalidades futuras

No forman parte del MVP: - Passphrases avanzadas. - Historial de
contraseñas. - Detección local de contraseñas duplicadas o débiles. -
Notas seguras avanzadas. - Autocompletado. - Integración con
navegadores. - Importadores desde otros gestores. - Personalización
visual extensa.

------------------------------------------------------------------------

## 9. Interfaz y experiencia de usuario

### 9.1. Dirección visual

-   Minimalista.
-   Oscura inicialmente.
-   Profesional y legible.
-   shadcn/ui como base de componentes.
-   Sin animaciones innecesarias.
-   Prioridad a claridad, accesibilidad y rapidez.
-   Personalización de marca aplazada.

La identidad visual podrá evolucionar más adelante. El MVP debe
centrarse en funcionalidad y seguridad.

### 9.2. Pantallas previstas

1.  Bienvenida / creación de bóveda.
2.  Desbloqueo.
3.  Dashboard de bóveda.
4.  Listado de credenciales.
5.  Crear / editar credencial.
6.  Detalle de credencial.
7.  Generador de contraseñas.
8.  Gestión de categorías y etiquetas.
9.  Backups y restauración.
10. Ajustes de seguridad.

### 9.3. Reglas UX de seguridad

-   No mostrar secretos por defecto.
-   Revelar contraseña solo por acción explícita.
-   Ocultar automáticamente después de un tiempo configurable, si es
    viable.
-   Confirmar acciones destructivas.
-   No mostrar secretos en notificaciones.
-   No guardar secretos en almacenamiento web local, localStorage o
    sessionStorage.
-   Exigir al menos 12 caracteres en la contraseña maestra; la validación
    obligatoria se aplica en Rust, no solo en la interfaz.
-   No incluir secretos en URLs, estados de navegación ni telemetría.
-   Evitar que el contenido sensible quede visible en vistas previas
    innecesarias.

------------------------------------------------------------------------

## 10. Arquitectura de carpetas propuesta

La estructura exacta podrá evolucionar, pero debe preservar la
separación de responsabilidades.

``` text
pretorian/
├── src/
│   ├── app/
│   ├── components/
│   ├── features/
│   │   ├── authentication/
│   │   ├── vault/
│   │   ├── credentials/
│   │   ├── generator/
│   │   ├── backup/
│   │   └── settings/
│   ├── hooks/
│   ├── services/
│   └── styles/
│
├── src-tauri/
│   ├── src/
│   │   ├── commands/
│   │   ├── crypto/
│   │   ├── vault/
│   │   ├── database/
│   │   ├── security/
│   │   └── main.rs
│   ├── capabilities/
│   └── tauri.conf.json
│
├── tests/
│   ├── integration/
│   ├── security/
│   └── fixtures/
│
├── docs/
├── .github/
│   └── workflows/
├── README.md
└── PRETORIAN_SPEC.md
```

No crear módulos vacíos por anticipado. La estructura se irá
materializando conforme cada fase lo necesite.

------------------------------------------------------------------------

## 11. Plan de desarrollo incremental y puertas de calidad

**Regla general:** ninguna fase se considera terminada porque el código
compile o porque una demostración manual parezca funcionar. Cada fase
tendrá pruebas reproducibles, resultados registrados y criterios de
aceptación.

No avanzar a la fase siguiente mientras existan fallos críticos o
pruebas obligatorias pendientes.

### Fase 0 --- Preparación y decisiones técnicas

**Objetivo:** preparar el entorno y reducir incertidumbre antes de
implementar seguridad.

Tareas: - Instalar y configurar Rust. - Aprender estructura básica de
Cargo. - Crear proyecto Tauri 2 + React + TypeScript. - Ejecutar
aplicación en Windows y Linux. - Configurar formato y lint. - Configurar
tests automáticos. - Evaluar bibliotecas criptográficas. - Definir
modelo de amenazas y formato inicial de bóveda.

Pruebas: - La aplicación inicia en ambos sistemas. - El frontend invoca
un comando Rust de prueba. - `cargo test` funciona. - Los tests frontend
funcionan. - La compilación de desarrollo funciona en ambos sistemas.

**Puerta de salida:** entorno reproducible y pipeline de pruebas básico
funcionando.

### Fase 1 --- Prototipo criptográfico aislado

**Objetivo:** aprender y validar el motor criptográfico sin mezclarlo
todavía con la interfaz.

Tareas: - Implementar derivación Argon2id. - Generar DEK aleatoria. -
Envolver la DEK con KEK. - Cifrar y descifrar un mensaje de prueba. -
Definir formato de ciphertext y metadatos. - Implementar gestión de
errores. - Evaluar limpieza de memoria.

Pruebas obligatorias: - Clave correcta descifra correctamente. -
Contraseña incorrecta no desbloquea. - Alterar un byte del ciphertext
produce error de autenticación. - Alterar el nonce produce error. - Salt
diferente deriva una clave diferente. - Cada cifrado genera nonce
nuevo. - No hay secretos en logs. - Los límites de parámetros KDF se
aplican. - Vectores de prueba conocidos cuando la biblioteca los
proporcione.

**Puerta de salida:** pruebas criptográficas automatizadas y revisión
del diseño antes de persistir datos.

### Fase 2 --- Ciclo de vida de la bóveda

**Objetivo:** crear, guardar, cerrar y desbloquear una bóveda real.

Tareas: - Definir formato SQLite. - Crear `pretorian.vault`. - Guardar
parámetros KDF y envoltorio de DEK. - Crear bóveda. - Desbloquear
bóveda. - Bloquear bóveda. - Cambio de contraseña maestra. - Errores de
archivo y versión.

Pruebas obligatorias: - Crear una bóveda nueva. - Cerrar y volver a
abrir. - Desbloquear con contraseña correcta. - Rechazar contraseña
incorrecta. - Confirmar que no hay secretos en claro en SQLite. -
Alterar ciphertext y detectar manipulación. - Abrir archivo truncado sin
crash. - Abrir versión no soportada con error controlado. - Cambiar
contraseña y comprobar que la anterior deja de funcionar. - Verificar
que la nueva contraseña abre la misma bóveda. - Simular fallo durante
escritura y comprobar que no se destruye la última versión válida.

**Puerta de salida:** ciclo de vida de bóveda estable y persistencia
comprobada.

### Fase 3 --- Modelo de datos y operaciones CRUD

**Objetivo:** almacenar credenciales cifradas.

Tareas: - Modelo de credencial. - Crear registro. - Leer registro. -
Editar registro. - Eliminar registro. - Cifrar campos sensibles. -
Añadir categorías y etiquetas según diseño aprobado. Cada ciphertext de
campo debe autenticarse con AAD ligada a la versión, bóveda, registro y
campo. Migrar v1 a v2 de forma atómica después de autenticar la bóveda.

Pruebas obligatorias: - CRUD completo. - No aparecen campos sensibles en
claro en el archivo. - Los datos sobreviven al cierre y reapertura. -
Fallos de cifrado no producen escrituras parciales. - Los registros
manipulados fallan de forma controlada. - Los identificadores y AAD
impiden intercambiar ciphertext entre campos o registros.

**Puerta de salida:** almacenamiento y recuperación de credenciales
correctos.

### Fase 4 --- Interfaz funcional

**Objetivo:** ofrecer una aplicación utilizable.

Tareas: - Pantallas de creación y desbloqueo. - Dashboard. - Listado y
detalle de credenciales. - Formularios de alta y edición. - Búsqueda. -
Categorías y favoritos. - Generador. - Portapapeles. - Ajustes.

Pruebas obligatorias: - Flujos principales mediante tests de
integración/E2E. - Validación de formularios. - Errores visibles y
comprensibles. - Secretos ocultos por defecto. - No hay secretos en
localStorage/sessionStorage. - No hay secretos en logs del frontend. -
La UI no puede invocar operaciones no autorizadas cuando la bóveda está
bloqueada.

**Puerta de salida:** todos los flujos principales funcionan en Windows
y Linux.

**Estado de implementación:** la interfaz React está conectada a los comandos
Tauri para creación/desbloqueo, gestión de credenciales, búsqueda, filtros,
favoritos, generador, portapapeles y cambio de contraseña. Los tests locales
cubren los flujos principales; la comprobación de aceptación en Windows y Linux
sigue pendiente. El portapapeles no se limpia automáticamente hasta la Fase 5.

### Fase 5 --- Seguridad operativa y recuperación

**Objetivo:** endurecer el comportamiento de la aplicación.

Tareas: - Bloqueo automático por inactividad. - Bloqueo manual. -
Integración con eventos de bloqueo/suspensión del sistema cuando sea
posible. - Portapapeles con limpieza condicionada. - Backups cifrados. -
Restauración. - Clave de recuperación independiente. - Revisión de
memoria, logs, temporales y permisos.

Pruebas obligatorias: - La bóveda se bloquea al cumplirse el timeout. -
El bloqueo invalida el acceso a secretos desde comandos. - La app no
conserva claves de sesión en disco. - Backup y restauración conservan
todos los registros. - Backup manipulado o contraseña incorrecta falla
de forma controlada. - Recuperación permite abrir la DEK sin contraseña
maestra, usando el mecanismo alternativo. - La clave de recuperación no
se obtiene únicamente desde el archivo de bóveda. - El portapapeles no
se sobrescribe al limpiar si el usuario ha copiado otro contenido
después.

**Puerta de salida:** backup/restauración y recuperación probados;
comportamiento de bloqueo verificado.

### Fase 6 --- Pruebas de seguridad y robustez

**Objetivo:** buscar fallos antes de distribuir.

Tareas: - Revisar dependencias. - Ejecutar auditorías de Rust. - Fuzzing
de parsers y entradas. - Manipulación de archivos. - Revisar capacidades
Tauri. - Revisar CSP y recursos frontend. - Revisar permisos del
sistema. - Inspeccionar logs y archivos temporales. - Documentar límites
de seguridad.

Pruebas: - `cargo audit` o herramienta equivalente. - `cargo deny` si
aporta valor. - `npm audit` y revisión manual de dependencias. - Fuzzing
de formatos de bóveda y parámetros. - Pruebas de corrupción y
truncamiento. - Verificación de que la aplicación no realiza conexiones
de red propias durante flujos normales. - Revisión de que no hay
endpoints, telemetría ni recursos remotos. - Pruebas de regresión
completas.

**Puerta de salida:** no quedan vulnerabilidades críticas o altas
conocidas sin resolver o aceptar explícitamente con justificación.

### Fase 7 --- Builds y distribución

**Objetivo:** generar paquetes reproducibles para Windows y Linux.

Tareas: - Configurar GitHub Actions. - Compilar en runners apropiados. -
Generar instaladores. - Publicar releases. - Generar SHA-256. -
Documentar instalación y actualización manual. - Documentar backup antes
de actualizar.

Pruebas obligatorias: - Instalar en Windows 10 y Windows 11. - Instalar
en Linux objetivo. - Crear y desbloquear bóveda en cada sistema. -
Realizar CRUD. - Backup y restauración. - Comprobar hashes. -
Desinstalar sin eliminar accidentalmente la bóveda del usuario. -
Verificar rutas de almacenamiento y permisos.

**Puerta de salida:** artefactos descargables, instalación documentada y
smoke tests aprobados.

------------------------------------------------------------------------

## 12. Estrategia de testing

### 12.1. Pirámide de pruebas

**Unitarias** - Funciones de criptografía. - Validadores. - Generador. -
Serialización. - Reglas de negocio.

**Integración** - Criptografía + persistencia. - Bóveda + ciclo de
vida. - CRUD + cifrado. - Backup + restauración.

**End-to-end** - Crear bóveda. - Desbloquear. - Crear credencial. -
Consultar y editar. - Copiar contraseña. - Bloquear. - Cerrar y
reabrir. - Restaurar backup.

**Seguridad** - Ciphertext manipulado. - Archivo truncado. - Parámetros
KDF inválidos. - Nonces. - Logs. - Archivos temporales. - Permisos. -
Dependencias. - Superficie de red.

### 12.2. Reglas de calidad

-   Cada bug corregido debe incorporar una prueba de regresión cuando
    sea posible.
-   Las pruebas deben poder ejecutarse localmente.
-   CI debe ejecutar lint, tests y compilación.
-   Los tests criptográficos deben ser deterministas mediante vectores o
    fixtures controlados; la generación real debe usar aleatoriedad
    segura.
-   No introducir secretos reales en fixtures, repositorio o capturas.
-   No usar datos personales reales durante pruebas.
-   Las pruebas de seguridad deben ejecutarse en entornos controlados.

### 12.3. Plantilla de aceptación por tarea

Cada tarea de desarrollo deberá describir:

1.  Objetivo.
2.  Alcance y exclusiones.
3.  Archivos o módulos afectados.
4.  Decisiones técnicas.
5.  Riesgos.
6.  Pruebas unitarias.
7.  Pruebas de integración.
8.  Criterios de aceptación.
9.  Resultado real de las pruebas.
10. Limitaciones conocidas.

Una tarea no está terminada hasta que sus criterios de aceptación se
cumplen y el resultado queda registrado.

------------------------------------------------------------------------

## 13. Reglas para trabajar con asistentes de IA

Este documento será la fuente de verdad del proyecto. Cualquier
asistente de IA que trabaje en Pretorian deberá respetar estas reglas:

1.  Leer esta especificación antes de proponer cambios.
2.  No cambiar el stack o la arquitectura sin explicar ventajas,
    inconvenientes y consecuencias.
3.  No implementar varias fases a la vez sin autorización.
4.  No saltarse pruebas para avanzar más rápido.
5.  No inventar resultados de tests.
6.  No afirmar que una funcionalidad está terminada si no se ha probado.
7.  No implementar criptografía propia.
8.  Consultar documentación oficial y actualizada de las bibliotecas.
9.  Mantener separación entre frontend y lógica sensible.
10. Evitar dependencias innecesarias.
11. Explicar las decisiones técnicas en lenguaje comprensible.
12. Enseñar los conceptos de Rust y criptografía que sean necesarios,
    sin ocultar el razonamiento técnico detrás de una solución generada.
13. Ante una ambigüedad de seguridad, detenerse y plantear la decisión
    antes de implementar.
14. Actualizar documentación y pruebas cuando cambie el comportamiento.
15. No introducir conexiones de red, telemetría o servicios externos.

### 13.1. Forma de trabajo recomendada

Trabajar en unidades pequeñas: - Una tarea concreta por iteración. -
Explicar el objetivo antes de codificar. - Implementar el cambio
mínimo. - Ejecutar pruebas. - Revisar el resultado. - Corregir fallos. -
Registrar decisiones. - Solo entonces pasar a la siguiente tarea.

La IA actúa como asistente técnico y mentor, no como sustituto de la
revisión del desarrollador.

------------------------------------------------------------------------

## 14. Criterios globales de finalización

Pretorian no se considera listo para una primera versión estable hasta
cumplir todo lo siguiente:

-   [ ] Funciona offline en sus flujos principales.
-   [ ] No requiere cuenta ni servidor.
-   [ ] No incluye telemetría.
-   [ ] La bóveda se crea, bloquea y desbloquea correctamente.
-   [ ] La contraseña maestra no se almacena.
-   [ ] La DEK se genera aleatoriamente y se protege mediante KEK.
-   [ ] Los secretos se almacenan cifrados.
-   [ ] Los ciphertext manipulados se rechazan.
-   [ ] El cambio de contraseña funciona.
-   [ ] Las credenciales soportan CRUD completo.
-   [ ] El generador utiliza aleatoriedad criptográficamente segura.
-   [ ] El bloqueo automático funciona.
-   [ ] El backup y la restauración funcionan.
-   [ ] La recuperación, si se anuncia, funciona y está probada.
-   [ ] No se filtran secretos por logs, almacenamiento frontend o
    temporales conocidos.
-   [ ] Las pruebas automatizadas pasan.
-   [ ] La instalación se prueba en Windows 10, Windows 11 y Linux
    objetivo.
-   [ ] La distribución incluye hashes y documentación.
-   [ ] Las limitaciones de seguridad están documentadas.

------------------------------------------------------------------------

## 15. Decisiones acordadas y decisiones pendientes

### 15.1. Acordadas

  Decisión                                          Estado
  ------------------------------------------------- --------------------------------
  Pretorian será un gestor de contraseñas offline   Acordada
  Solo escritorio; sin móvil                        Acordada
  Windows 10/11 y Linux                             Acordada
  macOS fuera de alcance                            Acordada
  Sin servidores, cuentas ni sincronización         Acordada
  Coste objetivo de 0 €                             Acordada
  Tauri 2 + Rust + React + TypeScript               Dirección elegida
  SQLite como persistencia                          Dirección elegida
  `rusqlite` con SQLite incluido                     Acordada
  RustCrypto (`argon2`, `chacha20poly1305`)          Selección Fase 1
  Argon2id + XChaCha20-Poly1305                     Diseño criptográfico propuesto
  KEK/DEK                                           Diseño elegido como objetivo
  Archivo portable `pretorian.vault`                Acordada
  shadcn/ui + Tailwind CSS                          Acordada
  Diseño minimalista, personalización posterior     Acordada
  Seguridad A y B prioritarias                      Acordada
  Pruebas obligatorias antes de avanzar de fase     Acordada
  Contraseña maestra de mínimo 12 caracteres         Acordada
  Solo metadatos técnicos visibles                  Acordada
  Fechas, categorías y etiquetas cifradas           Acordada

### 15.2. Pendientes de validar técnicamente

-   Parámetros Argon2id medidos en hardware objetivo.
-   Gestión exacta de claves y buffers en memoria.
-   Integración de bloqueo con eventos de Windows y Linux.
-   Formato y diseño del mecanismo de recuperación.
-   Compatibilidad E2E y estrategia de automatización Tauri.
-   Distribuciones Linux concretas que se soportarán.
-   Política de actualizaciones y migraciones de bóveda.

### 15.3. Decisión importante sobre recuperación

No guardar la única clave de recuperación dentro de la bóveda. El
archivo puede almacenar un envoltorio de clave alternativo, pero el
secreto de recuperación debe estar disponible fuera de ese archivo.

------------------------------------------------------------------------

## 16. Documentación técnica de referencia

Consultar siempre las versiones vigentes antes de implementar:

-   Tauri 2: https://v2.tauri.app/
-   Rust: https://www.rust-lang.org/learn
-   The Rust Book: https://doc.rust-lang.org/book/
-   SQLite: https://www.sqlite.org/docs.html
-   Argon2 (RFC 9106): https://www.rfc-editor.org/rfc/rfc9106
-   libsodium: https://doc.libsodium.org/
-   OWASP Password Storage Cheat Sheet:
    https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
-   OWASP Cryptographic Storage Cheat Sheet:
    https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html
-   shadcn/ui: https://ui.shadcn.com/
-   Vitest: https://vitest.dev/
-   GitHub Actions: https://docs.github.com/actions

------------------------------------------------------------------------

## 17. Próximo paso recomendado

No empezar construyendo el dashboard ni el CRUD.

El primer objetivo es completar la **Fase 0**: preparar el entorno,
crear una aplicación mínima Tauri + React + Rust y conseguir que
funcione en Windows y Linux. En paralelo, estudiar los fundamentos de
Rust y las primitivas criptográficas que utilizaremos.

Después, construir un prototipo criptográfico aislado y probarlo antes
de conectarlo a SQLite o a la interfaz.

**La prioridad es entender y verificar los cimientos antes de construir
encima.**
