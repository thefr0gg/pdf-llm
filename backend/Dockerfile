# Build context: repo root (needs root pyproject.toml/poetry.lock)
FROM python:3.12-slim AS builder

RUN pip install --no-cache-dir poetry==1.8.3

WORKDIR /app

COPY pyproject.toml poetry.lock* /app/

RUN poetry config virtualenvs.in-project true \
    && poetry install --only main --no-root --no-interaction --no-ansi \
    && poetry run python -m pip install --no-cache-dir paddlepaddle==3.2.0 \
       -i https://www.paddlepaddle.org.cn/packages/stable/cpu/

FROM python:3.12-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PATH="/app/.venv/bin:$PATH"

COPY --from=builder /app/.venv /app/.venv
COPY backend/backend /app/backend
COPY backend/alembic.ini /app/alembic.ini
COPY backend/alembic /app/alembic
COPY backend/uvicorn.ini /app/uvicorn.ini

EXPOSE 8000

CMD ["uvicorn", "backend.api:api", "--host", "0.0.0.0", "--port", "8000", "--log-config", "./uvicorn.ini"]
