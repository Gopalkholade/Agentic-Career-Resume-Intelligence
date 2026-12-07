from __future__ import annotations

import os
import shutil
import tempfile
from collections.abc import Iterator

import pytest

# Configure durable state before test modules import the FastAPI app. Tests must
# never write checkpoints or artifacts into the repository's data/ directory.
_TEST_STATE = tempfile.mkdtemp(prefix="acri-tests-")
os.environ["ACRI_DB_BACKEND"] = "sqlite"
os.environ["ACRI_SQLITE_PATH"] = os.path.join(_TEST_STATE, "acri.sqlite3")
os.environ["ACRI_CHECKPOINTER_BACKEND"] = "sqlite"
os.environ["ACRI_STORAGE_BACKEND"] = "local"
os.environ["ACRI_LOCAL_STORAGE_DIR"] = os.path.join(_TEST_STATE, "artifacts")


@pytest.fixture(scope="session", autouse=True)
def _cleanup_test_state() -> Iterator[None]:
    yield
    shutil.rmtree(_TEST_STATE, ignore_errors=True)
