"""Rebuild the RAG corpus from each PDF's latest stored extraction.

Run after changing ``RAG_EMBEDDING_MODEL`` (retrieval ignores chunks written by
another model) or upgrading past migration 0013. Imported records are embedded
again from their stored text. From ``backend/``, or inside
the backend container::

    python -m backend.rag.reindex
"""

from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database.conn import Database
from backend.database.tables import PdfExtraction, RagImportedChunk, UploadedPdf
from backend.llm.extraction_schema import LLMExtractionData
from backend.rag.embeddings import embed_texts, embedding_model_name
from backend.rag.records import index_record
from backend.settings import settings


def reindex_imported(session_factory: sessionmaker) -> int:
    """Embed imported records again; their text is all there is of them."""
    with session_factory() as db:
        chunks = db.query(RagImportedChunk).all()
        embeddings = embed_texts([chunk.content for chunk in chunks])
        for chunk, embedding in zip(chunks, embeddings, strict=True):
            chunk.embedding = embedding
            chunk.embedding_model = embedding_model_name()
        db.commit()
    return len(chunks)


def main() -> None:
    database = Database(
        username=settings.db_user,
        password=settings.db_password,
        database_name=settings.db_name,
        host=settings.db_host,
        port=settings.db_port,
    )
    session_factory = sessionmaker(
        bind=create_engine(database.database_uri, hide_parameters=True),
        expire_on_commit=False,
    )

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
        if not extraction:
            continue

        verified = extraction.reviewed_at is not None
        try:
            analysis = LLMExtractionData.model_validate_json(
                extraction.corrected_analysis if verified else extraction.analysis
            )
        except ValueError:
            print(f"Skipped {pdf_id}: its result is not in the current format")
            continue

        chunks = index_record(
            session_factory,
            pdf_id=pdf_id,
            user_id=user_id,
            analysis=analysis,
            ocr_pages=extraction.ocr_data or [],
            verified=verified,
        )
        indexed += 1
        print(f"Re-indexed {pdf_id}: {chunks} chunks")

    print(f"Done: {indexed} of {len(records)} PDFs indexed")
    print(f"Re-embedded {reindex_imported(session_factory)} imported chunks")


if __name__ == "__main__":
    main()
