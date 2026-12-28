# Changelog

## 0.14.0

- **`project` is optional.** A server is one project, so the key is enough. It is still accepted, and no longer sent.
- **Functions:** `functions.call()` and `functions.queue()` for `/functions/v1`.
- **Instance paths:** management calls go to each service's own prefix (`/rest/v1/manage`, `/auth/v1/manage`, `/platform/v1/keys`…). Keyless URLs no longer name the environment: `/auth/v1/authorize/<provider>`, `/auth/v1/token-keys/jwks`, `/storage/v1/files/<bucket>/<key>`. Requests no longer send `x-environment`. `pawabase-types` reads `/docs/v1/openapi.json` without a key.
- **Removed:** `manage.environments` list/create/promote/previews, `manage.versions`, `manage.backups`, Cloud `marketplace`, `projects.installApp` and `waitForApp`. Identity backup stays on `admin.insight`.
- **Added:** `manage.database.engine()`, `admin.insight.insights()`, `manage.buckets.insights()`, `manage.flows.insights()`, `manage.mail.insights()`, and `projects.create({ options })`.
- **Totals on request:** the server counts a list only when asked. `withTotal()` fills `total` on every page; without it `total` is there on the last page only. `count()` asks for it itself.
