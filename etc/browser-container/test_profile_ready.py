import errno
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from profile_ready import check_profile


class ProfileReadyTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.profile = self.root / "chromium"

    def test_new_and_existing_profile_preserve_files_and_lock(self):
        check_profile(self.profile)
        lock = self.profile / "SingletonLock"
        lock.symlink_to("old-host-12345")
        marker = self.profile / "marker"
        marker.write_text("saved")
        check_profile(self.profile)
        self.assertEqual(os.readlink(lock), "old-host-12345")
        self.assertEqual(marker.read_text(), "saved")
        self.assertEqual(set(self.profile.iterdir()), {lock, marker})

    def test_reject_redirect_without_writing_through_it(self):
        other = self.root / "transient"
        other.mkdir()
        self.profile.symlink_to(other, target_is_directory=True)
        with self.assertRaises(OSError):
            check_profile(self.profile)
        self.assertEqual(list(other.iterdir()), [])

    def test_reject_failed_probe_without_leaving_files(self):
        self.profile.mkdir()
        for function, failure in (("write", OSError(errno.ENOSPC, "full")),
                                  ("fsync", OSError(errno.EDQUOT, "quota"))):
            with self.subTest(function=function), patch("os.write", return_value=4096), \
                    patch("os." + function, side_effect=failure), self.assertRaises(OSError):
                check_profile(self.profile)
        self.assertEqual(list(self.profile.iterdir()), [])

    def test_unsupported_anonymous_file_only_blocks_definite_failure(self):
        self.profile.mkdir()
        real_open = os.open

        def unsupported(path, flags, *args, **kwargs):
            if flags & os.O_TMPFILE == os.O_TMPFILE:
                raise OSError(errno.EOPNOTSUPP, "unsupported")
            return real_open(path, flags, *args, **kwargs)

        fs = SimpleNamespace(f_blocks=262144, f_bavail=1, f_files=65536, f_favail=1)
        with patch("os.open", unsupported), patch("os.fstatvfs", return_value=fs):
            check_profile(self.profile)
            for field in ("f_bavail", "f_favail"):
                with patch.object(fs, field, 0), self.assertRaises(OSError):
                    check_profile(self.profile)
