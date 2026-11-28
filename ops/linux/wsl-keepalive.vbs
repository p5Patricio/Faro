' Starts the WSL distro hidden at Windows logon and keeps it running, so the
' Faro systemd user units (ops/linux/install_systemd.sh) serve the app and run
' their timers. Copy this file into the Windows Startup folder
' (shell:startup). Pass the distro name as the first argument if it is not
' Ubuntu-24.04.
Dim shell, distro
distro = "Ubuntu-24.04"
If WScript.Arguments.Count > 0 Then distro = WScript.Arguments(0)
Set shell = CreateObject("WScript.Shell")
shell.Run "wsl.exe -d " & distro & " --exec sleep infinity", 0, False
