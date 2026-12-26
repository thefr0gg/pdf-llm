import unittest

from backend.rag.chunking import TextChunk
from backend.rag.selection import cosine_similarity, select_representative_chunks


def make_chunks(*contents: str, page_size: int = 1) -> list[TextChunk]:
    chunks = []
    for index, content in enumerate(contents):
        chunks.append(
            TextChunk(
                page_number=(index // page_size) + 1,
                chunk_index=index,
                content=content,
            )
        )
    return chunks


class SelectRepresentativeChunksTests(unittest.TestCase):
    def test_documents_within_budget_are_returned_unchanged(self):
        chunks = make_chunks("alpha", "beta", "gamma")
        embeddings = [[1, 0], [0, 1], [1, 1]]
        selected = select_representative_chunks(chunks, embeddings, 100)
        self.assertEqual(selected, chunks)

    def test_empty_inputs_return_empty(self):
        self.assertEqual(select_representative_chunks([], [], 100), [])

    def test_count_mismatch_raises(self):
        chunks = make_chunks("alpha")
        with self.assertRaises(ValueError):
            select_representative_chunks(chunks, [[1, 0], [0, 1]], 100)

    def test_selection_respects_char_budget(self):
        chunks = make_chunks(*["x" * 100 for _ in range(10)])
        embeddings = [[1, 0] for _ in range(10)]
        selected = select_representative_chunks(chunks, embeddings, 250)
        self.assertLessEqual(sum(len(chunk.content) for chunk in selected), 250)
        self.assertGreater(len(selected), 1)

    def test_diversity_penalty_avoids_redundant_duplicates(self):
        # chunk 0 and 1 are near-duplicates pointing one way; chunk 2 is
        # orthogonal. With a budget fitting two chunks, the diverse chunk
        # must be preferred over the redundant duplicate.
        chunks = make_chunks("duplicate a", "duplicate b", "diverse")
        embeddings = [
            [0.9, 0.1],
            [0.9, 0.1],
            [0.1, 0.9],
        ]
        selected = select_representative_chunks(
            chunks, embeddings, 18, diversity_weight=0.3
        )
        contents = [chunk.content for chunk in selected]
        self.assertIn("diverse", contents)
        self.assertNotIn("duplicate b", contents)

    def test_oversized_single_chunk_is_truncated(self):
        chunks = make_chunks("x" * 5000)
        embeddings = [[1, 0]]
        selected = select_representative_chunks(chunks, embeddings, 1000)
        self.assertEqual(len(selected), 1)
        self.assertEqual(len(selected[0].content), 1000)

    def test_result_keeps_reading_order(self):
        chunks = make_chunks(*["x" * 100 for _ in range(8)])
        # Alternate directions so selection order differs from document order.
        embeddings = [
            [1, 0] if index % 2 == 0 else [0, 1] for index in range(8)
        ]
        selected = select_representative_chunks(chunks, embeddings, 250)
        indexes = [chunk.chunk_index for chunk in selected]
        self.assertEqual(indexes, sorted(indexes))


class CosineSimilarityTests(unittest.TestCase):
    def test_identical_vectors_score_one(self):
        self.assertAlmostEqual(cosine_similarity([2, 0], [5, 0]), 1.0)

    def test_orthogonal_vectors_score_zero(self):
        self.assertAlmostEqual(cosine_similarity([1, 0], [0, 1]), 0.0)

    def test_zero_vector_is_safe(self):
        self.assertEqual(cosine_similarity([0, 0], [1, 1]), 0.0)


if __name__ == "__main__":
    unittest.main()
