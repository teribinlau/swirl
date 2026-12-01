// The opening: the lab's logo (ilililab.svg) when the app starts, for about four and a half seconds.
//
//   0.15 s  一粒粒, grain by grain: sparks in the colours of the app's icon wind in from a whirlpool and settle into
//           the logo, left to right
//   1.25 s  the logo sets sharp behind them, left to right, and its three dots click into place
//   1.75 s  a band of colour runs across it, and 一粒粒 / 实验室 come up a character at a time
//   3.00 s  the logo is poured into the fluid as ink (pourIntro, in script.js) and a whirlpool winds it in
//   4.00 s  the controls come back; at 4.4 s the music draws again, and the opening is over
//
// It plays in the desktop app (window.swirlApp, see app/preload.js) and in the mobile apps (Capacitor). On the site,
// ?intro in the address plays it too, and ?intro=0 never does. A key, a click or a tap goes straight to the pour.
// With reduced motion asked for, the logo only fades in and out.
//
// While it plays the page's controls are hidden, and script.js leaves the fluid empty and keeps the music from
// drawing (window.__intro.hold). This file is loaded in the page's <head>, before script.js, so nothing else shows
// first.
'use strict';
(() => {
    const query = new URLSearchParams(location.search);
    const native = !!window.swirlApp || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    if (query.get('intro') === '0' || !(native || query.has('intro'))) return;

    // hold: the music waits; pour: set by script.js; the rest says how far it got (the app's smoke test reads it)
    const intro = window.__intro = { hold: true, played: false, poured: false, done: false, pour: null };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // the timeline, in seconds from the first frame
    const T = {
        grains: 0.15,                       // the sparks set off (within 0.15 s of each other)
        flight: 0.9, spread: 0.45,          // a spark is on its way this long, those for the right end this much longer
        front: 1.25, frontTakes: 0.45,      // the logo sets sharp from left to right, from then, over this long
        band: 1.75, bandTakes: 0.7,         // the band of colour
        words: 1.85, wordGap: 0.075, wordTakes: 0.45,   // the characters: the first, the gap between two, how long one takes
        pour: 3.0,                          // into the fluid; then
        out: 0.35,                          //   the logo's layer fades out over this long,
        back: 1.0,                          //   the controls come back,
        release: 1.4,                       //   the music draws again,
        end: 1.6,                           //   and it is over (the whirlpool turns on a little, see INTRO_WHIRL in script.js)
    };
    const CALM = { in: [0.1, 0.6], out: 1.6 };      // reduced motion: the logo fades in, then out from 1.6 s
    // the colours of the app's icon, left to right: the ink the logo is poured in, the band that crosses it, and
    // (as hues) the sparks
    const INK = [[0, '#3d5bff'], [0.35, '#9b3dff'], [0.65, '#e535ff'], [1, '#ff3d9e']];
    const HUES = [0.63, 0.93];
    // across the slashes of the mark, which lean back by 26°: the way the band runs
    const TILT = [0.896, 0.443];

    // the sparks are drawn colour by colour, from a palette of hue × saturation × brightness
    const HUE = 12, SAT = 5, LUM = 4, PALETTE = [];
    for (let h = 0; h < HUE; h++) for (let s = 0; s < SAT; s++) for (let l = 0; l < LUM; l++) {
        const [r, g, b] = hsv(HUES[0] + (HUES[1] - HUES[0]) * h / (HUE - 1), 0.85 * s / (SAT - 1), (l + 1) / LUM);
        PALETTE.push(`rgb(${r},${g},${b})`);
    }

    // hide the page's controls from the first paint on (and the source chooser, where the page shows it at once, as
    // on an iPhone, until the whirlpool has had its moment)
    const style = document.createElement('style');
    style.textContent = `
        html.intro .ui, html.intro .panel, html.intro-cover .overlay { opacity: 0 !important; pointer-events: none !important; }
        html.intro-back .ui { transition: opacity 0.9s ease; }
        .intro-layer { position: fixed; inset: 0; z-index: 1000; background: #000; cursor: none; touch-action: none;
                       transition: opacity ${T.out}s ease; }
        .intro-layer.out { opacity: 0; pointer-events: none; }
        .intro-layer canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }`;
    document.head.appendChild(style);
    document.documentElement.classList.add('intro', 'intro-cover');

    let art = null, layer = null, cv, ctx, trail, tctx, sharp, sctx, L = null, G = null;
    let t0 = 0, last = 0, raf = 0, leaving = false, backed = false, over = false;

    const logo = fetch('./ilililab.svg').then(r => { if (!r.ok) throw new Error('ilililab.svg: ' + r.status); return r.text(); });
    const parsed = new Promise(r => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r, { once: true }) : r());
    Promise.all([logo, parsed]).then(([text]) => begin(text)).catch(e => { console.warn('intro:', e); finish(); });

    function begin (text) {
        art = readLogo(text);
        layer = document.createElement('div');
        layer.className = 'intro-layer';
        layer.setAttribute('aria-hidden', 'true');
        cv = layer.appendChild(document.createElement('canvas'));
        document.body.appendChild(layer);
        ctx = cv.getContext('2d');
        trail = document.createElement('canvas');           // the sparks, with the streaks they leave
        tctx = trail.getContext('2d');
        sharp = document.createElement('canvas');           // the sharp mark, made up here before it goes on the screen
        sctx = sharp.getContext('2d');
        layout();
        addEventListener('resize', layout);
        layer.addEventListener('pointerdown', skip);
        addEventListener('keydown', skip);
        intro.played = true;
        raf = requestAnimationFrame(now => { t0 = last = now; frame(now); });
    }

    // a key, a click or a tap: straight to the pour (with reduced motion: to the fade)
    function skip () {
        if (leaving || !t0) return;
        t0 = Math.min(t0, performance.now() - 1000 * (reduced ? CALM.out : T.pour));
    }

    function frame (now) {
        raf = requestAnimationFrame(frame);
        const t = (now - t0) / 1000, dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
        last = now;
        if (reduced) return calm(t);
        if (!leaving && t >= T.pour) pour();
        if (leaving) {                                      // the layer fades out with the last frame drawn on it
            if (intro.hold && t >= T.pour + T.release) intro.hold = false;
            if (!backed && t >= T.pour + T.back) back();
            if (t >= T.pour + T.end) finish();
            return;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, cv.width, cv.height);
        const gone = smooth(1.75, 2.05, t);                 // the sparks, once the sharp logo has taken over
        if (gone < 1) {
            sparks(t, dt);
            ctx.globalAlpha = 1 - gone;
            ctx.drawImage(trail, 0, 0);
            ctx.globalAlpha = 1;
        }
        if (t >= T.front) mark(t);
        words(t);
    }

    // The sparks: each winds in to its place along its own turn of a spiral, counter-clockwise, slowing as it comes
    // and turning from the icon's colours to white; the streaks are the frames before, faded rather than cleared.
    function sparks (t, dt) {
        const g = tctx, n = G.n, counts = G.counts.fill(0);
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = `rgba(0,0,0,${(1 - Math.exp(-dt / 0.06)).toFixed(3)})`;
        g.fillRect(0, 0, trail.width, trail.height);
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < n; i++) {
            const u = (t - G.delay[i]) / G.dur[i];
            if (u <= 0) { G.bucket[i] = -1; continue; }
            const v = u < 1 ? u : 1, near = 1 - (1 - v) ** 3, round = 1 - (1 - v) ** 2.4;
            const r = G.r1[i] + (G.r0[i] - G.r1[i]) * (1 - near), a = G.a1[i] + G.turn[i] * (1 - round);
            G.x[i] = L.cx + r * Math.cos(a);
            G.y[i] = L.cy + r * Math.sin(a);
            G.size[i] = 0.8 * G.gap * (1 + 1.8 * (1 - near) * (1 - near));      // bigger while far out, as if nearer
            const sat = Math.round((1 - smooth(0.55, 1, v)) * (SAT - 1)), lum = Math.max(0, Math.ceil(smooth(0, 0.2, v) * LUM) - 1);
            const b = (G.hue[i] * SAT + sat) * LUM + lum;
            G.bucket[i] = b;
            counts[b]++;
        }
        let at = 0;
        for (let b = 0; b < counts.length; b++) { G.start[b] = at; at += counts[b]; }
        for (let i = 0; i < n; i++) if (G.bucket[i] >= 0) G.order[G.start[G.bucket[i]]++] = i;
        let from = 0;
        for (let b = 0; b < counts.length; b++) {
            if (!counts[b]) continue;
            g.fillStyle = PALETTE[b];
            for (let j = from, end = from + counts[b]; j < end; j++) {
                const i = G.order[j], s = G.size[i];
                g.fillRect(G.x[i] - s / 2, G.y[i] - s / 2, s, s);
            }
            from += counts[b];
        }
    }

    // The mark, sharp, made up on its own canvas: its shapes, only as far across as the sparks have settled (a soft
    // edge going left to right), its dots, each clicking in as the edge passes it (a size too big, then back), and
    // the band of colour across all of it.
    function mark (t) {
        const g = sctx, M = L.M;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'source-over';
        g.clearRect(0, 0, sharp.width, sharp.height);
        g.fillStyle = '#fff';
        g.setTransform(L.k, 0, 0, L.k, L.dx - M.x, L.dy - M.y);
        for (const s of art.plain) g.fill(s.path, s.rule);
        const front = (t - T.front) / T.frontTakes;
        if (front < 1.2) {
            const x = M.left + front * M.span, edge = g.createLinearGradient(x - 0.12 * M.span, 0, x + 0.04 * M.span, 0);
            edge.addColorStop(0, 'rgba(0,0,0,1)');
            edge.addColorStop(1, 'rgba(0,0,0,0)');
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.globalCompositeOperation = 'destination-in';
            g.fillStyle = edge;
            g.fillRect(0, 0, sharp.width, sharp.height);
            g.globalCompositeOperation = 'source-over';
            g.fillStyle = '#fff';
        }
        for (const d of art.dots) {
            const since = t - (T.front + T.frontTakes * d.at);
            if (since < 0) continue;
            const grow = 1 + 0.45 * Math.exp(-10 * since) * Math.cos(16 * since);
            g.setTransform(L.k * grow, 0, 0, L.k * grow, L.dx - M.x + (1 - grow) * d.cx * L.k, L.dy - M.y + (1 - grow) * d.cy * L.k);
            for (const s of d.shapes) g.fill(s.path, s.rule);
        }
        const u = (t - T.band) / T.bandTakes;
        if (u > 0 && u < 1) {
            const e = u * u * (3 - 2 * u), w = 0.16 * M.span, c = M.p0 - w + (M.p1 - M.p0 + 2 * w) * e;
            const band = g.createLinearGradient((c - w) * TILT[0], (c - w) * TILT[1], (c + w) * TILT[0], (c + w) * TILT[1]);
            band.addColorStop(0, 'rgba(61,91,255,0)');
            band.addColorStop(0.3, 'rgba(61,91,255,0.9)');
            band.addColorStop(0.5, 'rgba(229,53,255,1)');
            band.addColorStop(0.7, 'rgba(255,61,158,0.9)');
            band.addColorStop(1, 'rgba(255,61,158,0)');
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.globalCompositeOperation = 'source-atop';
            g.fillStyle = band;
            g.fillRect(0, 0, sharp.width, sharp.height);
            g.globalCompositeOperation = 'source-over';
        }
        ctx.drawImage(sharp, M.x, M.y);
    }

    // 一粒粒 / 实验室: a character at a time, each rising a little as it comes up
    function words (t) {
        ctx.fillStyle = '#fff';
        art.cells.forEach((cell, j) => {
            const u = (t - T.words - j * T.wordGap) / T.wordTakes;
            if (u <= 0) return;
            const e = u < 1 ? 1 - (1 - u) ** 3 : 1;
            ctx.globalAlpha = Math.min(1, 1.3 * u);
            ctx.setTransform(L.k, 0, 0, L.k, L.dx, L.dy + (1 - e) * 12 * L.dpr);
            for (const s of cell) ctx.fill(s.path, s.rule);
        });
        ctx.globalAlpha = 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    // Into the fluid: the whole logo, in the icon's colours from left to right, where it is on the screen. script.js
    // adds it to the dye, and a whirlpool at its middle winds it in while the layer over it fades out.
    function pour () {
        leaving = intro.poured = true;
        layer.classList.add('out');
        if (typeof intro.pour !== 'function') return;      // no fluid to pour into (no WebGL): the logo only fades
        const f = Math.min(1, 1600 / L.vw), a = art.all;     // the picture of it: in CSS pixels, at most 1600 across
        const c = document.createElement('canvas');
        c.width = Math.round(L.vw * f);
        c.height = Math.round(L.vh * f);
        const g = c.getContext('2d');
        g.setTransform(L.s * f, 0, 0, L.s * f, L.ox * f, L.oy * f);
        g.fillStyle = '#fff';
        for (const s of art.shapes) g.fill(s.path, s.rule);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'source-in';
        const ink = g.createLinearGradient((L.ox + a.x0 * L.s) * f, 0, (L.ox + a.x1 * L.s) * f, 0);
        for (const [at, colour] of INK) ink.addColorStop(at, colour);
        g.fillStyle = ink;
        g.fillRect(0, 0, c.width, c.height);
        try {
            intro.pour(c, { x: L.cx / L.dpr / L.vw, y: L.cy / L.dpr / L.vh, core: 0.18 * (a.x1 - a.x0) * L.s / L.vh, spin: 1.4, gain: 1.15 });
        } catch (e) { console.warn('intro: pour', e); }
    }

    // reduced motion: the whole logo fades in, stays a moment and fades out with its layer
    function calm (t) {
        if (t >= CALM.out + T.out + 0.1) return finish();
        if (t >= CALM.out) {
            if (!leaving) { leaving = true; layer.classList.add('out'); intro.hold = false; back(); }
            return;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.globalAlpha = smooth(CALM.in[0], CALM.in[1], t);
        ctx.setTransform(L.k, 0, 0, L.k, L.dx, L.dy);
        ctx.fillStyle = '#fff';
        for (const s of art.shapes) ctx.fill(s.path, s.rule);
        ctx.globalAlpha = 1;
    }

    // the controls fade back in
    function back () {
        backed = true;
        const html = document.documentElement;
        html.classList.add('intro-back');
        html.classList.remove('intro');
        setTimeout(() => html.classList.remove('intro-back'), 1000);
    }

    function finish () {
        if (over) return;
        over = true;
        cancelAnimationFrame(raf);
        intro.hold = false;
        if (!backed) back();
        document.documentElement.classList.remove('intro-cover');
        if (layer) layer.remove();
        removeEventListener('resize', layout);
        removeEventListener('keydown', skip);
        intro.done = true;
    }

    // Where everything goes on this screen. The logo is as wide as most of a phone, or a little over half of a wider
    // screen, and never too tall for it; a point (x, y) of the logo is at (x * k + dx, y * k + dy) in device pixels.
    function layout () {
        const vw = innerWidth, vh = innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = trail.width = Math.round(vw * dpr);
        cv.height = trail.height = Math.round(vh * dpr);
        const a = art.all, aw = a.x1 - a.x0, ah = a.y1 - a.y0;
        const w = Math.min(vw * (vw < 700 ? 0.84 : 0.56), 1100, 0.24 * vh * aw / ah);
        const s = w / aw, ox = (vw - w) / 2 - a.x0 * s, oy = 0.47 * vh - (a.y0 + ah / 2) * s;
        L = { vw, vh, dpr, s, k: s * dpr, ox, oy, dx: ox * dpr, dy: oy * dpr,
              cx: (ox + (a.x0 + aw / 2) * s) * dpr, cy: (oy + (a.y0 + ah / 2) * s) * dpr };
        // the sharp mark's canvas: the mark's box, with room around it for the dots to grow into
        const m = art.markBox, room = Math.ceil(0.3 * (m.y1 - m.y0) * L.k);
        const x = Math.floor(m.x0 * L.k + L.dx) - room, y = Math.floor(m.y0 * L.k + L.dy) - room;
        sharp.width = Math.ceil((m.x1 - m.x0) * L.k) + 2 * room + 2;
        sharp.height = Math.ceil((m.y1 - m.y0) * L.k) + 2 * room + 2;
        const across = [[0, 0], [sharp.width, 0], [0, sharp.height], [sharp.width, sharp.height]].map(([px, py]) => px * TILT[0] + py * TILT[1]);
        L.M = { x, y, left: m.x0 * L.k + L.dx - x, span: (m.x1 - m.x0) * L.k, p0: Math.min(...across), p1: Math.max(...across) };
        if (!reduced) G = sow();
        tctx.fillStyle = '#000';
        tctx.fillRect(0, 0, trail.width, trail.height);
    }

    // A spark for every `gap` device pixels of the mark as it is drawn on this screen, about 2800 of them (1500 on a
    // phone). They all set off at once, from the two arms of a spiral galaxy around the logo's middle, out by the
    // edges of the screen, one arm in the icon's blues and violets and the other in its magentas and pinks; each
    // winds in by half a turn to a turn and a half, and those for the right end of the logo take longer.
    function sow () {
        const { k, dx, dy } = L, m = art.markBox;
        const X0 = Math.floor(m.x0 * k + dx) - 2, Y0 = Math.floor(m.y0 * k + dy) - 2;
        const W = Math.ceil((m.x1 - m.x0) * k) + 4, H = Math.ceil((m.y1 - m.y0) * k) + 4;
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.setTransform(k, 0, 0, k, dx - X0, dy - Y0);
        g.fillStyle = '#fff';
        for (const s of art.mark) g.fill(s.path, s.rule);
        const px = g.getImageData(0, 0, W, H).data;
        let inked = 0;
        for (let i = 3; i < px.length; i += 4) if (px[i] > 127) inked++;
        const gap = Math.max(1.5 * L.dpr, Math.sqrt(inked / (Math.min(L.vw, L.vh) < 600 ? 1500 : 2800)));
        const at = [];
        for (let y = gap / 2; y < H; y += gap)
            for (let x = gap / 2; x < W; x += gap)
                if (px[((y | 0) * W + (x | 0)) * 4 + 3] > 127) at.push(X0 + x, Y0 + y);
        const n = at.length / 2, F = () => new Float32Array(n);
        const S = { n, gap, r0: F(), r1: F(), a1: F(), turn: F(), delay: F(), dur: F(), x: F(), y: F(), size: F(),
                    hue: new Uint8Array(n), bucket: new Int16Array(n), order: new Uint32Array(n),
                    counts: new Uint32Array(PALETTE.length), start: new Uint32Array(PALETTE.length) };
        const random = mulberry(0x5eed);                    // the same sparks every time
        const reach = 0.5 * Math.hypot(cv.width, cv.height), left = m.x0 * k + dx, span = (m.x1 - m.x0) * k, TAU = 2 * Math.PI;
        for (let i = 0; i < n; i++) {
            const tx = at[2 * i], ty = at[2 * i + 1], arm = i & 1;
            S.r1[i] = Math.hypot(tx - L.cx, ty - L.cy);
            S.a1[i] = Math.atan2(ty - L.cy, tx - L.cx);
            S.r0[i] = S.r1[i] + reach * (0.3 + 0.85 * random());
            const from = arm * Math.PI + 2.4 * Math.log(S.r0[i] / reach) + 0.6 * (random() - 0.5);     // on its arm
            S.turn[i] = 0.9 * Math.PI + (((from - S.a1[i] - 0.9 * Math.PI) % TAU) + TAU) % TAU;
            S.delay[i] = T.grains + 0.15 * random();
            S.dur[i] = T.flight + T.spread * (tx - left) / span + 0.25 * random() - 0.075;
            const tone = Math.min(1, Math.max(0, 0.5 * random() + 0.5 * S.r0[i] / (1.6 * reach)));     // further out: further along
            S.hue[i] = Math.round((arm ? 0.5 + 0.5 * tone : 0.5 * tone) * (HUE - 1));
        }
        return S;
    }

    // The logo as shapes to fill (Path2D, in the SVG's own units) with their boxes, and what is what, read off where
    // things are: the words (一粒粒 / 实验室) are what lies right of the widest gap across the logo, and come up a
    // character at a time (a character: the shapes that overlap along a line); the mark and the wordmark (ilili lab)
    // are the rest, which the sparks draw; the mark's dots are its clusters of small squares that touch.
    function readLogo (text) {
        const svg = document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
        if (svg.localName !== 'svg') throw new Error('ilililab.svg is not an SVG');
        const holder = document.createElement('div');       // the SVG is measured in the page, unseen
        holder.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
        holder.appendChild(svg);
        document.body.appendChild(holder);
        const vb = svg.viewBox && svg.viewBox.baseVal, shapes = [];
        try {
            for (const el of svg.querySelectorAll('path, rect, polygon, polyline, circle, ellipse')) {
                const cs = getComputedStyle(el);
                if (cs.fill === 'none' || cs.display === 'none') continue;
                let m = new DOMMatrix();
                for (let n = el; n && n !== svg; n = n.parentNode) {
                    const list = n.transform && n.transform.baseVal;
                    if (list && list.numberOfItems) { const t = list.consolidate().matrix; m = new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]).multiply(m); }
                }
                if (vb && (vb.x || vb.y)) m = new DOMMatrix([1, 0, 0, 1, -vb.x, -vb.y]).multiply(m);
                const path = new Path2D();
                path.addPath(new Path2D(outline(el)), m);
                const b = el.getBBox(), xs = [], ys = [];
                for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]) {
                    const p = m.transformPoint(new DOMPoint(x, y));
                    xs.push(p.x);
                    ys.push(p.y);
                }
                shapes.push({ path, rule: cs.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
                              x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
            }
        } finally {
            holder.remove();
        }
        if (!shapes.length) throw new Error('ilililab.svg: nothing to draw');
        const all = boxOf(shapes);

        let reach = -Infinity, widest = 0, cut = Infinity;
        for (const s of [...shapes].sort((p, q) => p.x0 - q.x0)) {
            if (reach > -Infinity && s.x0 - reach > widest) { widest = s.x0 - reach; cut = s.x0; }
            reach = Math.max(reach, s.x1);
        }
        if (widest < 0.025 * (all.x1 - all.x0)) cut = Infinity;
        const mark = shapes.filter(s => s.x0 < cut), words = shapes.filter(s => s.x0 >= cut);
        const runs = (list, lo, hi) => {                    // what overlaps along one axis, in order along it
            const out = [];
            for (const s of [...list].sort((p, q) => p[lo] - q[lo])) {
                const run = out[out.length - 1];
                if (run && s[lo] < run.reach) { run.items.push(s); run.reach = Math.max(run.reach, s[hi]); }
                else out.push({ items: [s], reach: s[hi] });
            }
            return out.map(r => r.items);
        };
        const cells = [];
        for (const line of runs(words, 'y0', 'y1')) cells.push(...runs(line, 'x0', 'x1'));

        const markBox = boxOf(mark), tall = markBox.y1 - markBox.y0;
        const small = mark.filter(s => { const w = s.x1 - s.x0, h = s.y1 - s.y0; return w < 0.26 * tall && h < 0.26 * tall && w < 1.35 * h && h < 1.35 * w; });
        const touch = (p, q) => { const e = 0.15 * (p.y1 - p.y0); return p.x0 <= q.x1 + e && q.x0 <= p.x1 + e && p.y0 <= q.y1 + e && q.y0 <= p.y1 + e; };
        let clusters = [];
        for (const s of small) {
            const joined = clusters.filter(c => c.some(o => touch(o, s)));
            clusters = clusters.filter(c => !joined.includes(c)).concat([[s].concat(...joined)]);
        }
        const dots = clusters.filter(c => c.length >= 3).map(c => {
            const b = boxOf(c), cx = (b.x0 + b.x1) / 2;
            return { shapes: c, cx, cy: (b.y0 + b.y1) / 2, at: (cx - markBox.x0) / (markBox.x1 - markBox.x0) };
        });
        const dotted = new Set(dots.flatMap(d => d.shapes));
        return { shapes, all, mark, markBox, plain: mark.filter(s => !dotted.has(s)), dots, cells };
    }

    // an SVG shape's outline as path data, in its own units
    function outline (el) {
        const v = name => el[name].baseVal.value;
        switch (el.localName) {
            case 'path': return el.getAttribute('d') || '';
            case 'rect': return `M${v('x')},${v('y')}h${v('width')}v${v('height')}h${-v('width')}z`;
            case 'circle': { const r = v('r'); return `M${v('cx') - r},${v('cy')}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0z`; }
            case 'ellipse': { const rx = v('rx'), ry = v('ry'); return `M${v('cx') - rx},${v('cy')}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0z`; }
            default: return 'M' + (el.getAttribute('points') || '').trim() + (el.localName === 'polygon' ? 'z' : '');
        }
    }

    function boxOf (list) {
        return { x0: Math.min(...list.map(s => s.x0)), y0: Math.min(...list.map(s => s.y0)),
                 x1: Math.max(...list.map(s => s.x1)), y1: Math.max(...list.map(s => s.y1)) };
    }

    function smooth (e0, e1, x) {
        const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
        return u * u * (3 - 2 * u);
    }

    function hsv (h, s, v) {
        const f = n => { const k = (n + h * 6) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
        return [f(5), f(3), f(1)];
    }

    function mulberry (seed) {
        return () => {
            seed = seed + 0x6D2B79F5 | 0;
            let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
})();
