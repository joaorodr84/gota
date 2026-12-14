# Building Gota

The engineering narrative, told by era: why things were built the way they were. What the app does
is in [CHANGELOG.md](CHANGELOG.md).

## Era 1 — Setting the rules (14 December 2026)

The repository started empty, with its working rules taken from DigiSpin: task IDs, a branch per
task, Conventional Commits, and `develop` ahead of a release-only `main`. Two things were added
because Gota handles health data in a public repository: real reports are ignored by git, and test
fixtures must be invented (GOTA-1).
