import unittest

from backend.rag.store import ReferencePassage, merge_candidates, vector_literal


def candidate(
    chunk_id: str,
    pdf_id: str,
    name: str,
    page: int,
    content: str,
    similarity: float,
) -> dict:
    return {
        "id": chunk_id,
        "pdf_id": pdf_id,
        "original_name": name,
        "page_number": page,
        "content": content,
        "similarity": similarity,
    }


class VectorLiteralTests(unittest.TestCase):
    def test_renders_postgresql_vector_literal(self):
        self.assertEqual(vector_literal([1.0, -0.5, 0.0]), "[1.000000,-0.500000,0.000000]")

    def test_round_trips_through_pgvector_cast(self):
        literal = vector_literal([0.25, 0.75])
        self.assertTrue(literal.startswith("[") and literal.endswith("]"))
        values = [float(value) for value in literal[1:-1].split(",")]
        self.assertEqual(values, [0.25, 0.75])


class MergeCandidatesTests(unittest.TestCase):
    def test_deduplicates_chunk_ids_keeping_best_similarity(self):
        candidates = [
            candidate("1", "a", "a.pdf", 1, "texte", 0.7),
            candidate("1", "a", "a.pdf", 1, "texte", 0.9),
            candidate("2", "b", "b.pdf", 2, "texte", 0.8),
        ]
        passages = merge_candidates(
            candidates, top_k=5, min_similarity=0.0, max_per_pdf=5, char_budget=1000
        )
        self.assertEqual([passage.similarity for passage in passages], [0.9, 0.8])

    def test_filters_below_min_similarity(self):
        candidates = [
            candidate("1", "a", "a.pdf", 1, "texte", 0.8),
            candidate("2", "b", "b.pdf", 2, "texte", 0.5),
        ]
        passages = merge_candidates(
            candidates, top_k=5, min_similarity=0.6, max_per_pdf=5, char_budget=1000
        )
        self.assertEqual([passage.pdf_id for passage in passages], ["a"])

    def test_caps_passages_per_source_pdf(self):
        candidates = [
            candidate("1", "a", "a.pdf", 1, "texte", 0.9),
            candidate("2", "a", "a.pdf", 2, "texte", 0.85),
            candidate("3", "a", "a.pdf", 3, "texte", 0.8),
            candidate("4", "b", "b.pdf", 1, "texte", 0.7),
        ]
        passages = merge_candidates(
            candidates, top_k=5, min_similarity=0.0, max_per_pdf=2, char_budget=1000
        )
        self.assertEqual(
            [passage.pdf_id for passage in passages], ["a", "a", "b"]
        )

    def test_respects_char_budget_but_keeps_looking(self):
        candidates = [
            candidate("1", "a", "a.pdf", 1, "x" * 800, 0.9),
            # Too large to fit after the first passage...
            candidate("2", "b", "b.pdf", 1, "y" * 800, 0.8),
            # ...but this shorter passage still fits.
            candidate("3", "c", "c.pdf", 1, "z" * 100, 0.7),
        ]
        passages = merge_candidates(
            candidates, top_k=5, min_similarity=0.0, max_per_pdf=5, char_budget=1000
        )
        self.assertEqual([passage.pdf_id for passage in passages], ["a", "c"])

    def test_respects_top_k(self):
        candidates = [
            candidate(str(index), f"pdf{index}", "n.pdf", 1, "t", 0.9 - index * 0.01)
            for index in range(10)
        ]
        passages = merge_candidates(
            candidates, top_k=3, min_similarity=0.0, max_per_pdf=5, char_budget=1000
        )
        self.assertEqual(len(passages), 3)

    def test_first_passage_always_admitted(self):
        # Even a passage larger than the budget must produce one reference;
        # an empty result would silently disable RAG for the whole corpus.
        candidates = [
            candidate("1", "a", "a.pdf", 1, "x" * 5000, 0.9),
        ]
        passages = merge_candidates(
            candidates, top_k=3, min_similarity=0.0, max_per_pdf=1, char_budget=100
        )
        self.assertEqual(len(passages), 1)
        self.assertEqual(passages[0].pdf_id, "a")

    def test_top_k_zero_disables_retrieval(self):
        passages = merge_candidates(
            [candidate("1", "a", "a.pdf", 1, "texte", 0.9)],
            top_k=0,
            min_similarity=0.0,
            max_per_pdf=1,
            char_budget=100,
        )
        self.assertEqual(passages, [])


class ReferencePassageTests(unittest.TestCase):
    def test_passage_carries_provenance(self):
        passage = ReferencePassage(
            pdf_id="abc",
            original_name="facture.pdf",
            page_number=2,
            content="Montant total : 42 EUR",
            similarity=0.81,
        )
        self.assertEqual(passage.original_name, "facture.pdf")
        self.assertEqual(passage.page_number, 2)


if __name__ == "__main__":
    unittest.main()
