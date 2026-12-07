from __future__ import annotations

import os
from pathlib import Path


def atomic_write_text(path: str | os.PathLike[str], data: str, *, encoding: str = "utf-8") -> None:
    """Atomic UTF-8 write (ported pattern from nascript). Write temp then replace."""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    with tmp.open("w", encoding=encoding, newline="") as fh:
        fh.write(data)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, target)
