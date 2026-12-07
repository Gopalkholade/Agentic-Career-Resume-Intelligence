# syntax=docker/dockerfile:1
# Clean multi-stage Dockerfile for the FastAPI backend. Non-root, pinned.

FROM python:3.11-slim-bookworm AS builder
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
# Optional production drivers. Build with:
#   docker build --build-arg EXTRAS=postgres,storage -t agentic-resume .
ARG EXTRAS=""
RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
COPY pyproject.toml requirements.txt README.md ./
COPY src ./src
RUN pip install --upgrade pip==24.0 \
    && pip install -r requirements.txt \
    && pip install --no-deps -e . \
    && if [ -n "$EXTRAS" ]; then pip install ".[${EXTRAS}]"; fi

FROM python:3.11-slim-bookworm AS runtime
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH=/opt/venv/bin:$PATH
# non-root
RUN useradd --create-home --uid 10001 appuser
COPY --from=builder /opt/venv /opt/venv
COPY --from=builder /app /app
RUN mkdir -p /app/data && chown -R appuser:appuser /app /app/data
USER appuser
EXPOSE 8000
CMD ["uvicorn", "agent.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
