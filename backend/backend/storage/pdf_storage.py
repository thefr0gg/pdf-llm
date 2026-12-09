import uuid

from pathlib import Path


class PdfStorageManager:
    def __init__(self, root: str, max_bytes: int = 25 * 1024 * 1024) -> None:
        self.root = Path(root)
        self.max_bytes = max_bytes
        self.root.mkdir(parents=True, exist_ok=True)

    def save(self, original_name: str, content: bytes) -> tuple[str, str]:
        if len(content) > self.max_bytes:
            raise ValueError("PDF exceeds the upload size limit")
        if not content.startswith(b"%PDF-"):
            raise ValueError("File is not a valid PDF")

        safe_stem = Path(original_name).stem.strip()[:100] or "document"
        stored_name = f"{uuid.uuid4()}-{safe_stem}.pdf"
        destination = self.root / stored_name
        destination.write_bytes(content)
        return stored_name, safe_stem

    def get_path(self, stored_name: str) -> Path:
        destination = (self.root / stored_name).resolve()
        if destination.parent != self.root.resolve():
            raise ValueError("Invalid stored PDF path")
        if not destination.is_file():
            raise FileNotFoundError(stored_name)
        return destination

    def delete(self, stored_name: str) -> None:
        destination = self.get_path(stored_name)
        destination.unlink()
