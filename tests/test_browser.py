import io
import math
import re
import socket
import struct
import threading
import time
import wave

import pytest
import uvicorn
from playwright.sync_api import expect

from app import main
from app.api.routes import separation as separation_routes

pytestmark = pytest.mark.browser


@pytest.fixture
def wav_bytes():
    # Give the browser a short audible signal and enough time to observe playback.
    rate = 8000
    samples = [round(1000 * math.sin(2 * math.pi * 440 * frame / rate)) for frame in range(3 * rate)]
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        audio.writeframes(struct.pack(f"<{len(samples)}h", *samples))
    return output.getvalue()


@pytest.fixture
def studio_url(storage, fake_audio_tools):
    # An ephemeral port keeps the test away from any running AudioSplit instance.
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        config = uvicorn.Config(main.app, log_level="warning", timeout_graceful_shutdown=2)
        server = uvicorn.Server(config)
        thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 10
            while thread.is_alive() and not server.started and time.monotonic() < deadline:
                time.sleep(0.01)
            assert server.started, "The test FastAPI server failed to start"
            yield f"http://127.0.0.1:{port}"
        finally:
            server.should_exit = True
            thread.join(timeout=5)
            assert not thread.is_alive(), "The test FastAPI server failed to stop"


@pytest.fixture
def checked_page(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def collect_console_error(message):
        if message.type == "error":
            errors.append(message.text)

    page.on("console", collect_console_error)
    yield page
    assert not errors, "Browser errors:\n" + "\n".join(errors)


def test_navigation_language_and_cache_confirmation(checked_page, studio_url, storage):
    cached_file = storage.jobs / "cached.wav"
    cached_file.write_bytes(b"cache fixture")
    page = checked_page
    page.goto(f"{studio_url}/#studio")
    expect(page.locator("#libraryModal")).to_be_visible()
    expect(page).to_have_url(re.compile(r"/projects$"))

    page.locator("#languageButton").click()
    page.locator('[data-language-choice="en"]').click()
    expect(page.locator("#libraryButton")).to_have_text("Projects")
    page.reload()
    expect(page.locator("#libraryButton")).to_have_text("Projects")

    page.locator("#settingsButton").click()
    expect(page.locator("#settingsPage")).to_be_visible()
    expect(page).to_have_url(re.compile(r"/settings$"))
    expect(page.locator("#releaseDetailsButton")).to_contain_text(f"v{main.APP_VERSION}")
    page.locator("#releaseDetailsButton").click()
    expect(page.locator("#releaseDetailsModal").get_by_text(f"V{main.APP_VERSION}")).to_be_visible()
    page.locator("#releaseDetailsModal [data-modal-close]").last.click()
    page.locator("#clearCacheButton").click()
    expect(page.locator("#interactionModal").get_by_role("dialog")).to_be_visible()
    page.locator("#interactionCancel").click()
    expect(page.locator("#interactionModal").get_by_role("dialog")).to_be_hidden()
    assert cached_file.read_bytes() == b"cache fixture"


def test_telegram_footer_link_is_available_in_both_languages(checked_page, studio_url):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    link = page.locator('.site-footer a[href="https://t.me/audisplit"]')
    expect(link).to_have_attribute("href", "https://t.me/audisplit")
    expect(link).to_have_attribute("target", "_blank")
    expect(link).to_contain_text("Rejoindre sur Telegram")
    page.locator("#languageButton").click()
    page.locator('[data-language-choice="en"]').click()
    expect(link).to_contain_text("Join us on Telegram")


@pytest.mark.parametrize(("language", "title", "detail"), [
    (
        "fr",
        f"Version finalisée {main.APP_VERSION}",
        f"Toutes les nouveautés, améliorations et corrections de la version {main.APP_VERSION}",
    ),
    (
        "en",
        f"Finalized version {main.APP_VERSION}",
        f"All version {main.APP_VERSION} features, improvements, and fixes",
    ),
])
def test_release_details_modal_describes_the_final_release(language, title, detail, checked_page, studio_url):
    page = checked_page
    page.add_init_script(f"localStorage.setItem('audiosplit-language', '{language}')")
    page.goto(f"{studio_url}/#home")
    page.locator("#settingsButton").click()
    page.locator("#releaseDetailsButton").click()
    modal = page.locator("#releaseDetailsModal")
    expect(modal).to_be_visible()
    expect(modal).to_contain_text(title)
    expect(modal).to_contain_text(detail)
    expect(modal.locator(".release-feature-card")).to_have_count(8)
    expect(modal.locator(".release-patch-grid:not(.release-fix-grid) .release-details-patch")).to_have_count(17)
    expect(modal.locator(".release-fix-grid .release-details-patch")).to_have_count(7)
    expect(modal).to_contain_text("Raccourcis clavier" if language == "fr" else "Keyboard shortcuts")
    expect(modal).to_contain_text("Lissage audio réversible" if language == "fr" else "Reversible audio smoothing")


def test_network_save_errors_skip_the_secondary_openapi_probe(checked_page, studio_url):
    page = checked_page
    openapi_requests = []
    page.route("**/openapi.json", lambda route: openapi_requests.append(route.request.url) or route.continue_())
    page.goto(f"{studio_url}/#home")
    message = page.evaluate("""async () => {
      const { StudioUiError, userFacingError, reportBrowserError } = await import('/static/js/ui-errors.js');
      const error = new StudioUiError('network');
      reportBrowserError(error, 'project');
      return userFacingError(error, 'status.actionError');
    }""")
    assert "AudioSplit Studio" in message or "AudioSplit" in message
    page.wait_for_timeout(100)
    assert openapi_requests == []


@pytest.mark.parametrize(("language", "scope", "active_note", "apply_label", "remove_label"), [
    ("fr", "Toutes les pistes", "Lissage actif sur toutes les pistes", "Lisser toutes les pistes", "Retirer le lissage"),
    ("en", "All tracks", "Smoothing is active on every track", "Smooth all tracks", "Remove smoothing"),
])
def test_smooth_tracks_applies_to_every_track_and_can_be_removed(language, scope, active_note, apply_label, remove_label, checked_page, studio_url, wav_bytes):
    page = checked_page
    page.add_init_script(f"localStorage.setItem('audiosplit-language', '{language}')")
    page.goto(f"{studio_url}/#home")
    page.locator("#fileInput").set_input_files({"name": "Smooth.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()
    page.locator("#smoothTracksButton").click()
    modal = page.locator("#smoothTracksModal")
    expect(modal).to_be_visible()
    expect(modal).to_contain_text(scope)
    page.locator("#smoothIntensity").fill("60")
    modal.get_by_role("button", name=apply_label).click()
    expect(modal).to_contain_text(active_note)
    expect(modal.get_by_role("button", name=remove_label)).to_be_visible()
    modal.locator(".smooth-tracks-close").click()
    expect(modal).to_be_hidden()
    page.locator("#playButton").click()
    expect(page.locator("#stopButton")).to_be_visible()
    page.locator("#smoothTracksButton").click()
    modal = page.locator("#smoothTracksModal")
    page.locator("#smoothIntensity").fill("30")
    modal.get_by_role("button", name=remove_label).click()
    expect(modal.get_by_role("button", name=apply_label)).to_be_visible()
    expect(modal).not_to_contain_text(active_note)
    modal.locator(".smooth-tracks-close").click()
    expect(modal).to_be_hidden()
    page.locator("#stopButton").click()


def test_older_settings_markup_does_not_block_the_library_or_other_modals(checked_page, studio_url):
    page = checked_page

    def serve_cached_settings(route):
        response = route.fetch()
        html = "\n".join(line for line in response.text().splitlines() if 'id="diagnosticsButton"' not in line)
        route.fulfill(response=response, body=html)

    page.route("**/components/settings-page.html*", serve_cached_settings)
    page.goto(f"{studio_url}/#projects")
    expect(page.locator("#libraryModal")).to_be_visible()
    page.locator("#newFolderName").fill("Compatible studio")
    page.locator("#createFolderButton").click()
    expect(page.locator("#libraryWorkspace")).to_contain_text("Compatible studio")
    page.locator("#settingsButton").click()
    expect(page.locator("#diagnosticsButton")).to_have_count(0)
    page.locator("#clearCacheButton").click()
    expect(page.locator("#interactionModal").get_by_role("dialog")).to_be_visible()


def test_older_server_keeps_settings_open_and_skips_diagnostics_routes(checked_page, studio_url):
    page = checked_page
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    page.route("**/openapi.json", lambda route: route.fulfill(json={
        "info": {"title": "AudioSplit Studio", "version": "1.7.14"}, "paths": {},
    }))
    page.goto(f"{studio_url}/#projects")
    expect(page.locator("#libraryModal")).to_be_visible()
    with page.expect_response("**/openapi.json"):
        page.evaluate("window.dispatchEvent(new ErrorEvent('error', { error: new Error('test') }))")
    page.locator("#settingsButton").click()
    page.locator("#diagnosticsButton").click()
    expect(page.locator("#diagnosticsAvailability")).to_contain_text("Redémarrez AudioSplit Studio")
    expect(page.locator("#settingsPage")).to_be_visible()
    expect(page.locator("#diagnosticsModal")).to_have_count(0)
    assert not any("/api/diagnostics" in url or "diagnostics-modal.html" in url for url in requests)


def test_diagnostics_preview_and_download_hide_paths_by_default(checked_page, studio_url, tmp_path):
    page = checked_page
    page.goto(f"{studio_url}/#projects")
    expect(page.locator("#libraryModal")).to_be_visible()
    private_path = r"C:\Users\studio-test\Desktop\private mix\track.wav"
    with page.expect_response(re.compile(r"/api/diagnostics/browser$")) as recorded:
        page.evaluate("path => window.dispatchEvent(new ErrorEvent('error', { error: new Error(`Cannot open \"${path}\"`) }))", private_path)
    assert recorded.value.status == 204

    page.locator("#settingsButton").click()
    page.locator("#diagnosticsButton").click()
    dialog = page.get_by_role("dialog", name="Journaux techniques")
    expect(dialog).to_be_visible()
    redact = dialog.locator("#diagnosticsRedact")
    preview = dialog.locator("#diagnosticsPreview")
    expect(redact).to_be_checked()
    expect(preview).to_contain_text('Cannot open "[path]"')
    expect(preview).not_to_contain_text("studio-test")
    redact.uncheck()
    expect(preview).to_contain_text(private_path)
    redact.check()
    expect(preview).to_contain_text('Cannot open "[path]"')

    with page.expect_download() as download:
        dialog.locator("#diagnosticsDownload").click()
    assert download.value.suggested_filename == "audiosplit-diagnostics-redacted.txt"
    target = tmp_path / "shared-log.txt"
    download.value.save_as(target)
    shared = target.read_text(encoding="utf-8")
    assert "[path]" in shared and "studio-test" not in shared
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()


def test_separation_failure_shows_a_localized_message_with_reference(page, studio_url, monkeypatch, wav_bytes):
    async def unavailable_model(*args, generation=None):
        return 1, "urllib.error.URLError: connection refused", False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", unavailable_model)
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#languageButton").click()
    page.locator('[data-language-choice="en"]').click()
    page.locator("#fileInput").set_input_files({"name": "Test.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    with page.expect_response(re.compile(r"/api/separate$")) as failed:
        page.locator("#separateButton").click()
    assert failed.value.status == 502
    result = failed.value.json()
    status = page.locator("#statusText")
    expect(status).to_contain_text("The model download failed.")
    expect(status).to_contain_text(result["error"]["reference"])
    expect(status).not_to_contain_text("urllib.error")
    expect(page.locator("#separateButton")).to_be_enabled()


def test_curve_endpoints_can_be_dragged_and_deleted_without_moving_playhead(checked_page, studio_url, wav_bytes):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Curves.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#musicAnalysisModal")).to_be_hidden()
    canvas = page.locator('[data-waveform="vocals"]')
    expect(canvas).to_be_visible()
    rect = canvas.bounding_box()
    assert rect
    left, top, width, graph_height = rect["x"], rect["y"], rect["width"], rect["height"] - 20

    def drag(x1, y1, x2, y2):
        page.mouse.move(x1, y1)
        page.mouse.down()
        page.mouse.move(x2, y2, steps=6)
        page.mouse.up()

    # Both starting points are initially under the yellow playhead.
    drag(left + 2, top + graph_height / 2, left + 2 + width / 4, top + graph_height / 2)
    # The first drag seeks the playhead. Move the pan endpoint separately now
    # that the playhead is away from it, matching the UI's intentional hit priority.
    drag(left + 2, top + graph_height / 2, left + 2 + width / 4, top + graph_height / 2)
    page.locator('[data-select-automation-lane="vocals"][data-lane="volume"]').click()
    volume_y = top + graph_height / 3
    drag(left + 2, volume_y, left + 2 + width / 2, volume_y)
    drag(left + width / 2, volume_y, left + width / 2, volume_y + 20)

    playhead_box = page.locator('[data-playhead="vocals"]').bounding_box()
    assert playhead_box
    playhead_x = playhead_box["x"] + playhead_box["width"] / 2
    playhead_y = playhead_box["y"] + playhead_box["height"] / 2
    drag(playhead_x, playhead_y, left + width * 0.7, playhead_y)
    expect(page.locator('[data-playhead="vocals"]')).to_have_attribute("aria-valuenow", "70")
    page.locator("#saveMixAsProjectButton").click()
    with page.expect_response(re.compile(r"/api/library/folders/[0-9a-f]+/projects$")) as response:
        page.locator("#saveProjectButton").click()
    assert response.value.ok
    saved_curve = response.value.json()["automation"]["vocals"]
    assert len(saved_curve["points"]) == len(saved_curve["lanes"]["volume"]) == 2
    assert saved_curve["points"][0] == {"time": pytest.approx(0.75, abs=0.02), "pan": 0}
    assert saved_curve["lanes"]["volume"][0]["time"] == pytest.approx(1.5, abs=0.02)
    expected_volume = round(100 - 20 / graph_height * 200)
    assert saved_curve["lanes"]["volume"][0]["value"] == pytest.approx(expected_volume, abs=2)

    page.locator('.app-nav [data-page="studio"]').click()
    remove = page.locator('[data-automation-remove="vocals"]')
    remove.click()
    remove.click()
    expect(remove).to_be_disabled()
    page.locator('[data-select-automation-lane="vocals"][data-lane="pan"]').click()
    remove.click()
    remove.click()
    expect(remove).to_be_disabled()
    expect(page.locator('[data-playhead="vocals"]')).to_have_attribute("aria-valuenow", "70")
    project_id = response.value.json()["id"]
    with page.expect_response(re.compile(rf"/api/library/projects/{project_id}$")) as updated:
        page.locator("#saveMixAsProjectButton").click()
    assert updated.value.ok
    saved_curve = updated.value.json()["automation"]["vocals"]
    assert saved_curve["points"] == [] and saved_curve["lanes"]["volume"] == []


def test_transform_modal_can_rerun_music_analysis(checked_page, studio_url, wav_bytes):
    page = checked_page
    page.add_init_script("""
        window.__musicAnalysisRuns = 0;
        window.Worker = class {
            constructor() { this.onmessage = null; }
            postMessage() {
                window.__musicAnalysisRuns += 1;
                const result = window.__musicAnalysisRuns === 1
                    ? { bpm: 120, confidence: 0.9, key: 'C major', keyConfidence: 0.9, meter: '4/4', meterConfidence: 0.8 }
                    : { bpm: 126, confidence: 0.9, key: 'G major', keyConfidence: 0.9, meter: '4/4', meterConfidence: 0.8 };
                queueMicrotask(() => this.onmessage?.({ data: result }));
            }
            terminate() {}
        };
    """)
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Reanalysis.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()
    page.locator("#transformOpenButton").click()
    expect(page.locator("#transformModal")).to_be_visible()
    reanalyze = page.locator("#reanalyzeMusicButton")
    expect(reanalyze).to_be_enabled()
    reanalyze.click()
    expect(page.locator("#transformStatus")).to_have_text("Analyse actualisée")
    expect(page.locator("#transformSourceBpm")).to_have_value("126")
    expect(page.locator("#transformTargetBpm")).to_have_value("126")
    expect(page.locator("#chooseKeyButton")).to_contain_text("G major")
    assert page.evaluate("window.__musicAnalysisRuns") == 2


@pytest.mark.parametrize("mode, track_names", [
    ("simple", ("vocals", "accompaniment")),
    ("detailed", ("vocals", "drums", "bass", "other")),
])
def test_separate_play_export_and_reopen_project(checked_page, studio_url, wav_bytes, tmp_path, mode, track_names):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    # Wait for component initialization before beginning the upload.
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator(f'input[name="splitMode"][value="{mode}"]').check()
    upload = {"name": "Studio test.wav", "mimeType": "audio/wav", "buffer": wav_bytes}
    page.locator("#fileInput").set_input_files(upload)
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()
    expect(page.locator("[data-track]")).to_have_count(len(track_names))
    for track in track_names:
        expect(page.locator(f'[data-waveform="{track}"]')).to_be_visible()

    playhead = page.locator('[data-playhead="vocals"]')
    page.locator("#playButton").click()
    expect(playhead).to_have_attribute("aria-valuenow", re.compile(r"^[1-9]\d*$"))
    page.locator("#stopButton").click()
    expect(playhead).to_have_attribute("aria-valuenow", "0")

    page.locator('[data-fx="vocals"]').click()
    expect(page.locator("#fxModal").get_by_role("dialog")).to_be_visible()
    page.locator("#fxModal .fx-close").click()
    page.locator('[data-mute="vocals"]').click()

    with page.expect_download(timeout=15_000) as download:
        page.locator("#exportButton").click()
    exported = tmp_path / "mix.wav"
    download.value.save_as(exported)
    with wave.open(str(exported), "rb") as audio:
        assert audio.getnchannels() == 2
        assert audio.getnframes() >= 3 * audio.getframerate()
        assert any(audio.readframes(4096))

    page.locator("#saveMixAsProjectButton").click()
    page.locator("#projectNameInput").fill("Studio test mix")
    page.locator("#saveProjectButton").click()
    open_project = page.locator("[data-open-project]")
    expect(open_project).to_be_visible()
    project_id = open_project.get_attribute("data-open-project")
    assert project_id

    page.goto(f"{studio_url}/studio/{project_id}")
    expect(page.locator("#mixer")).to_be_visible()
    expect(page.locator("[data-track]")).to_have_count(len(track_names))
    expect(page.locator('[data-mute="vocals"]')).to_have_attribute("aria-pressed", "true")
    page.reload()
    expect(page.locator("#mixer")).to_be_visible()
    expect(page.locator("[data-track]")).to_have_count(len(track_names))
    expect(page.locator('[data-mute="vocals"]')).to_have_attribute("aria-pressed", "true")


def test_refinement_quality_choice_is_sent_to_the_local_engine(
    checked_page, studio_url, wav_bytes, fake_audio_tools, monkeypatch,
):
    monkeypatch.setattr(separation_routes, "resolve_compute_device", lambda preference, language: ("cpu", "CPU"))
    page = checked_page
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Refinement.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()

    page.locator("#refineOpenButton").click()
    modal = page.locator("#refineModal")
    expect(modal).to_be_visible()
    quality = page.locator("#refineQuality")
    expect(quality).to_have_value("recommended")
    quality_trigger = modal.locator(".refine-quality .styled-dropdown-trigger")
    expect(quality_trigger).to_be_visible()
    expect(quality_trigger).to_have_attribute("aria-label", "Qualité de la retouche")
    quality_trigger.click()
    page.locator('.styled-dropdown-menu [data-value="maximum"]').click()
    with page.expect_response(re.compile(r"/api/separations/refine$")) as refinement_response:
        page.locator("#refineRun").click()

    assert refinement_response.value.ok
    assert refinement_response.value.request.post_data_json["quality"] == "maximum"
    assert fake_audio_tools[-1][fake_audio_tools[-1].index("--shifts") + 1] == "2"
    page.locator("#refineOpenButton").click()
    expect(modal).to_be_visible()
    expect(modal.locator("#refineStatus")).to_contain_text("prête")


def test_waveform_tick_labels_get_more_precise_when_zoomed(checked_page, studio_url, wav_bytes):
    page = checked_page
    page.add_init_script("""window.__waveformTickLabels = {};
      const clearRect = CanvasRenderingContext2D.prototype.clearRect;
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.clearRect = function(...args) {
        if (this.canvas.matches('[data-waveform="vocals"]')) window.__waveformTickLabels[this.canvas.width] = [];
        return clearRect.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
        if (this.canvas.matches('[data-waveform="vocals"]')) {
          (window.__waveformTickLabels[this.canvas.width] ||= []).push(String(text));
        }
        return fillText.call(this, text, ...args);
      };""")
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Timeline zoom.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()

    canvas = page.locator('[data-waveform="vocals"]')
    initial_width = canvas.evaluate("(element) => element.width")
    page.wait_for_function("(width) => (window.__waveformTickLabels[width] || []).length > 0", arg=initial_width)
    initial_count = page.evaluate("(width) => window.__waveformTickLabels[width].length", initial_width)

    pointer_anchor = page.evaluate("""() => {
      const track = document.querySelector('[data-track="vocals"]');
      const area = track.querySelector('.wave-area');
      area.scrollLeft = 0;
      const pointerX = area.clientWidth * 0.25;
      const bounds = area.getBoundingClientRect();
      area.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true,
        ctrlKey: true,
        deltaY: -1,
        clientX: bounds.left + pointerX,
      }));
      return pointerX / area.scrollWidth;
    }""")
    page.wait_for_function("""() => document.querySelector('[data-track="vocals"]').dataset.timelineZoom === '1.25'""")
    anchored_ratio = page.evaluate("""() => {
      const track = document.querySelector('[data-track="vocals"]');
      const area = track.querySelector('.wave-area');
      const pointerX = area.clientWidth * 0.25;
      return (area.scrollLeft + pointerX) / area.scrollWidth;
    }""")
    assert abs(anchored_ratio - pointer_anchor) < 0.02

    zoom_out = page.locator('[data-timeline-zoom-out="vocals"]')
    zoom_in = page.locator('[data-timeline-zoom-in="vocals"]')
    expect(zoom_out).to_be_visible()
    expect(zoom_in).to_be_visible()
    zoom_out.click()
    page.wait_for_function("""() => document.querySelector('[data-track="vocals"]').dataset.timelineZoom === '1'""")
    expect(zoom_out).to_be_disabled()
    zoom_in.click()
    page.wait_for_function("""() => document.querySelector('[data-track="vocals"]').dataset.timelineZoom === '1.25'""")

    page.evaluate("""() => {
      const canvas = document.querySelector('[data-waveform="vocals"]');
      for (let index = 0; index < 8; index += 1) {
        canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, ctrlKey: true, deltaY: -1 }));
      }
    }""")
    page.wait_for_function("(width) => document.querySelector('[data-waveform=\"vocals\"]').width >= width * 3.9", arg=initial_width)
    zoomed_width = canvas.evaluate("(element) => element.width")
    page.wait_for_function("(width) => (window.__waveformTickLabels[width] || []).length > 0", arg=zoomed_width)
    zoomed_count = page.evaluate("(width) => window.__waveformTickLabels[width].length", zoomed_width)

    assert zoomed_count > initial_count
    assert any("." in label for label in page.evaluate("(width) => window.__waveformTickLabels[width]", zoomed_width))


def test_studio_keyboard_shortcuts_seek_the_playhead(checked_page, studio_url, wav_bytes):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Shortcut test.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()
    expect(page.locator("#musicAnalysisModal")).to_have_attribute("aria-hidden", "true")

    playhead = page.locator('[data-playhead="vocals"]')
    page.evaluate("document.activeElement.blur()")
    page.keyboard.press("ArrowRight")
    expect(playhead).to_have_attribute("aria-valuenow", "99")
    page.keyboard.press("Home")
    expect(playhead).to_have_attribute("aria-valuenow", "0")


def test_v_shortcut_uses_configurable_volume_target_and_preserves_cut_behavior(checked_page, studio_url, wav_bytes):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Volume restore.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()

    page.locator("#shortcutsButton").click()
    shortcuts = page.locator("#shortcutsModal")
    restore_binding = shortcuts.locator('[data-shortcut-bind="vocalRestore"]')
    expect(restore_binding.locator("[data-shortcut-value]")).to_have_text("V")
    expect(shortcuts).to_contain_text("Régler le volume à un niveau choisi entre 100 et 200 %")
    cut_target = shortcuts.locator("#shortcutCutVolumeTarget")
    restore_target = shortcuts.locator("#shortcutRestoreVolumeTarget")
    expect(cut_target).to_have_attribute("min", "0")
    expect(cut_target).to_have_attribute("max", "100")
    expect(cut_target).to_have_value("0")
    expect(restore_target).to_have_attribute("min", "100")
    expect(restore_target).to_have_attribute("max", "200")
    expect(restore_target).to_have_value("200")
    cut_target.evaluate("""input => {
      input.value = '35';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    restore_target.evaluate("""input => {
      input.value = '180';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    expect(shortcuts.locator('[data-shortcut-volume-output="vocalCut"]')).to_have_text("35%")
    expect(shortcuts.locator('[data-shortcut-volume-output="vocalRestore"]')).to_have_text("180%")
    shortcuts.locator(".shortcuts-close").click()

    volume = page.locator('[data-control="vocals"][data-param="volume"]')
    volume.evaluate("""input => {
      input.value = '40';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }""")
    page.locator('[data-track="vocals"]').hover()
    page.locator("#playButton").click()
    expect(page.locator("#stopButton")).to_be_visible()
    page.keyboard.press("r")
    page.wait_for_timeout(200)
    page.keyboard.press("r")
    cut_points = page.evaluate("""async () => {
      const { automationByTrack } = await import('/static/js/audio-engine.js');
      return automationByTrack.vocals.lanes.volume.map(point => point.value);
    }""")
    assert cut_points == [40, 35, 35, 40]

    page.keyboard.press("v")
    page.wait_for_timeout(200)
    page.keyboard.press("v")

    points = page.evaluate("""async () => {
      const { automationByTrack } = await import('/static/js/audio-engine.js');
      return automationByTrack.vocals.lanes.volume.map(point => point.value);
    }""")
    assert points[-4:] == [40, 180, 180, 40]


def test_shortcut_volume_targets_persist_in_the_browser(checked_page, studio_url):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    page.locator("#shortcutsButton").click()
    shortcuts = page.locator("#shortcutsModal")
    shortcuts.locator("#shortcutCutVolumeTarget").evaluate("""input => {
      input.value = '42';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    shortcuts.locator("#shortcutRestoreVolumeTarget").evaluate("""input => {
      input.value = '142';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    page.reload()
    page.locator("#shortcutsButton").click()
    shortcuts = page.locator("#shortcutsModal")
    expect(shortcuts.locator("#shortcutCutVolumeTarget")).to_have_value("42")
    expect(shortcuts.locator("#shortcutRestoreVolumeTarget")).to_have_value("142")


def test_v_shortcut_does_not_reset_existing_custom_bindings(checked_page, studio_url):
    page = checked_page
    page.add_init_script("""localStorage.setItem('audiosplit-keyboard-shortcuts', JSON.stringify({
      vocalCut: 'KeyV',
      seekBack10: 'KeyA'
    }));
    localStorage.setItem('audiosplit-language', 'en')""")
    page.goto(f"{studio_url}/#home")

    bindings = page.evaluate("""async () => {
      const { getShortcutBindings } = await import('/static/js/keyboard-shortcuts.js');
      return getShortcutBindings();
    }""")

    assert bindings["vocalCut"] == "KeyV"
    assert bindings["seekBack10"] == "KeyA"
    assert bindings["vocalRestore"] == "Shift+KeyV"
    page.locator("#shortcutsButton").click()
    expect(page.locator("#shortcutsModal")).to_contain_text("Set volume to a selected level between 100 and 200%")


def test_spatial_route_stays_visible_when_bending_a_segment(checked_page, studio_url, wav_bytes):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#fileInput").set_input_files({"name": "Spatial test.wav", "mimeType": "audio/wav", "buffer": wav_bytes})
    page.locator("#separateButton").click()
    page.locator("#acceptAnalysisButton").click(timeout=15_000)
    expect(page.locator("#mixer")).to_be_visible()
    page.locator("#spatialize8dButton").click()
    modal = page.locator("#spatialModal")
    expect(modal).to_have_attribute("aria-hidden", "false")
    page.locator("#spatialAddPoint").click()
    page.locator("#spatialAddPoint").click()

    route = page.locator("#spatialRouteHit")
    initial = route.get_attribute("d")
    assert initial and "NaN" not in initial
    start = route.evaluate("""element => {
      const point = element.getPointAtLength(element.getTotalLength() * 0.3);
      const screen = new DOMPoint(point.x, point.y).matrixTransform(element.getScreenCTM());
      return { x: screen.x, y: screen.y };
    }""")
    page.mouse.move(start["x"], start["y"])
    page.mouse.down()
    page.mouse.move(start["x"] + 32, start["y"] + 20, steps=5)
    page.mouse.up()

    updated = route.get_attribute("d")
    assert updated and "NaN" not in updated
    assert updated != initial
    expect(page.locator("#spatialWaypointList .spatial-waypoint-card")).to_have_count(2)


def test_gpu_preference_is_persisted_in_settings(checked_page, studio_url):
    page = checked_page
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#musicAnalysisModal")).to_be_attached()
    page.locator("#settingsButton").click()
    expect(page.locator("#separationDeviceSelect")).to_be_visible()
    page.locator('label[for="separationDeviceSelect"] .styled-dropdown-trigger').click()
    page.get_by_role("option", name="CPU", exact=True).click()
    assert page.evaluate("localStorage.getItem('audiosplit.computeDevice')") == "cpu"


def test_settings_models_come_from_backend_engine_catalog(checked_page, studio_url):
    page = checked_page
    page.route("**/api/separation/models", lambda route: route.fulfill(json={
        "models": [
            {"id": "mdx", "label": {"fr": "MDX · rapide sur CPU", "en": "MDX · fast on CPU"}, "estimatedBytes": 700_000_000, "downloaded": True},
            {"id": "htdemucs", "label": {"fr": "HTDemucs · polyvalent", "en": "HTDemucs · versatile"}, "estimatedBytes": 90_000_000, "downloaded": False},
        ],
        "engines": [
            {"id": "mdx", "label": {"fr": "MDX · rapide sur CPU", "en": "MDX · fast on CPU"}, "downloaded": True},
            {"id": "mdx_fast", "label": {"fr": "MDX rapide · fenêtres courtes", "en": "MDX Fast · short segments"}, "downloaded": True},
            {"id": "htdemucs", "label": {"fr": "HTDemucs · polyvalent", "en": "HTDemucs · versatile"}, "downloaded": False},
            {"id": "htdemucs_fast", "label": {"fr": "HTDemucs rapide · fenêtres courtes", "en": "HTDemucs Fast · short segments"}, "downloaded": False},
        ],
    }))
    page.goto(f"{studio_url}/#home")
    expect(page.locator("#settingsPage")).to_be_attached()
    page.locator("#settingsButton").click()
    select = page.locator("#separationEngineSelect")
    expect(select).to_be_enabled()
    expect(select.locator("option")).to_have_count(2)
    values = select.locator("option").evaluate_all("options => options.map(option => option.value)")
    assert values[0] == "mdx"
    assert values == ["mdx", "mdx_fast"]
    expect(page.locator("#installedModels .settings-model-card")).to_have_count(1)
    expect(page.locator("#installedModels .settings-model-badge")).to_have_text("Téléchargé")
    expect(page.locator('#availableModels [data-download-model="htdemucs"]')).to_have_text("Télécharger")
    expect(page.locator("#availableModels .settings-model-size")).to_have_text("Environ 0.1 Go")
    page.locator('label[for="separationEngineSelect"] .styled-dropdown-trigger').click()
    page.locator('.styled-dropdown-option[data-value="mdx_fast"]').click()
    assert page.evaluate("localStorage.getItem('audiosplit.separationEngine')") == "mdx_fast"


def test_settings_page_survives_direct_reload(checked_page, studio_url):
    page = checked_page
    page.set_viewport_size({"width": 1280, "height": 900})
    page.goto(f"{studio_url}/settings")
    expect(page.locator("#settingsPage")).to_be_visible()
    expect(page.get_by_role("heading", name="Modèles")).to_be_visible()
    settings_width = page.locator(".settings-page-content").evaluate("(element) => element.getBoundingClientRect().width")

    page.locator("#libraryButton").click()
    expect(page.locator("#libraryModal")).to_be_visible()
    projects_width = page.locator("#libraryModal").evaluate("(element) => element.getBoundingClientRect().width")
    assert settings_width == projects_width

    page.goto(f"{studio_url}/settings")
    page.reload()

    expect(page).to_have_url(re.compile(r"/settings$"))
    expect(page.locator("#settingsPage")).to_be_visible()
    expect(page.get_by_role("heading", name="Modèles")).to_be_visible()
    page.set_viewport_size({"width": 390, "height": 844})
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


def test_downloaded_model_can_be_deleted_from_settings(checked_page, studio_url):
    page = checked_page
    state = {"mdx_downloaded": True}
    labels = {
        "mdx": {"fr": "MDX · rapide sur CPU", "en": "MDX · fast on CPU"},
        "htdemucs": {"fr": "HTDemucs · polyvalent", "en": "HTDemucs · versatile"},
    }

    def inventory(route):
        route.fulfill(json={
            "models": [
                {"id": model_id, "label": labels[model_id], "estimatedBytes": 90_000_000, "downloaded": state["mdx_downloaded"] if model_id == "mdx" else True}
                for model_id in ("mdx", "htdemucs")
            ],
            "engines": [
                {"id": model_id, "model": model_id, "label": labels[model_id], "downloaded": state["mdx_downloaded"] if model_id == "mdx" else True}
                for model_id in ("mdx", "htdemucs")
            ],
        })

    def delete_model(route):
        state["mdx_downloaded"] = False
        route.fulfill(json={"deleted": True, "modelId": "mdx", "removedFiles": 1})

    page.route("**/api/separation/models", inventory)
    page.route("**/api/separation/models/mdx**", delete_model)
    page.goto(f"{studio_url}/settings")
    page.set_viewport_size({"width": 1280, "height": 900})

    delete_button = page.locator('#installedModels [data-delete-model="mdx"]')
    expect(delete_button).to_have_attribute("data-button-variant", "danger")
    assert page.locator("#clearCacheButton").evaluate("(button) => Math.round(button.getBoundingClientRect().height)") == 52
    delete_button.click()
    expect(page.locator("#interactionModal")).to_be_visible()
    page.locator("#interactionAccept").click()

    expect(page.locator('#installedModels [data-model-id="mdx"]')).to_have_count(0)
    expect(page.locator("#separationEngineSelect option")).to_have_count(1)
    expect(page.locator("#separationEngineSelect")).to_have_value("htdemucs")
    assert page.evaluate("localStorage.getItem('audiosplit.separationEngine')") == "htdemucs"
    expect(page.locator("#modelLibraryStatus")).to_have_text("Modèle supprimé : MDX · rapide sur CPU.")


def test_model_download_progress_appears_in_dynamic_island(checked_page, studio_url):
    page = checked_page
    state = {"complete": False, "status_calls": 0}
    model = {
        "id": "htdemucs",
        "label": {"fr": "HTDemucs · polyvalent", "en": "HTDemucs · versatile"},
        "estimatedBytes": 90_000_000,
        "downloaded": state["complete"],
    }

    def inventory(route):
        current_model = {**model, "downloaded": state["complete"]}
        route.fulfill(json={
            "models": [current_model],
            "engines": [{
                "id": "htdemucs",
                "label": model["label"],
                "downloaded": state["complete"],
            }],
        })

    def start_download(route):
        route.fulfill(status=202, json={
            "id": "download-test",
            "modelId": "htdemucs",
            "status": "downloading",
            "progress": 0,
            "completedFiles": 0,
            "totalFiles": 1,
        })

    def download_status(route):
        state["status_calls"] += 1
        if state["status_calls"] == 1:
            route.fulfill(json={
                "id": "download-test",
                "modelId": "htdemucs",
                "status": "downloading",
                "progress": 37,
                "completedFiles": 0,
                "totalFiles": 1,
            })
        else:
            state["complete"] = True
            route.fulfill(json={
                "id": "download-test",
                "modelId": "htdemucs",
                "status": "complete",
                "progress": 100,
                "completedFiles": 1,
                "totalFiles": 1,
            })

    page.route("**/api/separation/models", inventory)
    page.route("**/api/separation/models/htdemucs/download", start_download)
    page.route("**/api/separation/model-downloads/download-test", download_status)
    page.goto(f"{studio_url}/#home")
    page.locator("#settingsButton").click()
    page.locator('#availableModels [data-download-model="htdemucs"]').click()
    expect(page.locator("#statusText")).to_contain_text("Téléchargement de HTDemucs · polyvalent · 37 %")
    expect(page.locator("#status")).to_have_class(re.compile("is-progress"))
    expect(page.locator("#installedModels .settings-model-badge")).to_have_text("Téléchargé")
    expect(page.locator("#statusText")).to_contain_text("Téléchargement terminé : HTDemucs · polyvalent.")

