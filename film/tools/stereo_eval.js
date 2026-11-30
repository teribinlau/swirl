// Where does the app's StereoImage (public/script.js) hear each drum, between left and right, and how
// wide — and which part of the Surround stage (main, left wing, right wing) is given it? Runs
// StereoImage with the app's Rhythm over a soundtrack's per-channel rhythm spectra (tools/analyze.js
// writes <prefix>_beat.bin, _beatL.bin, _beatR.bin), then the stage (stageFollow, stageHear) on what
// they report, and prints, bar by bar, the place of every kick, snare and hat it calls (-1 left ..
// 0 middle .. 1 right) and, after a `w`, how wide it is (0 one sound .. 1 two unrelated ones).
// With a meta file that has a `plan` (audio/stereo_test.py) it checks them against where the generator
// put each drum, that the wide shaker is heard as wide, that the glide is heard moving from left to
// right — and that each hit reaches the part of the stage it belongs to and the main picture goes
// where the sound is. On any soundtrack it checks what every rig relies on: a hit never has no
// strength at all in a part, and what a part has of a hit only grows.
//   node tools/stereo_eval.js [prefix = audio/test/stereo] [--contrast 0.6] [--bars 1-12]
// The code is lifted out of the app's source as text, so this checks what ships.
const fs = require('fs'), path = require('path');
const FILM = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
const prefix = path.resolve(FILM, args[0] && !args[0].startsWith('--') ? args[0] : 'audio/test/stereo');

const src = fs.readFileSync(path.join(FILM, '../public/script.js'), 'utf8');
const a = src.indexOf('const RHYTHM_RANGES'), b = src.indexOf('// What each input was set to last time');
if (a < 0 || b < a) throw new Error('Rhythm / StereoImage not found in public/script.js');
// spread off: the stage then puts things only where the recording has them
const AUDIO = { ONSET_SENSITIVITY: 1.3, ONSET_COOLDOWN_MS: 365, SURROUND_CONTRAST: +opt('contrast', 0.6), SURROUND_SPREAD: 0 };
const { Rhythm, StereoImage } = new Function('AUDIO', 'NUM_BANDS', src.slice(a, b) + '\nreturn { Rhythm, StereoImage };')(AUDIO, 6);
const sa = src.indexOf('const SPREAD_BOTH'), sb = src.indexOf('// The band levels as one part hears them');
if (sa < 0 || sb < sa) throw new Error('the Surround stage not found in public/script.js');
const { newStage, stageFollow, stageHear, HIT_NONE } = new Function('AUDIO', 'canvas', src.slice(sa, sb) + '\nreturn { newStage, stageFollow, stageHear, HIT_NONE };')(AUDIO, { width: 16, height: 9 });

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
image.analysers.forEach((an, ch) => { an.getByteFrequencyData = arr => arr.set((ch < 2 ? sides[ch] : mix).subarray(frame * 1024, frame * 1024 + 1024)); });

const bpm = meta.bpm || 120, barFrames = 4 * 60 / bpm * 60, stepFrames = barFrames / 16;
const [b0, b1] = opt('bars', '1-' + Math.ceil(frames / barFrames)).split('-').map(Number);
const hits = [];                // { frame, kind, pan, wide }
const lean = [];                // per bar: mean lean of low / mid / high, and of the whole; mean spread
const whole = [];               // per frame: where the whole sound sits
const pending = {};             // a hit's place may still move for a frame or two after it is called: read it late
const stage = newStage(), main = [], open = [];                // the Surround stage; where its main part is, per frame. A hit's `parts`: how much of its weight each part has
const first = [{}, {}, {}];                         // per part and range: what it was given when the current hit was called
const broken = [];                                  // what a rig relies on and did not get
const fine = v => Number.isFinite(v) && v >= 0;
for (frame = 0; frame < frames; frame++) {
    const now = 1e6 + frame * 1000 / 60;
    R.update(mix.subarray(frame * 1024, frame * 1024 + 1024), now, AUDIO.ONSET_SENSITIVITY, AUDIO.ONSET_COOLDOWN_MS);
    image.update(R, now, null);
    stageFollow(stage, R, R.dt);
    stageHear(stage, R);
    main.push(stage.q); open.push(stage.open);
    for (let part = 0; part < 3; part++) {
        const P = stage.rhythm[part];
        for (const k of ['low', 'mid', 'high']) {
            const p = P[k], f = first[part], was = f[k];
            const bad = what => { if (broken.length < 12) broken.push(`frame ${frame}, part ${part}, ${k}: ${what}`); else broken.count = (broken.count || 12) + 1; };
            if (![p.hit, p.strength, p.env, p.level].every(fine)) bad(`not a number or negative (hit ${p.hit}, strength ${p.strength}, env ${p.env}, level ${p.level})`);
            if (p.struck) {
                if (!(p.strength >= HIT_NONE && p.hit === p.strength)) bad(`struck with strength ${p.strength}, hit ${p.hit}`);
                f[k] = { strength: p.strength, last: p.strength };
            } else if (was) {
                if (p.strength < was.last) bad(`its share of the hit shrank from ${was.last} to ${p.strength}`);
                if (Math.abs(p.strength - was.last - p.hit) > 1e-9) bad(`grew by ${p.strength - was.last} but hit says ${p.hit}`);
                // what the Vortex and the Comet do with a hit that grows: scale what they began by this
                if (p.hit > 0 && !Number.isFinite(Math.pow(p.strength, 1.5) / Math.pow(was.strength, 1.5))) bad('a hit grew from nothing');
                was.last = p.strength;
            }
        }
        if (!fine(P.snare) || !fine(P.snareEnv) || !fine(P.loudness)) broken.push(`frame ${frame}, part ${part}: snare ${P.snare}, snareEnv ${P.snareEnv}, loudness ${P.loudness}`);
        if (R.snare > 0 && !(P.snare >= HIT_NONE)) broken.push(`frame ${frame}, part ${part}: a snare of no strength`);
    }
    for (const k of ['low', 'mid', 'high']) {
        if (R[k].struck) pending[k] = { frame, kind: k, at: frame + 4 };
        if (pending[k] && frame === pending[k].at) {
            hits.push({ frame: pending[k].frame, kind: k, pan: R[k].pan, wide: R[k].wide, strength: R[k].strength, parts: stage.rhythm.map(P => Math.pow(P[k].strength / R[k].strength, 1.5)) });
            pending[k] = null;
        }
    }
    if (R.snare > 0) hits.push({ frame, kind: 'snare', pan: R.mid.pan, wide: R.mid.wide, strength: R.snare, parts: stage.rhythm.map(P => Math.pow(P.snare / R.snare, 1.5)) });
    const bar = Math.floor(frame / barFrames);
    const L = lean[bar] || (lean[bar] = { n: 0, low: 0, mid: 0, high: 0, all: 0, sMid: 0, sHigh: 0, sAll: 0 });
    L.n++; L.low += R.low.lean; L.mid += R.mid.lean; L.high += R.high.lean; L.all += R.pan;
    L.sMid += R.mid.spread; L.sHigh += R.high.spread; L.sAll += R.wide;
    whole.push(R.loudness > 0.3 ? R.pan : null);
}

const f2 = v => (v >= 0 ? '+' : '') + v.toFixed(2), shares = h => h.parts.map(v => v.toFixed(2)).join(' / ');
let checked = 0, wrong = 0, staged = 0;
const glide = [];
for (let bar = b0; bar <= Math.min(b1, lean.length); bar++) {
    const L = lean[bar - 1], inBar = hits.filter(h => h.frame >= (bar - 1) * barFrames - 2 && h.frame < bar * barFrames - 2);
    const stepOf = h => (h.frame - (bar - 1) * barFrames) / stepFrames;
    const at = kind => inBar.filter(h => h.kind === kind).map(h => `${Math.round(stepOf(h))}:${f2(h.pan)}w${h.wide.toFixed(1)}`).join(' ');
    console.log(`bar ${String(bar).padStart(2)}  lean low ${f2(L.low / L.n)} mid ${f2(L.mid / L.n)} high ${f2(L.high / L.n)} all ${f2(L.all / L.n)}   spread mid ${(L.sMid / L.n).toFixed(2)} high ${(L.sHigh / L.n).toFixed(2)} all ${(L.sAll / L.n).toFixed(2)}`);
    const plan = (meta.plan || []).find(p => p.bar === bar);
    console.log(`        kicks ${at('low')}   snares ${at('snare')}   hats ${at('high')}` + (plan && plan.claps && plan.claps.length ? `   mid hits ${at('mid')}` : ''));
    if (plan && plan.glide) {
        // everything moves from left to right: the whole sound's place rises through the two bars
        const first = (bar - 15) * barFrames, seen = [0, 1, 2, 3].map(q => {
            const part = whole.slice((bar - 1) * barFrames + q * barFrames / 4, (bar - 1) * barFrames + (q + 1) * barFrames / 4).filter(v => v != null);
            return part.length ? part.reduce((a, b) => a + b, 0) / part.length : null;
        });
        console.log(`        the whole sound, quarter by quarter: ${seen.map(v => v == null ? '-' : f2(v)).join(' ')}`);
        glide.push(...seen.filter(v => v != null));
    } else if (plan) {
        if (plan.wide) {
            // the claps: as loud left as right, and wide — a mid hit that is on both wings as well as in the middle
            for (const step of plan.claps || []) {
                const h = inBar.find(h => h.kind === 'mid' && Math.abs(stepOf(h) - step) < 0.8);
                if (!h) { wrong++; console.log(`        NOT HEARD the clap on step ${step}`); continue; }
                checked++; staged++;
                if (!(Math.abs(h.pan) < 0.34 && h.wide > 0.6)) { wrong++; console.log(`        NOT WIDE the clap on step ${step}: heard at ${f2(h.pan)}, width ${h.wide.toFixed(2)}`); }
                else if (!(h.parts[0] > 0.6 && h.parts[1] > 0.6 && h.parts[2] > 0.6)) { wrong++; console.log(`        NOT ALL ACROSS the clap on step ${step}: main / left / right have ${shares(h)}`); }
            }
            // the shaker on the offbeat 16ths: as loud left as right, and wide; the kit under it: one sound
            for (const h of inBar.filter(h => h.kind === 'high' && Math.round(stepOf(h)) % 2 === 1)) {
                checked++;
                if (!(Math.abs(h.pan) < 0.34 && h.wide > 0.6)) { wrong++; console.log(`        NOT WIDE the shaker on step ${Math.round(stepOf(h))}: heard at ${f2(h.pan)}, width ${h.wide.toFixed(2)}`); }
                // ... and on the stage it is on both wings as well as in the middle
                else if (!(h.parts[1] > 0.6 && h.parts[2] > 0.6 && h.parts[0] > 0.6)) { wrong++; console.log(`        NOT ALL ACROSS the shaker on step ${Math.round(stepOf(h))}: main / left / right have ${shares(h)}`); }
            }
        }
        // each drum where the generator put it? a hit is matched by the 16th it falls on
        const want = [['low', 0, plan.kick1], ['low', 8, plan.kick3], ['snare', 4, plan.snare2], ['snare', 12, plan.snare4], ['high', 2, plan.hats], ['high', 6, plan.hats], ['high', 10, plan.hats], ['high', 14, plan.hats]];
        for (const [kind, step, pan] of want) {
            const h = inBar.find(h => h.kind === kind && Math.abs((h.frame - (bar - 1) * barFrames) / stepFrames - step) < 0.8);
            if (!h) continue;                        // not heard as a hit: nothing to place
            checked++;
            const ok = pan === 0 ? Math.abs(h.pan) < 0.34 : h.pan * pan > 0.66;
            if (!ok) { wrong++; console.log(`        MISPLACED ${kind} on step ${step}: heard at ${f2(h.pan)}, put at ${pan}`); }
            // On the stage: in the middle it is the main part's, on a side that wing's. The main part itself
            // goes where the sound is, so "the middle" is where the main part stands: with the whole kit on
            // one side (bars 7-10) it has slid there, and the kit is the main part's again.
            // (while it is on its way, a hit is shared between the main part and the wing: not checked)
            const moved = Math.abs(main[h.frame]) > 0.9;
            const want = pan === 0 || moved ? 0 : pan < 0 ? 1 : 2;
            if (ok && !plan.wide && Math.abs(main[h.frame]) < 0.05 || moved && pan * main[h.frame] > 0) {
                staged++;
                if (!(h.parts[want] > 0.66 && h.parts.every((v, i) => i === want || v < 0.34))) { wrong++; console.log(`        WRONG PART ${kind} on step ${step}: put at ${pan}, main picture at ${f2(main[h.frame])}, main / left / right have ${shares(h)}`); }
            }
            // a drum is one sound wherever it sits (on a step shared with the wide shaker's tail it may read wider;
            // with another player on the other side, the two together are as wide as can be)
            if (kind !== 'high' && h.wide > 0.3 && !plan.split) { wrong++; console.log(`        WIDE ${kind} on step ${step}: width ${h.wide.toFixed(2)}`); }
        }
    }
}
if (glide.length) {
    const rising = glide.every((v, i) => i === 0 || v >= glide[i - 1] - 0.05);
    console.log(`the glide: from ${f2(glide[0])} to ${f2(glide[glide.length - 1])}, ${rising ? 'rising all the way' : 'NOT rising all the way'}`);
    if (!(glide[0] < -0.6 && glide[glide.length - 1] > 0.6 && rising)) wrong++;
}
// the main picture: in the middle while there is sound in the middle, in the left half with everything
// on the left (bars 7-8), in the right half with everything on the right (9-10), and across with the glide
const mainAt = bar => { const part = main.slice(Math.round((bar - 0.5) * barFrames), Math.round(bar * barFrames)); return part.length ? part.reduce((a, b) => a + b, 0) / part.length : 0; };
if (meta.plan && meta.plan.length >= 16 && b0 === 1 && b1 >= 16) {
    const at = [2, 4, 6, 8, 10, 12, 14, 16].map(mainAt);
    console.log(`the main picture, at the end of bars 2, 4 .. 16: ${at.map(f2).join(' ')}`);
    const want = [0, 0, null, -1, 1, 0, 0, null];       // bars 5-6 have the kick left and right in turn: anywhere in between
    at.forEach((v, i) => { if (want[i] != null && Math.abs(v - want[i]) > 0.15) { wrong++; console.log(`        THE MAIN PICTURE is at ${f2(v)} at the end of bar ${2 * i + 2}, not at ${want[i]}`); } });
    // through the glide it goes with the kick, the middle-most of the kit: from the left half over to the right
    const across = [14.25, 14.5, 15, 15.5, 16].map(b => main[Math.min(main.length - 1, Math.round(b * barFrames) - 1)]);
    console.log(`the main picture through the glide (a quarter into bar 15, half way, end of 15, half way through 16, end of 16): ${across.map(f2).join(' ')}`);
    // (it sets out from the middle, where bar 14 left it: first over to the left, then across)
    if (!(across[1] < -0.5 && across[4] > 0.3 && across.every((v, i) => i < 2 || v >= across[i - 1] - 0.02))) { wrong++; console.log('        THE MAIN PICTURE does not cross with the glide'); }
}
// the wings: columns at the edges while the recording has something in the middle (bars 1-16), half the
// screen each once it has not (bars 17-18: one player on each side)
if (meta.plan && meta.plan.some(p => p.split) && b0 === 1) {
    const upTo = bar => Math.max(...open.slice(0, Math.round(bar * barFrames))), at = bar => open[Math.min(open.length - 1, Math.round(bar * barFrames) - 1)];
    const first = meta.plan.find(p => p.split).bar;
    console.log(`how far the wings have opened: at most ${upTo(first - 1).toFixed(2)} in bars 1-${first - 1}; ${at(first).toFixed(2)} at the end of bar ${first}, ${at(first + 1).toFixed(2)} at the end of bar ${first + 1}`);
    if (!(upTo(first - 1) < 0.1 && at(first + 1) > 0.8)) { wrong++; console.log('        THE WINGS do not open when there is nothing in the middle, or open when there is'); }
    if (Math.abs(mainAt(first + 1)) > 0.15) { wrong++; console.log(`        THE MAIN PICTURE is at ${f2(mainAt(first + 1))} with a player on each side, not in the middle`); }
}
if (!(meta.plan && meta.plan.some(p => p.split))) console.log(`how far the wings open (0: columns at the edges .. 1: half the screen each): at most ${Math.max(...open).toFixed(2)}, ${(100 * open.filter(v => v > 0.1).length / open.length).toFixed(0)}% of the time more than 0.1`);
console.log(`the stage, over ${frames} frames: ${broken.length ? 'BROKEN' : 'every hit has a strength in every part, and what a part has of a hit only grows'}`);
for (const b of broken) console.log('        ' + b);
if (broken.count) console.log(`        ... and ${broken.count - 12} more`);
if (meta.plan) console.log(`${checked} hits checked against the plan (${staged} of them for the part of the stage they reach), ${wrong} wrong`);
process.exit(wrong || broken.length ? 1 : 0);
