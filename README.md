# Workout Logger

Local-first strength training logger. A web app plus an Android build from the
same codebase, sync between devices, and accounts for a few users.

The web and Android apps have the same features. The Android app's rest timer
also alerts in the background and with the screen locked, and it gets web
updates from the server without a new APK.

Status: in daily use, replacing FitNotes. The app logs workouts locally and
works offline, with exercise history, records, a calendar, and frequency
stats. It tracks body measurements, logged by hand, imported from a file, or
read from Health Connect on Android, and charts them with lifts. It syncs
between devices through the server after a Google sign-in, and the server
backs up to R2. A CLI and more analytics are future work; see [docs/implementation-plan.md](docs/implementation-plan.md).

## Screenshots

Phone:

![Phone screens: today, session, logging, adding an exercise, exercise history, calendar, routines, exercises, measurements, combined measurement chart in dark theme](docs/screenshots/phone.webp)

Desktop:

![Desktop screens: session and logging, exercise history, calendar and frequency, routines, measurements chart, today in dark theme](docs/screenshots/pc.webp)

## Documentation

- [docs/glossary.md](docs/glossary.md) - terms used in the code and docs
- [docs/features.md](docs/features.md) - feature requirements and priorities
- [docs/architecture.md](docs/architecture.md) - tech stack, data model, platform specifics
- [docs/sync.md](docs/sync.md) - sync protocol
- [docs/accounts.md](docs/accounts.md) - login, roles, quotas, privacy
- [docs/privacy.md](docs/privacy.md) - GDPR: what is processed, requests, breaches, keeping it compliant
- [docs/migrations.md](docs/migrations.md) - schema migrations, data fixes, version compatibility
- [docs/backups.md](docs/backups.md) - backup layers and restore procedures
- [docs/deployment.md](docs/deployment.md) - VPS/Dokploy deployment and recovery procedures
- [docs/fitnotes-import.md](docs/fitnotes-import.md) - migrating data from FitNotes
- [docs/implementation-plan.md](docs/implementation-plan.md) - phases and milestones
- [docs/open-questions.md](docs/open-questions.md) - undecided items

## License

The source is published for reference. Pull requests are not accepted, and
there is no support. Noncommercial use is allowed under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md).

If you run your own server from this code, you are responsible for its
users' data, and the privacy notice in the app describes this server, not
yours: see [docs/privacy.md](docs/privacy.md#running-your-own-server).
