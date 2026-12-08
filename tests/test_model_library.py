import pytest

from app.services import model_library


def test_model_catalog_reports_shared_downloaded_weights(monkeypatch, tmp_path):
    cache = tmp_path / "checkpoints"
    monkeypatch.setattr(model_library, "_checkpoint_cache_dir", lambda: cache)

    for _, checkpoint in model_library._checkpoint_paths("mdx"):
        checkpoint.parent.mkdir(parents=True, exist_ok=True)
        checkpoint.write_bytes(b"checkpoint")

    models = {model["id"]: model for model in model_library.list_models()}
    engines = {engine["id"]: engine for engine in model_library.list_engines()}

    assert len(models) == 6
    assert models["mdx"]["estimatedBytes"] == 700_000_000
    assert models["mdx"]["downloaded"] is True
    assert models["htdemucs"]["downloaded"] is False
    assert engines["mdx_fast"]["downloaded"] is True
    assert engines["mdx_extra"]["downloaded"] is False


def test_unknown_model_has_no_checkpoint_paths():
    with pytest.raises(ValueError, match="Unknown separation model"):
        model_library._checkpoint_paths("unknown")
