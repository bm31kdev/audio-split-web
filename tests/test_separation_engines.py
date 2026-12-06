import pytest

from app.services.separation_engines import DEMUCS_ENGINE, ENGINE_CONFIGS, EngineRegistry, SeparationEngine


def test_engine_registry_accepts_new_models_and_aliases():
    registry = EngineRegistry()
    registry.register("test_model", _config(model="custom"))
    registry.register_alias("old_test_model", "test_model")

    assert registry.get("test_model")["model"] == "custom"
    assert registry.get("old_test_model")["model"] == "custom"
    assert registry.normalize("old_test_model") == "test_model"
    assert registry.supported_ids == frozenset({"test_model", "old_test_model"})


def test_engine_registry_rejects_duplicate_and_unknown_alias_targets():
    registry = EngineRegistry()
    registry.register("model", _config(model="model"))
    with pytest.raises(ValueError):
        registry.register("model", _config(model="other"))
    with pytest.raises(ValueError):
        registry.register_alias("old", "missing")


def test_demucs_implements_the_common_engine_contract(tmp_path):
    assert isinstance(DEMUCS_ENGINE, SeparationEngine)
    source = tmp_path / "input.wav"
    command = DEMUCS_ENGINE.build_command(
        python="python-test", model="htdemucs", segment="6", overlap="0.15",
        device="cuda", jobs=2, output=tmp_path / "out", source=source, mode="simple",
    )

    assert command[:5] == ["python-test", "-m", "demucs", "--name", "htdemucs"]
    assert command[command.index("--segment") + 1] == "6"
    assert command[command.index("--device") + 1] == "cuda"
    assert command[command.index("--jobs") + 1] == "2"
    assert "--two-stems" in command and command[-1] == str(source)


def _config(*, model="model"):
    return {
        "model": model, "segment": "4", "overlap": "0.1",
        "label": {"fr": model, "en": model}, "devices": ("cpu", "cuda"),
        "tracksByMode": {"simple": ("vocals", "accompaniment"), "detailed": ("vocals", "drums", "bass", "other")},
        "parameters": {"segment": "4", "overlap": "0.1", "shifts": "0", "jobs": "1"},
    }


def test_every_demucs_model_declares_localization_tracks_devices_and_parameters():
    assert len(ENGINE_CONFIGS) == 9
    for config in ENGINE_CONFIGS.values():
        assert config["model"]
        assert config["label"]["fr"] and config["label"]["en"]
        assert config["devices"] == ("cpu", "cuda")
        if config["model"] == "htdemucs_6s":
            assert set(config["tracksByMode"]) == {"six_stems"}
            assert set(config["tracksByMode"]["six_stems"]) == {"vocals", "drums", "bass", "guitar", "piano", "other"}
            assert config.get("selectable", True) is True
        else:
            assert set(config["tracksByMode"]) == {"simple", "detailed"}
            assert set(config["tracksByMode"]["simple"]) == {"vocals", "accompaniment"}
            assert set(config["tracksByMode"]["detailed"]) == {"vocals", "drums", "bass", "other"}
        assert {"segment", "overlap", "shifts", "jobs"}.issubset(config["parameters"])


def test_engine_registry_requires_a_complete_capability_descriptor():
    registry = EngineRegistry()
    invalid = _config()
    invalid.pop("devices")
    with pytest.raises(ValueError, match="missing metadata"):
        registry.register("incomplete", invalid)
