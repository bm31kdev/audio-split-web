import subprocess
from pathlib import Path

import pytest
from fastapi import HTTPException

from app.services.project_store import validate_project_state


ROOT = Path(__file__).resolve().parents[1]


def run_module_assertion(module_path: str, javascript: str) -> None:
    source_path = ROOT / module_path
    code = (
        "import fs from 'node:fs/promises'; "
        f"const source = await fs.readFile({str(source_path)!r}, 'utf8'); "
        "const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64')); "
        + javascript
    )
    subprocess.run(["node", "--input-type=module", "-e", code], check=True, capture_output=True, text=True)


def test_smoothing_audio_processor_uses_gentle_parameters_and_clarity():
    run_module_assertion(
        "app/static/js/effects/smoothing.js",
        """
        const param = () => ({ value: 0, setValueAtTime(value) { this.value = value; }, setTargetAtTime(value) { this.value = value; } });
        const context = {
          currentTime: 0,
          createDynamicsCompressor: () => ({ threshold: param(), ratio: param(), knee: param(), attack: param(), release: param(), connect() {} }),
          createGain: () => ({ gain: param(), connect() {} }),
          createBiquadFilter: () => ({ type: '', frequency: param(), gain: param(), connect() {} }),
        };
        const effect = module.createSmoothing(context, { connect() {} }, { enabled: true, intensity: 45, preserveClarity: true, preserveTransients: true });
        if (effect.node.ratio.value <= 1 || effect.node.attack.value < 0.02 || effect.makeup.gain.value <= 0 || effect.clarity.gain.value !== 0.8) process.exit(1);
        module.updateSmoothing(effect, { enabled: true, intensity: 0, preserveClarity: false, preserveTransients: false }, context, true);
        if (effect.node.ratio.value !== 1 || effect.makeup.gain.value !== 0 || effect.clarity.gain.value !== 0) process.exit(1);
        module.updateSmoothing(effect, { enabled: false, intensity: 45, preserveClarity: true, preserveTransients: true }, context, true);
        if (effect.node.ratio.value !== 1 || effect.makeup.gain.value !== 0) process.exit(1);
        """,
    )


def test_smoothing_project_options_accept_valid_values_and_reject_invalid_intensity():
    validate_project_state({"smoothing": {"enabled": True, "intensity": 45, "preserveClarity": True, "preserveTransients": True}})
    with pytest.raises(HTTPException):
        validate_project_state({"smoothing": {"enabled": True, "intensity": 101}})


def test_smoothing_state_preserves_zero_intensity_and_clamps_invalid_ranges():
    run_module_assertion(
        "app/static/js/features/smoothing-state.js",
        """
        const zero = module.setSmoothingOptions({ enabled: true, intensity: 0 });
        const high = module.setSmoothingOptions({ enabled: true, intensity: 500 });
        if (zero.intensity !== 0 || !zero.enabled || high.intensity !== 100) process.exit(1);
        """,
    )


def test_smoothing_options_round_trip_with_project_state(client, saved_project):
    project_id = saved_project["id"]
    value = {"enabled": True, "intensity": 37, "preserveClarity": True, "preserveTransients": False}
    response = client.put(f"/api/library/projects/{project_id}", json={"smoothing": value})
    assert response.status_code == 200
    opened = client.get(f"/api/library/projects/{project_id}")
    assert opened.status_code == 200
    assert opened.json()["smoothing"] == value

