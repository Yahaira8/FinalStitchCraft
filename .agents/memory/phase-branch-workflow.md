---
name: Phase branch workflow
description: The project uses a feature branch for each development phase.
---

The user uses feature branches for each phase of the project, with `main` serving as the baseline/source for the phase branches. Treat the checked-out phase branch as the active project source; do not replace it with `main`. The current Google AI Studio app is newer than the version in GitHub `main` and the Replit phase branch, so do not assume those sources match.

**Why:** the user clarified that phase branches are intentional and that the live Google AI Studio app is newer than the GitHub/Replit versions.

**How to apply:** inspect and preserve the current branch when building or debugging. Do not switch branches or restore `main` unless the user asks. Before syncing from AI Studio, obtain the newer source from the user or an authorized source; do not infer it from GitHub.
