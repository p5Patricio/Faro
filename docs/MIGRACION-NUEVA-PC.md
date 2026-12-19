# Mover Faro a otra computadora

> Guía paso a paso. Está pensada para no perder nada: la base de datos se restaura y se **verifica**
> contra un inventario (tablas, filas y huellas) hecho en la computadora de origen.
> **Desde noviembre de 2026, Faro se ejecuta en WSL (Ubuntu-24.04)** con unidades de usuario de systemd,
> PostgreSQL 18 en el puerto 5433 y respaldos cifrados.

## Qué viaja y cómo

| Qué | Cómo llega a la computadora nueva | ¿Va en GitHub? |
|---|---|---|
| Código y documentación | `git clone` | Sí |
| **Base de datos** (tus finanzas y el histórico de mercado) | Paquete de traspaso (`db/faro.dump`) | **No**: es información financiera personal, el repositorio es público y el respaldo rebasa el límite de 100 MB de GitHub |
| **Modelos entrenados** (`models/`, ~500 MB) | Paquete de traspaso | No. Sin ellos la inferencia falla con `artifact_not_found` (la base guarda rutas relativas, así que basta copiar la carpeta) |
| Tus documentos (`private/`: CFDI, estados de cuenta, constancias, contexto personal) | Paquete de traspaso | No |
| Memoria del agente de IA (Engram, proyecto `faro`) | Paquete de traspaso (`engram-faro.json`) | No |
| **Secretos** (`.env`: contraseña de la base, token de Telegram, claves) | **Los llevas tú a mano** (USB o gestor de contraseñas) | No, y el paquete **nunca** lo incluye |

El paquete se arma en una carpeta local que **no** está sincronizada con ninguna nube. Muévelo con una USB.
Contiene tu información financiera completa: trátalo como tal y bórralo de forma segura cuando termines.

## 1. En la computadora de origen: armar el paquete

Desde la raíz del repositorio, en la terminal de WSL:

```bash
ops/linux/prepare_transfer.sh /mnt/c/Traspaso-Faro
```

Hace, en este orden: respaldo nuevo de la base (`db/`) con su inventario `db/manifest.json`; copia de
`models/`, `artifacts/`, `reports/` y `private/`; exportación de la memoria de Engram; y `SHA256SUMS.txt`
con la huella de cada archivo (formato estándar de `sha256sum`). Es **repetible**: vuelve a correrlo justo antes del corte para llevarte los
últimos datos.

## 2. El día del corte (para no perder datos)

La base de origen sigue cambiando (tareas diarias, el bot de Telegram, lo que captures). Para que nada se
quede atrás:

1. Detén los servicios y timers de systemd en WSL:
   `ops/linux/install_systemd.sh --remove` (o `systemctl --user stop faro-api faro-ui 'faro-*.timer'`).
2. **Solo una computadora debe hablar con el bot de Telegram.** Si las dos lo consultan, los mensajes los
   recibe quien llegue primero y el gasto queda en la base equivocada.
3. Corre otra vez `ops/linux/prepare_transfer.sh /mnt/c/Traspaso-Faro`: ese es el paquete definitivo.

## 3. En la computadora nueva: instalar entorno WSL

Faro corre dentro de **WSL (Ubuntu-24.04)**:

1. Instala WSL y Ubuntu 24.04 desde tu terminal de Windows:
   ```text
   wsl --install -d Ubuntu-24.04
   ```
2. En WSL, clona el repositorio y ejecuta el bootstrap idempotente (instala Python 3.14 desde deadsnakes,
   PostgreSQL 18 desde PGDG con el cluster `18 main` en el puerto **5433** y rol peer para tu usuario,
   Node.js 24, `git`, `gh`, `.venv` con `requirements-dev.txt` y `cd ui && npm ci`; nunca escribe `.env` ni
   toca secretos):
   ```bash
   git clone https://github.com/p5Patricio/faro
   cd faro
   ops/linux/setup_wsl.sh
   ```
   Alternativa sin `sudo` para Python (la que usa esta máquina desde 2026-12-18): instala
   [uv](https://docs.astral.sh/uv/) en tu usuario y crea el `.venv` con él:
   ```bash
   curl -LsSf https://astral.sh/uv/install.sh | UV_NO_MODIFY_PATH=1 sh
   ~/.local/bin/uv python install 3.14
   ~/.local/bin/uv venv .venv --python 3.14
   ~/.local/bin/uv pip install --python .venv/bin/python -r requirements-dev.txt
   ```
3. Instala Claude Code (o el agente que uses) y Engram si quieres conservar la memoria del proyecto.
4. Inicia sesión en GitHub desde WSL: `gh auth login`.
5. Opcional: instala Google Drive para escritorio si quieres mantener la sincronización externa de los
   respaldos cifrados.

## 4. Verificar versiones instaladas

Dentro de WSL:

```bash
.venv/bin/python --version
/usr/lib/postgresql/18/bin/pg_config --version
node --version
```

## 5. Traer el paquete y verificarlo

Copia la carpeta `Traspaso-Faro` de la USB a `C:\Traspaso-Faro` (accesible en WSL como `/mnt/c/Traspaso-Faro`)
y comprueba que nada se dañó con `sha256sum` desde WSL (no debe imprimir nada; si algún archivo difiere,
no sigas):

```bash
cd /mnt/c/Traspaso-Faro
sha256sum -c --quiet SHA256SUMS.txt
```

## 6. Crear el `.env`

```bash
cp docs/env.template .env
```

Ábrelo y completa **a mano** lo que traes del `.env` viejo (token de Telegram, `SEC_USER_AGENT`, `BANXICO_TOKEN`,
`FINNHUB_API_KEY`, `GEMINI_API_KEY`, `FARO_BACKUP_PASSPHRASE`).
Para la base, o bien dejas `LOCAL_DATABASE_URL` con el puerto 5433 (ver la plantilla), o bien lo vacías y usas
`PGHOST`, `PGPORT`, `PGDATABASE` y `PGUSER` (`PGHOST=/var/run/postgresql` si usas el socket con peer).
Crea la base de pruebas (la necesita `pytest`; ajusta el puerto si tu cluster usa otro):

```bash
createdb -p 5433 ia_inversiones_test
```

## 7. Restaurar la base de datos y verificarla

Dentro de WSL:

```bash
.venv/bin/python -m ops.transfer restore \
  --dump /mnt/c/Traspaso-Faro/db/<carpeta-del-respaldo>/faro.dump \
  --manifest /mnt/c/Traspaso-Faro/db/manifest.json \
  --pg-restore /usr/lib/postgresql/18/bin/pg_restore
```

Crea la base `ia_inversiones` (se niega a restaurar encima de una que ya tenga tablas), carga el respaldo y la
compara con el inventario. Debe terminar con **"OK"** y el número de tablas que coinciden. Si dice que algo
difiere, **no sigas**: avisa y repite con un paquete nuevo. Después:

```bash
.venv/bin/python -m db.migrate --dry-run     # debe imprimir: No pending migrations.
```

## 8. Devolver modelos, documentos y memoria

```bash
cp -r /mnt/c/Traspaso-Faro/models/* models/
cp -r /mnt/c/Traspaso-Faro/private/* private/
cp -r /mnt/c/Traspaso-Faro/artifacts/* artifacts/ 2>/dev/null || true
cp -r /mnt/c/Traspaso-Faro/reports/* reports/ 2>/dev/null || true
engram import /mnt/c/Traspaso-Faro/engram-faro.json
```

`private/` queda ignorada por Git: nunca la subas al repositorio.

## 9. Registrar los servicios y tareas programadas en WSL

En WSL, ejecuta:

```bash
# Permite que las unidades de usuario sigan vivas sin una terminal abierta:
loginctl enable-linger $USER

# Instala y activa los servicios siempre activos y los timers programados:
ops/linux/install_systemd.sh
ops/linux/install_systemd.sh --status
```

Los timers programados usan `Persistent=true` para recuperar ejecuciones perdidas si la máquina estuvo apagada:
- `faro-daily-cycle.timer`: todos los días a las 06:20.
- `faro-weekly-retrain.timer`: domingos a las 06:40.
- `faro-fundamentals.timer`: lunes a las 05:40.
- `faro-news.timer`: cada hora de 06:05 a 23:05 (ingesta + scoring con Gemini Decision 1).
- `faro-finance-bot.timer`: cada 15 minutos.
- `faro-backup.timer`: todos los días a las 21:00 (cifrado con gpg AES-256 vía `FARO_BACKUP_PASSPHRASE`).

Para que WSL arranque de forma oculta al iniciar sesión en Windows y mantenga los servicios activos:
1. Copia `ops/linux/wsl-keepalive.vbs` a la carpeta de Inicio de Windows (`shell:startup`).
2. Puedes abrirla presionando `Win + R`, escribiendo `shell:startup` y pegando ahí el archivo.

## 10. Comprobación final

- `.venv/bin/pytest -q` y, en `ui/`: `npm run lint`, `npm test`, `npm run build`.
- Abre `http://127.0.0.1:47319`: debe cargar el nuevo dashboard principal con saludo SplitText, Magic Bento,
  gráficas Rosen, y tus datos en Inversiones, Finanzas y Telegram.
- `curl http://localhost:47318/api/health` debe responder `ok`.
- Pídele al agente nuevo que lea `AGENTS.md` y `private/CONTEXTO-PERSONAL.md` antes de empezar.

## 11. Después del corte

- Conserva el paquete y la computadora vieja unos días, hasta confirmar que todo funciona.
- Borra el paquete (USB y `C:\Traspaso-Faro`) cuando ya no lo necesites: tiene tus finanzas completas.
- Si algo falla: `artifact_not_found` = falta copiar `models/`; `migration_checksum_mismatch` = no deberías verlo
  (el checksum ya ignora los saltos de línea de Windows); `pg_restore` de versión anterior = usa el de PostgreSQL 18 (`--pg-restore /usr/lib/postgresql/18/bin/pg_restore`; esa ruta es la habitual en Debian/Ubuntu, confírmala en tu equipo).
