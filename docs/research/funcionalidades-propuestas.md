# Funcionalidades propuestas (no implementadas)

Investigación del 2026-12-18. **Ninguna se implementa por ahora**: primero va el plan de corrección
(`odd/tasks/audit-remediation.md`). Cada idea indica valor para Faro, esfuerzo, fuente y si implica enviar
datos personales fuera de la máquina (regla D12). **V** = verificado en la fuente citada; **I** = inferencia.

## Ordenadas por valor / esfuerzo

| # | Funcionalidad | Valor | Esfuerzo | Datos fuera de la máquina |
|---|---|---|---|---|
| 1 | Medidor del tope de deducciones personales (art. 151 LISR) | Alto | Bajo | No |
| 2 | Seguimiento de aportaciones para el retiro (AFORE voluntarias, PPR; art. 151-V y 185 LISR) | Alto | Bajo | No |
| 3 | Valor de mercado, ganancia no realizada y exposición MXN/USD (ya planeado como B25) | Muy alto | Medio | No (solo precios públicos) |
| 4 | Rendimiento TWR y XIRR contra S&P 500, IPC, CETES 28 días e inflación (B12) | Alto | Medio | No (Banxico con token, sin datos personales) |
| 5 | Vista "real" del patrimonio y rendimientos ajustada por UDI / INPC | Medio | Bajo | No |
| 6 | Calendario de dividendos y distribuciones, con historial de ingresos (incluye FIBRA, B13) | Alto | Medio | No |
| 7 | Reglas de categorización y detección de cargos recurrentes / suscripciones | Alto | Medio | No (reglas locales, sin LLM) |
| 8 | Calendario fiscal con recordatorios por Telegram (B7) | Medio-alto | Bajo | No |
| 9 | Pérdidas no realizadas por posición y saldo de pérdidas por amortizar (informativo) | Medio | Medio | No |
| 10 | Radiografía de asignación y rebalanceo por desviación (B24) | Medio | Medio | No |
| 11 | Proyección de metas con Monte Carlo | Medio | Medio | No |
| 12 | Resumen semanal | Medio | Bajo | Solo si usa datos públicos; lo personal se arma con plantillas locales |
| 13 | Honestidad del modelo: Deflated Sharpe, probabilidad de sobreajuste, calibración (Brier) | Alto | Medio | No |
| 14 | Descarga masiva de CFDI del SAT (servicio web) | Alto | Alto | ⚠️ Requiere la e.firma en la máquina |
| 15 | Sincronización bancaria vía agregadores (Belvo, Finerio) | — | — | ⚠️ No recomendada |

## Detalle y fuentes

1. **Tope de deducciones (art. 151 LISR).** Junta las sugerencias de deducción de los CFDI importados
   con el tope aplicable.
   - V: el tope global es el menor entre 5 UMA anuales y el 15 % de los ingresos. UMA 2026: 117.31 diaria y
     42,794.64 anual, así que 5 UMA = 213,973.20 ([INEGI](https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2026/uma/uma2026.pdf)).
   - Fuentes secundarias no coinciden en si la fracción V queda dentro del tope
     ([praxiumconsultores.com](https://praxiumconsultores.com/blog/tope-global-de-deducciones-personales-5-uma-o-15),
     [idconline.mx](https://idconline.mx/fiscal-contable/2024/04/15/limite-a-deducciones-personales-en-la-anual-de-personas-fisicas)).
     Pregunta para el contador.
   - I: encaja con B15 (parámetros fiscales en la app).
2. **Aportaciones para el retiro.** Muestra cuánto espacio queda en el año.
   - V: la fracción V tiene límite de 10 % del ingreso acumulable, hasta 5 UMA (praxiumconsultores, arriba).
   - V: el art. 185 tiene un tope propio de 152,000 pesos anuales y el CFDI debe decir "se constituye en
     términos del artículo 185 de la LISR" ([elcontribuyente.mx](https://elcontribuyente.mx/2026/04/como-deducir-tu-ahorro-para-el-retiro-ante-el-sat)).
     No verificado: si ese monto se actualiza por inflación y cómo interactúa con el art. 151.
3. **Valor de mercado y exposición cambiaria.** Ya decidido (mezcla A+B, sección 6 de `AGENTS.md`).
   - I: con `MXN=X` en el recolector, la vista de exposición por moneda cuesta poco. Ghostfolio y
     Wealthfolio la tratan como función central ([ghostfolio](https://github.com/ghostfolio/ghostfolio),
     [wealthfolio](https://github.com/afadil/wealthfolio)).
4. **TWR / XIRR.**
   - V (fuente comunitaria, no oficial): series de Banxico SIE `SP68257` (UDIS) y `SF282` (CETES 28 días)
     ([guía comunitaria](https://github.com/vcuspinera/Banxico_SIE_API_guide)). La serie del INPC (`SP1`)
     **no está confirmada**.
5. **Vista real (UDI / INPC).** I: con el mismo token desbloquea la actualización del costo por INPC y la
   pérdida por intereses reales (art. 134).
6. **Calendario de dividendos.** V (secundaria): Ghostfolio muestra ingresos por dividendos en el tiempo.
   I: combinar con B13 y con el recordatorio del art. 142-V para dividendos del extranjero.
7. **Reglas de categorización.** V (secundaria): la función más valorada de Firefly III son sus reglas
   aplicadas al importar ([beancount.io](https://beancount.io/blog/2026/07/26/firefly-iii-vs-actual-budget-self-hosted-open-source-budgeting-guide)).
   I: se necesita de todos modos para los importadores bancarios (B6). **Nunca con Gemini**: son datos
   personales.
8. **Calendario fiscal.** I: `config/tax/calendario-2026.yaml` ya existe; falta el cargador y usar las
   reglas de notificación existentes.
9. **Pérdidas por amortizar.** I: pérdidas no realizadas por posición y saldo arrastrable 10 años
   (art. 129, ya verificado en `docs/sat/verificacion-2026-10.md`). Solo informativo, nunca consejo.
10. **Asignación y rebalanceo.** V: Wealthfolio ofrece metas, simulación FIRE con Monte Carlo y límites de
    aportación (README de wealthfolio).
11. **Monte Carlo para metas.** I: usa la tabla de metas existente y corre en local.
12. **Resumen semanal.** V: Monarch ofrece un resumen semanal opcional
    ([help.monarch.com](https://help.monarch.com/hc/en-us/articles/16116906962452)). Con Gemini gratuito
    solo datos públicos de mercado (D12).
13. **Honestidad del modelo.** V: el Deflated Sharpe Ratio corrige el sesgo de selección por múltiples
    intentos ([SSRN 2460551](https://papers.ssrn.com/abstract=2460551)); la probabilidad de sobreajuste se
    estima con CSCV ([escholarship](https://escholarship.org/content/qt4w1110bb/qt4w1110bb.pdf)). I:
    registrar cuántas variantes se probaron en `model_runs` y mostrar la antigüedad del modelo.
14. **Descarga masiva del SAT.** V: el SAT ofrece un servicio web autenticado con e.firma para descargar
    XML y metadatos; existen clientes en Python (`cfdiclient`, `sat-ws`); en 2025 se reportaron solicitudes
    atoradas "En Proceso". ⚠️ Requiere guardar la e.firma en la máquina, y los agentes nunca la tocan:
    decisión exclusiva del usuario.
15. **Agregadores bancarios.** V: el art. 76 de la Ley Fintech exige APIs de datos transaccionales, pero a
    inicios de 2026 solo operaban los datos abiertos; las reglas secundarias siguen sin publicarse
    ([chambers.com](https://chambers.com/practice-guides/guides/fintech-2026/mexico/trends-and-developments)).
    ⚠️ Belvo o Finerio recibirían credenciales y movimientos: contradice D12. Los importadores de archivos
    (B6) siguen siendo el camino.

## Otras notas

- Cetes Directo: no se encontró API ni exportación CSV pública; la captura sería manual o por PDF.
- Referencias de UX: Sure (bifurcación de Maybe Finance, AGPLv3) y Actual Budget. La sincronización
  bancaria de Actual (GoCardless, SimpleFIN) no cubre México.

## Preguntas abiertas (contador o verificación)

- ¿La fracción V del art. 151 entra en el tope global de 15 % / 5 UMA?
- ¿El art. 185 tiene un tope separado y cuánto es en 2026?
- ¿Cuál es la serie del INPC en Banxico SIE?
