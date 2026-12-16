from pydantic import BaseModel, ConfigDict


class _StrictExtractionModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ExtractionParty(_StrictExtractionModel):
    name: str
    role: str | None


class ExtractionDate(_StrictExtractionModel):
    label: str
    value: str


class ExtractionAmount(_StrictExtractionModel):
    label: str
    value: str
    currency: str | None


class ExtractionIdentifier(_StrictExtractionModel):
    type: str
    value: str


class ExtractionKeyValue(_StrictExtractionModel):
    label: str
    value: str


class LLMExtractionData(_StrictExtractionModel):
    document_type: str | None
    title: str | None
    summary: str | None
    parties: list[ExtractionParty]
    dates: list[ExtractionDate]
    amounts: list[ExtractionAmount]
    identifiers: list[ExtractionIdentifier]
    key_values: list[ExtractionKeyValue]


LLM_EXTRACTION_RESPONSE_FORMAT = {
    "type": "json_object",
    "schema": LLMExtractionData.model_json_schema(),
}

LLM_EXTRACTION_SYSTEM_PROMPT = """Extract factual information from PDF text without inventing missing details.

Return exactly one JSON object matching the required response schema. Include every required top-level key. Use null for unknown scalar values and empty arrays when a collection has no entries.

Use the document's wording for titles, dates, names, and amounts. Put people and organizations in parties with their roles; categorize dates, amounts, and identifiers in their respective arrays. Put other useful labeled facts in key_values."""
