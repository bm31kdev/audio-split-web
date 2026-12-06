from pathlib import Path

from app.config import resolve_data_root


def test_development_data_stays_inside_repository(tmp_path):
    assert resolve_data_root(tmp_path, {}) == tmp_path / "data"


def test_installed_data_uses_per_user_appdata(tmp_path):
    environment = {"AUDIOSPLIT_INSTALLED": "1", "LOCALAPPDATA": str(tmp_path / "Local")}

    assert resolve_data_root(tmp_path / "Programs" / "AudioSplit Studio" / "app", environment) == (
        tmp_path / "Local" / "AudioSplit Studio" / "data"
    )


def test_missing_local_appdata_falls_back_to_repository(tmp_path):
    assert resolve_data_root(tmp_path, {"AUDIOSPLIT_INSTALLED": "1"}) == tmp_path / "data"
