import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../public/dashboard/admin/michelle.js', import.meta.url), 'utf8');
function setup({ state = 'running', pendingDecode = false } = {}) {
  const sources = [];
  let finishDecode;
  const ctx = {
    state, destination: {},
    async resume() { this.state = 'running'; this.resumed = true; },
    decodeAudioData() { return pendingDecode ? new Promise(resolve => { finishDecode = resolve; }) : Promise.resolve({}); },
    createBufferSource() { const src = { connect() {}, disconnect() { this.disconnected = true; }, start() { this.started = true; }, stop() { this.onended?.(); } }; sources.push(src); return src; },
    createAnalyser() { return { connect() {}, disconnect() {}, getByteTimeDomainData() {} }; },
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; },
  };
  const sandbox = { window: { AudioContext: function () { return ctx; } }, Uint8Array, atob, clamp: (v,a,b) => Math.min(b,Math.max(a,v)) };
  vm.createContext(sandbox);
  const audio = code.slice(code.indexOf('  let actx = null;'), code.indexOf('  function downsample'));
  const speaker = code.slice(code.indexOf('  const Speaker = {'), code.indexOf('  /* ================= UI'));
  vm.runInContext(`${audio}\n${speaker}\nglobalThis.speaker = Speaker;`, sandbox);
  return { ctx, sources, speaker: sandbox.speaker, finishDecode: () => finishDecode({}) };
}

test('pemutar memulihkan AudioContext interrupted sebelum membunyikan WAV', async () => {
  const { ctx, sources, speaker } = setup({ state: 'interrupted' });
  const playing = speaker.play('AA==');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctx.state, 'running');
  assert.equal(sources[0]?.started, true);
  speaker.stop(); await playing;
});

test('menutup panggilan ketika decode berjalan tidak membunyikan balasan terlambat', async () => {
  const { sources, speaker, finishDecode } = setup({ pendingDecode: true });
  const playing = speaker.play('AA==');
  await new Promise(resolve => setImmediate(resolve));
  speaker.stop(); finishDecode(); await playing;
  assert.equal(sources.length, 0);
});

test('akhir sumber lama tidak mematikan status sumber baru dan node dilepas', async () => {
  const { sources, speaker } = setup();
  const first = speaker.play('AA==');
  await new Promise(resolve => setImmediate(resolve));
  const old = sources[0];
  const second = speaker.play('AA==');
  await new Promise(resolve => setImmediate(resolve));
  old.onended();
  assert.equal(speaker.playing, true);
  assert.equal(old.disconnected, true);
  speaker.stop(); await Promise.all([first, second]);
});

test('panggilan baru selalu mengaktifkan suara setelah panggilan sebelumnya senyap', async () => {
  const elements = new Map();
  const element = key => { if (!elements.has(key)) elements.set(key, { setAttribute(k,v) { this[k]=v; }, appendChild() {}, textContent: '' }); return elements.get(key); };
  const speaker = { volume: 0, setVolume(v) { this.volume=v; } };
  const sandbox = { callActive: false, busy: false, rec: { on: false }, audioReady: async () => {}, Mic: { start: async () => {}, stop() {} }, Speaker: speaker, outputMuted: true, $: element, hostCall: element('host'), svgEl: {}, callEl: {}, avatar: { setState() {}, lookAt() {} }, setCallState() {}, startSensor() {}, api: async () => ({ text: 'hai' }), showText: x => x, speak: async () => '', armListening() {}, HIDDEN_PREFIX: '', Date, setInterval: () => 0, addMsg() {}, micError: e => e.message };
  vm.createContext(sandbox);
  vm.runInContext(code.slice(code.indexOf('  async function startCall()'), code.indexOf('  function armListening(')), sandbox);
  await sandbox.startCall();
  assert.equal(speaker.volume, 1);
  assert.equal(sandbox.outputMuted, false);
  assert.equal(element('#cSpk')['aria-pressed'], 'false');
});

test('balasan tanpa audio tetap menjalankan akhir giliran dan menunjukkan kegagalan TTS', async () => {
  const sandbox = { callActive: true, applyTurn() {}, avatar: { setState() {}, setEmotion() {} }, resetTimer: null, clearTimeout() {}, setTimeout: () => 0 };
  vm.createContext(sandbox);
  vm.runInContext(code.slice(code.indexOf('  async function speak('), code.indexOf('  /* ---------- chat')), sandbox);
  let ended = false;
  const notice = await sandbox.speak({ voiceError: 'kuota TTS habis' }, { onEnd: () => { ended = true; } });
  assert.equal(ended, true);
  assert.equal(notice, 'Suara gagal: kuota TTS habis');
});
