# API Scout — Phase 1 Acceptance Script

Reproducible manual verification for the Phase 1 `/integrate` pipeline. Run this whenever an agent, command, or fixture changes. Every step below must pass before Phase 1 is considered green.

There is no automated test runner — the plugin ships no executable code of its own. The generator *is* Claude, so acceptance is "run `/integrate` against each fixture in a scratch project and confirm the output compiles and matches the golden reference."

## Prerequisites

- Claude Code installed, with this plugin registered (from local path — see the plugin `README.md`).
- Node 18+ and `npm` on your `PATH` (needed for `tsc` and `vitest` in the scratch project).
- A scratch TypeScript project to generate into. The same one can be reused across fixtures:

  ```bash
  mkdir -p /tmp/api-scout-scratch && cd /tmp/api-scout-scratch
  npm init -y
  npm install --save-dev typescript@5 vitest@2 @types/node@20
  npx tsc --init --strict --target es2022 --module nodenext --moduleResolution nodenext --esModuleInterop --skipLibCheck
  ```

- Start every step from that scratch project. Delete `lib/` between runs if you want a clean slate: `rm -rf lib/`.

## Step 1 — Tiny spec smoke test

The tiny fixture is the fastest feedback loop and the only run with a committed golden reference.

```
/integrate <repo-path>/test/fixtures/tiny.yaml
```

**Expected:** `lib/tiny/` exists and contains:

```
lib/tiny/
  client.ts
  types.ts
  auth.ts
  README.md
  __tests__/integration.test.ts
```

**Diff against the golden reference** at `test/golden/tiny/`. This is a *reviewer* comparison, not strict equality — check that:

- All five files are present and non-empty.
- `auth.ts` uses the `ApiKeyHeader` template with `TINY_API_KEY` and the `X-Api-Key` header.
- `client.ts` exports `listPets`, `createPet`, `getPet`, `getHealth` with signatures matching the golden shape (single options object for multi-param / body ops, positional for single required primitive).
- `types.ts` exports `Pet`, `Species`, `Owner`, `PetList`, `CreatePetRequest` with the `Species` union as `'dog' | 'cat' | 'bird' | 'fish'` and `nickname` typed as `string | null`.
- `integration.test.ts` uses `describe.skipIf(!process.env.TINY_API_KEY)` and tests a `GET` operation (not a write).
- `README.md` lists the four functions grouped by tag and shows a copy-pasteable quick-start.

Deviations in naming, comments, or ordering are acceptable. Deviations in **semantics** (missing `?` on optional fields, wrong auth header, `any` anywhere) fail the step.

## Step 2 — `tsc --strict` gate

From the scratch project:

```bash
npx tsc --noEmit
```

Must exit 0 with no errors. Run this after **every** fixture generation, not just tiny.

The scratch project's `tsconfig.json` (from Prerequisites) already has `strict: true` — no extra flags needed. If `tsc` complains about missing Vitest types, add `"types": ["node", "vitest/globals"]` to `compilerOptions`.

## Step 3 — Real API fixtures

Repeat for each of the three committed specs. **Delete `lib/` between runs** so one generation does not contaminate the next.

### Stripe

```
/integrate <repo-path>/test/fixtures/stripe.yaml
```

**Expected:** `lib/stripe/` present. The pre-generation report must classify auth as `Bearer` (Stripe uses HTTP bearer; the `basicAuth` entry is a secondary scheme). Expect ~400+ operations and a large `types.ts`. Run `npx tsc --noEmit` — must be green.

Known caveat: Stripe's spec has polymorphic operation bodies that may land in `client-generator`'s `// ─── Unmodeled ───` bucket. Confirmed operations < total is fine; silently emitting broken code is not.

### OpenAI

```
/integrate <repo-path>/test/fixtures/openai.yaml
```

**Expected:** `lib/openai/` present. Auth classified as `ApiKeyHeader` → `Bearer` shape — OpenAI's spec is `apiKey` in the `Authorization` header, which the `auth-detector` may tag as `ApiKeyHeader`; either classification is acceptable so long as the emitted `applyAuth` sets `Authorization: Bearer ${apiKey}`. Env var: `OPENAI_API_KEY`. `npx tsc --noEmit` must be green.

The generated test file should pick a read-only operation — typically `listModels`. If a different read-only op is chosen, that is acceptable.

### SendGrid (Mail)

```
/integrate <repo-path>/test/fixtures/sendgrid.json
```

**Expected:** `lib/sendgrid/` present. Auth classified as `Bearer` with env var `SENDGRID_API_KEY`. Only three operations (the Mail API is narrow). `npx tsc --noEmit` must be green.

This fixture is JSON, not YAML — verifies the spec-parser handles both.

## Step 4 — Live smoke test (optional, requires secrets)

Run the generated integration test against the real API when you have a key. Skip any integration you don't have credentials for; the step as a whole passes if every attempted integration passes.

```bash
export OPENAI_API_KEY=sk-...      # use a key scoped to read-only if possible
npx vitest run lib/openai/__tests__/integration.test.ts
```

```bash
export STRIPE_API_KEY=sk_test_...  # Stripe test mode
npx vitest run lib/stripe/__tests__/integration.test.ts
```

```bash
export SENDGRID_API_KEY=SG...
npx vitest run lib/sendgrid/__tests__/integration.test.ts
```

Each must:

1. Exit 0.
2. Hit a real read-only endpoint (network traffic visible in test output).
3. Assert something structural about the response (not a snapshot).

If `vitest run` reports the test as skipped when the env var *is* set, the `describe.skipIf` predicate in the generated file is wrong — that's a failure.

## Step 5 — Unknown-auth honesty test

Hand-craft a fixture with an OAuth2 authorization-code flow (Phase 1 does not support this). A minimal one:

```yaml
openapi: 3.0.3
info: { title: Fake OAuth API, version: 1.0.0 }
servers: [{ url: https://api.fake-oauth.example.com }]
components:
  securitySchemes:
    OAuth2:
      type: oauth2
      flows:
        authorizationCode:
          authorizationUrl: https://fake-oauth.example.com/authorize
          tokenUrl: https://fake-oauth.example.com/token
          scopes: { read: read everything }
security:
  - OAuth2: [read]
paths:
  /things:
    get:
      operationId: listThings
      responses:
        '200':
          description: ok
          content:
            application/json:
              schema:
                type: array
                items: { type: string }
```

Save it as `/tmp/fake-oauth.yaml`, run `/integrate /tmp/fake-oauth.yaml`.

**Expected:**

- Pre-generation report labels the auth as `OAuth2AuthCode` with complexity `hard` and `supported: false`.
- Generated `auth.ts` contains a prominent `TODO(you):` block at the top of the file naming the manual steps.
- `loadFromEnv()` throws an error message that says the file is a **scaffold** — the user cannot silently hit this at runtime without seeing that message.
- `README.md` has a prominent warning in the Auth section pointing at the scaffold.

If the generator emits a confident-looking `auth.ts` that pretends to work, the step fails. The CLAUDE.md principle is "say so explicitly, don't paper over it."

## Step 6 — Install-in-a-fresh-project test

From a second Claude Code session in an unrelated project directory, install the plugin from the local path. Run `/integrate ./test/fixtures/tiny.yaml` — wait, that path won't exist in the fresh project. Instead run `/integrate <absolute-path>/test/fixtures/tiny.yaml`.

**Expected:**

- Plugin discovery works — `/integrate` shows up in the slash command menu.
- Files land at `lib/tiny/` inside the **fresh project**, not inside the plugin repo.
- No agent tries to read from a relative path like `./test/fixtures/...` that only exists in the plugin repo.

This step catches path-handling bugs that only show up outside the plugin's own directory.

## Sign-off

Phase 1 is accepted when:

- [ ] Step 1 (tiny smoke) passes against the golden reference
- [ ] Step 2 (`tsc --strict`) passes for tiny + all three real fixtures
- [ ] Step 3 (real fixtures) generates expected output for Stripe, OpenAI, SendGrid
- [ ] Step 4 (live smoke) passes for every integration where a key was available
- [ ] Step 5 (OAuth2 scaffold honesty) passes
- [ ] Step 6 (fresh-project install) passes

Record the date and the Claude Code + plugin version you tested against in the commit message when you sign off.
