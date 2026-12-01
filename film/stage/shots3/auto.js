// Film 3, bars 31-35 (frames 4320-5039): step 5, "Let it play". One take of the app.
//   0-38      the dark slats open; the number 5. On the screen: Mix, with three modes on at once
//   144       a click on "autoplay": a whole new scene at once — mode, filter, material; hands off
//   432       a click on "surround": the congas of bars 34-35 answer each other left and right, and the
//             picture grows a wing on each side. Two loudspeakers above the screen show which side plays
//   672       a click on "present": the interface goes, and the screen grows until it is the whole frame
// The random picks (Mix's three modes, autoplay's scene) are chosen for the film; what they do is the app's own.
(() => {
    const { E, p, lerp, clamp } = FILM, { L } = K3;
    const SX = 440, SY = 152, SW = 776, SH = SW * 9 / 16, S = SW / 1280;
    const AUTO = 144, SURR = 432, PRESENT = 672, GROW = [680, 716];
    const C = () => window.SHOTCFG || {};
    const MIX_LAYERS = ['VORTEX', 'COMET', 'AQUA'], SCENE = ['PULSE', 'NONE', 'OIL'];
    // the congas of bars 34 and 35, in frames from the start of each bar: which side they are on
    const LEFT = [9, 18, 27, 117], RIGHT = [54, 81, 99, 126, 135];
    const hit = (list, f) => { let e = 0; for (const bar of [432, 576]) for (const t of list) { const d = f - bar - t; if (d >= 0) e = Math.max(e, Math.exp(-d / 7)); } return e; };
    let T = {};

    FILM.define('f3_auto', {
        start: K3.B(31), frames: 720, preroll: 170, audio: 'audio/features3',      // (a preroll under 3 s: Mix would change a layer on the drop into bar 31 otherwise)
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            const w = FILM.w, d = FILM.d;
            K3.begin({ step: L('第 5 步 · 让它自己玩', 'Step 5 · Let it play'), page: 8 });
            T = {};
            // ---- the film's picks for the app's random choices
            const RIGS = w.eval('RIGS'), mixInit = RIGS.MIX.init, scene = C().scene || SCENE;
            RIGS.MIX.init = () => Object.assign(mixInit(), { layers: (C().mix || MIX_LAYERS).map(n => w.newLayer(n)) });
            w.autoplayScene = () => {
                const [mode, filter, material] = scene;
                K3.mode(mode);
                const fs = w.eval('filterState');
                fs.name = filter;
                if (filter !== 'NONE') { [fs.intensity, fs.scale] = w.eval('AUTOPLAY_FILTERS')[filter]; if (w.isGlassFilter(filter)) w.loadGlassPreset(filter); }
                w.applyFilter();
                w.eval('config').MATERIAL = material; w.applyMaterial(); w.refreshPanel();
            };
            FILM.app.preset('MIX');

            T.s5 = K3.step(5, L('让它*自己玩*', 'Let it *play*'));
            T.list = K3.list(L(['混合：几种画法同台。', '自动播放：它自己换场景。', '环绕：声音在哪边，画哪边。', '展示：藏起界面，投上墙。'],
                               ['Mix: several modes at once.', 'Autoplay: it changes the scene.', 'Surround: drawn where it sounds.', 'Present: hide it all. Use a wall.']), 76, 374, 42);
            T.hand = K.el('div', 'f3-hand'); K.css(T.hand, { left: '76px', top: '552px', opacity: 0 });
            T.handI = K3.icon('hand', 0, 0, 30, T.hand); K.el('span', '', T.hand, L('现在，手可以拿开了。', 'You can take your hands off now.'));
            // brackets round the four switches
            const rect = (r, pad = 6) => [SX + r.x * S - pad, SY + r.y * S - pad + 1, r.w * S + 2 * pad, r.h * S + 2 * pad - 2];
            T.br = ['.modes button[data-mode="MIX"]', '#autoplay-toggle', '#surround-toggle', '#present-toggle'].map(sel => K3.bracket(...rect(FILM.app.rect(sel), 5), 6));
            // under the screen
            // the scene by name, the way the app's own tabs spell it: "Pulse × Oil"
            const tab = k => K3.tr(k[0] + k.slice(1).toLowerCase());
            const sceneName = [tab(scene[0]), scene[1] !== 'NONE' && tab(scene[1]), scene[2] !== 'DEFAULT' && tab(scene[2])].filter(Boolean).join(' × ');
            T.tick = K3.ticker(SX + 2, SY + SH + 15, [
                [24, L('画法', 'Mode'), K3.tr('Mix'), L('两三种画法，同时上场。', 'Two or three modes, on at once.')],
                [AUTO, L('自动播放', 'Autoplay'), sceneName, L('每隔几小节，自己换一整套。', 'Every few bars, a whole new scene.')],
                [SURR, L('环绕', 'Surround'), L('左 · 中 · 右', 'Left · middle · right'), L('声音在哪边，就画在哪边。', 'Drawn on the side it sounds from.')],
                [PRESENT - 44, L('展示', 'Present'), L('只剩画面', 'Only the picture'), L('界面全部隐藏。', 'The whole interface hides.')],
            ]);
            // the two loudspeakers above the screen
            T.spk = [0, 1].map(i => {
                const el = K.el('div', 'f3-spk'); K.css(el, { left: (i ? SX + SW - 30 : SX + 2) + 'px', top: (SY - 40) + 'px', opacity: 0 });
                const ico = K3.icon('sound', 0, 0, 28, el); if (i) ico.style.transform = 'scaleX(-1)';
                const lab = K.el('span', '', el, L(i ? '右' : '左', i ? 'RIGHT' : 'LEFT')); K.css(lab, i ? { right: '38px' } : { left: '38px' });
                return { el, ico, waves: [...ico.querySelectorAll('path')].slice(1) };
            });
            T.ptr = K.pointer().key(100, [900, 560], 1)
                .key(AUTO - 3, K.at('#autoplay-toggle', 6, 2), 34).click(AUTO).key(196, [820, 690], 34).hideFrom(190);
            T.ptr.tips = false;
            T.ptr2 = K.pointer().key(392, [900, 640], 1)
                .key(SURR - 3, K.at('#surround-toggle', 6, 2), 30).click(SURR)
                .key(PRESENT - 3, K.at('#present-toggle', 6, 2), 40).click(PRESENT).hideFrom(PRESENT + 4);
            T.ptr2.tips = false;
            T.blinds = K3.blinds('ink', 10, true, 'end', true);
            T.flash = K.el('div', 'f3-flash');
        },
        before (ctx, f) {
            const d = FILM.d;
            if (f === AUTO) d.getElementById('autoplay-toggle').click();
            if (f === SURR) d.getElementById('surround-toggle').click();
            if (f === PRESENT) d.getElementById('present-toggle').click();
        },
        after (ctx, f) {
            const g = ctx.g;
            K3.tick(g);
            T.blinds.set(1 - p(f, 0, 38));
            const out = p(f, GROW[0] - 4, GROW[0] + 12);                     // the page lets go as the screen takes over
            T.s5.set(f, 6, GROW[0] - 6, g);
            // ---- the screen; at the end it grows until it is the whole frame
            let last = -1e9; for (const at of [AUTO, SURR]) if (f >= at) last = at;
            const e = Math.exp(-(f - last) / 5), k = p(f, GROW[0], GROW[1], E.ioCubic), w = lerp(SW * (1 + 0.006 * e), 1280, k);
            K3.win({ x: lerp(SX - (w - SW) / 2 * (1 - k), 0, k), y: lerp(SY, 0, k), w, r: 18 * (1 - k), frame: 1 - k });
            K3.chromeAlpha(1 - k);
            // ---- the instructions and their switches
            T.list.set(f, [[30, 96], [112, AUTO + 4], [400, SURR + 4], [616, PRESENT + 3]], GROW[0] - 4);
            [[34, 132], [112, AUTO + 4], [402, SURR + 4], [626, PRESENT + 1]].forEach(([a, b], i) => { T.br[i].set(p(f, a, a + 28, E.ioCubic)); T.br[i].svg.style.opacity = 1 - p(f, b, b + 6); });
            K3.fade(T.hand, p(f, 200, 226) * (1 - p(f, 384, 398))); K3.draw(T.handI, p(f, 200, 250));
            T.tick.set(f, 1 - out);
            // ---- which side is playing
            T.spk.forEach((o, i) => {
                K3.fade(o.el, p(f, SURR - 14, SURR + 8) * (1 - out));
                K3.draw(o.ico, p(f, SURR - 14, SURR + 20));
                const h = hit(i ? RIGHT : LEFT, f);
                o.waves.forEach((wv, n) => { wv.style.opacity = f < SURR + 20 ? '' : (0.18 + 0.82 * clamp(h * 1.6 - n * 0.22)).toFixed(3); wv.style.stroke = h > 0.25 ? 'var(--red)' : ''; });
            });
            T.ptr.update(f); T.ptr2.update(f);
            T.flash.style.opacity = p(f, 716, 719).toFixed(3);
        },
    });
})();
