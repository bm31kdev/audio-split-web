const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');

const unitsUrl = pathToFileURL(path.join(
  __dirname, '..', 'app', 'static', 'js', 'timeline-units.mjs',
));

test('creates an immutable half-open selection using timeline seconds only', async () => {
  const { createTimelineSelection } = await import(unitsUrl.href);
  const selection = createTimelineSelection(0.125, 123.75);

  assert.deepEqual(selection, { startSeconds: 0.125, endSeconds: 123.75 });
  assert.equal(Object.isFrozen(selection), true);
  assert.deepEqual(Object.keys(selection), ['startSeconds', 'endSeconds']);
  assert.deepEqual(JSON.parse(JSON.stringify(selection)), selection);
});

test('rejects empty, reversed, negative, or non-finite selections', async () => {
  const { createTimelineSelection } = await import(unitsUrl.href);

  for (const [start, end] of [[0, 0], [2, 1], [-1, 1], [0, Number.POSITIVE_INFINITY], [Number.NaN, 1]]) {
    assert.throws(() => createTimelineSelection(start, end), { name: /TypeError|RangeError/ });
  }
});

test('chooses finer timeline tick intervals as the waveform gains pixel width', async () => {
  const { timelineTickStep } = await import(unitsUrl.href);
  const duration = 180, minimumSpacing = 64;

  for (const pixelWidth of [240, 480, 960, 1920, 3840]) {
    const step = timelineTickStep(duration, pixelWidth, minimumSpacing);
    assert.ok(step * pixelWidth / duration >= minimumSpacing);
    assert.ok(step * pixelWidth / duration < minimumSpacing * 2.5);
  }
  assert.ok(timelineTickStep(duration, 3840) < timelineTickStep(duration, 480));
  assert.throws(() => timelineTickStep(10, 0), RangeError);
});

test('formats sub-second ticks with enough precision and carries rounded minute boundaries', async () => {
  const { formatTimelineTick } = await import(unitsUrl.href);

  assert.equal(formatTimelineTick(0.5, 0.5), '0:00.5');
  assert.equal(formatTimelineTick(1.25, 0.05), '0:01.25');
  assert.equal(formatTimelineTick(59.9999, 0.001), '1:00.000');
  assert.equal(formatTimelineTick(61, 1), '1:01');
});

test('converts frame boundaries to timeline seconds and back at common sample rates', async () => {
  const {
    frameBoundaryToTimelineSeconds,
    timelineSecondsToFrameBoundary,
  } = await import(unitsUrl.href);

  for (const sampleRate of [8000, 11025, 22050, 44100, 48000, 96000]) {
    const frameCount = sampleRate * 3;
    for (const frameBoundary of [0, 1, sampleRate - 1, sampleRate, frameCount - 1, frameCount]) {
      const seconds = frameBoundaryToTimelineSeconds(frameBoundary, sampleRate);
      assert.equal(
        timelineSecondsToFrameBoundary(seconds, sampleRate, frameCount),
        frameBoundary,
        `${sampleRate} Hz frame boundary ${frameBoundary}`,
      );
    }
  }
});

test('maps timeline seconds relative to track offset and rounds to the nearest frame', async () => {
  const { timelineSecondsToFrameBoundary } = await import(unitsUrl.href);
  const sampleRate = 48000, frameCount = sampleRate * 2, trackOffset = 1.25;

  assert.equal(timelineSecondsToFrameBoundary(trackOffset, sampleRate, frameCount, trackOffset), 0);
  assert.equal(timelineSecondsToFrameBoundary(trackOffset + 0.6 / sampleRate, sampleRate, frameCount, trackOffset), 1);
  assert.equal(timelineSecondsToFrameBoundary(trackOffset + 1 / sampleRate, sampleRate, frameCount, trackOffset), 1);
  assert.equal(timelineSecondsToFrameBoundary(trackOffset + 1.6 / sampleRate, sampleRate, frameCount, trackOffset), 2);
});

test('clamps positions outside the buffer to its start and exclusive end boundary', async () => {
  const {
    frameBoundaryToTimelineSeconds,
    timelineSecondsToFrameBoundary,
  } = await import(unitsUrl.href);
  const sampleRate = 44100, frameCount = 1000, offset = 0.75;

  assert.equal(timelineSecondsToFrameBoundary(offset - 1, sampleRate, frameCount, offset), 0);
  assert.equal(timelineSecondsToFrameBoundary(offset + frameCount / sampleRate + 1, sampleRate, frameCount, offset), frameCount);
  assert.equal(frameBoundaryToTimelineSeconds(frameCount, sampleRate, offset), offset + frameCount / sampleRate);
  assert.equal(timelineSecondsToFrameBoundary(20, sampleRate, 0), 0);
});

test('rejects invalid sample rates and frame boundaries', async () => {
  const {
    frameBoundaryToTimelineSeconds,
    timelineSecondsToFrameBoundary,
  } = await import(unitsUrl.href);

  assert.throws(() => frameBoundaryToTimelineSeconds(-1, 44100), RangeError);
  assert.throws(() => frameBoundaryToTimelineSeconds(1.5, 44100), RangeError);
  assert.throws(() => frameBoundaryToTimelineSeconds(1, 0), RangeError);
  assert.throws(() => timelineSecondsToFrameBoundary(Number.NaN, 44100, 10), TypeError);
  assert.throws(() => timelineSecondsToFrameBoundary(0, 44100, -1), RangeError);
});

test('keeps the cursor or selection anchored while changing timeline zoom', async () => {
  const { calculateZoomScrollLeft } = await import(unitsUrl.href);

  const cursorScroll = calculateZoomScrollLeft({
    scrollLeft: 200,
    viewportWidth: 500,
    pointerOffset: 125,
    previousContentWidth: 1000,
    nextContentWidth: 1250,
  });
  assert.equal(cursorScroll, 281.25);
  assert.equal(calculateZoomScrollLeft({
    scrollLeft: 200,
    viewportWidth: 500,
    pointerOffset: 125,
    previousContentWidth: 1000,
    nextContentWidth: 1250,
  }), cursorScroll);

  const selectionScroll = calculateZoomScrollLeft({
    scrollLeft: 20,
    viewportWidth: 500,
    pointerOffset: 250,
    previousContentWidth: 1000,
    nextContentWidth: 2000,
    anchorRatio: 0.75,
  });
  assert.equal(selectionScroll, 1250);
  assert.throws(() => calculateZoomScrollLeft({
    scrollLeft: 0,
    viewportWidth: 500,
    pointerOffset: 0,
    previousContentWidth: 0,
    nextContentWidth: 1000,
  }), RangeError);
});

test('moves through visible timeline zoom steps in either direction', async () => {
  const { getNextTimelineZoom, TIMELINE_ZOOM_STEPS } = await import(unitsUrl.href);

  assert.equal(TIMELINE_ZOOM_STEPS[0], 1);
  assert.equal(TIMELINE_ZOOM_STEPS.at(-1), 4);
  assert.equal(getNextTimelineZoom(1, 1), 1.25);
  assert.equal(getNextTimelineZoom(1.25, -1), 1);
  assert.equal(getNextTimelineZoom(4, 1), 4);
  assert.equal(getNextTimelineZoom(1, -1), 1);
  assert.throws(() => getNextTimelineZoom(1, 0), RangeError);
});
