import unittest

from backend.rag.chunking import (
    TextChunk,
    build_index_chunks,
    chunk_page_text,
    chunk_pages,
)


def make_pages(*texts: str) -> list[dict]:
    return [
        {"page": number, "text": text}
        for number, text in enumerate(texts, start=1)
    ]


class ChunkPageTextTests(unittest.TestCase):
    def test_short_page_is_a_single_chunk(self):
        text = "Facture ACME numéro 42 du 12 mars 2024."
        chunks = chunk_page_text(text, chunk_size=900, overlap=150)
        self.assertEqual(chunks, [text])

    def test_paragraphs_are_packed_together(self):
        text = "Premier paragraphe.\n\nDeuxième paragraphe."
        chunks = chunk_page_text(text, chunk_size=60, overlap=10)
        self.assertEqual(chunks, ["Premier paragraphe.\nDeuxième paragraphe."])

    def test_long_page_splits_within_size_limit(self):
        text = " ".join("mot" for _ in range(1000))  # ~4000 characters
        chunks = chunk_page_text(text, chunk_size=200, overlap=40)
        self.assertGreater(len(chunks), 1)
        for chunk in chunks:
            self.assertLessEqual(len(chunk), 200)
        # Boundaries are preserved even when content overlaps between windows.
        self.assertTrue(chunks[0].startswith("mot"))
        self.assertTrue(chunks[-1].endswith("mot"))

    def test_overlap_between_consecutive_windows(self):
        text = " ".join(f"phrase{i}" for i in range(200))
        chunks = chunk_page_text(text, chunk_size=100, overlap=30)
        self.assertGreater(len(chunks), 2)
        first_tail = chunks[0][-10:]
        self.assertIn(first_tail, chunks[1])

    def test_no_content_is_lost_across_word_cuts(self):
        words = [f"w{i:03d}" for i in range(400)]
        text = " ".join(words)
        chunks = chunk_page_text(text, chunk_size=150, overlap=20)
        covered = "".join(chunks)
        for word in words:
            self.assertIn(word, covered)

    def test_spaceless_text_still_makes_progress(self):
        text = "x" * 500
        chunks = chunk_page_text(text, chunk_size=100, overlap=20)
        self.assertGreater(len(chunks), 4)
        for chunk in chunks:
            self.assertLessEqual(len(chunk), 100)
            self.assertEqual(set(chunk), {"x"})

    def test_french_accents_are_preserved(self):
        text = "Élève à l'école — déjà résumé."
        chunks = chunk_page_text(text, chunk_size=900, overlap=150)
        self.assertEqual(chunks, [text])


class ChunkPagesTests(unittest.TestCase):
    def test_pages_keep_provenance_and_sequential_index(self):
        pages = make_pages("Page un.", "Page deux.", "Page trois.")
        chunks = chunk_pages(pages, chunk_size=900, overlap=150)
        self.assertEqual(
            [(chunk.page_number, chunk.chunk_index) for chunk in chunks],
            [(1, 0), (2, 1), (3, 2)],
        )

    def test_empty_pages_are_skipped(self):
        pages = make_pages("", "   ", "Contenu utile.")
        chunks = chunk_pages(pages, chunk_size=900, overlap=150)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0].page_number, 3)

    def test_pages_are_sorted_even_when_unordered(self):
        pages = [
            {"page": 3, "text": "Trois."},
            {"page": 1, "text": "Un."},
        ]
        chunks = chunk_pages(pages, chunk_size=900, overlap=150)
        self.assertEqual([chunk.page_number for chunk in chunks], [1, 3])

    def test_chunks_never_span_pages(self):
        pages = make_pages("a" * 300, "b" * 300)
        chunks = chunk_pages(pages, chunk_size=200, overlap=30)
        self.assertGreater(len(chunks), 2)
        for chunk in chunks:
            self.assertTrue(
                set(chunk.content) == {"a"} or set(chunk.content) == {"b"},
                f"chunk mixes content from multiple pages: {chunk.content[:20]!r}",
            )


class BuildIndexChunksTests(unittest.TestCase):
    def test_small_documents_are_left_alone(self):
        pages = make_pages("Petit document.")
        chunks = build_index_chunks(
            pages, chunk_size=900, overlap=150, max_chunks=400
        )
        self.assertEqual(len(chunks), 1)

    def test_oversized_documents_widen_chunks_instead_of_exploding(self):
        pages = make_pages(
            *(" ".join("mot" for _ in range(300)) for _ in range(20))
        )
        chunks = build_index_chunks(
            pages, chunk_size=100, overlap=10, max_chunks=50
        )
        self.assertLessEqual(len(chunks), 50)
        self.assertGreater(len(chunks), 0)
        # Widened chunks are larger than the original chunk size.
        self.assertGreater(min(len(chunk.content) for chunk in chunks), 100)

    def test_documents_with_many_pages_keep_one_chunk_per_page(self):
        pages = make_pages(*("texte page" for _ in range(80)))
        chunks = build_index_chunks(
            pages, chunk_size=900, overlap=150, max_chunks=10
        )
        # Cannot go below one chunk per non-empty page; widening must stop
        # instead of looping forever.
        self.assertEqual(len(chunks), 80)
        self.assertTrue(all(chunk.content == "texte page" for chunk in chunks))


if __name__ == "__main__":
    unittest.main()
