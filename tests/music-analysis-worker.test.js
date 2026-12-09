const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const sampleRate = 11025;
const workerSource = fs.readFileSync(
  path.join(__dirname, '..', 'app', 'static', 'js', 'music-analysis-worker.js'),
  'utf8',
);
let result;
const worker = { postMessage: value => { result = value; } };
vm.runInNewContext(workerSource, { self: worker, Float32Array, Float64Array, Math });

function analyze(samples) {
  result = null;
  worker.onmessage({ data: { samples, sampleRate } });
  return result;
}

function makeDrums(bpm, seconds = 12) {
  const samples = new Float32Array(sampleRate * seconds);
  const beatLength = 60 / bpm;
  for (let frame = 0; frame < samples.length; frame += 1) {
    const time = frame / sampleRate;
    let value = 0;
    for (let beat = 0; beat * beatLength < seconds; beat += 1) {
      const kickTime = time - beat * beatLength;
      if (kickTime >= 0 && kickTime < 0.12) {
        const accent = beat % 4 === 0 ? 0.9 : beat % 4 === 2 ? 0.55 : 0.28;
        value += accent * Math.exp(-kickTime * 35) * Math.sin(2 * Math.PI * 80 * kickTime);
      }
      if (beat % 4 === 1 || beat % 4 === 3) {
        const snareTime = time - beat * beatLength;
        if (snareTime >= 0 && snareTime < 0.08) {
          value += 0.18 * Math.exp(-snareTime * 45) * Math.sin(2 * Math.PI * 180 * snareTime);
        }
      }
    }
    samples[frame] = value;
  }
  return samples;
}

function makeChords(chords, detuneCents = 0) {
  const seconds = 12;
  const samples = new Float32Array(sampleRate * seconds);
  for (let frame = 0; frame < samples.length; frame += 1) {
    const time = frame / sampleRate;
    const chord = chords[Math.floor(time / 2) % chords.length];
    let value = 0;
    for (const note of chord) {
      const frequency = 440 * 2 ** ((note - 69 + detuneCents / 100) / 12);
      for (let harmonic = 1; harmonic <= 4; harmonic += 1) {
        value += 0.08 / harmonic * Math.sin(2 * Math.PI * frequency * harmonic * time);
      }
    }
    samples[frame] = value;
  }
  return samples;
}

test('estimates common tempos without confusing half-time', () => {
  for (const bpm of [60, 90, 120, 140]) {
    const result = analyze(makeDrums(bpm));
    assert.ok(Math.abs(result.bpm - bpm) <= 2, `expected ${bpm} BPM, got ${result.bpm}`);
  }
});

test('recognizes major and minor keys with moderate tuning deviation', () => {
  const cMajor = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]];
  const aMinor = [[57, 60, 64], [62, 65, 69], [64, 68, 71], [57, 60, 64]];
  assert.equal(analyze(makeChords(cMajor, 30)).key, 'C major');
  assert.equal(analyze(makeChords(aMinor, -25)).key, 'A minor');
});

test('returns unknown estimates for silence', () => {
  const result = analyze(new Float32Array(sampleRate * 4));
  assert.equal(result.bpm, null);
  assert.equal(result.key, null);
  assert.equal(result.confidence, 0);
  assert.equal(result.keyConfidence, 0);
});

test('does not infer a key from an isolated sustained pitch', () => {
  const samples = new Float32Array(sampleRate * 4);
  for (let frame = 0; frame < samples.length; frame += 1) {
    samples[frame] = 0.2 * Math.sin(2 * Math.PI * 440 * frame / sampleRate);
  }
  assert.equal(analyze(samples).key, null);
});
