# Testing

**Status:** Draft v0.2 · **Last updated:** 2026-11-30

## 1. Layers

| Layer | Tooling | Scope | Runs |
|---|---|---|---|
| Unit | pytest | `domain/` (chunking, RRF, prompt assembly, citation parsing) — pure, fast | Every PR |
| Port contract | pytest, parametrised over Adapters | One suite per Port; every Adapter must pass it | `fake` every PR; `ollama` in the integration job; remote Providers nightly with secrets |
| Integration | pytest + compose Postgres | Repositories, RLS, Job queue, API routes via `httpx.AsyncClient`, ingestion end-to-end with `fake` models and real Tesseract on small fixtures | Every PR |
| **Isolation & roles** | pytest | Cross-Tenant probe suite, RLS coverage, role matrix (security.md §4) | Every PR, **merge gate** |
| **Metering & billing** | pytest + property tests | Usage Events exactly-once, counters = Σ events, quota transitions, invoice = Σ lines from rollups, proration, webhook idempotency, margin-floor math | Every PR (billing from M3) |
| E2E | Playwright | Platform Admin creates Tenant → Admin uploads (incl. a scan) → Playground answer; Hosted Page + Widget as Visitor (M2) | Every PR (compose stack, `fake` or tiny Ollama model) |
| RAG eval | `scripts/eval.py` (§4) | hit@k, answer contains, fallback precision, Answer Language, follow-up and cross-lingual accuracy, latency, COGS per answer; overall and per language | Report from M1; **gate from M5** (`eval.yml`) |
| Web | Vitest | `chat-client` SSE parser, Widget components, sanitiser XSS cases | Every PR |
| WordPress | PHPUnit (wp-env) + PHPCS | Settings sanitisation, shortcode output escaping | PRs touching `wordpress/` |
| Android | JUnit + MockWebServer, Compose UI tests | SSE parsing, persistence, screen states | PRs touching `android/` |

## 2. Port contract tests (the provider-switching guarantee)

`backend/tests/contract/` holds one suite per Port, e.g. `test_chat_model_contract.py`:
- `stream()` yields ≥ 1 `delta` then exactly one terminal `ChatDone` with usage.
- Cancellation (closing the async iterator) stops the upstream request.
- Provider errors are mapped to `ProviderError` subclasses (`ProviderUnavailable`,
  `ProviderRateLimited`, `ProviderBadRequest`), never vendor exceptions.
- `EmbeddingModel.embed()` returns `len(texts)` vectors of `dimension` length, L2-normalised,
  stable for identical input, and honours `input_type`. For bge-m3, a sentence and its
  translation score closer than an unrelated sentence (cross-lingual sanity check).
- `OcrEngine.recognize()` on fixture images (e.g. English, Hindi, Arabic) stays under a character
  error rate threshold; unknown languages are rejected before any work.

A new Adapter is mergeable only when its contract suite passes (CLAUDE.md working rules).

## 3. Fakes

`adapters/fake/`: `FakeChatModel` (scripted or echo-with-citations), `FakeEmbeddingModel`
(deterministic hashed vectors, so similar strings are near), `FakeOcrEngine` (fixture text),
`InMemoryBlobStore`. Unit and most
integration tests use fakes; nothing in PR CI requires a GPU.

## 4. Golden eval set and gate

`backend/evals/` (M5-00, NFR-10):

- `golden.yaml`: one inline Document per launch language (en, hi, es, fr, de, ar, zh), each with its
  language, and **≥ 10 questions per language**: same-language, cross-lingual, follow-up (`after:`
  asks a first question in the same Conversation), fallback and injection cases. `contains`
  phrases accept alternatives (`"24|२४"`) for native-script numerals. Inline text keeps the set
  licence-free; OCR quality has its own Port contract suite (§2) and M5-06.
- `gate.py`: pure scoring and gating, unit-tested in `tests/unit/test_eval_gate.py`.
- `thresholds.yaml`: absolute floors (overall hit@k ≥ 0.85 and cross-lingual hit@k ≥ 0.75 per
  NFR-10, Answer Language, fallback precision, zero injection leaks, per-language floors) and the
  allowed regression against the baseline (rate drops, p95 latency growth, COGS-per-answer growth).
- `baselines/<profile>.json`: the committed report a run is compared with (`default` = the Plan
  default Model Profile on the dev GPU). Rewrite it with `--write-baseline` only after reviewing
  the run, in the same PR as the change that moved the numbers.

`scripts/eval.py` signs up a throwaway Tenant (Mailpit), ingests the set, asks every question in
the Playground, scores it and, with `--check`, exits 1 when a floor or regression trips. A Platform
Admin login pins the Tenant to `--profile` (a per-Tenant override, ADR-0019), reads its metered COGS
(Tenant APIs never expose it) and deletes the Tenant afterwards. `--json` writes the report plus
every row; `--lang` runs a subset without gating.

## 5. CI (`.github/workflows/`)

| Workflow | Jobs |
|---|---|
| `ci.yml` | backend: ruff, mypy, import-linter, pytest (unit, contract[fake], integration); web: lint, typecheck, vitest, build; compose: `docker compose config` + image build; e2e (Playwright on compose) |
| `security.yml` | pip-audit, pnpm audit, gitleaks, CodeQL (Python, JS) |
| `wordpress.yml` | M3: PHPCS, PHPUnit, build plugin zip artefact (path-filtered) |
| `android.yml` | M3: `./gradlew lint test assembleDebug` (path-filtered) |
| `e2e.yml` | No-egress full flow (NFR-01) and Playwright parity on the compose stack: main, nightly, on demand |
| `eval.yml` | Eval gate (§4) with real local models on CPU: nightly, on demand per Model Profile, and on PRs touching retrieval, prompting, parsing or the set. Latency isn't compared on CI hardware |
| `nightly.yml` | contract[ollama] with a small model, remote-Provider contract tests if secrets present |

Merges to `main` require `ci.yml` and `security.yml` green.
