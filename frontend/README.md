# React + TypeScript + Vite

## Supabase Auth setup

Copy `.env.example` to `.env.local` and provide the existing Supabase project's
URL and browser-safe publishable key (a legacy anon key is also accepted as
`VITE_SUPABASE_ANON_KEY`). Local `.env` files are ignored by Git. Never add a
service-role key or database password to frontend configuration.

Start the app with `npm run dev`. The app restores and validates a saved Auth
session before showing the existing pages; without a valid session it shows the
sign-in and account creation screen. Supabase email confirmation settings may
require a user to confirm their email before signing in. The dashboard still
uses labelled sample data; personal records are not yet loaded from the database.

The existing SQL migration must be reviewed and applied separately before
personal profile or productivity data can be persisted. This frontend change
does not apply migrations or change Supabase project settings.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
