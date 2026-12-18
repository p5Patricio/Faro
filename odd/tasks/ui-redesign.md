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
- S10 Full width: "los elementos y componentes de la página están distribuidos Solo en el centro de la
  página. Y no estamos aprovechando todo el espacio ... hay que optimizar el espacio, utilizarlo al máximo
  para mostrar la información relevante en todas las secciones de la página."
- S11 Magic Bento on the home dashboard: "https://www.reactbits.dev/components/magic-bento?demo=basic&clickEffect=false&spotlightRadius=120&enableSpotlight=false&preset=quiet"
- S12 Background: "https://www.reactbits.dev/c/backgrounds/sliced-waves?speed=0.1&color1=ffffff Lo único
  que tenemos que ajustar son los colores entre el tema claro y el tema obscuro."
- S13 Theme transition: "que el cambio entre tema claro y obscuro no sea instantáneo como un flash, sino
  que el cambio inicia desde el switch del tema y se vaya expandiendo hacia el resto de la página."
- S14 (derived from S1 "noticias que están sucediendo en tiempo real"): news are ingested only weekly
  today; add a frequent news ingestion job (assumption: hourly) and list it in /api/system/jobs.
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
| T8 Full-width layout of every page except home (grids adapt to wide screens) | S10 | delegated (Hydrogen) | done (PR #40) | 4b8c94e (claude/ui-redesign-8-full-width) |
| T9 Shell full width + SlicedWaves background + circular theme transition + home Magic Bento | S10-S13 | delegated (Neon) | done (PR #39) | fcf8af6 (claude/ui-redesign-9-home-effects) |
| T10 Hourly news ingestion job (systemd timer) + jobs list | S14 | delegated (Neon) | done (PR #41) | d1be210 (claude/ui-redesign-10-news-job) |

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
- L7 (2026-11-28, user, verbatim): "Vale, el diseño está muchísimo mejor ahora. Ya también guardé la apiquí
  de FinnHub pero necesito que me des los pasos para obtener el Banxico Token. Adicionalmente veo un punto en
  el diseño, que no me termina de comprenser. Y es que los elementos y componentes de la página están
  distribuidos Solo en el centro de la página. Y no estamos aprovechando todo el espacio que tengo como te
  paso en esta captura. Si te das cuenta los laterales están completamente vacíos, no hay nada ahí, entonces
  hay que optimizar el espacio, utilizarlo al máximo para mostrar la información relevante en todas las
  secciones de la página. / Adicionalmente al dashboard principal quiero agregarle este componente.
  https://www.reactbits.dev/components/magic-bento?demo=basic&clickEffect=false&spotlightRadius=120&enableSpotlight=false&preset=quiet
  / Y también quiero agregar este fondo: https://www.reactbits.dev/c/backgrounds/sliced-waves?speed=0.1&color1=ffffff
  Lo único que tenemos que ajustar son los colores entre el tema claro y el tema obscuro. De hecho, también
  quisiera que el cambio entre tema claro y obscuro no sea instantáneo como un flash, sino que el cambio
  inicia desde el switch del tema y se vaya expandiendo hacia el resto de la página. / Puedes utilizar de
  nuevo agentes de antigravity."
  Cause of S10: ui/src/app/AppShell.tsx wraps header and main in `max-w-6xl`.
- L8 (2026-11-29) T8-T10 and polish completed and merged in PRs #39-#42: PR #39 (T9, Magic Bento, Sliced Waves background, circular theme transition), PR #40 (T8, full-width detail pages), PR #41 (T10, hourly news ingestion systemd timer + dashboard job listing), and PR #42 (polish home masonry, heatmap sectors, menu tooltip and contrast). Full UI suite: lint clean, 167 tests passed, build clean.
- L9 (2026-11-30) Heatmap audit (ui-ux-pro-max skill, installed locally and not committed, plus a WCAG calculation on the real tokens): tile labels fell to 2.1:1 in the light theme (from +-2.7% the text switched to white) and to 2.5:1 (green) / 3.3:1 (red) in the dark theme at the +-6% clamp. Fixed with one ink color, new ramp endpoints `--color-heat-up` / `--color-heat-down` (worst label 5.75:1, sublabel at 85% opacity 4.70:1) and a direction mark (▲/▼) next to the % change; guard test `heatmapColors.test.ts` reads the real tokens. Still open: the chart container is `role="img"` around 101 buttons (axe not run), there is no table view, sector headers hide on small sector boxes (3 of 11 at a 799 px viewport) and are 10px, and the faint "ACCIONES" chip is not on the heatmap (`AssetSwitcher` on Mercados has "Acciones"; not checked). Full UI suite: lint clean, 175 tests passed, build clean.
- L10 (2026-12-01) Heatmap follow-ups from the L9 audit. The treemap container is now `role="group"` (the 101 tile buttons stay exposed) and a Mapa / Tabla toggle shows the same data in a `DataTable` sorted by market cap (the keyboard and screen-reader path). Sector headers are laid out in CSS pixels (a 16 px strip, shown when the sector box is at least 64 px wide and 26 px tall) instead of a share of the chart: at 1440x900 the visible headers went from 8 to 9 of 11 (US), 5 to 6 of 7 (MX) and 8 to 9 of 10 (CA). Boxes narrower than 64 px (Materials 47 px, Real Estate 5-47 px, Health Care 19 px) cannot hold a name, so an always-visible sector summary (market-cap-weighted change per sector) lists every sector under the map. Not done: arrow-key navigation inside the treemap (still 101 tab stops) and an axe run. Full UI suite: lint clean, 180 tests passed, build clean.
- L11 (2026-12-17, user, verbatim): "cuando abro el panel lateral, cierta Sección de la página se cubre por el panel lateral. Y lo que me gustaría lograr es que el panel lateral recorra el contenido de la sección para que todo se pueda seguir viendo completo sin pasar nada a segundo plano." Cause: `StaggeredMenu` is a fixed full-screen overlay with a 40% dimming backdrop and `<main>` did not react to it. Fix: from 768 px up, `AppShell` pads the content by the panel width (`--content-offset`, `STAGGERED_MENU_PANEL_WIDTH`) and the menu runs with `modal={false}` (no backdrop, no click-away; it closes with the toggle, Esc or choosing a section). Below 768 px it still overlays with the backdrop. Checked at 1440x900 (panel 360 px, content starts at x=360, heatmap reflows to 967 px, no backdrop) and at 375 px (full-width overlay, backdrop, X closes). Full UI suite: lint clean, 182 tests passed, build clean.
