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
