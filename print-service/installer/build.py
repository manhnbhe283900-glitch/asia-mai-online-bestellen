"""Build the offline Windows x64 installer with NSIS 3.11+ from a clean stage."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent
LOCK = json.loads((HERE / "windows.lock.json").read_text(encoding="utf-8"))
APP = ("worker.py", "service.py", "windows_adapter.py", "win_gdi.py", "alarm.py", "render.py", "setup_ui.py")
OUTPUT = "ASIA-MAI-Print-Setup-x64.exe"


def stage(root, cache):
    cache.mkdir(parents=True, exist_ok=True)
    lib = root / "Lib" / "site-packages"
    for filename, pin in LOCK.items():
        local = cache / filename
        if not local.exists():
            with urlopen(pin["url"], timeout=180) as src:
                data = src.read()
            if hashlib.sha256(data).hexdigest() != pin["sha256"]:
                raise RuntimeError("Bad download: " + filename)
            local.write_bytes(data)
        if hashlib.sha256(local.read_bytes()).hexdigest() != pin["sha256"]:
            raise RuntimeError("Checksum mismatch: " + filename)
        with ZipFile(local) as z:
            for path in z.namelist():
                if path.endswith("/"):
                    continue
                if filename.startswith("pywin32-") and (
                    path.startswith(("pythonwin/", "adodbapi/", "isapi/"))
                    or (path.startswith("win32comext/") and not path.startswith("win32comext/shell/"))
                    or "/test/" in path or "/Demos/" in path or ".data/" in path
                    or path.endswith(".exe")
                ):
                    continue
                z.extract(path, root if filename.endswith(".zip") else lib)

    (root / "python313._pth").write_text(
        "python313.zip\n.\nLib\\site-packages\nLib\\site-packages\\win32\n"
        "Lib\\site-packages\\win32\\lib\nLib\\site-packages\\pywin32_system32\nimport site\n",
        encoding="ascii",
    )
    for name in APP:
        shutil.copyfile(SOURCE / name, root / name)
    for name in ("Status", "Beenden", "Abbrechen", "Netzwerk"):
        cmd = (SOURCE / (name + ".cmd")).read_text(encoding="ascii")
        cmd = cmd.replace(r"%LOCALAPPDATA%\AsiaMaiPrint\venv\Scripts\python.exe", r"%~dp0python.exe")
        cmd = cmd.replace("Python 3 und Installation pruefen. Einrichten.cmd zuerst starten.",
                          "ASIA MAI Print Setup erneut starten.")
        (root / (name + ".cmd")).write_text(cmd, encoding="ascii", newline="\r\n")
    shutil.copyfile(HERE / "windows.lock.json", root / "windows.lock.json")
    shutil.copyfile(SOURCE.parent / "docs" / "print-vi.md", root / "Huong-dan.txt")
    shutil.copyfile(SOURCE.parent / "docs" / "print.md", root / "Anleitung.txt")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out.resolve() / OUTPUT
    with tempfile.TemporaryDirectory(dir=args.out) as temp:
        payload = Path(temp).resolve() / "payload"
        stage(payload, args.cache)
        cleanup = payload.parent / "cleanup.nsh"
        lines = []
        for path in sorted(payload.rglob("*"), reverse=True):
            rel = str(path.relative_to(payload)).replace("/", chr(92))
            if any(ch in rel for ch in ('"', '$', '\n', '\r')):
                raise ValueError("Invalid installer path")
            op = "RMDir" if path.is_dir() else "Delete"
            lines.append(op + ' "$INSTDIR' + chr(92) + rel + '"')
        cleanup.write_text("\n".join(lines)+"\n", encoding="utf-8")
        subprocess.run(["makensis", "-DCLEANUP=" + str(cleanup), "-V2", "-DPAYLOAD=" + str(payload),
                        "-DTARGET_FILE=" + str(target), str(HERE / "setup.nsi")], check=True)
    print(hashlib.sha256(target.read_bytes()).hexdigest(), target.name)


if __name__ == "__main__":
    main()
