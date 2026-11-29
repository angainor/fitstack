# FitStack server on Windows

The Windows installer sets up a per-user copy of the **server version** of
FitStack. It does not need administrator rights.

## Requirements

- Windows 10 or newer
- Python 3.8 or newer from
  [python.org](https://www.python.org/downloads/windows/)

During Python installation, enable **Add python.exe to PATH**. The `py`
launcher is also detected if it is installed.

## Install

Double-click:

```text
install-windows.cmd
```

This copies the app to `%LOCALAPPDATA%\Programs\FitStack`, creates the data
folders, and adds **FitStack Server** shortcuts to the Start Menu and Desktop.
Use `-NoDesktopShortcut` when running `install-windows.ps1` directly if you only
want the Start Menu shortcut.

The installer does not copy personal activities, saved comparisons, workouts or
profile files. They stay in the installed app's data folders.

## Run

Start **FitStack Server** from the Start Menu or Desktop. The runner starts
`tools/serve.py`, opens `http://127.0.0.1:8000/`, and keeps the server console
open; close that window to stop it.

You can also run the runner directly from the project folder:

```text
run-windows.cmd
```

An optional port can be passed as the first argument, for example
`run-windows.cmd 8080`.

If Python is missing or too old, the runner explains what to install and opens
the Python download page.

The static `overlay.html` remains the no-Python option for opening the app from
disk; the server version is needed for saved comparisons, server-side workouts,
the activity cache and server-backed profile/settings storage.
