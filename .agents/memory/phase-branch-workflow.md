---
name: Phase branch workflow
description: The project uses a feature branch for each development phase.
---

The user uses feature branches for each phase of the project, with `main` serving as the baseline/source for the phase branches. Treat the checked-out phase branch as the active project source; do not replace it with `main`.

**Why:** the user clarified that phase branches are intentional and should not be mistaken for incomplete imports.

**How to apply:** inspect and preserve the current branch when building or debugging. Do not switch branches or restore `main` unless the user asks.
