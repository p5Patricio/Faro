# Bots de trading y brokers con API

Investigación del 2026-12-22. Las fases 1 y 2 (costos y laboratorio) están en `brain/trading_costs.py` y
`brain/botlab/`; no hay conexión con ningún broker. Es informativo: no es asesoría fiscal ni de
inversión. **V** = leído en la fuente primaria citada; **T** = fuente de terceros o resumen de buscador;
**I** = inferencia o cálculo propio.

## Conclusión

1. **Un bot automatiza una estrategia; no crea una ventaja.** La evidencia dice que lo más probable es perder contra
   comprar y mantener. Vale la pena como proyecto de aprendizaje, con un presupuesto que se pueda perder completo.
2. **Conviene mantener GBM para el patrimonio y usar otro broker solo para el bot.** No se encontró una API oficial de
   GBM, y su costo por operación hace inviable la rotación frecuente.
3. **Para comprar y mantener, GBM es el más barato en compras menores a unos 20,000 MXN** y además conserva el trato
   fiscal conocido. Un broker con API solo conviene por costo en compras mayores o con mucha rotación.
4. **Empezar con Alpaca en modo simulado** (gratis, basta un correo). Para dinero real, la candidata es
   **Interactive Brokers (IBKR)**: es la única con México en su lista oficial de países.
5. **Los modelos de Faro se siguen entrenando con costos optimistas**: 0.20 % por vuelta completa contra cerca de
   0.58 % en GBM. El laboratorio ya usa las tarifas reales; cambiar el entrenamiento es una decisión aparte.

## 1. ¿Dan resultados positivos?

| Evidencia | Resultado | Fuente |
|---|---|---|
| Brasil: personas que empezaron day trading de futuros en 2013-2015 y siguieron al menos 300 días | 97 % perdió dinero; 0.4 % ganó más que un cajero de banco; sin evidencia de aprendizaje | V [1] |
| Taiwán: 360,000 day traders en un año promedio | Cerca de 13 % gana neto en el año; menos de 1 % supera al mercado de forma consistente | V [2] |
| Quantopian: 888 algoritmos con al menos 6 meses fuera de muestra | El Sharpe del backtest casi no predice el resultado real (R² < 0.025); a más backtests, mayor decepción | V [3] |
| CFTC (regulador de EE. UU.) | Advierte sobre fraudes que venden bots con rendimientos altos o garantizados; un caso superó 1,700 millones de dólares | V [4] |

Los dos primeros estudios miden personas que operan a corto plazo, no bots. El tercero sí mide algoritmos. No se
encontró un estudio independiente y confiable sobre bots minoristas; las cifras de "tasa de éxito" que circulan vienen
de empresas que los venden.

**Qué tiene más respaldo.** Seguimiento de tendencia (momentum de series de tiempo), con señales de meses y muchos
mercados, muestra rendimientos positivos en estudios largos (T [5]). Parte de esa investigación es de AQR, que vende
esa estrategia, y otros autores la cuestionan. Es lo contrario de operar cada minuto.

**Lo que muestra Faro hoy** (registro interno del 2026-12-20): el paper trading rinde entre −1 % y +1.2 % por activo,
con mediana 0. No hay evidencia de ventaja que justifique arriesgar dinero.

## 2. El costo decide

Costo de una vuelta completa (compra y venta), sin spread ni conversión de moneda (I):

| Vía | Tarifa | Orden de 500 USD | Orden de 5,000 USD |
|---|---|---|---|
| GBM, primer tramo | 0.25 % + IVA por lado [6] | 0.58 % | 0.58 % |
| IBKR Pro Fixed, EE. UU. | 0.005 USD por acción, mínimo 1 USD [7] | 0.40 % | 0.04 % * |
| IBKR Pro Tiered, EE. UU. | 0.0035 USD por acción, mínimo 0.35 USD, más cargos de terceros [7] | 0.14 % * | 0.014 % * |
| Alpaca, EE. UU. | Sin comisión; puede haber cargos regulatorios [8] | ~0 % | ~0 % |
| Bitso, par en MXN, primer tramo | 0.60 % maker / 0.78 % taker [9] | 1.20–1.56 % | 1.18–1.52 % ** |

\* Si aplica el mínimo por orden (hasta 200 acciones en Fixed y 100 en Tiered).
\** Aproximado: con más de 20,000 MXN en 30 días la tarifa baja un tramo.

Con una vuelta completa por semana, GBM consumiría cerca de **30 % del capital operado al año** (52 × 0.58 %).
Con una vuelta al año, 0.58 %. Por eso GBM sirve para comprar y mantener, pero no para un bot.

**Acciones mexicanas en IBKR:** 0.10 % con mínimo de 60 MXN por orden (V [7]). Contra el 0.29 % de GBM, solo es más
barato en órdenes mayores a unos **20,700 MXN**. La página de IBKR avisa que puede sumarse IVA donde aplique.

### Costo de comprar desde México

Lo que cuesta depositar pesos y comprar, contando la conversión a dólares (I, con 19.97 MXN por USD y 12 compras al año):

| Cada compra | GBM | IBKR | Alpaca |
|---|---|---|---|
| 5,000 MXN | **174 MXN (0.29 %)** | 719 MXN (1.20 %) | 900 MXN (1.50 %) |
| 20,000 MXN | **696 MXN (0.29 %)** | 719 MXN (0.30 %) | 3,600 MXN (1.50 %) |
| 50,000 MXN | 1,740 MXN (0.29 %) | **719 MXN (0.12 %)** | 9,000 MXN (1.50 %) |

- **IBKR:** 1 USD por orden más 2 USD mínimos por cambiar pesos (V [7][18]). El primer depósito del mes en pesos es
  gratis; los siguientes cuestan 100 MXN (V [19]). Permite dos retiros gratis al mes (V [19]).
- **Alpaca:** sin comisión, pero la transferencia en moneda local cuesta 1.5 %, máximo 40 USD, **al entrar y al salir**
  (V [20]). También acepta transferencias en dólares; el retiro internacional cuesta 35 USD (V [20]).
- **GBM:** no se encontró publicado el diferencial cambiario de Trading USA. En el SIC se compra en pesos.
- **Datos de la BMV en IBKR:** 21.50 USD al mes en tiempo real (V [21]).

El punto de equilibrio contra GBM queda cerca de **20,700 MXN por compra**, tanto en EE. UU. como en la BMV.

## 3. Brokers comparados

| | GBM | IBKR | Alpaca | Bitso |
|---|---|---|---|---|
| API oficial para clientes | No se encontró | Sí | Sí, es su producto principal | Sí |
| BMV y FIBRAS | Sí | Publica tarifa para México; falta confirmar permisos para residentes | No | No |
| ETFs y acciones de EE. UU. | SIC y Trading USA | Sí | Sí | No |
| Acepta residentes en México | Sí | México está en su lista oficial (V [10]) | Probable (T [11]); la empresa pide confirmarlo con soporte (V [8]) | Sí |
| Cuenta simulada | No se encontró | Sí (I) | Sí, abierta a cualquier país (V [12]) | Sin confirmar para órdenes |
| Emite constancias para el SAT | Sí | No (I) | No (I) | No se encontró |
| Dificultad de operar un bot 24/7 | — | Media-alta | Baja | Baja |

- **GBM.** Existe un cliente no oficial (`gbm-mx-api`, V [13]) hecho por ingeniería inversa. Pide correo, contraseña y
  segundo factor; su autor advierte que los endpoints pueden cambiar y que se revisen los términos del contrato.
  **No se recomienda**: arriesga la cuenta donde está el patrimonio.
- **IBKR.** Su aplicación IB Gateway se reinicia a diario, pide autenticación cada semana y no tiene soporte oficial
  sin interfaz gráfica (T [14]; la página oficial bloqueó la lectura directa).
- **Alpaca.** Su simulador **no** modela dividendos, impacto de mercado, deslizamiento por latencia ni cargos
  regulatorios (V [12]). Sus resultados simulados salen mejores que los reales.
- **Otras casas mexicanas** (Actinver, Kuspit, Finamex). No se encontró documentación pública de API para personas
  físicas. Eso no prueba que no exista: habría que preguntarles.

## 4. Impuestos: la parte que puede cambiar la decisión

Texto del art. 129 de la LISR, última reforma del 13-11-2026 (V [15]):

- La tasa definitiva de 10 % cubre acciones de sociedades extranjeras **cotizadas en las bolsas concesionadas**
  (fracción I) y títulos de índices accionarios **enajenados en esas bolsas** (fracción II).
- La ley prevé operar con entidades financieras extranjeras. En ese caso **el contribuyente calcula** la ganancia y el
  impuesto, y conserva los estados de cuenta mensuales.

Lectura propia, **por confirmar con el contador** (I):

- **Acción de EE. UU. listada en el SIC, vendida con un broker extranjero:** hay argumento para el 10 %.
- **ETF vendido en una bolsa de EE. UU.:** por el texto de la fracción II podría **no** entrar al 10 % e irse a la
  tarifa progresiva, de hasta 35 %. Sería una desventaja fuerte frente a comprar el mismo ETF en el SIC.
- **Acciones fuera del SIC y cripto:** no aparecen en el 10 % del art. 129.

Otros puntos:

- **Dividendos de EE. UU.:** retención de 10 % con W-8BEN vigente, 30 % sin él (T [16]).
- **Impuesto sucesorio de EE. UU.:** para no residentes, la obligación empieza cuando los activos situados en ese país
  superan **60,000 USD** (T [17]). Aplica a acciones estadounidenses sin importar el broker.
- Un bot genera cientos de operaciones. Cada una necesita costo promedio y tipo de cambio fechado. El libro de
  inversiones de Faro ya hace ese cálculo; sería su ventaja real sobre un bot comercial.

## 5. Infraestructura

Para señales diarias o semanales basta con la que Faro ya tiene. No hacen falta servidores rápidos: un bot casero no
puede competir en velocidad.

| Pieza | Estado en Faro |
|---|---|
| Precios, features, modelos, backtest walk-forward con embargo | Existe |
| Paper trading, tareas de systemd, avisos por Telegram | Existe |
| Costos reales por broker | Listo en el laboratorio; el entrenamiento usa 5 + 5 puntos base por lado (`brain/backtesting.py`) |
| Adaptador de broker (órdenes, posiciones, saldo) | Falta |
| Límites de riesgo y botón de paro | Falta |
| Conciliación diaria contra el broker | Falta |
| Equipo encendido en horario de mercado | Parcial: es una PC con WSL. Para dinero real conviene un servidor pequeño |

## 6. Buenas prácticas

1. **Escribir la hipótesis antes del backtest** y contar cuántas variantes se probaron.
2. **Comparar siempre contra comprar y mantener**, después de costos e impuestos.
3. **Preferir pocas operaciones**: rebalanceo semanal o mensual.
4. **Separar señal, riesgo y ejecución.** El modelo propone; un módulo de reglas fijas puede vetar.
5. **Límites en código:** tamaño máximo por posición y por orden, pérdida diaria y total máxima, lista de activos
   permitidos, sin apalancamiento, sin cortos y sin opciones.
6. **Órdenes idempotentes:** un identificador propio por orden, para que un reintento no compre dos veces.
7. **El broker manda:** conciliar posiciones antes de operar y detenerse si no coinciden.
8. **Detenerse ante la duda:** datos viejos, API caída o respuesta ambigua significan no operar.
9. **Llaves sin permiso de retiro**, limitadas por IP cuando se pueda y guardadas fuera de git.
10. **Un LLM no decide órdenes.** Puede explicar una señal; la regla debe ser reproducible.

## 7. Propuesta para Faro

| Fase | Qué incluye | Para avanzar |
|---|---|---|
| 1. Costos honestos | Perfiles de costo por broker en backtest y paper trading; comparación contra comprar y mantener | Saber si alguna estrategia sobrevive a los costos |
| 2. Laboratorio de bots | Página nueva: estrategias con reglas simples (tendencia, rebalanceo) junto a los modelos actuales, curva y bitácora | Una estrategia supera al índice fuera de muestra |
| 3. Alpaca simulado | Interfaz `Broker`, límites de riesgo, botón de paro, conciliación, avisos por Telegram | Al menos 3 meses sin fallas de operación |
| 4. Dinero real, con aprobación | El bot propone y la persona confirma cada orden | Respuesta del contador y presupuesto definido |
| 5. Automático | Sin confirmación, con los mismos límites | Decisión explícita de la persona |

Tres meses prueban que el sistema **opera bien**, no que la estrategia **gana**: es muy poco tiempo para eso.

Las fases 3 a 5 cambian dos reglas de `AGENTS.md`: Faro dejaría de ser solo informativo y las órdenes saldrían de la
máquina (D12). Requieren una decisión registrada.

## 8. Por confirmar

- Contador: ¿un ETF vendido en una bolsa de EE. UU. con un broker extranjero entra al 10 % del art. 129?
- Alpaca (soporte): ¿acepta residentes fiscales en México para cuenta real y cómo se fondea?
- IBKR: ¿un residente en México puede operar BMV y FIBRAS por API?, ¿suma IVA a la comisión?
- GBM: ¿ofrece API o acceso electrónico directo?, ¿qué diferencial cobra al cambiar pesos a dólares?

## Fuentes (consultadas el 2026-12-22)

1. Chague, De-Losso y Giovannetti, *Day trading for a living?* (resumen): https://ideas.repec.org/p/spa/wpaper/2019wpecon47.html
2. Barber, Lee, Liu y Odean, *Day Trading Skill*: https://faculty.haas.berkeley.edu/odean/papers/day%20traders/Day%20Trading%20Skill%20110523.pdf
3. Wiecki et al., *All that glitters is not gold*: https://quantpedia.com/quantopians-academic-paper-about-in-vs-out-of-sample-performance-of-trading-alg/ (R² leído en el PDF del artículo, SSRN 2745220)
4. CFTC: https://www.cftc.gov/LearnAndProtect/AdvisoriesAndArticles/AITradingBots.html
5. Hurst, Ooi y Pedersen: https://fairmodel.econ.yale.edu/ec439/hurst.pdf ; resumen: https://alphaarchitect.com/trend-following-is-everywhere/
6. GBM, Guía de Servicios de Inversión, septiembre de 2026: https://global.gbm.com/wp-content/uploads/2026/10/29143736/Guia-de-Servicios-GBM-V0926.pdf
7. IBKR, comisiones de acciones: https://www.interactivebrokers.com/en/pricing/commissions-stocks.php
8. Alpaca: https://alpaca.markets/learn/live-trading-account-non-us y https://alpaca.markets/trading-api
9. Bitso: https://bitso.com/fees
10. IBKR, países disponibles: https://www.interactivebrokers.com/en/accounts/open-account-country-list.php
11. https://brokerchooser.com/broker-reviews/alpaca-trading-review/alpaca-trading-mexico
12. Alpaca, paper trading: https://docs.alpaca.markets/docs/paper-trading
13. https://github.com/cdamken/gbm-mx-api
14. https://www.interactivebrokers.com/docs/tws-api/doc/tws-settings/daily-weekly-reauthentication
15. LISR: https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf
16. https://www.rankia.mx/blog/como-comenzar-invertir-bolsa/7540571-dividendos-acciones-estadounidenses-para-residentes-mexico-w-8ben-retenciones-documentos-fiscales
17. IRS: https://www.irs.gov/individuals/international-taxpayers/some-nonresidents-with-u-s-assets-must-file-estate-tax-returns
18. IBKR, divisas: https://www.interactivebrokers.com/en/pricing/commissions-spot-currencies.php
19. IBKR, otros cargos: https://www.interactivebrokers.com/en/pricing/other-fees.php
20. Alpaca, tarifario: https://files.alpaca.markets/disclosures/library/BrokFeeSched.pdf
21. IBKR, datos de mercado: https://www.interactivebrokers.com/en/pricing/market-data-pricing.php
