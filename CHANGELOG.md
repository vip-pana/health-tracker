# Changelog

## [1.2.0](https://github.com/vip-pana/health-tracker/compare/v1.1.0...v1.2.0) (2026-11-02)


### Features

* **app:** new logo, an H whose crossbar is a heartbeat; PNG icons for the iOS Home screen (180 px, iOS ignores SVG there) and Android (192/512, maskable) ([1a12a0d](https://github.com/vip-pana/health-tracker/commit/1a12a0d40b4facf956455fff61224f3db3c2a5d0))

## [1.1.0](https://github.com/vip-pana/health-tracker/compare/v1.0.0...v1.1.0) (2026-11-02)


### Features

* **deploy:** releases with release-please — merging the release PR builds the image on ghcr and deploys it on victus through the shared deploy wrapper (backup, .env key guard, health check on the new version, rollback) ([1ce1a31](https://github.com/vip-pana/health-tracker/commit/1ce1a3117d0bb1a0b9604629bc5eac871c700bcc))
