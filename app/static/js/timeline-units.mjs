function assertFinite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be a finite number.`);
}

function assertSampleRate(sampleRate) {
  assertFinite(sampleRate, 'sampleRate');
  if (sampleRate <= 0) throw new RangeError('sampleRate must be greater than zero.');
}

export function createTimelineSelection(startSeconds, endSeconds) {
  assertFinite(startSeconds, 'startSeconds');
  assertFinite(endSeconds, 'endSeconds');
  if (startSeconds < 0 || endSeconds <= startSeconds) {
    throw new RangeError('A timeline selection must have a non-negative start and a later end.');
  }
  return Object.freeze({ startSeconds, endSeconds });
}

export function frameBoundaryToTimelineSeconds(frameBoundary, sampleRate, trackOffsetSeconds = 0) {
  if (!Number.isSafeInteger(frameBoundary) || frameBoundary < 0) {
    throw new RangeError('frameBoundary must be a non-negative safe integer.');
  }
  assertSampleRate(sampleRate);
  assertFinite(trackOffsetSeconds, 'trackOffsetSeconds');
  return trackOffsetSeconds + frameBoundary / sampleRate;
}

export function timelineSecondsToFrameBoundary(
  timelineSeconds, sampleRate, frameCount, trackOffsetSeconds = 0,
) {
  assertFinite(timelineSeconds, 'timelineSeconds');
  assertSampleRate(sampleRate);
  assertFinite(trackOffsetSeconds, 'trackOffsetSeconds');
  if (!Number.isSafeInteger(frameCount) || frameCount < 0) {
    throw new RangeError('frameCount must be a non-negative safe integer.');
  }
  const sourceFrame = Math.round((timelineSeconds - trackOffsetSeconds) * sampleRate);
  return Math.min(frameCount, Math.max(0, sourceFrame));
}
