"""Golden-set eval and regression gate (NFR-10, testing.md §4, M5-00), against a running stack.

    cd backend && uv run python scripts/eval.py                      # report only
    uv run python scripts/eval.py --check                            # fail on a regression
    uv run python scripts/eval.py --profile <model-profile-id> --check
    uv run python scripts/eval.py --write-baseline                   # after a reviewed run

Creates a throwaway organisation through the real signup flow (Mailpit), ingests the golden
Documents, asks every question in the Playground (follow-ups in the same Conversation) and scores
hit@1/hit@k, answer contains, Answer Language, fallback precision, follow-up and cross-lingual
accuracy, p50/p95 latency and COGS per answer, overall and per language.

A Platform Admin login (``CODURA_EVAL_PLATFORM_EMAIL`` / ``CODURA_EVAL_PLATFORM_PASSWORD``, local
defaults) pins the eval Tenant to ``--profile``, reads its metered COGS and deletes it afterwards.
Tenant APIs never expose COGS or model names, so without that login those parts are skipped.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Any

import httpx
import yaml

EVALS = Path(__file__).resolve().parents[1] / "evals"
sys.path.insert(0, str(EVALS))
import gate  # noqa: E402  (evals/ is data + one pure module, not a package of the app)


def sse(body: str) -> list[tuple[str, dict[str, Any]]]:
    out = []
    for block in body.strip().split("\n\n"):
        lines = [ln for ln in block.split("\n") if ln and not ln.startswith(":")]
        if lines:
            name = next(ln[7:] for ln in lines if ln.startswith("event: "))
            out.append(
                (name, json.loads("".join(ln[6:] for ln in lines if ln.startswith("data: "))))
            )
    return out


def login(c: httpx.Client, email: str, password: str) -> dict[str, Any]:
    r = c.post("/api/admin/auth/login", json={"email": email, "password": password})
    r.raise_for_status()
    me: dict[str, Any] = r.json()
    c.headers["x-csrf-token"] = me["csrf_token"]
    return me


def setup_org(c: httpx.Client, mailpit: str) -> str:
    """Sign up and verify a fresh organisation; returns its Tenant id."""
    tag = uuid.uuid4().hex[:8]
    email, password = f"eval-{tag}@example.test", "eval-password-123"
    c.post(
        "/api/auth/signup", json={"org_name": f"Eval {tag}", "email": email, "password": password}
    ).raise_for_status()
    for _ in range(30):
        msgs = httpx.get(f"{mailpit}/api/v1/search", params={"query": f"to:{email}"}).json()[
            "messages"
        ]
        if msgs:
            body = httpx.get(f"{mailpit}/api/v1/message/{msgs[0]['ID']}").json()["Text"]
            token = re.search(r"token=([\w\-]+)", body)
            assert token, "verification link not found"
            c.post("/api/auth/verify-email", json={"token": token.group(1)}).raise_for_status()
            break
        time.sleep(1)
    me = login(c, email, password)
    return str(me["current_tenant"]["id"])


def platform_client(base: str, email: str, password: str) -> httpx.Client | None:
    p = httpx.Client(base_url=base, timeout=60)
    try:
        if login(p, email, password)["user"]["is_platform_admin"]:
            return p
    except httpx.HTTPError:
        pass
    print("note: no Platform Admin login; --profile and COGS are skipped", file=sys.stderr)
    return None


def usage(p: httpx.Client | None, tenant_id: str) -> tuple[int, int] | None:
    """(answers, COGS micros) metered for the Tenant this month (same transaction as the answer)."""
    if p is None:
        return None
    t = p.get(f"/api/platform/tenants/{tenant_id}").json()
    return int(t["answers_this_month"]), int(t["cogs_micros_this_month"])


def ingest(c: httpx.Client, documents: list[dict[str, Any]]) -> dict[str, str]:
    kb = c.post("/api/admin/knowledge-bases", json={"name": "Golden"}).json()
    files = [("file", (d["filename"], d["text"].encode(), "text/plain")) for d in documents]
    c.post(f"/api/admin/knowledge-bases/{kb['id']}/documents", files=files).raise_for_status()
    for _ in range(300):
        docs = c.get(f"/api/admin/knowledge-bases/{kb['id']}/documents").json()["items"]
        if any(d["status"] == "failed" for d in docs):
            raise SystemExit(
                f"ingestion failed: {[d['filename'] for d in docs if d['status'] == 'failed']}"
            )
        if len(docs) == len(documents) and all(d["status"] == "ready" for d in docs):
            asst = c.post(
                "/api/admin/assistants", json={"name": "Eval", "knowledge_base_ids": [kb["id"]]}
            ).json()
            return {"__assistant__": asst["id"], **{d["filename"]: d["title"] for d in docs}}
        time.sleep(1)
    raise SystemExit("ingestion timed out")


def ask(c: httpx.Client, assistant: str, q: str, conversation: str | None) -> dict[str, Any]:
    t = time.time()
    for attempt in range(5):
        r = c.post(
            f"/api/admin/assistants/{assistant}/playground/stream",
            json={"question": q, "conversation_id": conversation},
        )
        if r.status_code != 429:
            break
        time.sleep(float(r.headers.get("Retry-After", 2 * (attempt + 1))))
    r.raise_for_status()
    events = sse(r.text)
    meta = next((d for n, d in events if n == "meta"), {})
    done = next((d for n, d in events if n == "done"), {"finish_reason": "error"})
    return {
        "answer": "".join(d["text"] for n, d in events if n == "delta"),
        "language": meta.get("language", ""),
        "conversation_id": meta.get("conversation_id"),
        "finish_reason": done["finish_reason"],
        "cited": [
            x["title"] for x in next((d["items"] for n, d in events if n == "citations"), [])
        ],
        "latency_s": time.time() - t,
    }


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--base", default="http://localhost:8080")
    ap.add_argument("--mailpit", default="http://localhost:8025")
    ap.add_argument(
        "--profile", help="Model Profile id to pin the eval Tenant to (default: Plan default)"
    )
    ap.add_argument("--json", dest="json_out", help="write the report and rows here")
    ap.add_argument("--check", action="store_true", help="exit 1 on a floor or baseline regression")
    ap.add_argument("--write-baseline", action="store_true", help="store this run as the baseline")
    ap.add_argument("--lang", action="append", help="only these languages (repeatable; no gating)")
    ap.add_argument("--keep", action="store_true", help="keep the eval Tenant afterwards")
    ap.add_argument(
        "--no-latency-gate",
        action="store_true",
        help="don't compare latency (this hardware differs from the baseline's, e.g. CPU CI)",
    )
    args = ap.parse_args()

    golden = yaml.safe_load((EVALS / "golden.yaml").read_text(encoding="utf-8"))
    thresholds = yaml.safe_load((EVALS / "thresholds.yaml").read_text(encoding="utf-8"))
    questions = [q for q in golden["questions"] if not args.lang or q["lang"] in args.lang]
    doc_lang = {d["filename"]: d["lang"] for d in golden["documents"]}
    profile_name = args.profile or "default"
    baseline_path = EVALS / "baselines" / f"{profile_name}.json"

    c = httpx.Client(base_url=args.base, timeout=300)
    p = platform_client(
        args.base,
        os.environ.get("CODURA_EVAL_PLATFORM_EMAIL", "platform@local.test"),
        os.environ.get("CODURA_EVAL_PLATFORM_PASSWORD", "admin"),
    )
    tenant_id = setup_org(c, args.mailpit)
    try:
        if args.profile:
            if p is None:
                raise SystemExit("--profile needs a Platform Admin login")
            p.patch(
                f"/api/platform/tenants/{tenant_id}", json={"model_profile_override": args.profile}
            ).raise_for_status()
        titles = ingest(c, golden["documents"])
        assistant = titles.pop("__assistant__")
        before = usage(p, tenant_id)

        rows = []
        for i, item in enumerate(questions, 1):
            conversation = None
            if item.get("after"):
                conversation = ask(c, assistant, item["after"], None)["conversation_id"]
            res = ask(c, assistant, item["q"], conversation)
            row = gate.score(
                item,
                answer=res["answer"],
                language=res["language"],
                finish_reason=res["finish_reason"],
                cited_titles=res["cited"],
                expected_title=titles.get(item.get("doc", "")),
                doc_lang=doc_lang.get(item.get("doc", "")),
                latency_s=res["latency_s"],
            )
            rows.append(row)
            print(
                f"{i:3}/{len(questions)} {'ok  ' if row['passed'] else 'MISS'} [{row['lang']}] {row['q']}",
                file=sys.stderr,
            )

        after = usage(p, tenant_id)
    finally:
        if p is not None and not args.keep:
            p.delete(f"/api/platform/tenants/{tenant_id}")

    answers = cogs = None
    if before is not None and after is not None:
        answers, cogs = after[0] - before[0], after[1] - before[1]
    report = gate.summarise(
        rows, profile=profile_name, answers_metered=answers, answer_cogs_micros=cogs
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))
    for r in rows:
        if not r["passed"]:
            print(f"MISS [{r['lang']}] {r['q']}\n     -> {r['answer'][:160]}")
    if args.json_out:
        Path(args.json_out).write_text(
            json.dumps({"report": report, "rows": rows}, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
    if args.write_baseline:
        if args.lang:
            raise SystemExit("--write-baseline needs the full set (no --lang)")
        baseline_path.parent.mkdir(exist_ok=True)
        baseline_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        print(f"baseline written: {baseline_path}")
    if args.check and not args.lang:
        baseline = (
            json.loads(baseline_path.read_text(encoding="utf-8"))
            if baseline_path.exists()
            else None
        )
        if baseline is None:
            print(f"note: no baseline at {baseline_path}; checking floors only", file=sys.stderr)
        gated = dict(report)
        if args.no_latency_gate:
            gated["p95_latency_s"] = None
        failures = gate.check(gated, thresholds, baseline)
        for f in failures:
            print(f"GATE FAIL {f}")
        if failures:
            return 1
        print("eval gate passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
