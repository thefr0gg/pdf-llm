"""Remove OCR output that is not text: rules, and marks misread as CJK characters.

The recognition model also reads Chinese, so on a European page it can turn a
line of asterisks or a masked card number into Chinese characters. Digits are
never removed.
"""

import re

_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]")
# What masked numbers and printed rules are made of.
_MASK_MARKS = ("*", "#", "\uff03")
# Above this share of lines holding CJK characters, a page is written in it.
_CJK_PAGE_SHARE = 0.15
# A short page needs this many such lines too: two misreadings are not a language.
_CJK_PAGE_LINES = 3
# A masked expiry date: symbols only, but part of the document.
_MASKED_DATE = re.compile(r"[#\uff03*]+\s*/\s*[#\uff03*]+")
# Letters an asterisk is often misread as.
_ASTERISK_LOOKALIKES = "xXkK"


def is_cjk_page(lines: list[str]) -> bool:
    # Rules and masked numbers are where the misreadings are, so they do not count.
    written = [line for line in lines if not any(mark in line for mark in _MASK_MARKS)]
    cjk = sum(bool(_CJK.search(line)) for line in written)
    return cjk >= _CJK_PAGE_LINES and cjk / len(written) > _CJK_PAGE_SHARE


def clean_line(line: str, *, cjk_page: bool) -> str:
    """The line without its noise; empty when nothing of it is text."""
    if len(line) >= 4 and not any(char.isalnum() for char in line):
        return line if _MASKED_DATE.fullmatch(line) else ""
    cjk = _CJK.findall(line)
    if cjk_page or not cjk:
        return line
    masked = any(mark in line for mark in _MASK_MARKS)
    if any(char.isdigit() for char in line):
        return _CJK.sub("", line).strip() if masked else line
    has_other_text = any(
        char.isalnum() and not _CJK.match(char) and char not in _ASTERISK_LOOKALIKES
        for char in line
    )
    if has_other_text:
        return line
    repeated = len(cjk) > len(set(cjk)) and len(set(cjk)) <= 2
    return "" if "*" in line or repeated else line
