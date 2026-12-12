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

export function timelineTickStep(durationSeconds, pixelWidth, minimumSpacing = 64) {
  assertFinite(durationSeconds, 'durationSeconds');
  assertFinite(pixelWidth, 'pixelWidth');
  assertFinite(minimumSpacing, 'minimumSpacing');
  if (durationSeconds <= 0 || pixelWidth <= 0 || minimumSpacing <= 0) {
    throw new RangeError('Duration, pixel width, and minimum tick spacing must be greater than zero.');
  }
  const targetStep = durationSeconds * minimumSpacing / pixelWidth;
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  for (const multiplier of [1, 2, 5, 10]) {
    const step = multiplier * magnitude;
    if (step >= targetStep) return step;
  }
  return 10 * magnitude;
}

export function formatTimelineTick(seconds, stepSeconds) {
  assertFinite(seconds, 'seconds');
  assertFinite(stepSeconds, 'stepSeconds');
  if (seconds < 0 || stepSeconds <= 0) {
    throw new RangeError('Tick time must be non-negative and step size must be greater than zero.');
  }
  const decimalPlaces = stepSeconds >= 1 ? 0 : Math.max(1, -Math.floor(Math.log10(stepSeconds)));
  const scale = 10 ** decimalPlaces;
  const roundedSeconds = Math.round(seconds * scale) / scale;
  const minutes = Math.floor(roundedSeconds / 60);
  const secondsWithinMinute = roundedSeconds - minutes * 60;
  const labelSeconds = decimalPlaces
    ? secondsWithinMinute.toFixed(decimalPlaces).padStart(decimalPlaces + 3, '0')
    : String(Math.floor(secondsWithinMinute)).padStart(2, '0');
  return `${minutes}:${labelSeconds}`;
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

export function calculateZoomScrollLeft({
  scrollLeft,
  viewportWidth,
  pointerOffset,
  previousContentWidth,
  nextContentWidth,
  anchorRatio,
}) {
  for (const [value, name] of [
    [scrollLeft, 'scrollLeft'],
    [viewportWidth, 'viewportWidth'],
    [pointerOffset, 'pointerOffset'],
    [previousContentWidth, 'previousContentWidth'],
    [nextContentWidth, 'nextContentWidth'],
  ]) {
    assertFinite(value, name);
  }
  if (viewportWidth < 0 || pointerOffset < 0 || previousContentWidth <= 0 || nextContentWidth <= 0) {
    throw new RangeError('Zoom dimensions must be non-negative with positive content widths.');
  }
  const previous = Math.max(previousContentWidth, 1);
  const fallbackRatio = (Math.max(0, scrollLeft) + Math.min(viewportWidth, Math.max(0, pointerOffset))) / previous;
  const ratio = anchorRatio === undefined
    ? fallbackRatio
    : Math.max(0, Math.min(1, anchorRatio));
  if (!Number.isFinite(ratio)) throw new TypeError('anchorRatio must be finite.');
  const maxScrollLeft = Math.max(0, nextContentWidth - viewportWidth);
  return Math.max(0, Math.min(maxScrollLeft, ratio * nextContentWidth - pointerOffset));
}

export const TIMELINE_ZOOM_STEPS = Object.freeze([1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4]);

export function getNextTimelineZoom(currentZoom, direction) {
  assertFinite(currentZoom, 'currentZoom');
  if (currentZoom <= 0) throw new RangeError('currentZoom must be greater than zero.');
  if (![-1, 1].includes(direction)) throw new RangeError('direction must be -1 or 1.');
  const currentIndex = TIMELINE_ZOOM_STEPS.reduce(
    (best, value, index) => Math.abs(value - currentZoom) < Math.abs(TIMELINE_ZOOM_STEPS[best] - currentZoom)
      ? index
      : best,
    0,
  );
  const nextIndex = Math.max(0, Math.min(TIMELINE_ZOOM_STEPS.length - 1, currentIndex + direction));
  return TIMELINE_ZOOM_STEPS[nextIndex];
}
