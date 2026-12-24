# PaperForge Project Rules

- **Serverless Function Hygiene**: Maintain `outputFileTracingExcludes` in `next.config.js` so static assets, datasets, and non-runtime files do not bloat Vercel serverless function bundles (10 GB cap).
