---
name: Replit origin check
description: Why API POSTs returned "Origin mismatch" in the Replit preview and how the server check must handle it.
---

The server's CSRF-style origin check must trust Replit's own domains (REPLIT_DEV_DOMAIN / REPLIT_DOMAINS), not just the Host header.

**Why:** behind Replit's preview proxy plus Vite's `changeOrigin` proxy, Host becomes `localhost:3001` and X-Forwarded-Host doesn't match the browser origin, so every sign-in POST (Google, demo, email) failed with 403 "Origin mismatch" while it worked in Google AI Studio.

**How to apply:** if POSTs fail only on Replit, check this first. Keep foreign origins rejected.
