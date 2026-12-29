"""Check the worker's persistent directory before Chromium opens any databases."""

import errno
import os
import sys


def check_profile(path):
    os.makedirs(path, mode=0o700, exist_ok=True)
    root = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        # An empty file can succeed on a full volume. Allocate and flush one
        # page without naming a file or touching Chromium's singleton locks.
        try:
            fd = os.open(".", os.O_WRONLY | os.O_TMPFILE, 0o600, dir_fd=root)
        except OSError as error:
            if error.errno not in (errno.EOPNOTSUPP, errno.EINVAL, errno.EISDIR):
                raise
            # Some filesystems lack anonymous temporary files. Check only
            # definite failures there and let Chrome manage its own profile.
            fs = os.fstatvfs(root)
            if not os.access(".", os.W_OK | os.X_OK, dir_fd=root):
                raise PermissionError
            if (fs.f_blocks and not fs.f_bavail) or (fs.f_files and not fs.f_favail):
                raise OSError(errno.ENOSPC, "profile full")
            return
        try:
            if os.write(fd, bytes(4096)) != 4096:
                raise OSError(errno.EIO, "short write")
            os.fsync(fd)
        finally:
            os.close(fd)
    finally:
        os.close(root)


if __name__ == "__main__":
    try:
        check_profile(sys.argv[1])
    except OSError as error:
        # Never print filesystem paths or exception text from the volume.
        print(f"worker_event component=profile errno={error.errno or 0}", file=sys.stderr)
        sys.exit(1)
