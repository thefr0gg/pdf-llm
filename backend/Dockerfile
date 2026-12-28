# syntax=docker/dockerfile:1.7
# Build context: repo root (needs root pyproject.toml/poetry.lock)
FROM python:3.12-slim AS builder

RUN pip install --no-cache-dir poetry==2.2.1

# ccache speeds up recompilation of C/C++ extensions (e.g. paddlepaddle, torch, psycopg2).
RUN apt-get update && apt-get install -y --no-install-recommends ccache \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY pyproject.toml poetry.lock* /app/

# PaddlePaddle is not in the lock file: its CPU and CUDA builds are different
# packages. "cpu" or a CUDA index such as "cu129" (needed by RTX 50 cards).
ARG PADDLE_VARIANT=cpu

# Keep the large PaddlePaddle wheel in a dedicated cacheable layer.
RUN poetry config virtualenvs.in-project true
RUN --mount=type=cache,target=/root/.cache/pip \
    --mount=type=cache,target=/root/.ccache \
    package=paddlepaddle; [ "$PADDLE_VARIANT" = cpu ] || package=paddlepaddle-gpu; \
    poetry run python -m pip install --timeout 300 --retries 5 "$package==3.2.0" \
       -i "https://www.paddlepaddle.org.cn/packages/stable/$PADDLE_VARIANT/"

# Increase pip's network timeout for slow or unreliable mirrors.
ENV PIP_TIMEOUT=300 \
    POETRY_REQUESTS_TIMEOUT=300 \
    CCACHE_DIR=/root/.ccache
RUN poetry config virtualenvs.in-project true

RUN --mount=type=cache,target=/root/.cache/pip \
    --mount=type=cache,target=/root/.cache/pypoetry \
    --mount=type=cache,target=/root/.ccache \
    poetry config virtualenvs.in-project true \
    && poetry install --only main --no-root --no-interaction --no-ansi

FROM python:3.12-slim

WORKDIR /app

# PaddleOCR -> paddlex -> opencv-python (cv2) needs libGL at runtime.
# python:3.12-slim does not ship libGL.so.1, so install it here.
RUN apt-get update && apt-get install -y --no-install-recommends \
        libgl1 \
        libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    PATH="/app/.venv/bin:$PATH"

COPY --from=builder /app/.venv /app/.venv
COPY backend/backend /app/backend
COPY backend/alembic.ini /app/alembic.ini
COPY backend/alembic /app/alembic
COPY backend/uvicorn.ini /app/uvicorn.ini

EXPOSE 8000

CMD ["uvicorn", "backend.api:api", "--host", "0.0.0.0", "--port", "8000", "--log-config", "./uvicorn.ini"]
