# Faro on native Windows

`ops/windows_tasks.py` is the Windows counterpart of the systemd units in `ops/linux/systemd/`: eight
scheduled jobs and two services in Task Scheduler, folder `\Faro\`. **Never keep both schedulers
active**: they would spend the API quota twice and both read the same Telegram bot.

Run everything from the repository root in PowerShell:

```powershell
.venv\Scripts\python.exe -m ops.windows_tasks register --dry-run   # print the definitions only
.venv\Scripts\python.exe -m ops.windows_tasks register             # create or refresh all ten tasks
.venv\Scripts\python.exe -m ops.windows_tasks unregister           # end and delete them
Get-ScheduledTask -TaskPath \Faro\ | Get-ScheduledTaskInfo         # last result and next run
```

`register` does not start the services; they start at logon. To start one now, or restart it after
changing code:

```powershell
Stop-ScheduledTask  -TaskPath \Faro\ -TaskName faro-api
Start-ScheduledTask -TaskPath \Faro\ -TaskName faro-api
```

- **Time limits**: every job has one; when it passes, the job and all its processes end with code 124.
- **Logs**: `logs/<task>.log`. A log above 2 MB becomes `.log.1` the next time its task starts. If another
  program locks the log, that run writes `logs/<task>.<pid>.log` instead.
- **Missed runs** happen once the computer is on and the user is signed in.
- **Backups**: `pg_dump` and `gpg` are found under `C:\Program Files` (PostgreSQL and Git) when they are
  not on the PATH. `FARO_BACKUP_DIR` must be a Windows folder; a `/mnt/c/...` value is refused.
- **Ports**: API `127.0.0.1:47318`, page `127.0.0.1:47319`. PostgreSQL listens on 5432 on Windows
  (5433 in WSL).
- **"Only one usage of each socket address" (error 10048) on 47318 or 47319 with nothing listening**: with
  `networkingMode=mirrored` in `%USERPROFILE%\.wslconfig`, WSL reserves a block of 4096 ports for Linux
  while it runs (Docker Desktop included), and the block can cover Faro's ports
  (`cat /proc/sys/net/ipv4/ip_local_port_range` in Linux shows it). Remove the mirrored mode, or reserve
  the ports for Windows from an administrator console while WSL is shut down:
  `netsh int ipv4 add excludedportrange protocol=tcp startport=47318 numberofports=2 store=persistent`.
  The services keep retrying, so they recover on their own once the ports are free.
