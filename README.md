# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

## PostHog (opt-in)

The browser SDK initializes only when `VITE_POSTHOG_ENABLED=true` and both `VITE_POSTHOG_PROJECT_TOKEN` and `VITE_POSTHOG_HOST` are set to non-empty values (the host must be an absolute HTTP(S) URL, e.g. `https://us.i.posthog.com` for US Cloud). Vite embeds these values at build time, so changing production configuration requires a new build and deployment. Use the public project token, never a secret API key; leave the flag `false` until the project host/token and privacy approval are available.

Explicit events only: `request_workflow_started`, `request_submission_succeeded`, `request_submission_failed`, and `inventory_grid_opened`. Submission outcomes are recorded only around the create-request API mutation; client-side validation failures are not reported; server-side rejections, including stock conflicts, are counted as failures. No request, project, product, user, URL, notes, or other form values are sent as event properties.

The SDK disables autocapture, rage clicks, pageviews/pageleaves, session replay, exception/performance capture, feature-flag requests, surveys, conversations, and external scripts. Persistence is memory-only and person profiles are disabled. A `before_send` allowlist retains only the public project token, an anonymous SDK-generated `distinct_id`, and the disabled-person-processing flag in event properties; URL/referrer/browser/session metadata and any other properties are stripped. The anonymous ID exists only for the current page load (SPA navigation stays within that load). This does not prevent the PostHog endpoint or network infrastructure from observing transport metadata such as source IP or browser-sent request headers; confirm the project's IP handling, GeoIP enrichment and retention settings before enabling collection; client-side event filtering cannot prevent transport-level IP exposure.

PostHog exception reporting and source-map uploads are not configured. Existing application/router error handling remains unchanged.
