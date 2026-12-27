import unittest
from unittest.mock import MagicMock, patch

from backend.rag.pipeline import RagExtractionContext, prepare_rag_context


def make_pages(*texts: str) -> list[dict]:
    return [
        {"page": number, "text": text} for number, text in enumerate(texts, start=1)
    ]


class PrepareRagContextTests(unittest.TestCase):
    def setUp(self) -> None:
        self.session_factory = MagicMock()
        self.pages = make_pages("Facture numéro 42.", "Montant total 100 EUR.")
        self.embeddings = [[0.1, 0.2], [0.3, 0.4]]

    def test_returns_none_for_empty_pages(self):
        with patch("backend.rag.pipeline.embed_texts") as embed_mock:
            context = prepare_rag_context(
                self.session_factory,
                pages=[],
                exclude_pdf_id="pdf-1",
            )
        self.assertIsNone(context)
        embed_mock.assert_not_called()

    def test_embeds_the_query_chunks_in_one_call(self):
        with (
            patch(
                "backend.rag.pipeline.embed_texts",
                return_value=self.embeddings,
            ) as embed_mock,
            patch(
                "backend.rag.pipeline.retrieve_reference_passages",
                return_value=[],
            ),
        ):
            context = prepare_rag_context(
                self.session_factory,
                pages=self.pages,
                exclude_pdf_id="pdf-1",
            )

        self.assertIsNotNone(context)
        embed_mock.assert_called_once()
        embedded_texts = embed_mock.call_args[0][0]
        self.assertEqual(
            embedded_texts, ["Facture numéro 42.", "Montant total 100 EUR."]
        )

    def test_queries_start_with_the_least_certain_chunks(self):
        pages = make_pages("Facture numéro 42.", "Montant total 1?0 EUR.")
        pages[1]["low_confidence"] = ["1?0 EUR"]
        with (
            patch(
                "backend.rag.pipeline.embed_texts",
                return_value=self.embeddings,
            ) as embed_mock,
            patch(
                "backend.rag.pipeline.retrieve_reference_passages",
                return_value=[],
            ),
        ):
            prepare_rag_context(
                self.session_factory, pages=pages, exclude_pdf_id="pdf-1"
            )

        self.assertEqual(
            embed_mock.call_args[0][0],
            ["Montant total 1?0 EUR.", "Facture numéro 42."],
        )

    def test_retrieval_excludes_the_current_pdf(self):
        with (
            patch(
                "backend.rag.pipeline.embed_texts",
                return_value=self.embeddings,
            ),
            patch(
                "backend.rag.pipeline.retrieve_reference_passages",
                return_value=[],
            ) as retrieve_mock,
        ):
            prepare_rag_context(
                self.session_factory,
                pages=self.pages,
                exclude_pdf_id="pdf-1",
            )

        retrieve_mock.assert_called_once()
        kwargs = retrieve_mock.call_args.kwargs
        self.assertEqual(kwargs["exclude_pdf_id"], "pdf-1")
        self.assertEqual(kwargs["query_embeddings"], self.embeddings)

    def test_references_are_exposed_on_context(self):
        from backend.rag.store import ReferencePassage

        references = [
            ReferencePassage(
                pdf_id="pdf-2",
                original_name="other.pdf",
                page_number=3,
                content="Montant total 100 EUR",
                similarity=0.9,
            )
        ]
        with (
            patch(
                "backend.rag.pipeline.embed_texts",
                return_value=self.embeddings,
            ),
            patch(
                "backend.rag.pipeline.retrieve_reference_passages",
                return_value=references,
            ),
        ):
            context = prepare_rag_context(
                self.session_factory,
                pages=self.pages,
                exclude_pdf_id="pdf-1",
            )

        self.assertIsNotNone(context)
        self.assertEqual(context.references, references)

    def test_timings_are_recorded(self):
        with (
            patch(
                "backend.rag.pipeline.embed_texts",
                return_value=self.embeddings,
            ),
            patch(
                "backend.rag.pipeline.retrieve_reference_passages",
                return_value=[],
            ),
        ):
            context = prepare_rag_context(
                self.session_factory,
                pages=self.pages,
                exclude_pdf_id="pdf-1",
            )

        self.assertIsNotNone(context)
        for stage in ("chunking", "embedding", "retrieval"):
            self.assertIn(stage, context.timings)
            self.assertGreaterEqual(context.timings[stage], 0.0)
        self.assertIsInstance(context, RagExtractionContext)


if __name__ == "__main__":
    unittest.main()
