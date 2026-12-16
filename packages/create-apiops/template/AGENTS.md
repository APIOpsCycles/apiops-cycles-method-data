## Skills
A skill is a set of local instructions to follow that is stored in a `SKILL.md` file.

### Available skills
- new-api-guide: Guide users through the APIOps Cycles method to design and scope a new API from business need to publishing and improvement. (file: node_modules/apiops-cycles-method-data/skills/new-api-guide/SKILL.md)
- canvas-import-json-authoring: Create or review importable CanvasCreator JSON files. (file: node_modules/canvascreator/.agents/skills/canvas-import-json-authoring/SKILL.md)
- export-cli-usage-patterns: Create, review, or troubleshoot CanvasCreator export CLI usage. (file: node_modules/canvascreator/.agents/skills/export-cli-usage-patterns/SKILL.md)

### How to use skills
- Open the listed `SKILL.md`
- Load only the needed references
- Prefer package-provided scripts and snippets over custom reinvention
- Keep project outputs in `specs/` and `docs/`

## Project-first method rules
- For a new API, start with `npm run method:start` and `npm run method:resources:strategy` before editing `specs/openapi/api.yaml`.
- Use `npm run method:canvases:new-api` to generate empty starter canvases under `specs/canvases/`.
- Do not treat the presence of `specs/openapi/api.yaml` as evidence that the method is already in API Design.
- Stay in APIOps strategy work until station criteria and resource guidance show it is time to move forward.

## API lint and audit
- Use OpenLint through the existing `lint:openapi` and `audit:design` commands; use Node 22 or Node 24+.
- Configure additional profiles in `audit-profiles.json` and rulesets in `openlint/`; keep organisation and industry policies out of the shared audit engine.
- Preserve the `spectral:oas` compatibility base unless an explicit policy change is intended.
- Treat `lint.status` values `gap` and `error` as failures. Keep method coverage visible in reports.
- Commit dependency lockfile changes and verify with `npm ci`.
