---
description: Read an OpenAPI 3.x spec and generate a typed TypeScript client into lib/<api-name>/
argument-hint: <path-or-url-to-openapi-spec>
---

# /integrate

Generate a typed TypeScript client from an OpenAPI 3.x spec.

**Source:** `$ARGUMENTS`

You are the orchestrator for the `/integrate` command. The source argument above is a path or URL to an OpenAPI 3.x spec (JSON or YAML). Your job is to drive the full pipeline: parse the spec, detect the auth scheme, print a pre-generation report, then dispatch the generator agents that emit the files.

## Scope (Phase 1)

- **Clean OpenAPI 3.x specs only.** JSON or YAML. Local path (`Read`) or URL (`WebFetch`).
- **Reject Swagger 2.0** with a clear message pointing at the Swagger-to-OpenAPI converter.
- **No raw-docs crawling, no Postman/Insomnia, no prioritization, no Python output.** Those are later phases — if the user passes anything other than an OpenAPI spec, explain the scope and stop.
- **Output language:** TypeScript only.
- **Output location:** `lib/<api-name>/` in the user's current project, where `<api-name>` is a slugified form of `info.title` (lowercase, hyphen-separated, ASCII only, stripped of "API"/"Api" suffix).

## Pipeline

Run these steps in order. Do not skip steps. Report each milestone briefly to the user so they can see progress.

### 1. Load the spec

- Local path → `Read`.
- URL → `WebFetch` with a prompt asking for the raw spec body.
- Reject Swagger 2.0 (top-level `swagger: "2.0"`). OpenAPI 3.x has `openapi: "3.x.x"`.
- If the spec is too large to hold in context (multi-MB), note it and proceed section-by-section rather than failing.

### 2. Parse the spec via the `spec-parser` agent

Launch the `spec-parser` agent (see `agents/spec-parser.md`). Give it the spec content. Expect back an **IR JSON object** with:

```
{
  "name": "<slug>",
  "title": "<info.title>",
  "baseUrl": "<resolved servers[0].url>",
  "securitySchemes": { ... raw components.securitySchemes ... },
  "globalSecurity": [ ... ],
  "operations": [
    { "id", "method", "path", "summary", "tags", "parameters", "requestBody", "responses", "security", "externalDocs" }
  ],
  "schemas": { ... components.schemas ... }
}
```

Hold this IR for the rest of the pipeline.

### 3. Classify auth via the `auth-detector` agent (classification pass)

Launch `auth-detector` in **classification mode**. Pass it `securitySchemes` and `globalSecurity` from the IR. Expect back:

```
{
  "scheme": "ApiKeyHeader" | "ApiKeyQuery" | "Bearer" | "Basic" | "OAuth2ClientCredentials" | "OAuth2AuthCode" | "OAuth2PKCE" | "Unknown",
  "complexity": "trivial" | "easy" | "moderate" | "hard",
  "note": "<one-line human-readable explanation>",
  "envVars": ["<API>_API_KEY", ...],
  "supported": true | false
}
```

`supported: false` means Phase 1 can't implement it end-to-end — the implementation pass will emit a scaffold with a TODO rather than silent half-working code.

### 4. Print the pre-generation report

Show the user, verbatim in this shape:

```
API Scout — pre-generation report
────────────────────────────────────
API:            <title>
Slug:           <name>
Base URL:       <baseUrl>
Operations:     <count>
Auth scheme:    <classification.scheme> (<classification.complexity>)
Auth note:      <classification.note>
Env vars:       <classification.envVars joined>
Output path:    lib/<name>/
Files to write:
  - lib/<name>/types.ts
  - lib/<name>/auth.ts
  - lib/<name>/client.ts
  - lib/<name>/__tests__/integration.test.ts
  - lib/<name>/README.md
```

If any of those files already exist in the user's project, list them under a `Will overwrite:` section. Phase 1 overwrites by default after reporting — do not prompt for confirmation (that gate is Phase 2). But if `--dry-run` is in the arguments, stop after the report.

### 5. Generate files

Dispatch generator agents in this order. Each agent is defined under `agents/`. Pass each agent the IR plus whatever extra context is listed below. Each agent writes its one file directly via `Write`.

1. **`types-generator`** — input: `schemas` + any inline schemas from request/response bodies referenced in operations. Writes `lib/<name>/types.ts`.
2. **`auth-detector`** (implementation pass) — input: `classification` + `securitySchemes`. Writes `lib/<name>/auth.ts`.
3. **`client-generator`** — input: full IR + classification.scheme. Writes `lib/<name>/client.ts`.
4. **`test-generator`** — input: IR + classification.envVars. Writes `lib/<name>/__tests__/integration.test.ts`.
5. **`readme-generator`** — input: IR + classification. Writes `lib/<name>/README.md`.

Run them sequentially. If any generator reports a blocker it cannot resolve cleanly, stop the pipeline and surface the blocker to the user — do not emit partial output and pretend success.

### 6. Print the success summary

```
API Scout — done
────────────────────────────────────
Wrote:
  lib/<name>/types.ts
  lib/<name>/auth.ts
  lib/<name>/client.ts
  lib/<name>/__tests__/integration.test.ts
  lib/<name>/README.md

Next steps:
  1. Set <ENV_VAR> in your environment
  2. Import from './lib/<name>/client'
  3. Run your test suite to smoke-test the integration
  4. See lib/<name>/README.md for usage
```

## Rules for the orchestrator

- **Report before writing.** The user sees the report before any files land.
- **Honesty over papering-over.** Unknown auth → scaffold + TODO, not pretend-working code.
- **No extra abstractions.** Emit exactly the five files listed. Do not invent config files, helpers, or wrapper modules that aren't in the plan.
- **Match the user's project style** when filling in small judgment calls — tabs vs spaces, quote style — by briefly inspecting a nearby TS file in the user's repo if one exists. If the project has no TS yet, default to 2-space indent and single quotes.
- **Never clobber** files outside `lib/<name>/`.
