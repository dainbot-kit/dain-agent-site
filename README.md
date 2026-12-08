# Agent Desk: static site

Your own team of AI agents, running on your own computer.

This repository holds the public static build of the Agent Desk website and its source.

- The site files are at the repository root and are served by GitHub Pages at
  https://dainbot-kit.github.io/dain-agent-site/
- `source/apps/www/` is the Astro source. Build it with `PUBLIC_SITE_MODE=public`. It depends on
  workspace packages from the upstream monorepo, so it is kept here for reference.
- This public build is static only. It has no backend. The live clock uses the browser's own time,
  and the voice panel and plug-in "Connect" buttons say "Available on the private version".

Licensed under Apache 2.0. See `LICENSE` and `NOTICE`.
