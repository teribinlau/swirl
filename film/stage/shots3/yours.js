// Film 3, bars 24-30 (frames 3312-4319): step 4, "Make it yours". One take of the app, the page mirrored:
// the screen on the left, the words on the right.
//   0-60      3 rolls away; the screen slides in from the left; 4 and the headline arrive on the right
//   a. material   72 Chrome, 144 Oil, 252 back to Classic (a hairline ties each instruction to its row of the interface)
//   b. filter     288 + 36k: Halftone, ASCII, Dither, Reeded, Ripple, Pebbled, Diamond, Molten — one on every beat
//   c. settings   576 no filter, 612 Ink, 648 [+] Settings: the panel, seen close; from 740 the Base hue slider
//                 takes the ink through the colours
//   d. keep it    900 "Save as default"
//   968-1007  dark slats shut across the page
(() => {
    const { E, p, lerp, clamp } = FILM, { L } = K3;
    const SX = 64, SY = 152, SW = 776, SH = SW * 9 / 16, S = SW / 1280, COL = 884;
    const MAT = [[72, 'CHROME'], [144, 'OIL'], [252, 'DEFAULT']];
    const FIL = ['HALFTONE', 'ASCII', 'DITHER', 'REEDED', 'RIPPLE', 'PEBBLED', 'DIAMOND', 'MOLTEN'].map((n, k) => [288 + 36 * k, n]);
    const NONE = 576, INK = 612, PANEL = 648, DRAG = [740, 852], SAVE = 900, SHUT = [968, 1007];
    const FNAME = { HALFTONE: 'Halftone', ASCII: 'ASCII', DITHER: 'Dither', REEDED: 'Reeded', RIPPLE: 'Ripple', PEBBLED: 'Pebbled', DIAMOND: 'Diamond', MOLTEN: 'Molten' };
    let T = {};

    FILM.define('f3_yours', {
        start: K3.B(24), frames: 1008, preroll: 170, audio: 'audio/features3',
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            const d = FILM.d;
            K3.begin({ step: L('第 4 步 · 调成你的', 'Step 4 · Make it yours'), page: 7 });
            K3.mode('RAINBOW');
            T = {};
            T.s3 = K3.step(3, L('选一种*画法*', 'Pick *a mode*'));
            T.s4 = K3.step(4, L('调成*你的*', 'Make it *yours*')); K.css(T.s4.root, { left: COL + 'px' });
            T.list = K3.list(L(['换一种材质。', '加一层滤镜，共十二种。', '打开「设置」，细调每个参数。', '喜欢，就「保存为默认」。'],
                               ['Change the material.', 'Add a filter. There are twelve.', 'Open Settings. Tune anything.', 'Like it? Save as default.']), COL + 4, 374, 42);
            T.note = K3.t('f3-p'); K.css(T.note, { left: (COL + 4) + 'px', top: '556px', width: '320px', fontSize: '15px', opacity: 0 });
            T.note.innerHTML = L('不知道某个参数是什么？<br>把鼠标停上去，它自己会说。', 'Not sure what a control does?<br>Rest the pointer on it. It will say.');
            // brackets round the parts of the interface, and hairlines from the first two to their instructions
            const rect = (r, pad = 6) => [SX + r.x * S - pad, SY + r.y * S - pad + 1, r.w * S + 2 * pad, r.h * S + 2 * pad - 2];
            const rm = rect(K.rowRect('.materials')), rf = rect(K.rowRect('.filters')), rs = rect(FILM.app.rect('#panel-toggle'), 5);
            T.bm = K3.bracket(...rm); T.bf = K3.bracket(...rf); T.bs = K3.bracket(...rs);
            const ym = rm[1] + rm[3] / 2, yf = rf[1] + rf[3] / 2;
            T.la = K3.leader([[rm[0] + rm[2], ym], [862, ym], [862, 386], [COL - 8, 386]], '');
            T.lb = K3.leader([[rf[0] + rf[2], yf], [852, yf], [852, 428], [COL - 8, 428]], '');
            // under the screen: what has just been clicked
            const mat = L('材质', 'Material'), fil = L('滤镜', 'Filter');
            T.tick = K3.ticker(SX + 2, SY + SH + 15, [
                [40, mat, K3.tr('Classic'), L('流体本来的样子。', 'The fluid as it comes.')],
                [72, mat, K3.tr('Chrome'), L('把颜料变成流动的金属。', 'Paint, turned into liquid metal.')],
                [144, mat, K3.tr('Oil'), L('一层会变色的油光。', 'A film of oil that shifts colour.')],
                [252, mat, K3.tr('Classic'), ''],
                ...FIL.map(([at, n]) => [at, fil, K3.tr(FNAME[n]), L('一拍换一种。', 'A new one on every beat.')]),
                [NONE, fil, K3.tr('None'), ''],
                [INK, L('画法', 'Mode'), K3.tr('Ink'), ''],
                [PANEL, L('设置', 'Settings'), L('调色板 › 基础色相', 'Palette › Base hue'), L('拖动滑块，墨就换了颜色。', 'Drag the slider: the ink changes colour.')],
                [SAVE - 40, L('设置', 'Settings'), K3.tr('Save as default'), L('下次打开，还是这一套。', 'Next time, it opens like this.')],
            ]);
            // the panel: where its two stops are
            const panel = d.getElementById('panel'), max = panel.scrollHeight - panel.clientHeight;
            T.hue = K3.range('Base hue'); T.save = K3.ctrl('Save as default').querySelector('button');
            T.sHue = clamp(K3.panelTop(K3.ctrl('Base hue')) - 236, 0, max); T.sSave = clamp(K3.panelTop(T.save) - 250, 0, max);
            const mtab = m => K.at(`.materials button[data-material="${m}"]`, 0, 3), ftab = n => K.at(`.filters button[data-filter="${n}"]`, 0, 3);
            T.ptr = K.pointer().key(46, [1010, 260], 1);
            MAT.forEach(([at, m], i) => T.ptr.key(at - 3, mtab(m), i ? 30 : 24).click(at));
            FIL.forEach(([at, n], k) => T.ptr.key(at - 3, ftab(n), k ? 18 : 26).click(at));
            T.ptr.key(NONE - 3, ftab('NONE'), 26).click(NONE)
                .key(INK - 3, K.at('.modes button[data-mode="INK"]', 0, 3), 26).click(INK)
                .key(PANEL - 3, K.at('#panel-toggle', 6, 1), 28).click(PANEL)
                .key(DRAG[0] - 8, K.thumb(T.hue), 34)
                .key(DRAG[1] + 4, K.thumb(T.hue), 1)
                .key(SAVE - 3, () => { const r = T.save.getBoundingClientRect(); return [r.left + r.width * 0.5, r.top + r.height * 0.5 + 2]; }, 30).click(SAVE);
            T.ptr.tipsFrom = 716; T.ptr.tipsUntil = 858;
            T.blinds = K3.blinds('ink', 10, true);
        },

        before (ctx, f) {
            const d = FILM.d;
            for (const [at, m] of MAT) if (f === at) d.querySelector(`.materials button[data-material="${m}"]`).click();
            for (const [at, n] of FIL) if (f === at) d.querySelector(`.filters button[data-filter="${n}"]`).click();
            if (f === NONE) d.querySelector('.filters button[data-filter="NONE"]').click();
            if (f === INK) K3.mode('INK');
            if (f === PANEL) d.getElementById('panel-toggle').click();
            if (f >= PANEL) d.getElementById('panel').scrollTop = f < 856 ? T.sHue * p(f, PANEL + 12, PANEL + 58, E.ioCubic) : lerp(T.sHue, T.sSave, p(f, 858, 892, E.ioCubic));
            if (f > DRAG[0] && f <= DRAG[1]) K.setRange(T.hue, lerp(0.60, 0.03, E.ioQuad((f - DRAG[0]) / (DRAG[1] - DRAG[0]))).toFixed(3));
            if (f === SAVE) T.save.click();
        },

        after (ctx, f) {
            const g = ctx.g;
            K3.tick(g);
            T.s3.set(f, -9999, 0); T.s4.set(f, 14, null, g);
            // ---- the screen: in from the left; it gives a little on every click; close on the panel from c on
            let last = -1e9; for (const [at] of [...MAT, ...FIL, [NONE], [INK]]) if (f >= at) last = at;
            const e = Math.exp(-(f - last) / 5), w = SW * (1 + 0.006 * e), z = p(f, PANEL + 4, PANEL + 52, E.ioCubic);
            K3.win({ x: lerp(-SW - 60, SX, p(f, 10, 62, E.outExpo)) - (w - SW) / 2, y: SY - (w - SW) * 9 / 32, w, r: 18, zoom: lerp(1, 1.7, z), cx: lerp(640, 0, z), cy: lerp(360, 0, z) });
            K.panelSlide(f, PANEL);
            // ---- the instructions and what they point at
            T.list.set(f, [[34, 152], [262, 300], [590, PANEL + 8], [SAVE - 44, SAVE + 6]]);
            T.bm.set(p(f, 52, 84, E.ioCubic)); T.bm.svg.style.opacity = 1 - p(f, 262, 280);
            T.la.set(p(f, 58, 108), p(f, 262, 280));
            T.bf.set(p(f, 262, 292, E.ioCubic)); T.bf.svg.style.opacity = 1 - p(f, 566, 584);
            T.lb.set(p(f, 268, 316), p(f, 566, 584));
            T.bs.set(p(f, 592, 620, E.ioCubic)); T.bs.svg.style.opacity = 1 - p(f, PANEL + 2, PANEL + 10);
            K3.fade(T.note, p(f, 716, 746) * 0.72);
            T.tick.set(f);
            T.ptr.update(f);
            T.blinds.set(p(f, SHUT[0], SHUT[1]));
        },
    });
})();
