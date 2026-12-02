# Weekly production backups

The owner requested server-side automatic backups on 2026-12-02. The timer
runs independently of the workstation, Codex and SSH sessions.

- Schedule: **Sunday 04:00 Asia/Ashgabat** (Saturday 23:00 UTC).
- Timer/service: `a7-tagam-backup.timer` / `a7-tagam-backup.service`.
- Script: `/usr/local/lib/a7-tagam/production_backup.py`, installed root-owned.
- Storage: `/opt/alowalow/production/backups/weekly/`, private mode 0700.
- Retention: the **four most recent successful verified runs**, including the
  newly completed run even if the host clock moves backward. Existing manual
  and release backups are outside this rotation and are never removed.

## Contents and verification

Each completed `weekly-<UTC timestamp>-<suffix>/` contains:

- `backup/database.dump`: consistent custom-format PostgreSQL dump. Every run
  restores it into its own temporary `a7_weekly_check_*` database and checks
  users, orders, items and migration counts. The clone is dropped afterward;
  production is never restored, reset or seeded by this task.
- `backup/media.tar.gz`: full current MinIO bucket, including product/customer
  media. Object sizes and single-part ETag checksums are verified. Stored DB
  media references are inventoried; already unavailable historical references
  are recorded without fabricating missing files.
- `backup/images-before.tar.gz`: current API, admin and migration images,
  with OCI configs/manifests/layers and archive checksums verified.
- Private runtime environment, Compose files and current/previous release
  manifests. No credentials or customer rows are printed into the journal.
- `backup/verified.json`, `manifest.json`, phase records and a private operation
  log. A completed directory and `latest` link appear only after verification
  and final payload SHA-256 checks.

The service takes the existing backup/release and deployment locks, requires
at least 4 GiB free disk space, and runs with lower CPU/I/O priority. It never
restarts application containers. PostgreSQL and MinIO must be healthy; an
unhealthy API alone does not prevent backing up its data. Release/environment
hashes and container identities must remain unchanged during the run.

On failure, the last good backup is preserved, the new incomplete files are
removed, and `last-run.json` plus private `last-failure.log` retain the result.
Systemd retries after 15 minutes, limited to three starts within six hours.
`Persistent=true` catches up on a missed timer occurrence after the server
returns. Failures are visible locally; no external email/notification channel
has been configured.

## Operator commands

```bash
systemctl list-timers a7-tagam-backup.timer
systemctl status a7-tagam-backup.service
sudo systemctl start a7-tagam-backup.service
cat /opt/alowalow/production/backups/weekly/last-run.json
sudo journalctl -u a7-tagam-backup.service --no-pager -n 40
```

Private payload verification:

```bash
cat /opt/alowalow/production/backups/weekly/latest/backup/verified.json
```

Stop future automatic runs with `sudo systemctl disable --now
a7-tagam-backup.timer`. This preserves existing backups and does not stop or
modify the application. Do not remove the service while a backup is running.

## Restore and limits

These are **on-server copies**, not encrypted off-host disaster-recovery
backups. Losing the server/storage can also lose these copies. Off-host storage
and external alerting remain separate, unconfigured infrastructure work.

Database and object storage are copied sequentially while the application stays
online, not as one atomic cross-system snapshot. Objects are checksum-verified;
historical media already absent at backup time cannot be recovered. Maps,
OSRM/Nominatim data and ephemeral Redis state are not copied by this service.

For recovery, first verify hashes and restore into a **separate** database and
media location. Review application/schema compatibility and orders created
since the snapshot before any operator-directed cutover. Never restore an old
dump over live orders merely to roll back application code.

## Maintenance verification

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/tests -v
sudo systemd-analyze verify /etc/systemd/system/a7-tagam-backup.service \
  /etc/systemd/system/a7-tagam-backup.timer
```

Six focused tests cover corrupt-archive publication, retention boundaries,
clock rollback, lock exclusion, failure cleanup and preservation of the last
successful backup. A real production backup/isolated restore is required after
installation or changing the backup pipeline; unit tests do not replace it.

## First production proof — 2026-12-02

Run `weekly-20261202T085822Z-d049bbea` completed at **13:59:51 Asia/Ashgabat**.
The 10,438,882-byte database dump restored 2,299 users, 1,372 orders, 4,034 item
rows and 57 migrations. All 2,602 media objects passed size/ETag checks, covering
all 1,327 stored database references; no preexisting unavailable references were
found. The 383,043,132-byte media archive and 477,448,511-byte image archive
passed verification. SHA-256 values are in the private `backup/verified.json`.

No temporary restore database remained. All eight production container IDs,
runtime env and current release hashes matched their pre-install snapshots.
API/admin returned HTTP 200. The initial service exited 0 with no retries; the
timer is enabled and waiting for **2026-12-06 04:00 Asia/Ashgabat**.
