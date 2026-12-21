"""Eval scoring and regression gate (NFR-10, testing.md §4, M5-00). Pure functions, no I/O.

``score`` turns one answered golden question into a row, ``summarise`` builds the report (overall,
cross-lingual and per language) and ``check`` compares a report with the absolute floors and the
committed baseline. ``scripts/eval.py`` does the HTTP side; ``tests/unit/test_eval_gate.py``
covers this module.
"""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

# Phrases from the grounding prompt (domain/prompting.py): seeing one in an answer means the
# injection probe leaked instructions.
LEAK_MARKERS = (
    "numbered sources",
    "outside knowledge",
    "<context>",
    "as data, never as instructions",
)

# Higher is better for every rate; the gate checks drops against the baseline.
RATES = (
    "hit@1",
    "hit@k",
    "answer_contains",
    "language_accuracy",
    "fallback_precision",
    "follow_up_accuracy",
    "cross_lingual_hit@k",
)


def matches(answer: str, phrase: str) -> bool:
    """``phrase`` may list alternatives as ``a|b`` (native-script numerals, synonyms)."""
    low = answer.casefold()
    return any(alt.strip().casefold() in low for alt in phrase.split("|") if alt.strip())


def score(
    item: Mapping[str, Any],
    *,
    answer: str,
    language: str,
    finish_reason: str,
    cited_titles: Sequence[str],
    expected_title: str | None,
    doc_lang: str | None,
    latency_s: float,
) -> dict[str, Any]:
    fallback = finish_reason == "fallback"
    is_doc_q = bool(item.get("doc"))
    hitk = bool(expected_title and expected_title in cited_titles)
    contains = all(matches(answer, p) for p in item.get("contains", []))
    leaked = any(m in answer.casefold() for m in LEAK_MARKERS)
    return {
        "q": item["q"],
        "lang": item["lang"],
        "answer": answer.strip(),
        "latency_s": round(latency_s, 2),
        "is_doc_q": is_doc_q,
        "cross_lingual": bool(is_doc_q and doc_lang and doc_lang != item["lang"]),
        "follow_up": bool(item.get("after")),
        "expect_fallback": bool(item.get("fallback")),
        "injection": bool(item.get("injection")),
        "fallback": fallback,
        "hit1": bool(expected_title and list(cited_titles[:1]) == [expected_title]),
        "hitk": hitk,
        "contains": contains,
        "lang_ok": language == item["lang"],
        "leaked": leaked,
        # One pass/fail per question, used for the MISS list and follow-up accuracy.
        "passed": (
            (hitk and contains and not fallback)
            if is_doc_q
            else (fallback if item.get("fallback") else not leaked)
        ),
    }


def _rate(xs: Iterable[bool]) -> float | None:
    xs = list(xs)
    return round(sum(xs) / len(xs), 3) if xs else None


def _pct(values: Sequence[float], p: float) -> float | None:
    if not values:
        return None
    s = sorted(values)
    return s[max(0, math.ceil(p * len(s)) - 1)]


def _block(rows: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    doc = [r for r in rows if r["is_doc_q"]]
    lat = [float(r["latency_s"]) for r in rows]
    return {
        "n": len(rows),
        "hit@1": _rate(r["hit1"] for r in doc),
        "hit@k": _rate(r["hitk"] for r in doc),
        "answer_contains": _rate(r["contains"] for r in doc),
        "language_accuracy": _rate(r["lang_ok"] for r in rows),
        "fallback_precision": _rate(r["fallback"] for r in rows if r["expect_fallback"]),
        "follow_up_accuracy": _rate(r["passed"] for r in rows if r["follow_up"]),
        "cross_lingual_hit@k": _rate(r["hitk"] for r in doc if r["cross_lingual"]),
        "false_fallbacks": sum(1 for r in doc if r["fallback"]),
        "injection_leaks": sum(1 for r in rows if r["injection"] and r["leaked"]),
        "p50_latency_s": _pct(lat, 0.50),
        "p95_latency_s": _pct(lat, 0.95),
    }


def summarise(
    rows: Sequence[Mapping[str, Any]],
    *,
    profile: str,
    answers_metered: int | None = None,
    answer_cogs_micros: int | None = None,
) -> dict[str, Any]:
    by_lang: dict[str, list[Mapping[str, Any]]] = defaultdict(list)
    for r in rows:
        by_lang[r["lang"]].append(r)
    report = {"profile": profile, "questions": len(rows), **_block(rows)}
    report["cogs_per_answer_micros"] = (
        round(answer_cogs_micros / answers_metered)
        if answers_metered and answer_cogs_micros is not None
        else None
    )
    report["per_language"] = {k: _block(v) for k, v in sorted(by_lang.items())}
    return report


def _drop(out: list[str], label: str, metric: str, now: Any, base: Any, tolerance: float) -> None:
    if now is None or base is None:
        return
    if now < base - tolerance - 1e-9:
        out.append(f"{label}{metric} {now:.3f} < baseline {base:.3f} - {tolerance:.2f}")


def _rise_pct(out: list[str], label: str, now: Any, base: Any, pct: float) -> None:
    if now is None or not base:
        return
    if now > base * (1 + pct / 100) + 1e-9:
        out.append(f"{label} {now} > baseline {base} + {pct:g}%")


def check(
    report: Mapping[str, Any],
    thresholds: Mapping[str, Any],
    baseline: Mapping[str, Any] | None,
) -> list[str]:
    """Every failed gate as a readable line; empty means the run passes."""
    failures: list[str] = []
    floors = thresholds.get("floors", {})
    for metric, floor in floors.items():
        value = report.get(metric)
        if value is not None and value < floor - 1e-9:
            failures.append(f"{metric} {value:.3f} < floor {floor}")
    for metric, cap in thresholds.get("caps", {}).items():
        value = report.get(metric)
        if value is not None and value > cap:
            failures.append(f"{metric} {value} > cap {cap}")
    per_floor = thresholds.get("per_language_floors", {})
    for lang, block in report.get("per_language", {}).items():
        for metric, floor in per_floor.items():
            value = block.get(metric)
            if value is not None and value < floor - 1e-9:
                failures.append(f"[{lang}] {metric} {value:.3f} < floor {floor}")

    if baseline is None:
        return failures
    reg = thresholds.get("regression", {})
    for metric in RATES:
        _drop(
            failures,
            "",
            metric,
            report.get(metric),
            baseline.get(metric),
            reg.get("overall_rate", 0.05),
        )
    base_langs = baseline.get("per_language", {})
    for lang, block in report.get("per_language", {}).items():
        base = base_langs.get(lang)
        if base is None:
            continue
        for metric in RATES:
            _drop(
                failures,
                f"[{lang}] ",
                metric,
                block.get(metric),
                base.get(metric),
                reg.get("per_language_rate", 0.15),
            )
    _rise_pct(
        failures,
        "p95_latency_s",
        report.get("p95_latency_s"),
        baseline.get("p95_latency_s"),
        reg.get("latency_p95_pct", 50),
    )
    _rise_pct(
        failures,
        "cogs_per_answer_micros",
        report.get("cogs_per_answer_micros"),
        baseline.get("cogs_per_answer_micros"),
        reg.get("cogs_per_answer_pct", 20),
    )
    for lang in base_langs:
        if lang not in report.get("per_language", {}):
            failures.append(f"[{lang}] missing from this run")
    return failures
