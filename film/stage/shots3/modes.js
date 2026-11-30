// Film 3, bars 15-23 (frames 2016-3311): step 3, "Pick a mode".
// f3_modes, bars 15-22, one take of the app:
//   0-38      the blue that took the page opens like doors — on Ink, the app's blue. The number 3, the headline
//   50-270    a red bracket round the row of names, top right: "the modes live here"
//   144·n     a click on the next name, on every downbeat: Rainbow, Aqua, Blink, Vortex, Kaleido, Comet, Pulse.
//             On the page the list follows, with one line about each
//   1122-1151 the screen rolls up
// f3_spec, bar 23 (the breakdown), without the app: nine plates bloom on the page like blots — the nine modes
// over this very bar, printed as ink (rendered beforehand by the f3_tile_* shots, tools/tiles.py --film 3)
(() => {
    const { E, p, lerp, clamp } = FILM, { L } = K3;
    const SX = 392, SY = 126, SW = 832, SH = SW * 9 / 16, S = SW / 1280;
    const BAR = K3.BAR, CLICKS = [1, 2, 3, 4, 5, 6, 7].map(j => j * BAR), UP = [1122, 1151];
    const HEAD = () => K3.step(3, L('选一种*画法*', 'Pick *a mode*'));
    let T = {};

    FILM.define('f3_modes', {
        start: K3.B(15), frames: 1152, preroll: 170, audio: 'audio/features3',
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            K3.begin({ step: L('第 3 步 · 选一种画法', 'Step 3 · Pick a mode'), page: 5 });
            T = { M: K3.MODES() };
            K3.mode('INK');
            T.s3 = HEAD();
            T.say = K3.t('f3-p'); K.css(T.say, { left: '76px', top: '362px', width: '300px', fontSize: '16px' });
            T.sayS = K3.lines(T.say, [L('点右上角的名字，就换一种。', 'Click a name, top right.')]);
            // the list: nine names, a red mark on the one that is playing
            T.list = K.el('div', 'f3-list'); K.css(T.list, { left: '92px', top: '404px' });
            T.mark = K.el('div', 'f3-mark', T.list);
            T.rows = T.M.map((m, i) => {
                const row = K.el('div', 'f3-ml', T.list); row.style.top = (i * 24) + 'px';
                return { row, ico: K3.icon(m.icon, 0, 0, 19, row), lab: K.el('span', '', row, m.name) };
            });
            // under the screen: the name that is playing and one line about it; how far through the nine
            T.one = T.M.map(m => { const el = K.el('div', 'f3-one'); K.css(el, { left: (SX + 2) + 'px', top: (SY + SH + 16) + 'px' }); return { el, s: K3.lines(el, [`<b>${m.name}</b><span>${m.line}</span>`]) }; });
            T.count = K.el('div', 'f3-count', null, '<i>2</i> / 9'); K.css(T.count, { right: (1280 - SX - SW + 2) + 'px', top: (SY + SH + 14) + 'px', opacity: 0 });
            T.countI = T.count.querySelector('i');
            // "the modes live here": a bracket round the row of names, and a word above the screen
            const rr = K.rowRect('.modes'), bx = SX + rr.x * S - 7, by = SY + rr.y * S - 5, bw = rr.w * S + 14, bh = rr.h * S + 10;
            T.br = K3.bracket(bx, by, bw, bh);
            T.here = K3.leader([[bx + bw * 0.5, by], [bx + bw * 0.5, SY - 16]], L('九种画法，都在这一排', 'The nine modes live in this row'), 'above');
            T.ptr = K.pointer().key(100, [1040, 170], 1);
            CLICKS.forEach((c, j) => T.ptr.key(c - 3, K.at(`.modes button[data-mode="${T.M[j + 2].key}"]`, 0, 3), j ? 30 : 40).click(c));
            T.ptr.hideFrom(1090); T.ptr.tips = false;
            T.doors = K3.doors('blue');
        },
        before (ctx, f) { const j = CLICKS.indexOf(f); if (j >= 0) K3.mode(T.M[j + 2].key); },
        after (ctx, f) {
            const g = ctx.g;
            K3.tick(g);
            T.doors.set(1 - p(f, 0, 38));
            T.s3.set(f, 6, null, g);
            K3.inout(T.sayS, f, 46, 40, 1100, 14);
            // which of the nine is playing (Ink at first: 1), and since when
            let cur = 1, since = 0;
            CLICKS.forEach((c, j) => { if (f >= c) { cur = j + 2; since = c; } });
            const gone = p(f, 1100, 1124);
            // ---- the screen: it gives a little on every click, and rolls up at the end
            const e = cur > 1 ? Math.exp(-(f - since) / 5) : 0, w = SW * (1 + 0.007 * e);
            K3.win({ x: SX - (w - SW) / 2, y: SY - (w - SW) * 9 / 32, w, r: 18, open: 1 - p(f, UP[0], UP[1], E.ioCubic) });
            // ---- the list
            T.rows.forEach((o, i) => {
                const a = 60 + i * 5, on = i === cur;
                o.row.style.opacity = (p(f, a, a + 16) * (on ? 1 : i < cur ? 0.5 : 0.3) * (1 - gone)).toFixed(3);
                K3.draw(o.ico, p(f, a + 2, a + 30));
                o.row.style.transform = `translateX(${(on ? 4 * E.outExpo(clamp((f - since) / 20)) : 0).toFixed(2)}px)`;
            });
            const y = cur === 1 ? 24 : lerp((cur - 1) * 24, cur * 24, E.outExpo(clamp((f - since) / 18)));
            K.css(T.mark, { transform: `translateY(${y.toFixed(2)}px) scale(${(1 + 0.45 * K3.kick(g, 0.09)).toFixed(3)})`, opacity: (p(f, 70, 86) * (1 - gone)).toFixed(3) });      // the mark beats with the kick
            // ---- under the screen
            T.one.forEach((o, i) => {
                if (i < 1) { K3.up(o.s, 0); return; }
                const a = i === 1 ? 52 : CLICKS[i - 2], b = i === 8 ? 1100 : CLICKS[i - 1];
                K3.inout(o.s, f, a + 2, 34, b - 12, 12);
            });
            T.countI.textContent = cur + 1;
            T.countI.style.transform = `translateY(${((1 - E.outExpo(clamp((f - since) / 16))) * (cur > 1 ? 9 : 0)).toFixed(2)}px)`;
            T.count.style.opacity = (p(f, 60, 80) * (1 - gone)).toFixed(3);
            // ---- "the modes live here"
            const hq = p(f, 50, 104), ho = p(f, 250, 272);
            T.br.set(p(hq, 0, 0.7, E.ioCubic)); T.br.svg.style.opacity = 1 - ho;
            T.here.set(hq, ho);
            T.ptr.update(f);
        },
    });

    // ---------------------------------------------------------------- the specimen sheet
    const TW = 248, GAP = (SW - 3 * TW) / 2, TH = TW * 9 / 16, PITCH = TH + 37, IN = 2, OUT = 116;
    FILM.define('f3_spec', {
        start: K3.B(23), frames: 144, boot: false, audio: 'audio/features3',
        setup () {
            K3.begin({ step: L('第 3 步 · 选一种画法', 'Step 3 · Pick a mode'), page: 6 });
            document.getElementById('win').style.display = 'none';
            T = { M: K3.MODES() };
            T.s3 = HEAD();
            T.h = K3.t('f3-h3'); K.css(T.h, { left: '76px', top: '366px' });
            T.hS = K3.lines(T.h, L(['九种画法，', '同一段音乐。'], ['Nine modes.', 'One piece of music.']));
            T.fig = K3.t('f3-fig', L('图 5 — 同一小节，各画各的', 'Fig. 5 — The same bar, nine ways')); K.css(T.fig, { left: '76px', top: '452px', opacity: 0 });
            T.tiles = T.M.map((m, i) => {
                const c = i % 3, r = Math.floor(i / 3), x = SX + c * (TW + GAP), y = SY + r * PITCH;
                const el = K.el('div', 'f3-plate'); K.css(el, { left: x + 'px', top: y + 'px', width: TW + 'px', height: TH + 'px' });
                const img = K.el('img', '', el);
                const k = K.el('div', 'f3-plate-k', null, `<small>${i + 1}</small><span class="f3-nm">${m.name}</span>`); K.css(k, { left: (x + 4) + 'px', top: (y + TH + 5) + 'px', opacity: 0 });
                return { m, img, k, a: IN + (c + r) * 4, b: OUT + (4 - c - r) * 2 };
            });
        },
        after (ctx, f) {
            K3.tick(ctx.g);
            T.s3.set(9999, 0, null, ctx.g);
            K3.inout(T.hS, f, 4, 40, OUT - 4, 14, 0.7);
            K3.fade(T.fig, p(f, 30, 50) * 0.62 * (1 - p(f, OUT - 6, OUT + 6)));
            const R = Math.hypot(TW, TH) / 2 + 2, loads = [];
            for (const t of T.tiles) {
                const src = `/out/tiles3/${t.m.key}/${String(f).padStart(4, '0')}.png`;
                if (t.img.getAttribute('src') !== src) { t.img.src = src; loads.push(t.img.decode().catch(() => {})); }
                // a blot: it spreads fast, slows, and at the end is drawn back into a point
                const q = f >= t.b ? 1 - p(f, t.b, t.b + 16, E.inCubic) : p(f, t.a, t.a + 34, E.outCubic);
                t.img.style.clipPath = `circle(${(R * q).toFixed(2)}px at 50% 50%)`;
                t.k.style.opacity = (f >= t.b ? 1 - p(f, t.b - 4, t.b + 6) : p(f, t.a + 12, t.a + 28)).toFixed(3);
            }
            return Promise.all(loads);
        },
    });

    // the plates: each mode exactly as the app ships it, over bar 23
    ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE'].forEach(mode => FILM.define('f3_tile_' + mode, {
        audio: 'audio/features3', start: K3.B(23), frames: 144, preroll: 230,
        setup () { K3.mode(mode); FILM.app.ui(false); },
    }));
})();
