// Where does the app's StereoImage (public/script.js) hear each drum, between left and right?
// Runs it with the app's Rhythm over a soundtrack's per-channel rhythm spectra (tools/analyze.js writes
// <prefix>_beat.bin, _beatL.bin, _beatR.bin) and prints, bar by bar, the place of every kick, snare and
// hat it calls: -1 left .. 0 middle .. 1 right. With a meta file that has a `plan` (audio/stereo_test.py)
// it checks them against where the generator put each drum.
//   node tools/stereo_eval.js [prefix = audio/test/stereo] [--contrast 0.6] [--bars 1-12]
// The classes are lifted out of the app's source as text, so this checks the code that ships.
const fs = require('fs'), path = require('path');
const FILM = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
const prefix = path.resolve(FILM, args[0] && !args[0].startsWith('--') ? args[0] : 'audio/test/stereo');

const src = fs.readFileSync(path.join(FILM, '../public/script.js'), 'utf8');
const a = src.indexOf('const RHYTHM_RANGES'), b = src.indexOf('// What each input was set to last time');
if (a < 0 || b < a) throw new Error('Rhythm / StereoImage not found in public/script.js');
const AUDIO = { ONSET_SENSITIVITY: 1.3, ONSET_COOLDOWN_MS: 365, SURROUND_CONTRAST: +opt('contrast', 0.6) };
const { Rhythm, StereoImage } = new Function('AUDIO', 'NUM_BANDS', src.slice(a, b) + '\nreturn { Rhythm, StereoImage };')(AUDIO, 6);

const read = name => fs.readFileSync(prefix + name);
const mix = read('_beat.bin'), sides = [read('_beatL.bin'), read('_beatR.bin')], frames = mix.length / 1024;
const meta = fs.existsSync(prefix + '_meta.json') ? JSON.parse(fs.readFileSync(prefix + '_meta.json', 'utf8')) : {};
let frame = 0;
// a stand-in for the Web Audio nodes: the analysers hand out this frame's spectrum of their channel
const ctx = {
    sampleRate: 48000,
    createChannelSplitter: () => ({ connect () {}, disconnect () {} }),
    createAnalyser: () => ({ frequencyBinCount: 1024, fftSize: 2048 }),
};
const R = new Rhythm(48000 / 2048, 1024), image = new StereoImage(ctx, { connect () {}, disconnect () {} });
image.analysers.forEach((an, ch) => { an.getByteFrequencyData = arr => arr.set(sides[ch].subarray(frame * 1024, frame * 1024 + 1024)); });

const bpm = meta.bpm || 120, barFrames = 4 * 60 / bpm * 60, stepFrames = barFrames / 16;
const [b0, b1] = opt('bars', '1-' + Math.ceil(frames / barFrames)).split('-').map(Number);
const hits = [];                // { frame, kind, pan }
const lean = [];                // per bar: mean lean of low / mid / high, and of the whole
const pending = {};             // a hit's place may still move for a frame or two after it is called: read it late
for (frame = 0; frame < frames; frame++) {
    const now = 1e6 + frame * 1000 / 60;
    R.update(mix.subarray(frame * 1024, frame * 1024 + 1024), now, AUDIO.ONSET_SENSITIVITY, AUDIO.ONSET_COOLDOWN_MS);
    image.update(R, now, null);
    for (const k of ['low', 'mid', 'high']) {
        if (R[k].struck) pending[k] = { frame, kind: k, at: frame + 4 };
        if (pending[k] && frame === pending[k].at) { hits.push({ frame: pending[k].frame, kind: k, pan: R[k].pan, strength: R[k].strength }); pending[k] = null; }
    }
    if (R.snare > 0) hits.push({ frame, kind: 'snare', pan: R.mid.pan, strength: R.snare });
    const bar = Math.floor(frame / barFrames);
    const L = lean[bar] || (lean[bar] = { n: 0, low: 0, mid: 0, high: 0, all: 0 });
    L.n++; L.low += R.low.lean; L.mid += R.mid.lean; L.high += R.high.lean; L.all += R.pan;
}

const f2 = v => (v >= 0 ? '+' : '') + v.toFixed(2);
let checked = 0, wrong = 0;
for (let bar = b0; bar <= Math.min(b1, lean.length); bar++) {
    const L = lean[bar - 1], inBar = hits.filter(h => h.frame >= (bar - 1) * barFrames - 2 && h.frame < bar * barFrames - 2);
    const at = kind => inBar.filter(h => h.kind === kind).map(h => `${Math.round((h.frame - (bar - 1) * barFrames) / stepFrames)}:${f2(h.pan)}`).join(' ');
    console.log(`bar ${String(bar).padStart(2)}  lean low ${f2(L.low / L.n)} mid ${f2(L.mid / L.n)} high ${f2(L.high / L.n)} all ${f2(L.all / L.n)}`);
    console.log(`        kicks ${at('low')}   snares ${at('snare')}   hats ${at('high')}`);
    const plan = (meta.plan || []).find(p => p.bar === bar);
    if (plan) {
        // each drum where the generator put it? a hit is matched by the 16th it falls on
        const want = [['low', 0, plan.kick1], ['low', 8, plan.kick3], ['snare', 4, plan.snare2], ['snare', 12, plan.snare4], ['high', 2, plan.hats], ['high', 6, plan.hats], ['high', 10, plan.hats], ['high', 14, plan.hats]];
        for (const [kind, step, pan] of want) {
            const h = inBar.find(h => h.kind === kind && Math.abs((h.frame - (bar - 1) * barFrames) / stepFrames - step) < 0.8);
            if (!h) continue;                        // not heard as a hit: nothing to place
            checked++;
            const ok = pan === 0 ? Math.abs(h.pan) < 0.34 : h.pan * pan > 0.66;
            if (!ok) { wrong++; console.log(`        MISPLACED ${kind} on step ${step}: heard at ${f2(h.pan)}, put at ${pan}`); }
        }
    }
}
if (meta.plan) console.log(`${checked} hits checked against the plan, ${wrong} misplaced`);
process.exit(wrong ? 1 : 0);
