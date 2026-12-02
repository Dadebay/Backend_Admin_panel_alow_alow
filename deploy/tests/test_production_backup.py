import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

SOURCE = pathlib.Path(__file__).resolve().parents[1] / "production_backup.py"
spec = importlib.util.spec_from_file_location("backup", SOURCE)
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class ProductionBackupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.base = pathlib.Path(self.temp.name).resolve()

    def tearDown(self):
        backup.LOG = None
        self.temp.cleanup()

    def ready(self, directory):
        target = directory / "backup"
        target.mkdir(parents=True)
        proof = {}
        for key in ["database", "media", "images"]:
            path = target / (key + ".archive")
            path.write_bytes(key.encode())
            proof[key] = {"file": path.name, "sha256": backup.digest(path)}
        proof["database"]["restoreVerified"] = True
        proof["images"]["manifestVerified"] = True
        (target / "verified.json").write_text(json.dumps(proof))

    def completed(self, name):
        directory = self.base / name
        self.ready(directory)
        (directory / "manifest.json").write_text(json.dumps({
            "kind": backup.KIND, "complete": True, "directory": name,
        }))
        return directory

    def test_publish_checks_payloads_before_exposing_latest(self):
        pending = self.base / ".pending"
        final = self.base / "weekly-20261202T090000Z-00000001"
        self.ready(pending)
        backup.publish(self.base, pending, final)
        self.assertFalse(pending.exists())
        self.assertEqual((self.base / "latest").resolve(), final)
        self.assertEqual(backup.verified_runs(self.base), [final])
        self.assertEqual((final / "manifest.json").stat().st_mode & 0o777, 0o600)

    def test_modified_archive_is_not_published(self):
        pending = self.base / ".pending"
        final = self.base / "weekly-20261202T090000Z-00000001"
        self.ready(pending)
        (pending / "backup/database.archive").write_bytes(b"corrupt")
        with self.assertRaises(AssertionError):
            backup.publish(self.base, pending, final)
        self.assertFalse(final.exists())
        self.assertFalse((self.base / "latest").exists())

    def test_retention_only_removes_owned_completed_directories(self):
        runs = [self.completed(f"weekly-2026120{i}T090000Z-0000000{i}") for i in range(1, 7)]
        manual = self.base / "manual-database.dump"
        manual.write_text("keep")
        incomplete = self.base / ".weekly-20261101T090000Z-00000000.incomplete"
        incomplete.mkdir()
        invalid = self.base / "weekly-20261101T090000Z-00000000"
        invalid.mkdir()
        (invalid / "manifest.json").write_text("invalid json")
        foreign = self.base / "weekly-20261102T090000Z-00000000"
        foreign.mkdir()
        (foreign / "manifest.json").write_text('{"kind":"another-tool"}')
        link = self.base / "weekly-20261103T090000Z-00000000"
        link.symlink_to(runs[0], target_is_directory=True)
        removed = backup.prune(self.base, 4, runs[-1])
        self.assertEqual(set(removed), {runs[0].name, runs[1].name})
        self.assertTrue(all(path.exists() for path in runs[2:]))
        self.assertTrue(all(path.exists() for path in [manual, incomplete, invalid, foreign]))
        self.assertTrue(link.is_symlink())

    def test_new_success_survives_clock_moving_backwards(self):
        future = self.completed("weekly-20271202T090000Z-00000001")
        current = self.completed("weekly-20261202T090000Z-00000002")
        self.assertEqual(backup.prune(self.base, 1, current), [future.name])
        self.assertTrue(current.exists())

    def test_lock_excludes_concurrent_backup_or_deploy(self):
        first = backup.acquire_lock(self.base / "lock", timeout=0)
        try:
            with self.assertRaises(TimeoutError):
                backup.acquire_lock(self.base / "lock", timeout=0)
        finally:
            first.close()
        backup.acquire_lock(self.base / "lock", timeout=0).close()

    def test_failure_preserves_latest_and_does_not_log_provider_secret(self):
        weekly = self.base / "backups/weekly"
        weekly.mkdir(parents=True)
        (weekly / "latest").symlink_to("previous-good-backup")
        manual = weekly / "manual.dump"
        manual.write_text("keep")
        with patch.object(backup, "ROOT", self.base), \
             patch.object(backup.socket, "gethostname", return_value="a7-tagam"), \
             patch.object(backup.signal, "signal"), \
             patch.object(backup.sys, "argv", ["backup"]), \
             patch.object(backup.shutil, "disk_usage", return_value=type("Usage", (), {"free": 10 * 1024 ** 3})()), \
             patch.object(backup, "preflight", side_effect=RuntimeError("private-provider-secret")):
            self.assertEqual(backup.main(), 1)
        self.assertEqual((weekly / "latest").readlink(), pathlib.Path("previous-good-backup"))
        self.assertEqual(manual.read_text(), "keep")
        self.assertFalse(list(weekly.glob(".weekly-*")))
        state = (weekly / "last-run.json").read_text()
        self.assertNotIn("private-provider-secret", state)
        self.assertEqual(json.loads(state)["state"], "failed")


if __name__ == "__main__":
    unittest.main()
