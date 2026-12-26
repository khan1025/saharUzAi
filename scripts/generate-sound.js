import fs from 'fs';
import { execSync } from 'child_process';
import path from 'path';

// Output directories
const outDir = path.resolve('public/assets/sounds');
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

const sampleRate = 44100;
const durationSec = 2.8;
const totalSamples = Math.floor(sampleRate * durationSec);

// Stereo buffers
const left = new Float32Array(totalSamples);
const right = new Float32Array(totalSamples);

// Notes specification for SAHAR.UZ NEW ORDER Signature Chime
// Structure:
// 0.0 - 0.45s: Soft crystalline opening chime
// 0.45 - 1.4s: Distinct memorable 3-note melodic motif (E5 -> B5 -> G#6)
// 1.40 - 2.1s: Rising confirmation arpeggio flourish (E6 -> B6)
// 2.10 - 2.8s: Velvety reverberant decay tail
const notes = [
  // 1. Opening sparkle chimes (soft intro)
  { start: 0.04, freq: 830.61, gain: 0.28, tau: 0.35, pan: -0.25, timbre: 'crystal' }, // G#5
  { start: 0.12, freq: 987.77, gain: 0.32, tau: 0.38, pan: 0.25, timbre: 'crystal' },  // B5

  // 2. Main signature 3-note motif (memorable, warm, authoritative)
  { start: 0.45, freq: 659.25, gain: 0.72, tau: 0.90, pan: -0.10, timbre: 'warm_bell' }, // E5 (Root)
  { start: 0.78, freq: 987.77, gain: 0.78, tau: 0.85, pan: 0.15, timbre: 'warm_bell' },  // B5 (Fifth)
  { start: 1.10, freq: 1661.22, gain: 0.85, tau: 0.95, pan: -0.05, timbre: 'warm_bell' }, // G#6 (Major 3rd oct)

  // 3. Ascending uplifting confirmation flourish
  { start: 1.48, freq: 1318.51, gain: 0.65, tau: 0.75, pan: 0.20, timbre: 'bright_bell' }, // E6
  { start: 1.68, freq: 1975.53, gain: 0.75, tau: 1.05, pan: 0.00, timbre: 'bright_bell' }, // B6
];

// Synthesize each note with warm acoustic mallet / celesta physics
for (const note of notes) {
  const startIdx = Math.floor(note.start * sampleRate);
  const endIdx = totalSamples;
  const f0 = note.freq;

  for (let i = startIdx; i < endIdx; i++) {
    const t = (i - startIdx) / sampleRate;
    // Attack envelope: smooth 12ms exponential curve to eliminate any click
    const attack = Math.min(1.0, t / 0.015);
    // Exponential decay
    const env = attack * Math.exp(-t / note.tau);
    if (env < 0.00005) break;

    // Multi-harmonic overtone synthesis:
    // Fundamental + Octave + Inharmonic Bell partials (2.756x, 5.404x)
    let s = 0;
    if (note.timbre === 'crystal') {
      s = 0.55 * Math.sin(2 * Math.PI * f0 * t) +
          0.30 * Math.sin(2 * Math.PI * f0 * 2 * t) * Math.exp(-t / (note.tau * 0.6)) +
          0.15 * Math.sin(2 * Math.PI * f0 * 2.756 * t) * Math.exp(-t / (note.tau * 0.4));
    } else if (note.timbre === 'warm_bell') {
      s = 0.60 * Math.sin(2 * Math.PI * f0 * t) +
          0.25 * Math.sin(2 * Math.PI * f0 * 2 * t) * Math.exp(-t / (note.tau * 0.7)) +
          0.10 * Math.sin(2 * Math.PI * f0 * 3 * t) * Math.exp(-t / (note.tau * 0.4)) +
          0.05 * Math.sin(2 * Math.PI * f0 * 4.07 * t) * Math.exp(-t / (note.tau * 0.3));
    } else { // bright_bell
      s = 0.50 * Math.sin(2 * Math.PI * f0 * t) +
          0.30 * Math.sin(2 * Math.PI * f0 * 2 * t) * Math.exp(-t / (note.tau * 0.75)) +
          0.15 * Math.sin(2 * Math.PI * f0 * 2.76 * t) * Math.exp(-t / (note.tau * 0.5)) +
          0.05 * Math.sin(2 * Math.PI * f0 * 5.4 * t) * Math.exp(-t / (note.tau * 0.25));
    }

    const sampleVal = s * env * note.gain;
    // Equal-power stereo panning
    const panAngle = ((note.pan + 1) / 2) * (Math.PI / 2);
    const leftGain = Math.cos(panAngle);
    const rightGain = Math.sin(panAngle);

    left[i] += sampleVal * leftGain;
    right[i] += sampleVal * rightGain;
  }
}

// Studio Reverb processing: Multi-tap delay lines with lowpass filtering
const delayMs = [37, 53, 79, 113, 149, 197];
const delayGains = [0.22, 0.18, 0.14, 0.10, 0.08, 0.05];

const revLeft = new Float32Array(totalSamples);
const revRight = new Float32Array(totalSamples);

for (let d = 0; d < delayMs.length; d++) {
  const delaySamplesL = Math.floor((delayMs[d] / 1000) * sampleRate);
  const delaySamplesR = Math.floor(((delayMs[d] * 1.15) / 1000) * sampleRate);
  const g = delayGains[d];

  let prevL = 0;
  let prevR = 0;
  for (let i = delaySamplesL; i < totalSamples; i++) {
    // 1-pole lowpass filter for warm reverberation
    const curL = left[i - delaySamplesL] * g;
    prevL = prevL * 0.65 + curL * 0.35;
    revLeft[i] += prevL;
  }
  for (let i = delaySamplesR; i < totalSamples; i++) {
    const curR = right[i - delaySamplesR] * g;
    prevR = prevR * 0.65 + curR * 0.35;
    revRight[i] += prevR;
  }
}

// Combine dry + wet reverb
for (let i = 0; i < totalSamples; i++) {
  left[i] = left[i] * 0.82 + revLeft[i] * 0.38;
  right[i] = right[i] * 0.82 + revRight[i] * 0.38;
}

// Peak normalize to -1.5 dBFS (max peak = 0.84) to eliminate any mobile speaker distortion
let maxPeak = 0;
for (let i = 0; i < totalSamples; i++) {
  if (Math.abs(left[i]) > maxPeak) maxPeak = Math.abs(left[i]);
  if (Math.abs(right[i]) > maxPeak) maxPeak = Math.abs(right[i]);
}

const targetPeak = 0.84;
const normFactor = maxPeak > 0 ? targetPeak / maxPeak : 1.0;

// Apply fade out at very end (last 40ms) to ensure zero DC offset
const fadeSamples = Math.floor(0.04 * sampleRate);
for (let i = 0; i < totalSamples; i++) {
  left[i] *= normFactor;
  right[i] *= normFactor;
  if (i >= totalSamples - fadeSamples) {
    const fade = (totalSamples - i) / fadeSamples;
    left[i] *= fade;
    right[i] *= fade;
  }
}

// Convert to 16-bit PCM WAV Buffer
const numChannels = 2;
const byteRate = sampleRate * numChannels * 2;
const blockAlign = numChannels * 2;
const dataSize = totalSamples * numChannels * 2;
const wavBuffer = Buffer.alloc(44 + dataSize);

// RIFF header
wavBuffer.write('RIFF', 0);
wavBuffer.writeUInt32LE(36 + dataSize, 4);
wavBuffer.write('WAVE', 8);
wavBuffer.write('fmt ', 12);
wavBuffer.writeUInt32LE(16, 16); // SubChunk1Size (16 for PCM)
wavBuffer.writeUInt16LE(1, 20);  // AudioFormat (1 = PCM)
wavBuffer.writeUInt16LE(numChannels, 22);
wavBuffer.writeUInt32LE(sampleRate, 24);
wavBuffer.writeUInt32LE(byteRate, 28);
wavBuffer.writeUInt16LE(blockAlign, 32);
wavBuffer.writeUInt16LE(16, 34); // BitsPerSample
wavBuffer.write('data', 36);
wavBuffer.writeUInt32LE(dataSize, 40);

let offset = 44;
for (let i = 0; i < totalSamples; i++) {
  const sL = Math.max(-1, Math.min(1, left[i]));
  const sR = Math.max(-1, Math.min(1, right[i]));
  wavBuffer.writeInt16LE(Math.floor(sL < 0 ? sL * 32768 : sL * 32767), offset);
  offset += 2;
  wavBuffer.writeInt16LE(Math.floor(sR < 0 ? sR * 32768 : sR * 32767), offset);
  offset += 2;
}

const wavPath = path.join(outDir, 'sahar-new-order.wav');
const mp3Path = path.join(outDir, 'sahar-new-order.mp3');
const oggPath = path.join(outDir, 'sahar-new-order.ogg');

fs.writeFileSync(wavPath, wavBuffer);
console.log(`Created WAV file: ${wavPath} (${wavBuffer.length} bytes)`);

// Use ffmpeg to encode to MP3 and OGG with optimal compression
try {
  execSync(`ffmpeg -y -i "${wavPath}" -codec:a libmp3lame -b:a 192k "${mp3Path}"`, { stdio: 'inherit' });
  console.log(`Created MP3 file: ${mp3Path}`);
  execSync(`ffmpeg -y -i "${wavPath}" -codec:a libvorbis -qscale:a 5 "${oggPath}"`, { stdio: 'inherit' });
  console.log(`Created OGG file: ${oggPath}`);
} catch (err) {
  console.error('Error running ffmpeg:', err);
}
