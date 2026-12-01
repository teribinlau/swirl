// Film 3 — "Instructions for Use": shared parts. A manual on paper (see film3.css). 100 BPM: a beat
// is 36 frames, a bar 144; the film is 40 bars, 5760 frames. Every text comes in two languages:
// window.SHOTCFG.lang ('zh', the default, or 'en') picks one for the whole render, the app's UI included.
// window.SHOTCFG.paper picks the stock the book is printed on: 'cream' (the default) or 'white'.
(() => {
    const { E, p, lerp, clamp } = FILM;
    const K3 = window.K3 = {};
    const BEAT = 36, BAR = 144, TOTAL = 40 * BAR;
    K3.BEAT = BEAT; K3.BAR = BAR; K3.TOTAL = TOTAL;
    K3.B = (bar, beat = 0) => (bar - 1) * BAR + Math.round(beat * BEAT);      // frame of bar (1-indexed) + beats, from the start of the film
    K3.lang = () => (window.SHOTCFG && window.SHOTCFG.lang) || 'zh';
    K3.paper = () => (window.SHOTCFG && window.SHOTCFG.paper) === 'white' ? 'white' : 'cream';
    // Every text the film can show is laid out once, unseen, while a shot is set up, in every face the film sets
    // type in: the fonts come in subsets by script, and a subset first needed in the middle of a shot (a caption
    // that changes, an address being typed) would arrive a frame late.
    const FACES = ['900 20px var(--serif-zh)', '700 20px var(--serif-zh)', '400 20px var(--serif-en)', 'italic 400 20px var(--serif-en)',
                   '400 16px var(--sans3)', '500 16px var(--sans3)', '600 16px var(--sans3)', '700 16px var(--sans3)',
                   "500 16px 'JetBrains Mono', monospace", 'italic 300 20px var(--num)', 'italic 400 20px var(--num)'];
    const said = new Set(['swirl.ilililab.de SWIRL 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz . , : ; ? ! · — × › / * ( ) 「」，。：？']);
    let pre = null;
    const lay = t => { for (const el of pre.children) el.appendChild(document.createTextNode(t.replace(/<[^>]+>/g, ' ') + ' ')); void pre.offsetHeight; };
    const note = t => {
        if (Array.isArray(t)) { t.forEach(note); return t; }
        if (typeof t === 'string' && !said.has(t)) { said.add(t); if (pre) lay(t); }
        return t;
    };
    K3.L = (zh, en) => note(K3.lang() === 'en' ? en : zh);
    const gfx = () => document.getElementById('gfx'), bg = () => document.getElementById('bg'), win = () => document.getElementById('win');
    K3.G = {};

    // ------------------------------------------------------------ the page
    // Once per shot, in setup(): the paper, the frame of the screen, the furniture round the page.
    // step: what the top right corner says; page: the page number.
    K3.begin = ({ step = '', page = 1 } = {}) => {
        document.body.classList.add('f3', K3.lang(), K3.paper());
        pre = K.el('div', 'f3-pre', gfx());
        for (const f of FACES) K.el('div', '', pre).style.font = f;
        for (const t of said) lay(t);
        const G = K3.G = {};
        G.grain = K.el('div', 'f3-grain', bg());
        G.frame = K.el('div', 'f3-frame', document.getElementById('world'));
        const c = G.chrome = K.el('div', 'f3-chrome', gfx(),
            `<div class="tl">SWIRL<span>${K3.L('使用说明', 'INSTRUCTIONS FOR USE')}</span></div><div class="tr">${step}</div>` +
            `<div class="bar"><i></i></div><div class="bl">swirl.ilililab.de</div><div class="br">${K3.L('第 ' + page + ' 页', 'P. ' + String(page).padStart(2, '0'))}</div>` +
            '<div class="reg" style="left:18px;top:18px"></div><div class="reg" style="right:18px;top:18px"></div><div class="reg" style="left:18px;bottom:18px"></div><div class="reg" style="right:18px;bottom:18px"></div>');
        G.bar = c.querySelector('.bar i');
        return G;
    };
    // every frame: g is the frame of the film
    K3.tick = g => { if (K3.G.bar) K3.G.bar.style.width = (100 * clamp(g / (TOTAL - 1))).toFixed(3) + '%'; };
    K3.chromeAlpha = a => { if (K3.G.chrome) K3.G.chrome.style.opacity = a; };

    // ------------------------------------------------------------ the app on the page
    // Its window: left, top and width in stage px (it is 16:9), the radius of its corners (one number, or
    // [top left, top right, bottom right, bottom left]), and how it is seen:
    //   look 'screen'  the app as it is, in a frame with a shadow (frame: how much of the frame shows)
    //   look 'ink'     its picture as ink in the paper: no frame, no edge
    // zoom, cx, cy: the window stays where it is and the app is seen closer inside it, app point (cx, cy)
    // in the middle (as far as the app's edges allow). open: how far the window has unrolled from its top
    // edge. content: how much of the app shows inside the frame (0: a blank screen).
    // clip: a clip-path in the app's own px (1280 x 720) instead of the rounded rectangle; fade: an ink
    // plate lets go of the page softly towards its edges.
    K3.W = { s: 1, tx: 0, ty: 0, ax: 0, ay: 0 };       // where the app is on the stage: its scale, its origin, and the app point at the window's top left
    K3.win = ({ x = 0, y = 0, w = 1280, r = 0, look = 'screen', frame = 1, clip = null, fade = false, alpha = 1, zoom = 1, cx = 640, cy = 360, open = 1, content = 1 }) => {
        const s = (w / 1280) * zoom, el = win(), fr = K3.G.frame;
        const vw = 1280 / zoom, vh = 720 / zoom, ax = clamp(cx - vw / 2, 0, 1280 - vw), ay = clamp(cy - vh / 2, 0, 720 - vh);
        const tx = x - ax * s, ty = y - ay * s;
        K.place(s, tx, ty); K3.W = { s, tx, ty, ax, ay };
        el.classList.toggle('ink', look === 'ink');
        const R = Array.isArray(r) ? r : [r, r, r, r], shaped = R.some(v => v > 0) || zoom > 1.0001 || open < 0.9999;
        el.style.clipPath = clip || (shaped ? `inset(${ay.toFixed(2)}px ${(1280 - ax - vw).toFixed(2)}px ${(720 - ay - vh * open).toFixed(2)}px ${ax.toFixed(2)}px round ${R.map(v => (v / s).toFixed(2) + 'px').join(' ')})` : '');
        const mask = fade ? 'radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, rgba(0,0,0,0) 100%)' : '';
        el.style.webkitMaskImage = mask; el.style.maskImage = mask;
        el.style.opacity = (alpha * content).toFixed(4);
        fr.style.opacity = look === 'ink' ? 0 : (frame * alpha * clamp(open * 8)).toFixed(4);
        fr.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
        fr.style.width = w.toFixed(2) + 'px'; fr.style.height = (w * 9 / 16 * open).toFixed(2) + 'px'; fr.style.borderRadius = R.map(v => v + 'px').join(' ');
    };
    // where a point of the app is on the stage right now, and the other way round
    K3.toStage = (ax, ay) => [K3.W.tx + ax * K3.W.s, K3.W.ty + ay * K3.W.s];
    K3.toApp = (x, y) => [(x - K3.W.tx) / K3.W.s, (y - K3.W.ty) / K3.W.s];
    // the app's own text for a key of its interface, in the film's language
    K3.tr = k => note(K3.lang() === 'en' ? k : K.zh(k));
    // what the corners of the page say
    K3.page = (step, page) => { const c = K3.G.chrome; if (!c) return; c.querySelector('.tr').textContent = step; c.querySelector('.br').textContent = K3.L('第 ' + page + ' 页', 'P. ' + String(page).padStart(2, '0')); };
    // a mode as the app ships it; Kaleido and Comet with the panel's colour gain raised, as in the second film,
    // and Smoke too (at the factory 0.41 its plumes are dim against this soundtrack)
    K3.mode = (name, extra) => {
        FILM.app.preset(name);
        const fix = { KALEIDO: { 'AUDIO.COLOR_GAIN': 1.3 }, COMET: { 'AUDIO.COLOR_GAIN': 0.9 }, SMOKE: { 'AUDIO.COLOR_GAIN': 0.9 } }[name];
        if (fix || extra) FILM.app.set(Object.assign({}, fix || {}, extra || {}));
    };

    // the nine modes in the app's own order: its key, its pictogram, the app's own name for it, one line about it
    K3.MODES = () => [
        ['SMOKE', 'm_smoke', 'Smoke', K3.L('黑白的烟，随鼓点升起。', 'Black-and-white plumes, rising on the beat.')],
        ['INK', 'm_ink', 'Ink', K3.L('靛蓝的墨，在水里化开。', 'Indigo ink, opening in water.')],
        ['RAINBOW', 'm_rainbow', 'Rainbow', K3.L('整条光谱，一起流动。', 'The whole spectrum, flowing.')],
        ['AQUA', 'm_aqua', 'Aqua', K3.L('气泡向上，像水母。', 'Bubbles rising, like jellyfish.')],
        ['BLINK', 'm_blink', 'Blink', K3.L('水滴落下，泛起涟漪。', 'Drops fall. Rings spread.')],
        ['VORTEX', 'm_vortex', 'Vortex', K3.L('一切，都卷进中心。', 'Everything, pulled to the middle.')],
        ['KALEIDO', 'm_kaleido', 'Kaleido', K3.L('六重对称的曼陀罗。', 'A six-fold mandala.')],
        ['COMET', 'm_comet', 'Comet', K3.L('拖着长尾，划过去。', 'Streaks with long tails.')],
        ['PULSE', 'm_pulse', 'Pulse', K3.L('每一下底鼓，一圈光环。', 'One ring for every kick.')],
    ].map(([key, icon, name, line]) => ({ key, icon, name: note(K3.lang() === 'en' ? name : K3.ZH[name]), line }));
    // (the app's Chinese names, for shots that run without the app)
    K3.ZH = { Smoke: '烟雾', Ink: '墨色', Rainbow: '彩虹', Aqua: '水母', Blink: '涟漪', Vortex: '漩涡', Kaleido: '万花筒', Comet: '流星', Pulse: '脉冲', Mix: '混合' };

    // ------------------------------------------------------------ type
    K3.t = (cls, html, parent) => K.el('div', 'f3-t ' + cls, parent || gfx(), html || '');
    // A headline whose pieces rise one after another out of the baseline: every character in Chinese,
    // every word in English. *like this* is set in italics (Chinese: in red). Returns the pieces.
    K3.rise = (el, text) => {
        el.innerHTML = '';
        const out = [], zh = K3.lang() === 'zh';
        text.split('*').forEach((seg, i) => {
            const em = i % 2 === 1;
            for (const u of zh ? [...seg] : seg.split(/(\s+)/)) {
                if (!u) continue;
                if (/^\s+$/.test(u)) { el.appendChild(document.createTextNode(' ')); continue; }
                const o = document.createElement('span'); o.className = 'f3-ch';
                const inner = document.createElement(em ? 'i' : 'span'); inner.textContent = u; inner.style.display = 'inline-block';
                o.appendChild(inner); el.appendChild(o); out.push(inner);
            }
        });
        return out;
    };
    // several lines, each rising as one
    K3.lines = (el, lines) => {
        el.innerHTML = '';
        return lines.map(t => { const o = K.el('span', 'f3-ln', el); const s = K.el('span', '', o, t); return s; });
    };
    // x: 0..1 through the whole entrance; each: the share of that time one piece takes. Pieces come up from below.
    // (a piece that has not begun is not there at all: where the line is set tighter than its glyphs are tall,
    // as in the wordmark, the top of a letter would still peep in under the edge it waits behind)
    K3.up = (spans, x, each = 0.55, ease = E.outExpo) => {
        const n = spans.length;
        spans.forEach((s, i) => {
            const a = n > 1 ? (i / (n - 1)) * (1 - each) : 0, q = ease(clamp((x - a) / each));
            s.style.transform = `translateY(${((1 - q) * 112).toFixed(2)}%)`;
            s.style.visibility = q > 0 ? '' : 'hidden';
        });
    };
    // ... and leave upwards
    K3.off = (spans, x, each = 0.55, ease = E.inCubic) => {
        const n = spans.length;
        spans.forEach((s, i) => {
            const a = n > 1 ? (i / (n - 1)) * (1 - each) : 0, q = ease(clamp((x - a) / each));
            s.style.transform = `translateY(${(-q * 118).toFixed(2)}%)`;
            s.style.visibility = q < 1 ? '' : 'hidden';
        });
    };
    // in over [a, a + din], out over [b, b + dout] (frames); b = null: stays
    K3.inout = (spans, f, a, din, b = null, dout = 14, each = 0.55) => {
        if (b != null && f >= b) K3.off(spans, p(f, b, b + dout), each); else K3.up(spans, p(f, a, a + din), each);
    };
    K3.rule = (x, y, w, parent) => K.css(K.el('div', 'f3-rule', parent || gfx()), { left: x + 'px', top: y + 'px', width: w + 'px', transform: 'scaleX(0)' });
    K3.grow = (rule, x) => { rule.style.transform = `scaleX(${E.outQuart(clamp(x)).toFixed(4)})`; };
    K3.fade = (el, a) => { el.style.opacity = clamp(a).toFixed(3); };

    // How much of a line is drawn, 0..1 (the line is one dash as long as itself, pushed off its start). A line not
    // begun is not there at all: with round ends, a dash of no length would still leave a dot at the far end.
    const drawn = (e, x) => { e.setAttribute('stroke-dashoffset', (1 - x).toFixed(4)); e.style.visibility = x > 0 ? '' : 'hidden'; };

    // ------------------------------------------------------------ pictograms (48 x 48, drawn as lines)
    const ICONS = {
        browser: ['M6 12 a4 4 0 0 1 4 -4 h28 a4 4 0 0 1 4 4 v24 a4 4 0 0 1 -4 4 h-28 a4 4 0 0 1 -4 -4 z', 'M6 17 h36', 'M11 12.5 h.01', 'M15 12.5 h.01', 'M19 12.5 h.01', 'M24 12.5 h13'],
        sound: ['M8 20 h6 l9 -8 v24 l-9 -8 h-6 z', 'M29 19 a7 7 0 0 1 0 10', 'M33 14 a13 13 0 0 1 0 20', 'M37 9.5 a19 19 0 0 1 0 29'],
        eye: ['M4 24 c6 -10 14 -14 20 -14 s14 4 20 14 c-6 10 -14 14 -20 14 s-14 -4 -20 -14 z', 'M24 17 a7 7 0 1 0 .01 0', 'M24 22 a2 2 0 1 0 .01 0'],
        mic: ['M24 5 a6 6 0 0 1 6 6 v11 a6 6 0 0 1 -12 0 v-11 a6 6 0 0 1 6 -6 z', 'M12 21 a12 12 0 0 0 24 0', 'M24 33 v8', 'M17 42 h14'],
        tab: ['M5 9 h38 v24 h-38 z', 'M18 41 h12', 'M24 33 v8', 'M13 22 v-2', 'M18 26 v-10', 'M23 23 v-4', 'M28 27 v-12', 'M33 24 v-6'],
        file: ['M11 5 h18 l9 9 v29 h-27 z', 'M29 5 v9 h9', 'M20 34 a3.2 3.2 0 1 0 .01 0', 'M23.2 33 v-13 l7 -2 v4'],
        box: ['M5 15 h38 v20 h-38 z', 'M13 25 a3.5 3.5 0 1 0 .01 0', 'M23 25 a3.5 3.5 0 1 0 .01 0', 'M32 22 v6', 'M37 22 v6', 'M10 35 v4', 'M38 35 v4'],
        keys: ['M4 14 h40 v22 h-40 z', 'M12 14 v22', 'M20 14 v22', 'M28 14 v22', 'M36 14 v22', 'M10 14 v12 h4 v-12', 'M18 14 v12 h4 v-12', 'M34 14 v12 h4 v-12'],
        layers: ['M24 6 l18 9 l-18 9 l-18 -9 z', 'M6 24 l18 9 l18 -9', 'M6 33 l18 9 l18 -9'],
        dice: ['M9 9 h30 v30 h-30 z', 'M16 16 h.01', 'M32 16 h.01', 'M24 24 h.01', 'M16 32 h.01', 'M32 32 h.01'],
        loop: ['M40 24 a16 16 0 1 1 -5 -11.6', 'M36 5 v8 h-8', 'M20 17 v14 l11 -7 z'],
        stage: ['M6 14 v20', 'M24 8 v32', 'M42 14 v20', 'M11 19 a7 7 0 0 1 0 10', 'M37 19 a7 7 0 0 0 0 10', 'M17 15 a12 12 0 0 1 0 18', 'M31 15 a12 12 0 0 0 0 18'],
        ball: ['M24 6 a18 18 0 1 0 .01 0', 'M14 17 a12 12 0 0 1 9 -6'],
        rings: ['M18 8 a12 12 0 1 0 .01 0', 'M30 16 a12 12 0 1 0 .01 0'],
        drop: ['M24 5 c8 10 13 17 13 24 a13 13 0 0 1 -26 0 c0 -7 5 -14 13 -24 z', 'M17 30 a7 7 0 0 0 6 7'],
        sliders: ['M6 13 h36', 'M6 24 h36', 'M6 35 h36', 'M16 9 v8', 'M31 20 v8', 'M21 31 v8'],
        globe: ['M24 5 a19 19 0 1 0 .01 0', 'M5 24 h38', 'M24 5 c-8 6 -8 32 0 38', 'M24 5 c8 6 8 32 0 38'],
        play: ['M24 5 a19 19 0 1 0 .01 0', 'M19 15 v18 l15 -9 z'],
        hand: ['M17 24 v-14 a3 3 0 0 1 6 0 v10', 'M23 20 v-2 a3 3 0 0 1 6 0 v3', 'M29 21 v-1 a3 3 0 0 1 6 0 v3', 'M35 23 a3 3 0 0 1 6 0 v8 c0 8 -5 12 -12 12 h-3 c-5 0 -8 -3 -11 -8 l-5 -9 a3 3 0 0 1 5 -3 l3 4'],
        check: ['M24 5 a19 19 0 1 0 .01 0', 'M15 25 l6 6 l12 -13'],
        // the nine modes
        m_smoke: ['M15 43 c-7 -9 7 -13 0 -21 s7 -12 0 -18', 'M25 43 c-7 -9 7 -13 0 -21 s7 -12 0 -18', 'M35 43 c-7 -9 7 -13 0 -21 s7 -12 0 -18'],
        m_ink: ['M24 5 c8 10 13 17 13 24 a13 13 0 0 1 -26 0 c0 -7 5 -14 13 -24 z', 'M17 30 a7 7 0 0 0 6 7'],
        m_rainbow: ['M5 37 a19 19 0 0 1 38 0', 'M11.5 37 a12.5 12.5 0 0 1 25 0', 'M18 37 a6 6 0 0 1 12 0'],
        m_aqua: ['M9 25 a15 15 0 0 1 30 0 z', 'M15 25 c-3 6 3 9 0 16', 'M24 25 c-3 6 3 10 0 19', 'M33 25 c-3 6 3 9 0 16'],
        m_blink: ['M24 4 v9', 'M17 27 a7 3 0 1 0 14 0 a7 3 0 1 0 -14 0', 'M10 27 a14 6.5 0 1 0 28 0 a14 6.5 0 1 0 -28 0', 'M3 27 a21 10.5 0 1 0 42 0 a21 10.5 0 1 0 -42 0'],
        m_vortex: ['M24 24 a3 3 0 0 1 6 0 a6 6 0 0 1 -12 0 a9 9 0 0 1 18 0 a12 12 0 0 1 -24 0 a15 15 0 0 1 30 0 a18 18 0 0 1 -36 0'],
        m_kaleido: ['M24 4 v40', 'M6.7 14 l34.6 20', 'M6.7 34 l34.6 -20', 'M24 12 l10.4 6 v12 l-10.4 6 l-10.4 -6 v-12 z'],
        m_comet: ['M41 14 a7 7 0 1 0 -14 0 a7 7 0 1 0 14 0', 'M28.5 18.5 l-22 22', 'M27 12 l-19 9', 'M36 20.5 l-9 19'],
        m_pulse: ['M28 24 a4 4 0 1 0 -8 0 a4 4 0 1 0 8 0', 'M35 24 a11 11 0 1 0 -22 0 a11 11 0 1 0 22 0', 'M43 24 a19 19 0 1 0 -38 0 a19 19 0 1 0 38 0'],
    };
    // an icon `size` px across with its top left at (x, y); its lines are drawn in by K3.draw
    K3.icon = (name, x, y, size = 48, parent) => {
        const svg = K.svg('svg', { class: 'f3-ico', viewBox: '0 0 48 48', width: size, height: size }, parent || gfx());
        svg.style.left = x + 'px'; svg.style.top = y + 'px';
        svg.style.setProperty('--sw', (2 * 48 / size).toFixed(3));
        const line = size < 24 ? 1.5 : 2;                  // px on the page: a small pictogram is drawn with a finer pen
        for (const d of ICONS[name]) {
            const dot = /h\.01$/.test(d);
            const e = K.svg('path', { d, pathLength: 1, 'stroke-dasharray': dot ? '' : '1 1', 'stroke-dashoffset': dot ? 0 : 1 }, svg);
            if (!dot) e.style.visibility = 'hidden';
            e.style.strokeWidth = ((dot ? 1.7 * line : line) * 48 / size).toFixed(3);
            if (dot) e.style.opacity = 0;
        }
        return svg;
    };
    K3.draw = (svg, x, each = 0.6) => {
        const ps = [...svg.querySelectorAll('path')], n = ps.length;
        ps.forEach((e, i) => {
            const a = n > 1 ? (i / (n - 1)) * (1 - each) : 0, q = E.ioCubic(clamp((x - a) / each));
            if (e.getAttribute('stroke-dasharray')) drawn(e, q); else e.style.opacity = q > 0.5 ? 1 : 0;
        });
    };
    // a free line (SVG path in stage px) that draws itself
    K3.line = (d, parent, cls = '') => {
        const svg = K.svg('svg', { class: 'f3-ico ' + cls, viewBox: '0 0 1280 720', width: 1280, height: 720 }, parent || gfx());
        svg.style.left = '0px'; svg.style.top = '0px';
        const e = K.svg('path', { d, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, svg);
        e.style.strokeWidth = 1.5; e.style.visibility = 'hidden';
        return { svg, path: e, set (x) { drawn(e, clamp(x)); } };
    };

    // a circle that draws itself, clockwise from three o'clock (two half turns: one arc cannot close on itself,
    // and an arc that nearly does has its middle wherever the last hundredth of a pixel puts it)
    K3.circle = (cx, cy, r, parent, cls) => K3.line(`M ${cx + r} ${cy} a ${r} ${r} 0 1 1 ${-2 * r} 0 a ${r} ${r} 0 1 1 ${2 * r} 0`, parent, cls);

    // ------------------------------------------------------------ sheets: a page sliding over the page
    // cover(x, from): x 0..1 how far the sheet has come in from that side ('bottom', 'top', 'left', 'right');
    // leave(x, to): how far it has gone out towards a side.
    K3.sheet = (cls = '') => {
        const el = K.el('div', 'f3-sheet ' + cls, gfx());
        const OFF = 106;                    // % of the page a sheet is away when it is out: far enough for the shadow of its edge to be out too
        el.style.transform = `translateY(${OFF}%)`;
        const axis = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] };
        return {
            el,
            cover (x, from = 'bottom', ease = E.ioCubic) { const [ax, ay] = axis[from], q = 1 - ease(clamp(x)); el.style.transform = `translate(${(ax * q * OFF).toFixed(3)}%, ${(ay * q * OFF).toFixed(3)}%)`; },
            leave (x, to = 'top', ease = E.ioCubic) { const [ax, ay] = axis[to], q = ease(clamp(x)); el.style.transform = `translate(${(ax * q * OFF).toFixed(3)}%, ${(ay * q * OFF).toFixed(3)}%)`; },
        };
    };

    // ------------------------------------------------------------ the seal
    K3.seal = (x, y, rot = -7, html = null) => {
        const el = K.el('div', 'f3-seal', gfx(), html || K3.L('说明<br>之书', 'USER&rsquo;S<br>MANUAL<br>· III ·'));
        K.css(el, { left: x + 'px', top: y + 'px', opacity: 0 });
        return { el, rot,
            // pressed at frame `at`: it comes down from a little above the page and bites
            set (f, at) {
                const q = p(f, at - 5, at, E.inCubic), after = clamp((f - at) / 10);
                el.style.opacity = f < at - 5 ? 0 : 1;
                el.style.transform = `rotate(${rot}deg) scale(${(1.45 - 0.45 * q + 0.04 * Math.sin(after * Math.PI) * (1 - after)).toFixed(4)})`;
            } };
    };
    // the page shudders a little when something lands on it at frame `at`
    K3.thud = (f, at, amp = 3) => {
        const d = f - at; if (d < 0 || d > 12) return [0, 0];
        const k = amp * Math.exp(-d / 3.5);
        return [k * Math.cos(d * 2.3), k * Math.sin(d * 3.1)];
    };

    // ------------------------------------------------------------ a step: its number, its name
    // n of 5. set(f, a, b): it arrives at frame a and starts to leave at frame b (null: it stays). The
    // number comes up from below and leaves upwards, so one step rolls into the next like a counter.
    K3.step = (n, title, parent) => {
        const root = K.el('div', 'f3-step', parent || gfx());
        const k = K.el('div', 'f3-k', root, K3.L(`第 ${n} 步 · 共 5 步`, `Step ${n} of 5`));
        const box = K.el('div', 'f3-step-num', root), num = K.el('div', 'f3-num', box, String(n));
        const h = K.el('div', 'f3-h2', root), hs = K3.rise(h, title);
        const rule = K.el('div', 'f3-rule', root);
        return { root, k, num, h, hs, rule,
            set (f, a, b = null, g = null) {
                const out = b != null && f >= b;
                K3.fade(k, out ? 1 - p(f, b, b + 12) : p(f, a + 6, a + 26));
                const q = out ? -p(f, b, b + 24, E.inCubic) : 1 - p(f, a, a + 40, E.outExpo);
                const bump = g == null || out ? 0 : 0.014 * K3.kick(g);
                num.style.transform = `translateY(${(q * 112).toFixed(2)}%) scale(${(1 + bump).toFixed(4)})`;
                num.style.visibility = Math.abs(q) < 1 ? '' : 'hidden';
                if (out) K3.off(hs, p(f, b + 2, b + 22)); else K3.up(hs, p(f, a + 14, a + 58));
                rule.style.transform = `scaleX(${(out ? 1 - p(f, b, b + 18, E.inCubic) : p(f, a + 30, a + 70, E.outQuart)).toFixed(4)})`;
            } };
    };
    // a short list of things to do: a. b. c., each ticked off when it is done.
    // set(f, [[appears, done | null], ...], out): out = the frame they all leave (null: they stay)
    K3.list = (items, x, y, gap = 44, parent) => {
        const root = K.el('div', 'f3-list', parent || gfx()); K.css(root, { left: x + 'px', top: y + 'px' });
        const rows = items.map((t, i) => {
            const row = K.el('div', 'f3-li', root); row.style.top = (i * gap) + 'px';
            K.el('span', 'f3-li-tag', row, 'abcdefg'[i] + '.'); K.el('span', 'f3-li-txt', row, t);
            const chk = K.svg('svg', { class: 'f3-ico f3-li-chk', viewBox: '0 0 20 20', width: 18, height: 18 }, row);
            const pth = K.svg('path', { d: 'M3 10.5 l4.5 4.5 l9.5 -10.5', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, chk);
            pth.style.visibility = 'hidden';
            return { row, pth };
        });
        return { root, rows,
            set (f, times, out = null) {
                rows.forEach((r, i) => {
                    const [a, done] = times[i];
                    r.row.style.opacity = (p(f, a, a + 16) * (out != null ? 1 - p(f, out + i * 3, out + 14 + i * 3) : 1)).toFixed(3);
                    r.row.style.transform = `translateX(${((1 - p(f, a, a + 26, E.outExpo)) * -16).toFixed(2)}px)`;
                    drawn(r.pth, done == null ? 0 : p(f, done, done + 14, E.outCubic));
                });
            } };
    };
    // a hairline from a thing to what is said about it. pts: stage px, from the thing to the words;
    // align: which side of the line's end the words are on. set(x, out): x 0..1 drawn, out 0..1 gone
    K3.leader = (pts, html, align = 'left', cls = 'f3-note') => {
        const ln = K3.line(pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' '));
        const pin = K.el('div', 'f3-pin'); K.css(pin, { left: pts[0][0] + 'px', top: pts[0][1] + 'px' });
        const lab = K3.t(cls, html), [ex, ey] = pts[pts.length - 1];
        K.css(lab, align === 'right' ? { right: (1280 - ex + 10) + 'px', top: (ey - 11) + 'px', textAlign: 'right' }
            : align === 'below' ? { left: (ex - 150) + 'px', top: (ey + 8) + 'px', width: '300px', textAlign: 'center' }
            : align === 'above' ? { left: (ex - 150) + 'px', bottom: (720 - ey + 8) + 'px', width: '300px', textAlign: 'center' }
            : { left: (ex + 10) + 'px', top: (ey - 11) + 'px' });
        return { ln, pin, lab,
            set (x, out = 0) {
                const o = 1 - clamp(out);
                pin.style.opacity = clamp(x * 5) * o; pin.style.transform = `scale(${E.outBack(clamp(x * 3)).toFixed(3)})`;
                ln.set(p(x, 0.12, 0.72, E.ioCubic)); ln.svg.style.opacity = o;
                lab.style.opacity = (p(x, 0.6, 1) * o).toFixed(3);
            } };
    };
    // the caption under a figure. items: [[from frame, text], ...]; set(f) shows the one that is due and fades each change in
    K3.caption = (x, y, w, items, align = 'left') => {
        const el = K3.t('f3-fig'); K.css(el, { left: x + 'px', top: y + 'px', width: w + 'px', textAlign: align, opacity: 0 });
        return { el, set (f, vis = 1) {
            let it = null; for (const q of items) if (f >= q[0]) it = q;
            if (!it) { el.style.opacity = 0; return; }
            if (el.textContent !== it[1]) el.textContent = it[1];
            el.style.opacity = (0.62 * p(f, it[0], it[0] + 16) * vis).toFixed(3);
        } };
    };
    // a line under a figure that keeps up with what is clicked: a small label, a name, a few words.
    // items: [[from frame, label, name, words], ...]; each part rises anew only when it changes
    K3.ticker = (x, y, items) => {
        const el = K.el('div', 'f3-tick'); K.css(el, { left: x + 'px', top: y + 'px' });
        const k = K.el('span', 'f3-tick-k', el), nm = K.el('span', 'f3-ln f3-tick-n', el), nmI = K.el('b', '', nm), ws = K.el('span', 'f3-ln f3-tick-w', el), wsI = K.el('span', '', ws);
        const changed = (i, col) => { let j = i; while (j > 0 && items[j - 1][col] === items[i][col]) j--; return items[j][0]; };
        return { el, set (f, vis = 1) {
            let i = -1; items.forEach((it, n) => { if (f >= it[0]) i = n; });
            el.style.opacity = i < 0 ? 0 : vis;
            if (i < 0) return;
            const it = items[i];
            if (k.textContent !== it[1]) k.textContent = it[1];
            if (nmI.textContent !== it[2]) nmI.textContent = it[2];
            if (wsI.textContent !== it[3]) wsI.textContent = it[3];
            nmI.style.transform = `translateY(${((1 - E.outExpo(clamp((f - changed(i, 2)) / 20))) * 112).toFixed(2)}%)`;
            wsI.style.transform = `translateY(${((1 - E.outExpo(clamp((f - changed(i, 3) - 4) / 30))) * 112).toFixed(2)}%)`;
            k.style.opacity = (0.6 * p(f, changed(i, 1), changed(i, 1) + 12)).toFixed(3);
        } };
    };
    // a red bracket round a part of the interface (stage px); .set(x) draws it
    K3.bracket = (x, y, w, h, r = 7) => K3.line(`M ${x + r} ${y} h ${w - 2 * r} a ${r} ${r} 0 0 1 ${r} ${r} v ${h - 2 * r} a ${r} ${r} 0 0 1 ${-r} ${r} h ${-(w - 2 * r)} a ${r} ${r} 0 0 1 ${-r} ${-r} v ${-(h - 2 * r)} a ${r} ${r} 0 0 1 ${r} ${-r}`, null, 'f3-bracket');
    // the row of the settings panel whose label is `label` (the app's English key), and its slider
    K3.ctrl = label => { const t = K3.tr(label); return [...FILM.d.querySelectorAll('#panel .ctrl')].find(c => c.textContent.trim().startsWith(t)); };
    K3.range = label => K3.ctrl(label).querySelector('input[type=range]');
    // how far down the panel an element of it is
    K3.panelTop = el => { const panel = FILM.d.getElementById('panel'); let y = 0; for (let e = el; e && e !== panel; e = e.offsetParent) y += e.offsetTop; return y; };

    // ------------------------------------------------------------ the top of a browser window
    K3.bar = () => {
        const el = K.el('div', 'f3-bar', document.getElementById('world'), '<i></i><i></i><i></i><div class="url"><span class="u"></span><span class="caret"></span></div><b class="load"></b>');
        const u = el.querySelector('.u'), caret = el.querySelector('.caret'), load = el.querySelector('.load');
        return { el, H: 34,
            // above a window at (x, y), w wide; a: how much of it is there
            place (x, y, w, a = 1) { K.css(el, { transform: `translate(${x.toFixed(2)}px, ${(y - 34).toFixed(2)}px)`, width: w.toFixed(2) + 'px', opacity: a.toFixed(3) }); el.style.clipPath = a >= 1 ? '' : `inset(0 ${((1 - E.outExpo(a)) * 50).toFixed(2)}% 0 ${((1 - E.outExpo(a)) * 50).toFixed(2)}% round 14px 14px 0 0)`; },
            // typed: how many characters of the address are in; blink: the caret shows
            url (text, typed, blink) { u.textContent = text.slice(0, typed); caret.style.opacity = blink ? 1 : 0; },
            loading (x) { load.style.width = (100 * clamp(x)).toFixed(2) + '%'; load.style.opacity = x <= 0 || x >= 1 ? 0 : 1; } };
    };

    // ------------------------------------------------------------ more ways to cover the page
    // a disc that grows from a point until it covers the page: disc(x, cx, cy); and the other way round,
    // a hole that opens in a covered page: hole(x, cx, cy)
    K3.iris = (cls = 'blue') => {
        const el = K.el('div', 'f3-sheet flat ' + cls, gfx()); el.style.transform = 'none'; el.style.clipPath = 'circle(0px at 640px 360px)';
        const far = (cx, cy) => Math.hypot(Math.max(cx, 1280 - cx), Math.max(cy, 720 - cy)) + 6;
        return { el,
            disc (x, cx = 640, cy = 360) { el.style.webkitMaskImage = ''; el.style.clipPath = `circle(${(far(cx, cy) * clamp(x)).toFixed(2)}px at ${cx}px ${cy}px)`; },
            hole (x, cx = 640, cy = 360) { this.ring(far(cx, cy) * clamp(x), cx, cy, x >= 1); },
            // the page covered but for a round hole of r px
            ring (r, cx = 640, cy = 360, gone = false) {
                el.style.clipPath = gone ? 'circle(0px at 0px 0px)' : '';
                el.style.webkitMaskImage = r <= 0 ? '' : `radial-gradient(circle at ${cx}px ${cy}px, rgba(0,0,0,0) ${r.toFixed(2)}px, #000 ${(r + 1).toFixed(2)}px)`;
            },
            far };
    };
    // two halves that close like doors (x: 0 open, 1 shut); upright: they meet on a horizontal line instead
    K3.doors = (cls = 'ink', upright = false) => {
        const a = K.el('div', 'f3-sheet flat ' + cls, gfx()), b = K.el('div', 'f3-sheet flat ' + cls, gfx());
        K.css(a, upright ? { inset: '0 0 50% 0' } : { inset: '0 50% 0 0' }); K.css(b, upright ? { inset: '50% 0 0 0' } : { inset: '0 0 0 50%' });
        const api = { a, b, set (x, ease = E.ioCubic) {
            const q = (1 - ease(clamp(x))) * 101;
            a.style.transform = upright ? `translateY(${-q}%)` : `translateX(${-q}%)`; b.style.transform = upright ? `translateY(${q}%)` : `translateX(${q}%)`;
        } };
        api.set(0); return api;
    };
    // slats that turn shut one after another (x: 0 open, 1 shut); upright: tall slats side by side.
    // from: which end starts ('start', 'end', 'middle')
    K3.blinds = (cls = 'ink', n = 8, upright = false, from = 'start', flip = false) => {
        const els = Array.from({ length: n }, (_, i) => {
            const e = K.el('div', 'f3-sheet flat ' + cls, gfx()), a = (100 * i / n).toFixed(4) + '%', b = (100 - 100 * (i + 1) / n).toFixed(4) + '%';
            K.css(e, upright ? { inset: `0 ${b} 0 ${a}` } : { inset: `${a} 0 ${b} 0` });
            e.style.transformOrigin = upright ? (flip ? '100% 50%' : '0 50%') : (flip ? '50% 100%' : '50% 0');       // flip: they hold on to their far edge
            return e;
        });
        const api = { els, set (x, each = 0.5, ease = E.ioCubic) {
            els.forEach((e, i) => {
                const k = from === 'end' ? n - 1 - i : from === 'middle' ? Math.abs(i - (n - 1) / 2) * 2 : i, a = n > 1 ? (k / (n - 1)) * (1 - each) : 0;
                const q = ease(clamp((x - a) / each));
                e.style.transform = upright ? `scaleX(${(q * 1.01).toFixed(4)})` : `scaleY(${(q * 1.01).toFixed(4)})`;
            });
        } };
        api.set(0); return api;
    };

    // ------------------------------------------------------------ the music
    // how recently the kick / the snare hit, 1 on the hit and falling off: for things that pulse with them
    const since = (list, g) => { const t = g / 60; let last = -1e9; for (const k of list) { if (k <= t + 1e-6) last = k; else break; } return t - last; };
    K3.sinceKick = g => since(FILM.meta.kicks, g) * 60;                  // frames since the last kick
    K3.kick = (g, tau = 0.12) => Math.exp(-since(FILM.meta.kicks, g) / tau);
    K3.snare = (g, tau = 0.12) => Math.exp(-since(FILM.meta.snares, g) / tau);
})();
