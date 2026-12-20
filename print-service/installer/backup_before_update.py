"""Private per-user copy before an in-place upgrade. Never restore an older queue automatically."""
import hashlib
import os
from pathlib import Path
import shutil
import sys
import tempfile
from datetime import datetime


def fingerprint(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').digest()


def snapshot(home, program):
    entries = [p for p in home.iterdir() if p.name == 'config.dat' or
               (p.name.startswith('queue-') and '.sqlite' in p.name)]
    if not entries:
        return
    snapshots = home.parent / 'AsiaMaiPrint-Backups'
    snapshots.mkdir(exist_ok=True)
    name = datetime.now().strftime('before-2.3.0-%Y%m%d-%H%M%S-')
    stage = Path(tempfile.mkdtemp(dir=snapshots, prefix='.partial-'))
    try:
        # Keep the original encrypted bytes, SQLite sidecars and code. Do not
        # decrypt, open SQLite, copy log files, or write into the application data.
        for folder, paths in [('data', entries), ('code', program.glob('*.py'))]:
            dest = stage / folder
            dest.mkdir()
            for src in paths:
                if src.is_symlink() or not src.is_file():
                    raise ValueError('Unexpected backup source')
                copy = dest / src.name
                shutil.copyfile(src, copy)
                if fingerprint(copy) != fingerprint(src):
                    raise IOError('Backup verification failed')
        stage.rename(snapshots / (name + stage.name.removeprefix('.partial-')))
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise


def backup():
    import msvcrt
    home = Path(os.environ['LOCALAPPDATA']) / 'AsiaMaiPrint'
    if home.is_dir():
        with (home / 'run.lock').open('a+b') as lock:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            snapshot(home, Path(sys.executable).parent)


if __name__ == '__main__':
    backup()
