[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Claude Code](https://img.shields.io/badge/Claude_Code-compatible-blueviolet.svg)](https://docs.anthropic.com/en/docs/claude-code/overview)
[![Phase](https://img.shields.io/badge/phase-1-blue.svg)](#phase-1-limitations)

# API Scout

### Read an API spec. Write a typed client. One command.

You found an API you want to integrate. The docs are 30 pages long. You just need to make calls from your app. Instead of spending two hours on auth boilerplate, fetch wrappers, and type definitions, you run this:

```
/integrate ./specs/stripe.yaml
```

That's it. API Scout reads the spec, detects the auth scheme, generates a typed TypeScript client with request/response interfaces, writes an integration test, and drops everything into your project. If it finds webhook support, it scaffolds inbound handlers too. The generated code compiles clean under `tsc --strict` and matches your project's conventions because Claude has your full codebase in context.

It's been validated end-to-end against **Stripe** (414 operations), **OpenAI** (~100 operations), and **SendGrid Mail** (3 operations).

---

## Why I Built This

Every developer integrates APIs. Every time, you do the same work: read the docs, figure out auth, write typed wrappers, build error handling, test the connection. Tools like OpenAPI Generator exist, but they require clean specs and produce bloated, unreadable code that nobody wants to maintain.

The deeper problem is that all existing tools serve **API producers** (the company publishing the API). Nobody is building for **API consumers** (you, the person who just needs working integration code in your project right now).

API Scout fills that gap. It runs inside Claude Code, so the generated client isn't generic template output. It's code written with full awareness of your stack, your file structure, and your naming conventions. The output reads like a senior engineer wrote it, not a code generator.

---

## Setup

### Prerequisites
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code/overview) installed (`npm install -g @anthropic-ai/claude-code`)

### Install

From inside Claude Code:
```
/plugin marketplace add maguire-murphy/api-scout
/plugin install api-scout@api-scout
```

### Run

```
/integrate <source>
```

`<source>` is a path or URL to an OpenAPI 3.x spec (YAML or JSON). Raw docs URLs, Postman collections, and Insomnia exports land in Phase 2.

---

## How It Works

```
You type /integrate stripe.yaml
        │
        ▼
   Pre-generation report
   (API name, auth scheme, endpoint count, files to be written)
        │
        ▼
   Spec Parser
   (reads OpenAPI 3.x, extracts endpoints, schemas, auth, webhooks)
        │
        ├──── Auth Detector ──── auth.ts
        │     (classifies scheme, generates auth module)
        │
        ├──── Types Generator ── types.ts
        │     (typed interfaces for every request/response schema)
        │
        ├──── Client Generator ─ client.ts
        │     (one async function per operation, typed, error-handled)
        │
        ├──── Test Generator ─── __tests__/integration.test.ts
        │     (smoke tests: auth works, core endpoints return expected shapes)
        │
        ├──── Webhook Detector ─ webhooks.ts (if applicable)
        │     (inbound handlers for APIs with webhook support)
        │
        └──── README Generator ─ README.md
              (per-integration quick-start guide)
        │
        ▼
   Files written to lib/<api-name>/
```

Before any file is written, API Scout prints a short report: the API name, target directory, detected auth scheme with a complexity note, endpoint count, and the exact files it will create. Then it generates.

---

## What Gets Written

Given an API named `<name>` (derived from the spec's `info.title`):

```
lib/<name>/
  client.ts                     # one typed async function per operation
  auth.ts                       # auth module matched to the detected scheme
  types.ts                      # interfaces for every request/response schema
  README.md                     # per-integration quick-start
  __tests__/
    integration.test.ts         # smoke test against the real API
```

If the API supports webhooks, you also get `webhooks.ts` with inbound handler scaffolding.

Every file is generated to be strict-mode clean (`tsc --strict --noEmit`) and readable. No dead abstractions, no `any`, no "TODO: handle this" placeholders.

---

## Auth Support

| Scheme | Status | Env Vars |
|---|---|---|
| API key in header | supported | `<NAME>_API_KEY` |
| API key in query | supported | `<NAME>_API_KEY` |
| HTTP Bearer | supported | `<NAME>_API_KEY` |
| HTTP Basic | supported | `<NAME>_USERNAME`, `<NAME>_PASSWORD` |
| OAuth2 client credentials | supported | `<NAME>_CLIENT_ID`, `<NAME>_CLIENT_SECRET` |
| OAuth2 authorization code / PKCE | **scaffold only** | `<NAME>_ACCESS_TOKEN` |

For OAuth2 authorization-code / PKCE flows, API Scout emits an `auth.ts` scaffold with a prominent `TODO` explaining what you need to fill in manually. The redirect half of those flows lives in your app's routing layer, not in a generated client. The error messages say explicitly that the file is a scaffold, so you cannot ship it by accident.

This is deliberate. API Scout will not generate confident-looking auth code that silently fails at runtime.

---

## Examples

Local spec:
```
/integrate ./specs/stripe.yaml
```

Remote spec:
```
/integrate https://raw.githubusercontent.com/openai/openai-openapi/manual_spec/openapi.yaml
```

Multiple specs back to back:
```
/integrate ./specs/stripe.yaml
/integrate ./specs/sendgrid.json
```

---

## Phase 1 Limitations

This is v0.1.0. Explicit list so nothing is a surprise:

| Not Yet | Lands In |
|---|---|
| Raw docs URL ingestion | Phase 2 |
| Postman / Insomnia collection input | Phase 2 |
| Codebase-aware endpoint prioritization | Phase 2 |
| Swagger 2.0 support | Phase 2 |
| Retry / backoff in generated client | Phase 3 |
| Rate limit + cost comments inline | Phase 3 |
| Webhook handler generation | Phase 3 |
| Python output (Pydantic + httpx) | Phase 3 |
| `/integrate:diff` (detect API changes) | Phase 4 |
| `/integrate:mock` (local mock server) | Phase 4 |

---

## What's In The Box

```
api-scout/
├── .claude-plugin/
│   └── plugin.json              # plugin manifest
│
├── commands/
│   └── integrate.md             # the /integrate orchestrator
│
├── agents/
│   ├── spec-parser.md           # spec → internal representation
│   ├── auth-detector.md         # classify scheme, emit auth.ts
│   ├── types-generator.md       # emit types.ts from schemas
│   ├── client-generator.md      # emit client.ts
│   ├── test-generator.md        # emit integration.test.ts
│   └── readme-generator.md      # emit per-integration README.md
│
├── test/
│   ├── fixtures/                # pinned OpenAPI specs (Stripe, OpenAI, SendGrid)
│   ├── golden/tiny/             # hand-reviewed reference output
│   └── ACCEPTANCE.md            # manual verification script
│
├── CLAUDE.md                    # agent working conventions
└── README.md
```

**Commands** are what you type. **Agents** are the workers that do the parsing and generation. There is no `src/`, no `package.json`, no build step. The plugin ships only markdown. Claude is the runtime.

---

## Validated Against

Phase 1 has been run end-to-end against these specs. Generated output compiles under `tsc --strict`:

| API | Size | Auth Pattern |
|---|---|---|
| Stripe | 414 operations | Bearer |
| OpenAI | ~100 operations | API key / Bearer |
| SendGrid Mail | 3 operations | Bearer |

Pinned copies of each spec live in `test/fixtures/`. Full reproduction steps are in `test/ACCEPTANCE.md`.

---

## Roadmap

**Phase 2** — Raw docs URL crawling, Postman/Insomnia import, endpoint prioritization, auth complexity scoring.

**Phase 3** — Error playbooks baked into generated clients, webhook handlers, rate limit metadata, Python output.

**Phase 4** — `/integrate:diff`, `/integrate:mock`, `/integrate:stitch` slash commands.

**Phase 5** — Web companion (apiscout.dev) for PMs and non-Claude-Code users to evaluate APIs before committing engineering time.

---

## Contributing

See `CLAUDE.md` for working conventions. Stay scoped to the current phase, don't add abstractions the phase doesn't call for, and re-run `test/ACCEPTANCE.md` before committing. PRs welcome.

## License

MIT