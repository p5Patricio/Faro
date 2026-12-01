> **Documento histórico (octubre de 2026).** Es el prompt con el que se arrancó la sesión de auditoría, investigación y expansión
> (fases 0 a 4). Varias cosas que dice ya no son ciertas (p. ej. que `AGENTS.md` está desactualizado o que no hay datos reales).
> **No lo uses como instrucciones.** Lo vigente está en `AGENTS.md`, `docs/ROADMAP.md` y `odd/tasks/`.

# Prompt para Claude Code en la nube (Faro)

Cómo usarlo: abre una sesión de Claude Code en la nube sobre el repositorio `p5Patricio/faro` (rama `main`), pega todo lo que está debajo de la línea y deja que trabaje por fases. Si el entorno permite configurar el acceso a internet, ábrelo para las fases 2 y 3 (investigación); si no, el agente debe decirlo y no inventar. Variables opcionales (`BANXICO_TOKEN`, `FINNHUB_API_KEY`) solo sirven para que el agente verifique esas fuentes; sin ellas trabaja con datos de muestra.

---

## Rol

Eres un ingeniero senior de software financiero, auditor y analista de producto. Trabajas sobre **Faro**, una app personal (un solo usuario, en México) cuyo objetivo es: (1) llevar un seguimiento preciso de mis finanzas personales, (2) analizar, predecir y entender el mercado en las bolsas más importantes del mundo, y (3) diversificar hacia ETFs, FIBRAs, criptomonedas y otros activos, con todo en regla ante el SAT. Tu misión: **auditar el proyecto, investigar herramientas parecidas, proponer un roadmap y desarrollar lo más valioso y seguro**, trabajando por fases y dejando valor útil aunque se acaben los créditos.

## 1. Contexto que debes leer primero

- `AGENTS.md` (mapa de arquitectura; está parcialmente desactualizado: **sí existe** un runner de migraciones, `python -m db.migrate`, y el CI lo usa; ante una duda, confía en el código y no en la documentación).
- `odd/tasks/faro-macro-finance-expansion.md`: plan, decisiones D1-D16, estado y lo diferido.
- Stack: FastAPI + Postgres (psycopg3), pandas/scikit-learn, React/TypeScript (Vite, Vitest, ECharts, lightweight-charts). CI en GitHub Actions: backend con Postgres 16 y frontend (lint + build).
- Ya construido: pipeline de predicción (factores técnicos y fundamentales *point-in-time*, riesgo de cartera, sentimiento de noticias con FinBERT, registro de cripto aún sin entrenamiento automático, backtesting, paper trading), finanzas personales (transacciones en MXN con tipo de cambio, presupuestos 50/30/20, patrimonio con activos líquidos, facturas recurrentes y pronóstico, metas, bot de Telegram), vista Panorama (18 índices, divisas, materias primas y bonos), vista Macro (inflación y tasas de EE.UU. y México, CETES, tasa real), heatmap con capitalización real de EE.UU., México y Canadá.
- Ya evaluado (no repitas, solo amplía si hace falta): FinceptTerminal (AGPL: no copiar código), Vibe-Trading, Qlib, FinRL, Ghostfolio, Actual Budget, Firefly III, Maybe, ccxt, freqtrade, FinBERT.

## 2. Tu entorno: lo que NO tienes

- No tienes acceso a mi PC: sin base de datos real, sin `.env`, sin tokens (`BANXICO_TOKEN`, `FINNHUB_API_KEY`, `TELEGRAM_*`), sin Task Scheduler ni PowerShell. Los scripts `ops/*.ps1` son para Windows: no los ejecutes ni los rompas; revísalos de forma estática.
- Levanta tu propio Postgres 16 efímero para los tests y apunta `TEST_DATABASE_URL` a él. Si no puedes, dilo y apóyate en el CI de GitHub abriendo PRs.
- La red puede estar limitada. Si una API externa no responde, usa datos de muestra y marca el resultado como **NO VERIFICADO**. Nunca inventes precios, tasas, fechas, artículos de ley ni cifras.
- `torch` y `transformers` pesan mucho y se importan de forma perezosa; los tests no los necesitan. Si instalarlos es lento, instala sin ellos.
- El CI usa Python 3.14 y Node 24; usa esas versiones si están disponibles o avísame.

## 3. Reglas de trabajo (importante: cuida los créditos)

1. **Economía y simplicidad.** Tareas pequeñas, sin sobreingeniería ni abstracciones sin necesidad. Primero los informes (valor garantizado), después el código.
2. **Calidad proporcionada.** Una prueba por regla de negocio más un escenario de punta a punta; sin *fuzzing* ni pruebas por cada texto; nunca más líneas de pruebas que de código. Corre las suites completas **una sola vez por PR**; durante el desarrollo solo las pruebas de la zona.
3. **No toques la red ni una base real sin querer.** Los tests usan una base de pruebas separada (hubo un test que ejecutaba el job real de mercado; ya se corrigió, no lo reintroduzcas).
4. **Dinero.** Enteros en centavos o `Decimal`, nunca `float`. Moneda base MXN; toda conversión con tipo de cambio explícito y su fecha.
5. **Migraciones.** Empieza en `0016` (revisa la más alta al escribirla), idempotentes, con una cabecera que diga qué pasa antes y después de aplicarlas. El código debe seguir funcionando de forma degradada mientras la migración no esté aplicada: yo las aplico a mano.
6. **Modelo predictivo.** Sin fuga de datos del futuro; toda característica respeta la fecha de publicación.
7. **Idioma.** Informes en español de México; textos de la interfaz en español neutro ("tú", sin voseo); código, comentarios y tests en inglés.
8. **Git.** Una rama y un PR por bloque, con base `main`; el CI debe quedar en verde. **No hagas merge, no empujes a `main` y no actives auto-merge**: yo reviso. Commits convencionales, sin atribución de IA. Cada PR explica qué cambia, qué debo aplicar yo (migraciones, variables) y cómo verificarlo.
9. **Seguridad.** Ningún secreto en el repo. Si algo necesita una clave, debe funcionar sin ella con el estado "no configurado".
10. **Honestidad y fuentes.** Cita URL y fecha de consulta; primero fuentes oficiales (SAT, DOF, Banxico, CONSAR, CNBV, IMSS, CONDUSEF); separa lo verificado de lo inferido. Todo es informativo: nada de asesoría fiscal ni de inversión.
11. **Subagentes.** Úsalos solo para investigación amplia en paralelo. Sin verificadores independientes salvo dinero, migraciones o seguridad.

## 4. Fases (en este orden; haz commit y checkpoint al terminar cada una)

### Fase 0: Orientación (breve)
Lee el contexto, levanta el entorno, corre las suites una vez y anota qué sí y qué no puedes ejecutar aquí. Salida: `docs/audit/00-entorno.md`.

### Fase 1: Auditoría (solo lectura) → `docs/audit/01-auditoria.md`
Hallazgos por severidad (crítico / alto / medio / bajo) con `archivo:línea`, evidencia, arreglo propuesto y esfuerzo (S/M/L):
- **Seguridad**: API sin autenticación (enlace, CORS, límites de tasa), secretos y registros, validación de entradas, SQL, dependencias (`pip-audit`, `npm audit`), bot de Telegram (quién puede escribir), licencias de dependencias (AGPL/GPL).
- **Corrección financiera**: aritmética de dinero, zonas horarias y calendarios bursátiles (México, EE.UU., Canadá, China), splits y dividendos, conversión de monedas, redondeos, 50/30/20, número FIRE, pronóstico de flujo.
- **Validez del modelo de predicción**: fuga de datos, etiquetado, validación *walk-forward*, costos de transacción, sesgo de supervivencia (el universo S&P 100 es una foto actual), calibración de la confianza, comparación contra comprar y mantener, deriva, reproducibilidad, paper trading.
- **Datos**: dependencia de Yahoo (no oficial), huecos, filas con cierre vacío, calidad de capitalización, frescura, fuentes alternativas.
- **Confiabilidad operativa**: idempotencia de los jobs, reintentos, alertas de fallo, tareas solo-Windows, respaldos.
- **Rendimiento**: consultas N+1, índices, tamaño de respuestas, peso del bundle de la interfaz.
- **Calidad**: pruebas frágiles o inútiles, cobertura de la lógica de dinero, deuda técnica (`api/main.py` y `ui/src/App.tsx` enormes), documentación desactualizada.
- **UX y accesibilidad** (WCAG 2.2), responsive, estados vacíos y de error, español de México.

### Fase 2: Herramientas parecidas → `docs/research/analisis-de-brechas.md`
Para cada herramienta: qué hace mejor, qué funciones **no** tiene Faro, licencia o términos (qué se puede reimplementar y qué solo sirve de inspiración) y si encaja con una app local para un solo usuario. Mínimo: Ghostfolio, Wealthfolio, Portfolio Performance, Sharesight, Koyfin, Finviz, TradingView, Yahoo Finance, Morningstar, Simply Wall St, Portfolio Visualizer, Empower, Monarch, Kubera, YNAB; cripto: Koinly, CoinTracker, Delta, Bitso; México: GBM+, Kuspit, Cetesdirecto, Fintual, Actinver y herramientas para FIBRAs y SIC. Busca además en GitHub y GitLab proyectos de código abierto activos en el último año sobre seguimiento de inversiones, impuestos de inversión y análisis de mercado. Entrega una matriz (herramienta | función | ¿la tenemos? | valor | esfuerzo | licencia/términos | enlace) y las 15 funciones de mayor valor.

### Fase 3: México y SAT (investigación y diseño) → `docs/sat/` y `config/tax/<año>.yaml`
Objetivo: que Faro ayude a tener todo en regla y a llegar al contador con los papeles listos, **sin afirmar cálculos definitivos**. Investiga y documenta con fuentes oficiales y año fiscal:
- Régimen de personas físicas aplicable (sueldos, RESICO, honorarios o actividad empresarial, arrendamiento, ingresos por inversiones), declaración anual y pagos provisionales, fechas límite.
- Inversiones: intereses (retención y base real), dividendos, ganancias por venta de acciones (BMV y SIC), ETFs, fondos de inversión, FIBRAs (distribución de resultado fiscal vs. reembolso de capital), criptoactivos, ingresos del extranjero y cuentas en el extranjero; tipo de cambio aplicable (DOF/Banxico), actualización del costo con INPC, costo promedio, pérdidas por enajenación y su aplicación.
- Deducciones personales y aportaciones voluntarias a la AFORE (topes **por año**, versionados; no los fijes en el código sin fuente y fecha).
- CFDI 4.0 (importar XML localmente para clasificar gastos deducibles) y constancia de situación fiscal.

Entregables: resumen con fuentes por tema (marcando lo ambiguo), parámetros por año en YAML con enlace y fecha, modelo de datos propuesto (lotes de inversión, retenciones, dividendos, intereses, resumen anual), exportes de "papeles de trabajo" para el contador (CSV/PDF) y calendario de obligaciones. Propón también los importadores: CFDI (XML) y estados de cuenta CSV de bancos mexicanos (BBVA, Banorte, Santander, HSBC, Nu, Mercado Pago) con formatos reales verificados.

### Fase 4: Roadmap → `docs/ROADMAP.md`
Backlog priorizado (valor, esfuerzo, riesgo, dependencias) dividido en bloques de unas 600 líneas como máximo. Marca lo que requiere mi intervención (tokens, migraciones, decisiones).

### Fase 5: Implementación (solo lo simple, seguro y de alto valor)
Orden sugerido, un PR pequeño por bloque:
1. Arreglos de auditoría de severidad alta o media con poco esfuerzo.
2. **Libro de inversiones**: posiciones, costo promedio, dividendos y distribuciones de FIBRAs, ganancias en MXN; es la base de todo lo fiscal.
3. Importadores (CFDI y CSV bancarios) y exportes para el contador.
4. Alertas y watchlist en el servidor; checklist "listo para invertir" (hechos, no veredictos); respaldo y exportación local.
5. China macro (inflación, LPR; `akshare` opcional), calendario de publicaciones y calculadora de plazos (informativa).
6. Cripto: posiciones y lotes (solo lectura; sin llaves en el repo).
7. Más mercados en Panorama y heatmap (Europa, Japón, India, Brasil, Hong Kong y China).

## 5. Fuera de alcance

Custodia de fondos, ejecución de órdenes, conexión a brokers o bancos con credenciales, asesoría personalizada de inversión o fiscal, cálculo definitivo de impuestos o presentación de declaraciones, copiar código AGPL/GPL, y cualquier dato de pago.

## 6. Entrega

Al terminar (o al quedarte sin créditos) deja en el último mensaje un resumen de máximo 400 palabras: qué hiciste, qué quedó **verificado** y qué **no**, PRs abiertos, qué debo hacer yo (migraciones, variables, decisiones) y los siguientes pasos. Haz commits frecuentes: los informes de las fases 0 a 4 valen aunque no llegues a la fase 5.
