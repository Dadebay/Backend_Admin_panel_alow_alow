#!/usr/bin/env python3
"""Server-only verified PostgreSQL/media/config/image backups; no application writes."""
import argparse
import datetime
import fcntl
import gzip
import hashlib
import json
import os
import pathlib
import re
import shutil
import socket
import signal
import uuid
import subprocess
import sys
import tarfile
import time
import urllib.request

ROOT = pathlib.Path("/opt/alowalow/production")
FOLDER = None
PG = "alowalow-production-postgres-1"
MINIO = "alowalow-production-minio-1"
LOG = None


def run(args, *, data=None, timeout=180):
    result = subprocess.run(args, cwd=ROOT, input=data, stdout=subprocess.PIPE,
                            stderr=LOG, check=True, timeout=timeout)
    LOG.flush()
    return result.stdout


def save(name, value):
    path = FOLDER / name
    temp = path.with_suffix(path.suffix + ".next")
    temp.write_text(json.dumps(value, indent=2))
    os.replace(temp, path)


def phase(name, **details):
    value = {"phase": name, "at": datetime.datetime.now(datetime.timezone.utc).isoformat(), **details}
    save("status.json", value)
    print(json.dumps(value), flush=True)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory():
    names = ["alowalow-production-" + service + "-1" for service in
             ["api", "admin", "postgres", "redis", "minio", "tileserver", "routing", "geocoding"]]
    return {name: json.loads(run(["docker", "inspect", name]))[0]
            for name in names if name.startswith("alowalow-production-")}


def sql(query, database=""):
    return run(["docker", "exec", PG, "sh", "-c",
                'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "${2:-$POSTGRES_DB}" -Atc "$1"',
                "sh", query, database]).decode().strip()


def counts(database=""):
    return json.loads(sql('SELECT json_build_object(\'users\',(SELECT count(*) FROM "User"),'
                          '\'orders\',(SELECT count(*) FROM "Order"),'
                          '\'items\',(SELECT count(*) FROM "OrderItem"),'
                          '\'migrations\',(SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL))', database))


def preflight():
    containers = inventory()
    # An unhealthy API must not prevent recovery copies of its data.
    for name in [PG, MINIO]:
        assert containers[name]["State"].get("Health", {}).get("Status") == "healthy"
    state = {
        "release": (ROOT / ".release.env").read_text(),
        "runtimeEnvSha256": digest(ROOT / ".env.production"),
        "containers": {name: {"id": c["Id"], "image": c["Config"]["Image"], "imageId": c["Image"]}
                       for name, c in containers.items()},
        "counts": counts(),
    }
    save("server-before.json", state)
    phase("preflight-complete", counts=state["counts"], containers=len(containers))


def check_support(expected, include_apps=False):
    current = inventory()
    assert set(current) == set(expected["containers"])
    for name, before in expected["containers"].items():
        if not include_apps and name in {"alowalow-production-api-1", "alowalow-production-admin-1"}:
            continue
        assert current[name]["Id"] == before["id"], f"Unexpected container change: {name}"
        if name in [PG, MINIO]:
            assert current[name]["State"]["Health"]["Status"] == "healthy"
    assert digest(ROOT / ".env.production") == expected["runtimeEnvSha256"]
    assert (ROOT / ".release.env").read_text() == expected["release"]
    return current


def backup():
    expected = json.loads((FOLDER / "server-before.json").read_text())
    check_support(expected, include_apps=True)
    assert (ROOT / ".release.env").read_text() == expected["release"]
    target = FOLDER / "backup"
    target.mkdir(mode=0o700, exist_ok=True)
    assert not (target / "verified.json").exists(), "A verified backup already exists"
    for name in [".env.production", ".release.env", ".release.previous.env",
                 "docker-compose.production.yml", "docker-compose.local-images.yml",
                 "docker-compose.single-host.yml", "docker-compose.local-single-host.yml"]:
        source = ROOT / name
        if source.exists():
            shutil.copyfile(source, target / name)
            (target / name).chmod(0o600)
    phase("backing-up-database")
    dump = target / "database.dump"
    with dump.open("wb") as stream:
        subprocess.run(["docker", "exec", PG, "sh", "-c",
                        'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'],
                       stdout=stream, stderr=LOG, check=True, timeout=180)
    with dump.open("rb") as stream:
        subprocess.run(["docker", "exec", "-i", PG, "pg_restore", "--list"],
                       stdin=stream, stdout=LOG, stderr=LOG, check=True, timeout=60)
    clone = "a7_weekly_check_" + str(time.time_ns())
    assert re.fullmatch(r"a7_weekly_check_\d+", clone)
    try:
        run(["docker", "exec", PG, "sh", "-c",
             'test "$1" != "$POSTGRES_DB" && exec createdb -U "$POSTGRES_USER" "$1"', "sh", clone])
        with dump.open("rb") as stream:
            subprocess.run(["docker", "exec", "-i", PG, "sh", "-c",
                            'exec pg_restore -U "$POSTGRES_USER" -d "$1" --no-owner --no-acl --exit-on-error', "sh", clone],
                           stdin=stream, stdout=LOG, stderr=LOG, check=True, timeout=180)
        restored = counts(clone)
        assert restored["orders"] > 0 and restored["migrations"] == expected["counts"]["migrations"]
        # Identify media references inside the restored backup, without exposing
        # any customer rows, addresses or credentials in command output.
        references = set()
        tables = json.loads(sql("SELECT json_agg(tablename) FROM pg_tables WHERE schemaname='public'", clone))
        for table in tables:
            assert re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]*", table)
            matches = sql(f'''SELECT coalesce(json_agg(m[1]),'[]'::json) FROM "{table}" t,
                LATERAL regexp_matches(row_to_json(t)::text, '/api/v1/media/([0-9a-fA-F-]+[.]webp)', 'g') m''', clone)
            # MediaService.key maps the public filename into this S3 prefix.
            references.update("images/" + name for name in json.loads(matches))
        phase("database-restore-verified", counts=restored)
        phase("backing-up-product-media")
        api = inventory()["alowalow-production-api-1"]
        api_env = dict(item.split("=", 1) for item in api["Config"]["Env"] if "=" in item)
        bucket = api_env["S3_BUCKET"]
        temp = "/tmp/a7-release-backup-" + str(time.time_ns())
        assert re.fullmatch(r"/tmp/a7-release-backup-\d+", temp)
        media = target / "media"
        media.mkdir(exist_ok=True)
        try:
            run(["docker", "exec", MINIO, "sh", "-c", '''set -eu
                umask 077
                mkdir -p "$1/config" "$1/media"
                mc --config-dir "$1/config" alias set a7 http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
                mc --config-dir "$1/config" ls --recursive --json "a7/$2" > "$1/objects.jsonl"
                mc --config-dir "$1/config" mirror --preserve "a7/$2" "$1/media" > "$1/mirror.log"
                ''', "sh", temp, bucket], timeout=300)
            run(["docker", "cp", f"{MINIO}:{temp}/media/.", str(media)], timeout=300)
            run(["docker", "cp", f"{MINIO}:{temp}/objects.jsonl", str(target / "objects.jsonl")])
        finally:
            run(["docker", "exec", MINIO, "sh", "-c", 'rm -rf -- "$1"', "sh", temp])
        objects = [json.loads(line) for line in (target / "objects.jsonl").read_text().splitlines()]
        objects = [obj for obj in objects if obj.get("type") == "file"]
        assert objects
        checksums = 0
        for obj in objects:
            key = pathlib.PurePosixPath(obj["key"])
            assert not key.is_absolute() and ".." not in key.parts
            copied = media / key
            assert copied.is_file() and copied.stat().st_size == obj["size"]
            etag = obj.get("etag", "").strip('"')
            if re.fullmatch(r"[0-9a-fA-F]{32}", etag):
                with copied.open("rb") as stream:
                    assert hashlib.file_digest(stream, "md5").hexdigest() == etag.lower()
                checksums += 1
        source_keys = {obj["key"] for obj in objects}
        unavailable_before = references - source_keys
        covered_references = references & source_keys
        assert all((media / key).is_file() for key in covered_references), "A stored DB media reference is missing from backup"
        # Audit/history can retain references to media already deleted before
        # this release. Preserve that state and inventory; never fabricate files.
        (target / "preexisting-unavailable-media.json").write_text(json.dumps(sorted(unavailable_before), indent=2))
        archive = target / "media.tar.gz"
        with tarfile.open(archive, "w:gz", compresslevel=1) as tar:
            tar.add(media, arcname="media")
        with tarfile.open(archive) as tar:
            assert sum(member.isfile() for member in tar) >= len(objects)
        shutil.rmtree(media)
        phase("backing-up-current-images")
        release_vars = dict(line.split("=", 1) for line in expected["release"].splitlines()
                            if "=" in line and not line.startswith("#"))
        refs = [release_vars[key] for key in ["ALOWALOW_API_IMAGE", "ALOWALOW_ADMIN_IMAGE", "ALOWALOW_MIGRATION_IMAGE"]]
        images = json.loads(run(["docker", "image", "inspect", *refs]))
        image_archive = target / "images-before.tar.gz"
        saving = subprocess.Popen(["docker", "image", "save", *refs], stdout=subprocess.PIPE, stderr=LOG)
        try:
            with image_archive.open("wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=1, mtime=0) as compressed:
                shutil.copyfileobj(saving.stdout, compressed, length=1024 * 1024)
            assert saving.wait(timeout=300) == 0
        finally:
            saving.stdout.close()
            if saving.poll() is None:
                saving.terminate()
                saving.wait(timeout=30)
        # Docker's containerd store identifies images by OCI manifest digest;
        # the classic image store uses the config digest. Validate both forms
        # and every referenced layer in one sequential archive read.
        blobs, documents = set(), {}
        with tarfile.open(image_archive, mode="r|gz") as tar:
            for member in tar:
                if not member.isfile():
                    continue
                stream = tar.extractfile(member)
                if member.name.startswith("blobs/sha256/"):
                    sha = member.name.rsplit("/", 1)[-1]
                    if member.size < 1024 * 1024:
                        data = stream.read()
                        assert hashlib.sha256(data).hexdigest() == sha
                        try:
                            documents[sha] = json.loads(data)
                        except (ValueError, UnicodeDecodeError):
                            pass
                    else:
                        assert hashlib.file_digest(stream, "sha256").hexdigest() == sha
                    blobs.add(sha)
                elif member.name == "manifest.json":
                    documents["manifest"] = json.load(stream)
                elif member.name == "index.json":
                    documents["index"] = json.load(stream)
        manifests = documents["manifest"]
        archived_ids = {item["Config"].rsplit("/", 1)[-1].removesuffix(".json") for item in manifests}
        for item in manifests:
            assert item["Config"].rsplit("/", 1)[-1] in blobs
            assert all(layer.rsplit("/", 1)[-1] in blobs for layer in item["Layers"])
        for item in documents.get("index", {}).get("manifests", []):
            sha = item["digest"].removeprefix("sha256:")
            assert sha in blobs
            manifest = documents[sha]
            assert manifest["config"]["digest"].removeprefix("sha256:") in blobs
            assert all(layer["digest"].removeprefix("sha256:") in blobs for layer in manifest["layers"])
            archived_ids.add(sha)
        assert {image["Id"].removeprefix("sha256:") for image in images} <= archived_ids
        with gzip.open(image_archive, "rb") as stream:
            while stream.read(8 * 1024 * 1024):
                pass
        verified = {
            "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "database": {"file": dump.name, "bytes": dump.stat().st_size, "sha256": digest(dump),
                         "restoreVerified": True, "restoredCounts": restored},
            "media": {"file": archive.name, "bytes": archive.stat().st_size, "sha256": digest(archive),
                      "objects": len(objects), "etagChecksumsVerified": checksums,
                      "restoredDbReferencesCovered": len(covered_references),
                      "preexistingUnavailableReferences": len(unavailable_before)},
            "runtimeConfigAndReleaseSaved": True, "keptOnServer": True,
            "images": {"file": image_archive.name, "bytes": image_archive.stat().st_size,
                       "sha256": digest(image_archive), "references": refs, "manifestVerified": True},
        }
        save("backup/verified.json", verified)
        check_support(expected, include_apps=True)
        phase("backup-complete", databaseBytes=dump.stat().st_size,
              mediaBytes=archive.stat().st_size, mediaObjects=len(objects), restoreVerified=True)
    finally:
        run(["docker", "exec", PG, "sh", "-c",
             'test "$1" != "$POSTGRES_DB" && exec dropdb -U "$POSTGRES_USER" --if-exists --force "$1"', "sh", clone])


KIND = "a7-tagam-weekly-backup/v1"
RUN_NAME = re.compile(r"weekly-\d{8}T\d{6}Z-[0-9a-f]{8}")


def atomic_json(path, value):
    temporary = path.with_name(path.name + ".next")
    temporary.write_text(json.dumps(value, indent=2))
    temporary.chmod(0o600)
    os.replace(temporary, path)


def verified_runs(base):
    result = []
    for path in base.iterdir():
        if not RUN_NAME.fullmatch(path.name) or path.is_symlink() or not path.is_dir():
            continue
        try:
            marker = path / "manifest.json"
            proof = path / "backup/verified.json"
            if marker.is_symlink() or proof.is_symlink():
                continue
            manifest = json.loads(marker.read_text())
            if (manifest.get("kind") == KIND and manifest.get("complete") is True
                    and manifest.get("directory") == path.name and proof.is_file()):
                result.append(path)
        except (OSError, ValueError):
            continue
    return sorted(result, key=lambda path: path.name, reverse=True)


def prune(base, keep, current):
    assert keep >= 1
    completed = verified_runs(base)
    assert current in completed
    retained = [current] + [path for path in completed if path != current][:keep - 1]
    removed = []
    for path in completed:
        if path not in retained:
            # Never touch manual/release backups, symlinks or incomplete runs.
            assert path.parent == base and path.resolve().parent == base.resolve()
            shutil.rmtree(path)
            removed.append(path.name)
    return removed


def publish(base, pending, final):
    assert pending.parent == base and final.parent == base and not final.exists()
    proof = json.loads((pending / "backup/verified.json").read_text())
    assert proof["database"]["restoreVerified"] and proof["images"]["manifestVerified"]
    # Do not publish a completed marker if any archived payload changed.
    for key in ["database", "media", "images"]:
        payload = proof[key]
        assert pathlib.Path(payload["file"]).name == payload["file"]
        assert digest(pending / "backup" / payload["file"]) == payload["sha256"]
    atomic_json(pending / "manifest.json", {
        "kind": KIND, "complete": True, "directory": final.name,
        "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "verified": proof,
    })
    pending.rename(final)
    link = base / ".latest.next"
    link.unlink(missing_ok=True)
    link.symlink_to(final.name)
    os.replace(link, base / "latest")


def acquire_lock(path, timeout=300):
    handle = path.open("a")
    deadline = time.monotonic() + timeout
    while True:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return handle
        except BlockingIOError:
            if time.monotonic() >= deadline:
                handle.close()
                raise TimeoutError("Deployment/backup lock is busy")
            time.sleep(1)


def cancelled(signum, frame):
    raise InterruptedError("Backup cancelled; cleanup required")


def main():
    global FOLDER, LOG
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keep", type=int, default=4)
    args = parser.parse_args()
    assert 1 <= args.keep <= 52
    assert socket.gethostname() == "a7-tagam", "This backup belongs to a7-tagam"
    assert ROOT.is_dir() and not ROOT.is_symlink()
    os.umask(0o077)
    base = ROOT / "backups/weekly"
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    assert not base.is_symlink() and base.resolve() == base.absolute()
    base.chmod(0o700)
    locks, pending = [], None
    signal.signal(signal.SIGTERM, cancelled)
    signal.signal(signal.SIGINT, cancelled)
    try:
        for name in [".backend-release.lock", ".deployment.lock"]:
            locks.append(acquire_lock(ROOT / name))
        assert shutil.disk_usage(base).free >= 4 * 1024 ** 3, "At least 4 GiB free space is required"
        name = "weekly-" + datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:8]
        pending = base / ("." + name + ".incomplete")
        pending.mkdir(mode=0o700)
        FOLDER = pending
        LOG = (pending / "operations.log").open("a")
        atomic_json(base / "last-run.json", {"state": "running", "run": name})
        preflight()
        backup()
        final = base / name
        publish(base, pending, final)
        pending = None
        FOLDER = final
        removed = prune(base, args.keep, final)
        atomic_json(base / "last-run.json", {
            "state": "success", "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "run": name, "retained": len(verified_runs(base)), "pruned": removed,
        })
        print(json.dumps({"state": "success", "run": name, "retained": len(verified_runs(base))}), flush=True)
    except Exception as error:
        # Provider stderr stays private; never disclose credentials or customer
        # rows via the journal/status file. Keep the last good backup untouched.
        atomic_json(base / "last-run.json", {
            "state": "failed", "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "errorType": type(error).__name__, "latestPreserved": True,
        })
        if LOG is not None:
            LOG.flush()
            log_path = FOLDER / "operations.log"
            shutil.copyfile(log_path, base / "last-failure.log")
            (base / "last-failure.log").chmod(0o600)
        print("Weekly backup failed; inspect private last-run.json/last-failure.log", file=sys.stderr)
        return 1
    finally:
        if LOG is not None:
            LOG.close()
        if pending is not None and pending.exists():
            assert pending.parent == base and pending.name.startswith(".weekly-")
            shutil.rmtree(pending)
        for handle in reversed(locks):
            handle.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
