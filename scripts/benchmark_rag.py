#!/usr/bin/env python3
"""Measure speed, accuracy, and confidence as the RAG corpus grows.

Point it at a directory of PDFs:

    python scripts/benchmark_rag.py path/to/archive

A fixed test set is extracted with the corpus at several sizes, and test
documents never enter the corpus. The results, ``summary.json`` and the
matplotlib charts (``charts/*.png``) are written to ``--out``
(``data/eval/benchmark-<archive name>`` by default). A run resumes where it
stopped, with the documents it first chose; use another ``--out`` to choose
again.

The steps run one after the other, each in its own process because OCR needs
several GB of memory. ``--step`` runs a single one, for when OCR and the model
server are on different machines:

    select   choose the test set and the order in which the corpus grows
    ocr      read the documents (needs PaddleOCR)
    run      extract them (needs PostgreSQL and the model server)
    score    write summary.json
    plot     draw the charts from summary.json (needs matplotlib)

``run`` empties and refills the corpus of its database, so it uses ``--db-name``
(``bench``, which must already exist) and refuses any name that does not start
with ``bench``.

Accuracy needs hand-checked labels (format: see ``eval_extraction.py``), read
from ``--gold`` (``data/eval/gold``) and ``<out>/gold``. Without any, every
other measurement is still taken.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import random
import re
import statistics
import subprocess
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "backend"), str(ROOT), str(ROOT / "scripts")]

MAX_TEST_SIZE = 40
MAX_CORPUS_SIZE = 400
SEED = 7
STEPS = ("select", "ocr", "run", "score", "plot")


def _name_key(path: Path) -> str:
    """The archive holds copies that differ only in ``-`` against ``_``."""
    return re.sub(r"[^a-z0-9]", "", path.stem.lower())


def _stored(path: Path) -> str:
    """Relative to the repository when possible, so a run can move with it."""
    path = path.resolve()
    if path.is_relative_to(ROOT):
        return path.relative_to(ROOT).as_posix()
    return path.as_posix()


def _labels(folders: list[Path]) -> dict[Path, dict]:
    """Hand-checked labels by document; a later folder wins."""
    labels = {}
    for folder in folders:
        for path in sorted(folder.glob("*.json")):
            label = json.loads(path.read_text(encoding="utf-8"))
            labels[(ROOT / label["file"]).resolve()] = label
    return labels


def _default_stages(corpus_size: int) -> list[int]:
    """Empty, then an eighth, a quarter, a half and all of the corpus."""
    return sorted({corpus_size * eighths // 8 for eighths in (0, 1, 2, 4, 8)})


def select(args: argparse.Namespace) -> None:
    """Choose the test set and the order in which the corpus grows."""
    selection_file = args.out / "selection.json"
    if selection_file.is_file():
        chosen = json.loads(selection_file.read_text(encoding="utf-8"))
        previous = chosen.get("archive")
        if args.archive and previous and previous != _stored(args.archive):
            raise SystemExit(f"{args.out} holds a run on {previous}: use another --out")
        print(f"keeping the selection in {selection_file}")
        return
    if not args.archive or not args.archive.is_dir():
        raise SystemExit("select needs an archive directory")

    archive = args.archive.resolve()
    pdfs = sorted(p for p in archive.rglob("*") if p.suffix.lower() == ".pdf")
    skipped = set(args.exclude)

    def excluded(path: Path) -> bool:
        return bool(skipped & set(path.relative_to(archive).parts[:-1]))

    if all(excluded(p) for p in pdfs):
        raise SystemExit(f"no PDFs to measure in {archive}")
    labelled = _labels([args.gold, args.out / "gold"])
    shuffled = pdfs[:]
    random.Random(SEED).shuffle(shuffled)
    # Filtered after shuffling, so the order does not depend on what is left out.
    shuffled = [p for p in shuffled if not excluded(p)]

    test_size = args.test_size or max(1, min(MAX_TEST_SIZE, len(shuffled) // 5))
    corpus_size = max(args.stages) if args.stages else MAX_CORPUS_SIZE
    test: list[Path] = []
    seen: set[str] = set()

    def take(path: Path, into: list[Path]) -> None:
        keys = {_name_key(path), hashlib.sha256(path.read_bytes()).hexdigest()}
        if not keys & seen:
            seen.update(keys)
            into.append(path)

    for path in labelled:
        if path in pdfs:
            take(path, test)
    for path in shuffled:
        if len(test) >= test_size:
            break
        take(path, test)
    corpus: list[Path] = []
    for path in shuffled:
        if len(corpus) >= corpus_size:
            break
        take(path, corpus)

    args.out.mkdir(parents=True, exist_ok=True)
    selection_file.write_text(
        json.dumps(
            {
                "archive": _stored(archive),
                "stages": args.stages or _default_stages(len(corpus)),
                # An extra empty-corpus pass, only with the default stages.
                "repeat": not args.stages,
                "test": [_stored(p) for p in test],
                "corpus": [_stored(p) for p in corpus],
            },
            indent=1,
        ),
        encoding="utf-8",
    )
    print(f"test={len(test)} corpus={len(corpus)} of {len(pdfs)} PDFs")


def _post(client, url: str, payload: dict):
    """Wait out a model server that is restarting instead of losing documents."""
    import httpx

    for _ in range(60):
        try:
            response = client.post(url, json=payload)
            if response.status_code != 503:
                break
        except httpx.TransportError:
            response = None
        time.sleep(5)
    if response is None:
        raise RuntimeError("the model server did not come back")
    response.raise_for_status()
    return response


def _ocr_cache(pdf: Path, out: Path) -> Path:
    return out / "ocr" / (hashlib.sha1(pdf.as_posix().encode()).hexdigest() + ".json")


def _cached_ocr(pdf: Path, out: Path) -> dict:
    from backend.pdf_ocr import layout_text

    cache = _ocr_cache(pdf, out)
    if not cache.is_file():
        raise ValueError("not read by the ocr step")
    data = json.loads(cache.read_text(encoding="utf-8"))
    for page in data["pages"]:  # the text as the app lays it out today
        page["text"], page["marked_text"], page["low_confidence"] = layout_text(
            page["predictions"]
        )
    return data


def _clean(result: dict, ocr: dict, references: list) -> tuple[dict, int]:
    """The filters the app applies to the merged answer."""
    from backend.llm.extraction_schema import LLMExtractionData
    from backend.rag import drop_copied_values, restore_printed_amounts

    analysis = restore_printed_amounts(
        LLMExtractionData.model_validate(result), ocr["pages"]
    )
    copied = []
    if references:
        analysis, copied = drop_copied_values(analysis, ocr["pages"], references)
    return analysis.model_dump(), len(copied)


def _ocr(pdf: Path, out: Path, language: str) -> dict:
    """OCR one document once; later stages reuse the pages and the timing."""
    cache = _ocr_cache(pdf, out)
    if cache.is_file():
        return json.loads(cache.read_text(encoding="utf-8"))
    from pypdf import PdfReader

    from backend.pdf_ocr import recognize_pdf_pages

    numbers = list(range(len(PdfReader(str(pdf)).pages)))
    started = time.perf_counter()
    results = recognize_pdf_pages(pdf, numbers, language=language)
    data = {
        "seconds": time.perf_counter() - started,
        "pages": [{"page": n + 1, **results[n]} for n in numbers],
    }
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


_VALUE = re.compile(rb'"(?:value|name|title)"\s*:\s*"((?:[^"\\]|\\.)*)"')


def _value_confidence(tokens: list[dict]) -> list[dict]:
    """The model's probability for the tokens that spell each extracted value."""
    text = b""
    spans = []
    for token in tokens:
        piece = bytes(token.get("bytes") or token["token"].encode())
        spans.append((len(text), len(text) + len(piece), token["logprob"]))
        text += piece
    values = []
    for match in _VALUE.finditer(text):
        start, end = match.span(1)
        logs = [lp for a, b, lp in spans if a < end and b > start]
        if logs:
            values.append(
                {"mean": math.exp(sum(logs) / len(logs)), "min": math.exp(min(logs))}
            )
    return values


def _extract(client, config: dict, ocr: dict, references: list) -> dict:
    """The app's own prompt and settings, asking the server for probabilities."""
    from backend.extraction import (
        MAX_OUTPUT_TOKENS,
        TEMPERATURES,
        build_messages,
        chat_template_kwargs_for_model,
        merge_extractions,
        split_document,
    )
    from backend.llm.extraction_schema import (
        LLM_EXTRACTION_RESPONSE_FORMAT,
        LLMExtractionData,
    )
    from backend.settings import settings

    parts = split_document(
        [p.get("marked_text") or p["text"] for p in ocr["pages"]],
        settings.rag_document_char_budget,
    )
    results, confidence = [], []
    prompt_tokens = completion_tokens = 0
    speeds = []
    started = time.perf_counter()
    without_examples = 0
    for number, part in enumerate(parts, start=1):
        for examples in [references, []] if references else [[]]:
            for temperature in TEMPERATURES:
                payload = {
                    "model": config["model_name"],
                    "messages": build_messages(
                        part,
                        extraction_prompt=config["extraction_prompt"],
                        references=examples,
                        part_number=number,
                        part_count=len(parts),
                    ),
                    "temperature": temperature,
                    "seed": SEED,
                    "max_tokens": MAX_OUTPUT_TOKENS,
                    "response_format": LLM_EXTRACTION_RESPONSE_FORMAT,
                    "logprobs": True,
                    "top_logprobs": 1,
                }
                kwargs = chat_template_kwargs_for_model(config["model_name"])
                if kwargs is not None:
                    payload["chat_template_kwargs"] = kwargs
                response = _post(
                    client,
                    f"{settings.llm_base_url.rstrip('/')}/chat/completions",
                    payload,
                )
                body = response.json()
                choice = body["choices"][0]
                if choice["finish_reason"] != "length":
                    break
            if choice["finish_reason"] != "length":
                break
        without_examples += bool(references) and not examples
        results.append(
            LLMExtractionData.model_validate_json(choice["message"]["content"])
        )
        confidence += _value_confidence(choice["logprobs"]["content"])
        prompt_tokens += body["usage"]["prompt_tokens"]
        completion_tokens += body["usage"]["completion_tokens"]
        speeds.append(body.get("timings", {}).get("predicted_per_second"))
    return {
        "llm_seconds": time.perf_counter() - started,
        "result": merge_extractions(results).model_dump(),
        "confidence": confidence,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "tokens_per_second": statistics.mean([s for s in speeds if s] or [0]),
        "without_examples": without_examples,
    }


def _grounding(result: dict, ocr: dict, references: list) -> dict:
    """Which values the page itself supports, and which only a reference has."""
    from backend.rag.records import _Evidence, _fold

    evidence = _Evidence(ocr["pages"])
    others = _fold("\n".join(r.content for r in references))
    values = [
        item["name" if key == "parties" else "value"]
        for key in ("parties", "dates", "amounts", "identifiers", "key_values")
        for item in result[key]
    ]
    absent = [v for v in values if _fold(v) not in evidence.text]
    return {
        "values": len(values),
        "trusted": sum(not evidence.doubts(v) for v in values),
        "not_on_page": len(absent),
        "from_reference": sum(
            len(_fold(v)) >= 4 and _fold(v) in others for v in absent
        ),
    }


def ocr_all(args: argparse.Namespace) -> None:
    """Read every selected document before the model server is needed.

    Safe to restart: finished documents are cached, and one that has crashed
    the process twice (usually by running out of memory) is left out.
    """
    from backend.llm.config import get_llm_config
    from backend.pdf_ocr import recognize_pdf_pages

    out = args.out
    selection = json.loads((out / "selection.json").read_text(encoding="utf-8"))
    language = get_llm_config()["ocr_language"]
    names = selection["test"] + selection["corpus"]
    attempts = out / "attempts"
    attempts.mkdir(parents=True, exist_ok=True)
    recognize_pdf_pages(ROOT / names[0], [0], language=language)  # not timed
    for position, name in enumerate(names, start=1):
        marker = attempts / hashlib.sha1(name.encode()).hexdigest()
        tried = int(marker.read_text()) if marker.is_file() else 0
        if tried >= 2:
            print(f"ocr {position}/{len(names)} left out: {name}", flush=True)
            continue
        marker.write_text(str(tried + 1))
        try:
            _ocr(ROOT / name, out, language)
            print(f"ocr {position}/{len(names)} ok", flush=True)
        except Exception as exc:
            print(
                f"ocr {position}/{len(names)} failed: {type(exc).__name__}: {exc}",
                flush=True,
            )
        marker.unlink()
    print("DONE", flush=True)


def run(args: argparse.Namespace) -> None:
    # Set before the settings are first imported; they win over .env.
    os.environ["DB_NAME"] = args.db_name
    if args.base_url:
        os.environ["LLM_BASE_URL"] = args.base_url
    import httpx
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from backend.database.conn import Database
    from backend.database.handler import DatabaseHandler
    from backend.database.tables import PdfTextChunk, UploadedPdf, User
    from backend.llm.config import get_llm_config
    from backend.llm.extraction_schema import LLMExtractionData
    from backend.rag import index_record, prepare_rag_context, warmup_embedding_model
    from backend.settings import settings

    if not settings.db_name.startswith("bench"):
        raise SystemExit("run empties the corpus: use a database named bench...")
    out = args.out
    selection = json.loads((out / "selection.json").read_text(encoding="utf-8"))
    # Selections made before stages were stored used these.
    stages = args.stages or selection.get("stages", [0, 50, 100, 200, 400])
    repeat = not args.stages and selection.get("repeat", True)
    config = get_llm_config()
    database = Database(
        username=settings.db_user,
        password=settings.db_password,
        database_name=settings.db_name,
        host=settings.db_host,
        port=settings.db_port,
    )
    DatabaseHandler(database.create_database_engine_instance())  # migrates
    sessions = sessionmaker(
        bind=create_engine(database.database_uri), expire_on_commit=False
    )

    results_file = out / "results.jsonl"
    done: set[tuple] = set()
    if results_file.is_file():
        for line in results_file.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            if "error" not in row:  # failures are tried again
                done.add((row["kind"], row["stage"], row["file"]))

    def record(row: dict) -> None:
        with results_file.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")

    def pdf_id(name: str) -> str:
        return str(uuid.uuid5(uuid.NAMESPACE_URL, name))

    with sessions() as db:
        if not db.get(User, "bench"):
            db.add(User(matricule="bench", password_hash="x"))
            db.commit()
        for name in selection["test"] + selection["corpus"]:
            if not db.get(UploadedPdf, pdf_id(name)):
                db.add(
                    UploadedPdf(
                        id=pdf_id(name),
                        user_id="bench",
                        original_name=Path(name).name,
                        stored_name=pdf_id(name),
                        content_type="application/pdf",
                        size_bytes=(ROOT / name).stat().st_size,
                        content_sha256=hashlib.sha256(
                            (ROOT / name).read_bytes()
                        ).hexdigest(),
                    )
                )
        db.commit()
    warmup_embedding_model()

    (out / "environment.json").write_text(
        json.dumps(
            {
                "model": config["model_name"],
                "ocr_language": config["ocr_language"],
                "embedding_model": settings.rag_embedding_model,
                "min_similarity": settings.rag_reference_min_similarity,
                "top_k": settings.rag_reference_top_k,
                "stages": stages,
            },
            indent=1,
        ),
        encoding="utf-8",
    )

    client = httpx.Client(timeout=600)
    filled = 0
    # The second empty-corpus pass shows how much results move on their own.
    passes = [("test", stage) for stage in stages]
    if repeat and 0 in stages:
        passes.insert(1, ("repeat", 0))
    for kind, stage in passes:
        with sessions() as db:
            if stage == 0:
                db.query(PdfTextChunk).delete()
                db.commit()
        for position, name in enumerate(
            selection["corpus"][filled:stage], start=filled + 1
        ):
            try:
                ocr = _cached_ocr(ROOT / name, out)
                if not any(p["text"].strip() for p in ocr["pages"]):
                    raise ValueError("no text")
                context = prepare_rag_context(
                    sessions, pages=ocr["pages"], exclude_pdf_id=pdf_id(name)
                )
                references = context.references if context else []
                cached = out / "corpus" / f"{pdf_id(name)}.json"
                if cached.is_file():
                    extracted = json.loads(cached.read_text(encoding="utf-8"))
                else:
                    extracted = _extract(client, config, ocr, references)
                    cached.parent.mkdir(parents=True, exist_ok=True)
                    cached.write_text(
                        json.dumps(extracted, ensure_ascii=False), encoding="utf-8"
                    )
                result, _ = _clean(extracted["result"], ocr, references)
                index_record(
                    sessions,
                    pdf_id=pdf_id(name),
                    user_id="bench",
                    analysis=LLMExtractionData.model_validate(result),
                    ocr_pages=ocr["pages"],
                    verified=False,
                )
                print(f"corpus {position}/{stage} ok", flush=True)
            except Exception as exc:
                print(
                    f"corpus {position}/{stage} failed: {type(exc).__name__}: {exc}",
                    flush=True,
                )
        filled = max(filled, stage)

        for name in selection["test"]:
            if (kind, stage, name) in done:
                continue
            row = {"kind": kind, "stage": stage, "file": name}
            try:
                ocr = _cached_ocr(ROOT / name, out)
                context = prepare_rag_context(
                    sessions, pages=ocr["pages"], exclude_pdf_id=pdf_id(name)
                )
                references = context.references if context else []
                row.update(_extract(client, config, ocr, references))
                row["result"], row["copied_removed"] = _clean(
                    row["result"], ocr, references
                )
                row.update(
                    pages=len(ocr["pages"]),
                    ocr_seconds=ocr["seconds"],
                    ocr_scores=[
                        s
                        for p in ocr["pages"]
                        for pred in p["predictions"]
                        for s in pred.get("res", pred).get("rec_scores", [])
                    ],
                    embedding_seconds=context.timings["embedding"] if context else 0,
                    retrieval_seconds=context.timings["retrieval"] if context else 0,
                    similarities=[r.similarity for r in references],
                    grounding=_grounding(row["result"], ocr, references),
                )
            except Exception as exc:
                row["error"] = f"{type(exc).__name__}: {exc}"
            record(row)
            print(
                f"{kind} stage={stage} {Path(name).name} {row.get('error', 'ok')}",
                flush=True,
            )
    print("DONE", flush=True)


def score(args: argparse.Namespace) -> None:
    from eval_extraction import CATEGORIES, _found, _values

    from backend.llm.extraction_schema import LLMExtractionData

    out = args.out
    gold = _labels([args.gold, out / "gold"])
    latest = {}
    for line in (out / "results.jsonl").read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        latest[row["kind"], row["stage"], row["file"]] = row
    rows = list(latest.values())

    def mean(values):
        return statistics.mean(values) if values else None

    def median(values):
        return statistics.median(values) if values else None

    summary = []
    for kind, stage in dict.fromkeys((r["kind"], r["stage"]) for r in rows):
        group = [r for r in rows if (r["kind"], r["stage"]) == (kind, stage)]
        good = [r for r in group if "error" not in r]
        totals = {category: [0, 0] for category in CATEGORIES}
        per_file = {}
        for row in group:
            label = gold.get((ROOT / row["file"]).resolve())
            if not label:
                continue
            result = (
                LLMExtractionData.model_validate(row["result"])
                if "error" not in row
                else None
            )
            hits = count = 0
            for category in CATEGORIES:
                for expected in label.get(category, []):
                    hit = result is not None and _found(
                        category, expected, _values(category, result)
                    )
                    totals[category][0] += hit
                    totals[category][1] += 1
                    hits += hit
                    count += 1
            per_file[row["file"]] = [hits, count]
        hits, count = (sum(v[i] for v in totals.values()) for i in (0, 1))
        confidence = [c for r in good for c in r["confidence"]]
        grounding = {
            k: sum(r["grounding"][k] for r in good)
            for k in ("values", "trusted", "not_on_page", "from_reference")
        }
        summary.append(
            {
                "kind": kind,
                "stage": stage,
                "documents": len(good),
                "failed": len(group) - len(good),
                "accuracy": hits / count if count else None,
                "expected_values": count,
                "found_values": hits,
                "categories": totals,
                "per_file": per_file,
                "model_confidence": mean([c["mean"] for c in confidence]),
                "shaky_values": mean([c["min"] < 0.5 for c in confidence]),
                "grounding": grounding,
                "ocr_confidence": mean([s for r in good for s in r["ocr_scores"]]),
                "with_references": mean([bool(r["similarities"]) for r in good]),
                "similarity": mean([s for r in good for s in r["similarities"]]),
                "llm_seconds": median([r["llm_seconds"] for r in good]),
                "ocr_seconds": median([r["ocr_seconds"] for r in good]),
                "embedding_seconds": median([r["embedding_seconds"] for r in good]),
                "retrieval_seconds": median([r["retrieval_seconds"] for r in good]),
                "tokens_per_second": mean([r["tokens_per_second"] for r in good]),
                "prompt_tokens": mean([r["prompt_tokens"] for r in good]),
            }
        )
    (out / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")

    def shown(value, form):
        return "-" if value is None else format(value, form)

    for s in summary:
        print(
            f"{s['kind']:6} {s['stage']:4}  acc={s['found_values']}/{s['expected_values']}"
            f"  conf={shown(s['model_confidence'], '.3f')}"
            f"  refs={shown(s['with_references'], '.0%')}"
            f"  from_ref={s['grounding']['from_reference']}"
            f"  llm={shown(s['llm_seconds'], '.1f')}s  failed={s['failed']}"
        )
    if not gold:
        print("No labels found: accuracy was not measured.")


# Categorical colours in their fixed order, checked for colour-blind readers.
COLOURS = ("#2a78d6", "#1baf7a", "#eda100", "#008300")
INK, MUTED, GRID, SURFACE = "#0b0b0b", "#52514e", "#e4e3df", "#fcfcfb"


def plot(args: argparse.Namespace) -> None:
    """Draw one PNG per measurement against the corpus size."""
    try:
        import matplotlib
    except ImportError:
        raise SystemExit("plot needs matplotlib: run `poetry install`") from None
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import PercentFormatter

    summary = json.loads((args.out / "summary.json").read_text(encoding="utf-8"))
    stages = sorted(
        (s for s in summary if s["kind"] == "test"), key=lambda s: s["stage"]
    )
    repeats = [s for s in summary if s["kind"] == "repeat"]
    charts = args.out / "charts"
    charts.mkdir(parents=True, exist_ok=True)

    def ratio(part: float, whole: float):
        return part / whole if whole else None

    def draw(name: str, title: str, series: dict, unit: str = "") -> None:
        """``series`` maps a label to the value it reads from one summary entry."""
        lines = [
            (label, COLOURS[i], read)
            for i, (label, read) in enumerate(series.items())
            if any(read(s) is not None for s in stages)
        ]
        if not lines:  # nothing was measured
            (charts / f"{name}.png").unlink(missing_ok=True)
            return
        figure, axes = plt.subplots(figsize=(8, 4.5), facecolor=SURFACE)
        axes.set_facecolor(SURFACE)
        for label, colour, read in lines:
            points = [(s["stage"], read(s)) for s in stages if read(s) is not None]
            axes.plot(
                *zip(*points, strict=True),
                color=colour,
                linewidth=2,
                marker="o",
                markersize=8,
                label=label,
            )
            again = [(s["stage"], read(s)) for s in repeats if read(s) is not None]
            if again:  # hollow: the same pass run twice, to show the noise
                axes.plot(
                    *zip(*again, strict=True),
                    linestyle="none",
                    marker="o",
                    markersize=12,
                    markerfacecolor="none",
                    markeredgecolor=colour,
                )
            if len(lines) == 1:
                for x, y in points:
                    text = f"{y:.1%}" if unit == "%" else f"{y:,.3g}"
                    axes.annotate(
                        text,
                        (x, y),
                        textcoords="offset points",
                        xytext=(0, 9),
                        ha="center",
                        color=INK,
                        fontsize=9,
                    )
        axes.set_title(title, loc="left", color=INK, pad=14)
        axes.set_xlabel("Documents in the corpus", color=MUTED)
        axes.set_xticks([s["stage"] for s in stages])
        axes.margins(x=0.06, y=0.2)
        if unit == "%":
            axes.yaxis.set_major_formatter(PercentFormatter(1.0))
        elif unit:
            axes.set_ylabel(unit, color=MUTED)
        axes.grid(axis="y", color=GRID, linewidth=0.8)
        axes.tick_params(colors=MUTED, length=0)
        axes.spines[["top", "right", "left"]].set_visible(False)
        axes.spines["bottom"].set_color(GRID)
        if len(lines) > 1:
            axes.legend(
                frameon=False, labelcolor=INK, loc="upper left", bbox_to_anchor=(1, 1)
            )
        figure.savefig(charts / f"{name}.png", dpi=160, bbox_inches="tight")
        plt.close(figure)

    def of(key: str):
        return lambda s: s[key]

    draw("accuracy", "Accuracy on labelled values", {"Accuracy": of("accuracy")}, "%")
    categories = dict.fromkeys(c for s in stages for c in s["categories"])
    draw(
        "accuracy_by_category",
        "Accuracy by category",
        {
            c.capitalize(): (lambda s, c=c: ratio(*s["categories"][c]))
            for c in categories
        },
        "%",
    )
    draw(
        "confidence",
        "Mean confidence",
        {"Model": of("model_confidence"), "OCR": of("ocr_confidence")},
        "%",
    )
    draw(
        "shaky_values",
        "Values with a doubtful token (probability < 0.5)",
        {"Share": of("shaky_values")},
        "%",
    )
    draw(
        "grounding",
        "Values checked against the page",
        {
            "Trusted": lambda s: ratio(
                s["grounding"]["trusted"], s["grounding"]["values"]
            ),
            "Not on the page": lambda s: ratio(
                s["grounding"]["not_on_page"], s["grounding"]["values"]
            ),
            "Only in a reference": lambda s: ratio(
                s["grounding"]["from_reference"], s["grounding"]["values"]
            ),
        },
        "%",
    )
    draw(
        "references",
        "Documents that received a reference",
        {"Share": of("with_references")},
        "%",
    )
    draw(
        "similarity",
        "Mean similarity of the references",
        {"Similarity": of("similarity")},
    )
    draw(
        "llm_time",
        "Median model time per document",
        {"Model": of("llm_seconds")},
        "seconds",
    )
    draw(
        "ocr_time",
        "Median OCR time per document",
        {"OCR": of("ocr_seconds")},
        "seconds",
    )
    draw(
        "rag_time",
        "Median retrieval cost per document",
        {"Embedding": of("embedding_seconds"), "Search": of("retrieval_seconds")},
        "seconds",
    )
    draw(
        "speed",
        "Generation speed",
        {"Speed": of("tokens_per_second")},
        "tokens per second",
    )
    draw("prompt_tokens", "Mean prompt size", {"Prompt": of("prompt_tokens")}, "tokens")
    print(f"charts written to {charts}")


def run_steps(args: argparse.Namespace) -> None:
    """Every step in its own process, so OCR gives its memory back."""
    command = [sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]]
    command += ["--out", str(args.out)]
    for step in STEPS:
        print(f"== {step}", flush=True)
        # A document that crashes OCR twice is skipped on the next attempt.
        for attempt in range(20 if step == "ocr" else 1):
            code = subprocess.run([*command, "--step", step]).returncode
            if code == 0:
                break
            if step == "ocr":
                print(
                    f"ocr stopped with code {code}, attempt {attempt + 1}", flush=True
                )
        if code:
            raise SystemExit(f"{step} failed; run the same command again to resume")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("archive", type=Path, nargs="?", help="directory of PDFs")
    parser.add_argument("--step", choices=STEPS, help="run one step (default: all)")
    parser.add_argument("--out", type=Path, help="where results go")
    parser.add_argument("--gold", type=Path, default=ROOT / "data" / "eval" / "gold")
    parser.add_argument("--test-size", type=int, help="default: a fifth, at most 40")
    parser.add_argument("--stages", type=int, nargs="+", help="corpus sizes to measure")
    parser.add_argument(
        "--exclude",
        nargs="*",
        default=["gr"],
        help="folder names to leave out (default: gr, Greek, which the fr OCR model cannot read)",
    )
    parser.add_argument("--db-name", default="bench", help="scratch database for run")
    parser.add_argument(
        "--base-url", help="model server, e.g. http://127.0.0.1:8080/v1"
    )
    args = parser.parse_args()

    if not args.out:
        if not args.archive:
            parser.error("give an archive directory or --out")
        args.out = ROOT / "data" / "eval" / f"benchmark-{args.archive.resolve().name}"
    if args.step:
        {"select": select, "ocr": ocr_all, "run": run, "score": score, "plot": plot}[
            args.step
        ](args)
    else:
        run_steps(args)


if __name__ == "__main__":
    main()
