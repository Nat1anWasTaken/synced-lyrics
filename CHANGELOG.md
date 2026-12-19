# Changelog

## [2.4.0](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.3.0...v2.4.0) (2026-12-19)


### Features

* **demo:** widen the song name over the hidden buttons when idle ([98adf35](https://github.com/Nat1anWasTaken/synced-lyrics/commit/98adf3566fb3f8ab1f386c98e8acd58bfb315ace))
* hide the controls and centre the artwork when the player is idle ([374523a](https://github.com/Nat1anWasTaken/synced-lyrics/commit/374523abe3692442dc8675c5982d816cf38e7359))
* hide the controls and centre the artwork when the player is idle ([bc59500](https://github.com/Nat1anWasTaken/synced-lyrics/commit/bc59500608c2b60726db6b33cc8b643d239fc05b))

## [2.3.0](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.2.2...v2.3.0) (2026-12-19)


### Features

* size lyrics and controls for desktop and tablet layouts ([62074e6](https://github.com/Nat1anWasTaken/synced-lyrics/commit/62074e65711f062c4b89caa4ec093f49fe313298))
* size lyrics and controls for desktop and tablet layouts ([9864eb7](https://github.com/Nat1anWasTaken/synced-lyrics/commit/9864eb7197a18179fd030472deafeff15e1c6ee1))


### Bug Fixes

* keep demo presets' shape and update the fontSize doc ([aab598c](https://github.com/Nat1anWasTaken/synced-lyrics/commit/aab598c1b67cd66d412fddb48ceabdd4523f999f))

## [2.2.2](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.2.1...v2.2.2) (2026-12-19)


### Bug Fixes

* keep the press highlight around the text when padding changes ([edef52d](https://github.com/Nat1anWasTaken/synced-lyrics/commit/edef52dd539e2d588b81870f117abbe5e4e0a59e))
* keep the press highlight around the text when padding changes ([7eac5d9](https://github.com/Nat1anWasTaken/synced-lyrics/commit/7eac5d9e910e7c6807e73d4f43c3fbeed2812f8f))
* stop the word-fill mask from cutting off descenders ([49989a4](https://github.com/Nat1anWasTaken/synced-lyrics/commit/49989a4b5eddc783f0e26760c312349bea0ff7f3))
* stop the word-fill mask from cutting off descenders ([537ea3f](https://github.com/Nat1anWasTaken/synced-lyrics/commit/537ea3f7e33c7da7d0d8501d403323b506846614))

## [2.2.1](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.2.0...v2.2.1) (2026-12-19)


### Bug Fixes

* sink a pressed lyric line under the highlight ([d1cb232](https://github.com/Nat1anWasTaken/synced-lyrics/commit/d1cb2320f3669bfb42f2628f3b6606aca6598022))
* sink a pressed lyric line under the highlight ([592b54e](https://github.com/Nat1anWasTaken/synced-lyrics/commit/592b54e14e48c11ba44ea2b0eaada2f7b5141e28))

## [2.2.0](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.1.1...v2.2.0) (2026-12-19)


### Features

* show line translations under the lyrics ([37e972d](https://github.com/Nat1anWasTaken/synced-lyrics/commit/37e972df0930c19d84f841d7e00c1cb2aca427a7))
* show line translations under the lyrics ([29f17de](https://github.com/Nat1anWasTaken/synced-lyrics/commit/29f17de11c6cc159bceead326858a67f8f6116b3))


### Bug Fixes

* translation parsing, visibility and fallbacks from review ([069e837](https://github.com/Nat1anWasTaken/synced-lyrics/commit/069e837f5e89f6887b4d90756f25452affd2947a))

## [2.1.1](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.1.0...v2.1.1) (2026-12-19)


### Bug Fixes

* stop lines jumping to their resting place for a frame at each line change ([d81f13a](https://github.com/Nat1anWasTaken/synced-lyrics/commit/d81f13af6cf96b8e7572c2002e2924943e72acf5))

## [2.1.0](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v2.0.0...v2.1.0) (2026-12-19)


### Features

* favourite and more buttons beside the song name ([cb9da52](https://github.com/Nat1anWasTaken/synced-lyrics/commit/cb9da5265d65fd595e9b67ac2d1e6f1666ce2b14))
* song name and artist component ([f2c2c2c](https://github.com/Nat1anWasTaken/synced-lyrics/commit/f2c2c2c4cc7676c5c893a28bf04b94697ae9174f))

## [2.0.0](https://github.com/Nat1anWasTaken/synced-lyrics/compare/v1.0.0...v2.0.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* the default font size is no longer a fixed 34px. It follows the component's box (34px × min(width / 402, height / 711), clamped to 16–128px), so it is unchanged only in a 402 × 711 view. Set `--am-lyrics-font-size: 34px` (or the `fontSize` prop) to keep the old size. The anchor and fade defaults are also capped at 25 % / 15 % / 30 % of the height.

### Features

* flowing album-art background component ([de9020a](https://github.com/Nat1anWasTaken/synced-lyrics/commit/de9020a721ca6c9387a554d230e590b96b721ee1))
* fluid sizing and compositor-driven motion ([8d233ab](https://github.com/Nat1anWasTaken/synced-lyrics/commit/8d233ab7b942e0a17737ece8fc48e2e25a354521))
* Now Playing transport buttons, progress bar and artwork ([7bf716f](https://github.com/Nat1anWasTaken/synced-lyrics/commit/7bf716f90b66c4a52a0b1db297dfeb04176b0348))


### Bug Fixes

* let lyrics blend with what is behind them ([fd90e1b](https://github.com/Nat1anWasTaken/synced-lyrics/commit/fd90e1b803b5f79cd357c58c1c737027f20c9663))
