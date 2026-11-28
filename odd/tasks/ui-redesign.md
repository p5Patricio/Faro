# UI redesign: home dashboard, side menu, light theme, icons, charts

Objective: full visual redesign of the Faro UI per the user's request (L1). Branch per PR off `main`
(`claude/ui-redesign-<n>`), one PR per block (~600 lines). Delivery: chain of PRs, user merges each.
Runners: `npm run lint`, `npm test`, `npm run build` (ui/), `pytest -q` (backend). Writers: Antigravity
agents (Gemini 4 Neon for design/logic, Gemini 4 Hydrogen for mechanical sweeps), verified by Claude.

## Specs

- S1 Home dashboard as the first page: "la primera página tiene que ser un dashboard completo que tenga
  la información resumida de cada aspecto de la página, tanto las criptomonedas como las acciones con
  mi como mi portafolio, como las acciones que pueden tener futuro bajo un análisis que tenemos. Como las
  acciones que deberíamos descartar, las noticias que están sucediendo en tiempo real. Y el análisis de
  sentimiento, de predicciones de que puede pasar." ... "Obviamente también mis ingresos en el banco, los
  egresos." Features not implemented yet show a clear empty state ("Algunas de estas funciones no están
  implementadas").
- S2 Greeting: "un mensaje sencillo de ¡Hola Patricio! o ¡Bienvenido Patricio! con este efecto de texto:
  https://www.reactbits.dev/text-animations/split-text"
- S3 Light theme: "agregar un tema claro a la página. Para el cual usaremos este switch de react-bits:
  https://www.reactbits.dev/micro/squish-switch"
- S4 Side menu: "un menú lateral que desde el dashboard me lleve ya a cada página en particular donde se
  desclosa y muestra más la información en detalle de cada una de las secciones:
  https://www.reactbits.dev/components/staggered-menu"
- S5 Scheduled-analysis counter: "No sé si tengamos alguna tarea programada o se haga un análisis cada
  cierto tiempo en la página. En ese caso usaremos este contador:
  https://www.reactbits.dev/components/counter" (there are: systemd timers in ops/linux/systemd).
- S6 Telegram page: "una pagina especial para controlar específicamente el tema del bot de Telegram Para
  el cual usaremos el svg de esta página. https://svgl.app/?search=telegram"
- S7 Icons: "iconos estandarizados y entendibles para cada uno de los botones o lo que se quiera
  representar con ellos, así que hay que obtenerlos de esta página: https://tabler.io/icons"
  (`@tabler/icons-react`, replaces lucide-react).
- S8 Tooltips: "cada icono o botón debe de tener este componente ReactBits que explique en un texto
  pequeño la función o qué es: https://www.reactbits.dev/micro/warm-tooltip"
- S9 Charts: "un punto muy importante en el que si quiero poner mucha atención es en el tema de las
  gráficas ... usaremos esta la herramienta de esta pagina: https://rosencharts.com/"
- Constraints (AGENTS.md): UI copy in neutral Mexican Spanish ("tú", no voseo); code in English; money
  never as float; no personal data in the public repo; every new library checked with `npm run build`
  (Vite 8 Rolldown CJS interop).

## Tasks

| ID | Specs | Route | Status | Commit/PR |
|---|---|---|---|---|
| T1 Foundation: deps, light/dark tokens + SquishSwitch, app shell with StaggeredMenu + URL routes, WarmTooltip-wrapped icon button | S3, S4, S8 | delegated (Neon) | done | 0813e6e (claude/ui-redesign-1-foundation) |
| T2 Icon sweep lucide → Tabler with tooltips on every icon/button | S7, S8 | delegated (Hydrogen) | done | 73d6214 (claude/ui-redesign-2-icons) |
| T3 Backend summary endpoints: signals ranking (top/discard), crypto summary, news + sentiment, scheduled jobs (last/next run), Telegram bot status | S1, S5, S6 | delegated (Neon) | done | 14a12ad (claude/ui-redesign-3-endpoints) |
| T4 Home dashboard: greeting (SplitText), cards per area, Counter for next analysis, Rosen charts | S1, S2, S5, S9 | delegated (Neon) | done | 1036de7 (claude/ui-redesign-4-home) |
| T5 Telegram page with svgl logo | S6 | delegated (Neon) | done | 3faa6fe (5-telegram) + fbb0c3f (3-endpoints) |
| T6 Charts migration to Rosen Charts in detail pages | S9 | delegated (Neon A + Hydrogen B, parallel) | done | 8e3cf5a (claude/ui-redesign-6-charts) |
| T7 Light-theme sweep of hard-coded colors (~320 classes, canvas colors) | S3 | delegated (Hydrogen) | done | 9752cc1 (claude/ui-redesign-7-light-theme) |

## Log

- L1 (2026-11-28, user, verbatim): "Perfecto, ya con la aplicación funcionando de nuevo vamos a tener que
  hacer un rediseño completo. Para empezar, la primera página tiene que ser un dashboard completo que
  tenga la información resumida de cada aspecto de la página, tanto las criptomonedas como las acciones
  con mi como mi portafolio, como las acciones que pueden tener futuro bajo un análisis que tenemos. Como
  las acciones que deberíamos descartar, las noticias que están sucediendo en tiempo real. Y el análisis
  de sentimiento, de predicciones de que puede pasar. Algunas de estas funciones no están implementadas,
  pero básicamente el dashboard debe de darme un resumen completo de todo lo que tengo funcionando en la
  aplicación. Obviamente también mis ingresos en el banco, los egresos. También un detalle que se me
  olvidaba en el dashboard. Quiero que haya un mensaje sencillo de ¡Hola Patricio! o ¡Bienvenido
  Patricio! con este efecto de texto: https://www.reactbits.dev/text-animations/split-text / Adicionalmente
  tenemos que agregar un tema claro a la página. Para el cual usaremos este switch de react-bits:
  https://www.reactbits.dev/micro/squish-switch / También tenemos que agregar un menú lateral que desde
  el dashboard me lleve ya a cada página en particular donde se desclosa y muestra más la información en
  detalle de cada una de las secciones: https://www.reactbits.dev/components/staggered-menu / No sé si
  tengamos alguna tarea programada o se haga un análisis cada cierto tiempo en la página. En ese caso
  usaremos este contador: https://www.reactbits.dev/components/counter / También necesitamos agregar una
  pagina especial para controlar específicamente el tema del bot de Telegram Para el cual usaremos el svg
  de esta página. https://svgl.app/?search=telegram / También la página en general necesito que use
  iconos estandarizados y entendibles para cada uno de los botones o lo que se quiera representar con
  ellos, así que hay que obtenerlos de esta página: https://tabler.io/icons Que de hecho, creo que tiene
  una librería específica para desarollo web, así que investigalo. También cada icono o botón debe de
  tener este componente ReactBits que explique en un texto pequeño la función o qué es:
  https://www.reactbits.dev/micro/warm-tooltip / Y un punto muy importante en el que si quiero poner
  mucha atención es en el tema de las gráficas. Sé que a veces es difícil trabajar con gráficas en
  desarrollo web, así que usaremos esta la herramienta de esta pagina: https://rosencharts.com/ / Son
  bastantes puntos que tenemos que desarrollar. Así que quiero que uses un equipo de agentes de
  antigravity con los modelos neon e hydrogen."
- L2 (2026-11-28) Exploration (Gemini 4 Neon map + Hydrogen research, spot-checked): React 19, Vite 8,
  Tailwind v4 `@theme` tokens, dark-only, no router (useState views in a 2,258-line App.tsx), charts =
  lightweight-charts (price, equity), ECharts (heatmap treemap), inline SVG (macro, net worth, budget
  flow). No endpoints for news/sentiment, Telegram, scheduler runs, or bulk signals. React Bits = copy-paste
  `-TS-TW` sources (gsap for SplitText/StaggeredMenu, motion for SquishSwitch/Counter/WarmTooltip; MIT +
  Commons Clause). Tabler: `@tabler/icons-react` (MIT). Rosen Charts: copy-paste TSX on d3 + Tailwind,
  no candlestick chart. svgl Telegram logo: brand logo, personal use.
- L3 (2026-11-28, user, verbatim): "Ok, todas las gráficas que podamos usar de rosen lo haremos Y para
  las gráficas que no están disponibles como las de Vela, hay que buscar si hay alguna herramienta en
  GitHub parecida que nos permita crear gráficas premium Así como las de Rosen, y poderlas aplicar el
  proyecto. No es nada comercial, entonces el tema de licencias no creo que nos limite. adelante con el
  plan y recuerda usar un equipo de agentes con los modelos neon e hydrogen"
  → S9 amended: Rosen for every chart type it has; candlestick via a GitHub library with a Rosen-like
  premium look (research running, Hydrogen). T1 launched with Neon in worktree ../Faro-ui.
- L4 (2026-11-28) Candlestick research (Hydrogen, 9 options): keep TradingView lightweight-charts v5
  (already a dependency) restyled Rosen-like: colors read from CSS tokens on theme change, no vertical
  grid, subtle dashed horizontal grid, custom Tailwind tooltip via subscribeCrosshairMove, candle/area
  toggle. Fallback for static OHLC cards: bklit/bklit-ui. Goes into T6.
- L5 (2026-11-28) T1 verified (lint, 155 tests, build; browser check: menu, routes, theme persistence OK; light
  mode unreadable on Mercados/Mapa de calor until T7; duplicate theme tooltip fixed in T2). T2 verified (no
  lucide left, 155 tests, build). T3 verified (984 backend tests; endpoints answered with real data;
  `configured` flags depend on .env loaded by collector/local_repository.py:55). T4 launched (Neon).
- L6 (2026-11-28) T4-T7 verified (browser checks both themes). Integration of all 7 branches: no conflicts,
  UI lint + 167 tests + build, backend 985 tests. ECharts removed. Not verifiable without data: equity
  curve, Patrimonio/Categorías charts, buy/sell markers, real wheel zoom. Follow-ups: heatmap sector headers
  not visible, menu button tooltip, blank space in some home cards, faint "ACCIONES" chip. Push/PRs pending
  user approval (auto-mode denied push).
