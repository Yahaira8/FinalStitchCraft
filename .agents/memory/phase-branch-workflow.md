---
name: Phase branch workflow
description: The project uses a feature branch for each development phase.
---

The user uses feature branches for each phase of the project, with `main` serving as the baseline/source for the phase branches. The user says Google AI Studio and GitHub are in sync. The Replit `phase-1-foundation` checkout can still be older than GitHub `main`, so verify which branch the preview is serving before diagnosing a missing feature.

**Why:** the user clarified that AI Studio and GitHub are synced, and the current Replit preview was serving an older phase branch despite newer code being present on the GitHub main tracking ref.

**How to apply:** inspect and preserve the current branch when building or debugging. Compare the active preview branch with `main` when code appears unexpectedly old. Do not switch branches or restore `main` unless the user asks.
