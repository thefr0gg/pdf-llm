"""Rebuild the RAG corpus from each PDF's latest stored OCR result.

Run after changing ``RAG_EMBEDDING_MODEL`` (retrieval ignores chunks written by
another model). From ``backend/``, or inside the backend container::

    python -m backend.rag.reindex
"""

from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database.conn import Database
from backend.database.tables import PdfExtraction, UploadedPdf
from backend.pdf_ocr import layout_text
from backend.rag.chunking import build_index_chunks
from backend.rag.embeddings import embed_texts, embedding_model_name
from backend.rag.store import index_pdf_chunks
from backend.settings import settings


def main() -> None:
    database = Database(
        username=settings.db_user,
        password=settings.db_password,
        database_name=settings.db_name,
        host=settings.db_host,
        port=settings.db_port,
    )
    session_factory = sessionmaker(bind=create_engine(database.database_uri))

    with session_factory() as db:
        records = db.query(UploadedPdf.id, UploadedPdf.user_id).all()

    indexed = 0
    for pdf_id, user_id in records:
        with session_factory() as db:
            extraction = (
                db.query(PdfExtraction)
                .filter(PdfExtraction.pdf_id == pdf_id)
                .order_by(PdfExtraction.created_at.desc())
                .first()
            )
            ocr_data = extraction.ocr_data if extraction else None
        if not ocr_data:
            continue

        pages = [
            {
                "page": page["page"],
                # Older results predate row reconstruction.
                "text": layout_text(page.get("predictions") or [])[0]
                or page.get("text", ""),
            }
            for page in ocr_data
        ]
        chunks = build_index_chunks(
            pages,
            chunk_size=settings.rag_chunk_size,
            overlap=settings.rag_chunk_overlap,
            max_chunks=settings.rag_index_max_chunks,
        )
        if not chunks:
            continue
        index_pdf_chunks(
            session_factory,
            pdf_id=pdf_id,
            user_id=user_id,
            chunks=chunks,
            embeddings=embed_texts([chunk.content for chunk in chunks]),
            ocr_avg_confidence=None,
            model_name=embedding_model_name(),
        )
        indexed += 1
        print(f"Re-indexed {pdf_id}: {len(chunks)} chunks")

    print(f"Done: {indexed} of {len(records)} PDFs indexed")


if __name__ == "__main__":
    main()
