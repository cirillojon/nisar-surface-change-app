"""Nonblocking cross-worker locks for jobs sharing a local data directory."""
from __future__ import annotations

import errno
import os
from pathlib import Path
from typing import BinaryIO

if os.name == "nt":
    import msvcrt
else:
    import fcntl


def try_lock(path: Path) -> BinaryIO | None:
    """Return an exclusive lock handle, or None if another caller holds it.

    Keep the file in place. Unlinking it would let two callers lock different
    files at the same path. The OS releases the lock when the owner exits.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    handle = path.open("a+b")
    try:
        if os.name == "nt":
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as exc:
        handle.close()
        if exc.errno in (errno.EACCES, errno.EAGAIN, errno.EWOULDBLOCK):
            return None
        raise
    return handle


def release_lock(handle: BinaryIO) -> None:
    """Unlock explicitly in case a forked worker inherited a descriptor."""
    try:
        if os.name == "nt":
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            fcntl.flock(handle, fcntl.LOCK_UN)
    finally:
        handle.close()
