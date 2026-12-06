"""Repository-level pytest policy.

The application tests themselves stay local, but this small configuration is
tracked so every checkout gets the same marker and timeout behaviour.
"""

import asyncio
import sys

import pytest


if sys.platform == "win32" and hasattr(asyncio, "WindowsSelectorEventLoopPolicy"):
    # Starlette's TestClient starts an AnyIO portal in a worker thread.  The
    # Windows Proactor loop can block while creating its socketpair in
    # restricted runners; Selector is stable for these in-process HTTP tests.
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


def pytest_collection_modifyitems(config, items):
    """Apply stable markers by test area without repeating decorators."""
    for item in items:
        path = item.fspath.basename
        if path == "test_browser.py":
            item.add_marker(pytest.mark.browser)
            item.add_marker(pytest.mark.slow)
        elif path in {"test_api.py", "test_diagnostics.py", "test_projects.py"}:
            item.add_marker(pytest.mark.api)
        elif path in {
            "test_separation.py",
            "test_separation_engines.py",
            "test_transforms.py",
            "test_smoothing_feature.py",
        }:
            item.add_marker(pytest.mark.audio)
        elif path == "test_project_recovery.py":
            item.add_marker(pytest.mark.unit)

        # TestClient opens an AnyIO portal and socketpair.  Keep this
        # integration boundary out of the fast default suite; it remains
        # available explicitly with `pytest -m slow` and the global timeout.
        if "client" in getattr(item, "fixturenames", ()):
            item.add_marker(pytest.mark.slow)
