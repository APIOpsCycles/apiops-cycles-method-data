# Migrate an existing APIOps project to OpenLint

New scaffolds use `openlint@1.3.0`. Existing projects keep their API contracts,
canvases, local checklist overrides and method guidance. Review local changes
before replacing scaffold files.

1. Use Node 22 or Node 24+. OpenLint declares `^22.0 || >=24.0`; Node 23 is
   unsupported. The generated project preinstall check rejects unsupported Node versions.
2. Remove `@stoplight/spectral-cli` from devDependencies and add
   `"openlint": "1.3.0"`. Retain the `yaml` dependency. Add this tested override:

   ```json
   {
     "overrides": {
       "@openlint/openlint-ruleset-bundler": {
         "@rollup/plugin-commonjs": "29.0.2"
       }
     }
   }
   ```

   Merge it with existing overrides. Review old Spectral-specific overrides
   before removing them; unrelated dependencies may still need them. The override
   removes the legacy glob dependency affected by
   [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).
   Revalidate custom JS rulesets and rescan dependencies when changing versions.
3. Rename `spectral/` to `openlint/` and `.spectral.yaml` to `.openlint.yaml`;
   update relative paths. Keep `extends: ["spectral:oas"]` in the base ruleset.
   OpenLint 1.3.0 provides it through `@openlint/ruleset-spectral-oas`.
   Switching to `openlint:openapi` can change policy and is a separate decision.
   Keep all project-specific rule bodies and custom functions. Recheck custom
   functions that import `@stoplight/spectral-*`; the official guide describes
   the corresponding `@openlint/openlint-*` packages.
4. Copy `scripts/run-api-lint.js`, `scripts/run-design-audit.js` and
   `audit-profiles.json` from the updated scaffold. Merge local audit customizations.
   Point `lint:openapi` to `node ./scripts/run-api-lint.js read-only` and
   `lint:openapi:full-crud` to `node ./scripts/run-api-lint.js full-crud`.
   Keep the existing audit and validate command names.
5. Add organisation or industry profiles to `audit-profiles.json` under `profiles`:

   ```json
   {
     "profiles": {
       "read-only": { "ruleset": "./openlint/read-only.yaml" },
       "full-crud": { "ruleset": "./openlint/full-crud.yaml" },
       "organisation": { "ruleset": "./openlint/organisation.yaml", "coverageProfile": "read-only" }
     }
   }
   ```

   Extend a shared profile in each local ruleset. Run
   `node scripts/run-design-audit.js organisation`. No shared engine changes are
   needed. `coverageProfile` selects the checklist applicability profile and defaults to
   `read-only`; choose `full-crud` for CRUD extensions, or a profile in your local
   checklist override. Profile names contain lowercase letters, digits and hyphens.
6. Merge the updated `.github/workflows/openapi-lint.yml`, README lint guidance
   and AGENTS.md. Preserve branch protection requirements: the workflow job ID
   changes from `spectral` to `openlint`; update required check names accordingly.
   Lint errors must still allow report generation and artifact upload. Fork PRs
   may lack check-write permission; artifacts remain available without granting
   untrusted PRs additional permissions.
7. Run `npm install` once to update your own `package-lock.json`, then commit
   both manifests. Do not copy the scaffold lock over an existing project's
   dependency tree. Verify `npm ci` twice and confirm the lockfile is unchanged.
   New scaffolds ship `dependency-lock.json` (npm packaging excludes files named
   package-lock.json); the generator renames it and fills in the project name.
8. Run `npm run validate:openapi`, `npm run audit:design`,
   `npm run audit:design:full-crud` and any custom profiles. Verify a known invalid
   contract fails and appears in reports. The old starter contained an invalid
   path parameter reference: remove the `categoryId` reference from `/items` GET
   if it remains a path parameter and `/items` has no `{categoryId}` segment.

## Report compatibility

JSON, Markdown, HTML, JUnit and legacy read-only report paths remain available.
JSON consumers must migrate `report.spectral` to `report.lint`. The new object
contains `engine`, `version` (when available), `ruleset`, `status`, `exitCode`,
`errors`, `warnings`, `findings` and `executionError`. Findings contain `ruleId`
(formerly `code`), string severity (`error`, `warning`, `info`, `hint`), `message`,
`path`, `source` and `range`. Range coordinates remain zero-based.

The lint status is `pass`, `gap` for contract errors, or `error` for an execution
or output problem. Both failing statuses return a nonzero audit exit. Warnings
remain advisory. Method coverage, checklist overrides and stage summaries are
unchanged and continue to appear independently in all reports. JUnit's lint suite
is now named `API lint`.

## Verified upstream references

Verified 2026-12-16: [OpenLint](https://openlint.org/),
[official Spectral migration guide](https://docs.openlint.org/migration-guides/spectral/),
[source repository](https://github.com/openlint/openlint), and npm package metadata
for `openlint@1.3.0`. The guide mentions v0.x compatibility; this scaffold tests
the compatibility ruleset with 1.3.0 directly.

OpenLint handles JSON/YAML, OpenAPI 2, 3.0, 3.1 and 3.2, AsyncAPI 2/3 and Arazzo 1.
Its CLI offers JSON, Markdown, HTML, JUnit, stylish, text, pretty, TeamCity,
GitHub Actions, SARIF, Code Climate and GitLab output. APIOps uses quiet JSON and
renders its own reports so method coverage remains included.
