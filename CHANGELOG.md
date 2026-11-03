# Changelog

## [1.4.0](https://github.com/vip-pana/health-tracker/compare/v1.3.0...v1.4.0) (2026-11-03)


### Features

* **allenamento:** log an activity done outside the app (a run with the watch, a padel match) — any past day, minutes, km and heart rate, kcal estimated, then the effort screen ([#4](https://github.com/vip-pana/health-tracker/issues/4)) ([29c1cf8](https://github.com/vip-pana/health-tracker/commit/29c1cf8a9f02d143bf8f279c7b7afa9e81c941fb))

## [1.3.0](https://github.com/vip-pana/health-tracker/compare/v1.2.0...v1.3.0) (2026-11-03)


### Features

* **allenamento:** warm-up and cool-down on every program day, worked out from the day's movements — guided timer in the session (first and last story), shown in Oggi, done/skipped saved and in the summary ([5349bc3](https://github.com/vip-pana/health-tracker/commit/5349bc353780956925590392ac206989681dcd5d))

## [1.2.0](https://github.com/vip-pana/health-tracker/compare/v1.1.0...v1.2.0) (2026-11-02)


### Features

* **app:** new logo, an H whose crossbar is a heartbeat; PNG icons for the iOS Home screen (180 px, iOS ignores SVG there) and Android (192/512, maskable) ([1a12a0d](https://github.com/vip-pana/health-tracker/commit/1a12a0d40b4facf956455fff61224f3db3c2a5d0))

## [1.1.0](https://github.com/vip-pana/health-tracker/compare/v1.0.0...v1.1.0) (2026-11-02)


### Features

* **deploy:** releases with release-please — merging the release PR builds the image on ghcr and deploys it on victus through the shared deploy wrapper (backup, .env key guard, health check on the new version, rollback) ([1ce1a31](https://github.com/vip-pana/health-tracker/commit/1ce1a3117d0bb1a0b9604629bc5eac871c700bcc))
