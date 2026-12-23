"""Windows runs processes without a window on its slow, power-saving cores.

``ops.windows_tasks`` puts this folder on ``PYTHONPATH``, so every Python
process of a job opts out at startup (the setting is not inherited).
"""

import os


def use_full_speed(handle: int = -1) -> None:
    """Opt a process (default: this one) out of power throttling. Best effort."""
    if os.name != "nt":
        return
    import ctypes
    from ctypes import wintypes

    set_information = ctypes.WinDLL("kernel32").SetProcessInformation
    set_information.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    # PROCESS_POWER_THROTTLING_STATE: version 1, control execution speed, throttling off.
    state = (wintypes.ULONG * 3)(1, 1, 0)
    set_information(handle, 4, state, ctypes.sizeof(state))  # 4 = ProcessPowerThrottling


use_full_speed()
