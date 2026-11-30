# Local snapshot testing — 2026-11-29

The owner requested a fresh production database copy for testing the admin and
the Flutter customer app. PostgreSQL was exported through the owner's SSH
ControlMaster session using a consistent custom-format `pg_dump`, streamed
directly to the workstation. No production migration or data write was run.

## Active local runtime

| Component | Target |
| --- | --- |
| PostgreSQL container | `alowalow-postgres-1`, port 5432 |
| Active snapshot database | `alofood_local_20261129220055` |
| Previous database | `alofood`, retained |
| API | `http://localhost:4000/api/v1` |
| Admin | `http://localhost:5173` |
| Redis | local DB 1 |
| Image storage | local MinIO, `alowalow-media` |
| Local SMS / push | `console` |
| Receipt consumer | isolated local agent key, no print agent connected |

`apps/api/.env` selects the snapshot through `DATABASE_URL`. Redis uses its
own local DB, and no production provider credentials were copied into the
runtime. `apps/admin/.env` points at the local API. Receipt jobs retain their
history, while the fresh local agent key prevents an existing printer consumer
from automatically taking imported jobs.

The snapshot began at **22:00:55 Asia/Ashgabat** and contains 2,280 users,
1,316 orders and 550 products. The catalog API exposes 530 products because
20 belong to archived categories. All original rows were retained. Production
had 51 applied migrations; the existing additive customer-analytics migration
was deployed to the local copy, bringing it to 52.

All 1,229 referenced image files are available in local MinIO. One missing
file was fetched through the production API over the existing SSH session and
added locally.

## Backup and rollback

Private artifacts are under the ignored directory:

```text
work/local-db-refresh/20261129-215825/
```

It contains the verified previous-local dump, the verified production dump,
their SHA-256 manifests, the previous API `.env`, media-sync results and a real
API verification report. The directory is private (mode 700); dumps and env
backups use mode 600. Keep the artifacts outside Git.

To return to the previous local runtime, restore `api.env.before` to
`apps/api/.env` and restart the local API. This restores the previous database,
Redis and local provider settings. The old database and MinIO objects were
preserved, so no database restore is needed for that rollback.

## Mobile client

The Flutter project is the sibling `A7-TAGAM-food-delivery` repository. Its
**A7-tagam · Android phone · LOCAL database** launch profile points to
`http://127.0.0.1:4000/api/v1/`, uses the real API and leaves the fallback URL
empty. Its pre-launch task runs `adb reverse tcp:4000 tcp:4000`. Keep the phone
connected by USB while using this profile. Emulator and iOS-simulator/macOS
LOCAL profiles are also provided.

The debug APK was built with those local defines, installed on the connected
Samsung through an in-place update, and launched. Application-open and screen
events were received in the new local analytics table. `flutter analyze`
reported no issues, and all 27 Flutter tests passed. The debug APK was installed
with `adb install -r`, retaining the application's existing device data.

The real local API was authenticated using a development OTP kept in memory;
protected orders, catalog, page-access and login-journal requests succeeded.
Order and visible-product counts matched direct SQL counts, and an image read
returned HTTP 200. The temporary verification session was logged out. Existing
browser/mobile sessions may need a fresh local login after the database swap.
