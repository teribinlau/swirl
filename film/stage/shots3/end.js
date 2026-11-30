// Film 3, bars 36-40 (frames 5040-5759): the finale and the back cover.
// Finale (bars 36-37): the app is the whole frame, in Present mode (no interface), with autoplay and Surround
// on as step 5 left them. On bar 37 autoplay changes the whole scene by itself, as it does every sixteen kicks.
//   0-12      the flash of the cut clears
//   40-236    "The rest is up to the music."
//   244-272   paper closes in from all sides, until the picture is a disc where the back cover has its plate
//   272-286   the light in the disc goes out
// Back cover (bars 38-40), on paper:
//   288       the last chord: ink blooms in the plate (the app's Ink mode on a clean sheet, as on the cover)
//   296-540   the wordmark, "Now you.", the address and the code to scan, the five steps once more
//   432       the seal (bar 39)
//   612       a drop of ink falls and lands as the full stop after the wordmark (bar 40, beat 2) — the way it began
// The two scenes are the film's picks; when the second one comes is the app's own doing (its kick counter is
// set as if autoplay had been on since bar 32, where step 5 switched it on).
(() => {
    const { E, p, lerp, clamp } = FILM, { L } = K3;
    const C = () => window.SHOTCFG || {};
    const SCENES = [['KALEIDO', 'NONE', 'CHROME'], ['RAINBOW', 'NONE', 'OIL']];
    const CLOSE = [244, 272], DARK = [272, 285], INK = 286, CARD = 288, SEAL = K3.BAR * 3, LAND = K3.BAR * 4 + 36;
    const PX = 962, PY = 322, PR = 170, PS = 0.62, PA = 256;        // the plate of the back cover: its middle, its radius, the app's scale in it, and the app's height at its middle
                                                                    // (Ink runs down from the top edge: the plate looks at the upper part of the picture)
    let T = {};

    FILM.define('f3_end', {
        start: K3.B(36), frames: 720, preroll: 200, audio: 'audio/features3',
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            const w = FILM.w, d = FILM.d;
            K3.begin({ step: L('封底', 'Back cover'), page: 9 });
            T = {};
            const scenes = (C().scenes || SCENES).slice();
            w.autoplayScene = () => {
                const [mode, filter, material] = scenes.length ? scenes.shift() : SCENES[1];
                K3.mode(mode);
                const fs = w.eval('filterState');
                fs.name = filter;
                if (filter !== 'NONE') { [fs.intensity, fs.scale] = w.eval('AUTOPLAY_FILTERS')[filter]; if (w.isGlassFilter(filter)) w.loadGlassPreset(filter); }
                w.applyFilter();
                w.eval('config').MATERIAL = material; w.applyMaterial(); w.refreshPanel();
            };
            d.getElementById('autoplay-toggle').click();            // the first scene, at once
            if (C().surround !== false) d.getElementById('surround-toggle').click();
            d.getElementById('present-toggle').click();

            // ---- the finale: words over the picture
            T.k = K3.t('f3-k f3-onpic', L('展示模式 · 界面已隐藏 · 画面自己换', 'Present mode · no interface · it changes the scene itself')); K.css(T.k, { left: '76px', top: '508px', opacity: 0 });
            T.h = K3.t('f3-h1 f3-onpic'); K.css(T.h, { left: '72px', top: L('532px', '528px') });
            T.hS = K3.rise(T.h, L('剩下的，交给*音乐*。', 'The rest is up to *the music*.'));
            T.iris = K3.iris(''); T.dark = K3.iris('');

            // ---- the back cover
            T.word = K3.t('f3-word'); K.css(T.word, { left: '64px', top: '104px' });
            T.wordS = [...'SWIRL'].map(ch => { const o = K.el('span', 'f3-ch', T.word); return K.el('span', '', o, ch); });
            T.base = K.el('span', '', T.word); K.css(T.base, { display: 'inline-block', width: '0', height: '0' });      // sits on the wordmark's baseline, after its last letter
            T.now = K3.t('f3-h2'); K.css(T.now, { left: '72px', top: '288px' });
            T.nowS = K3.rise(T.now, L('现在，*你来*', 'Now, *you* play'));
            T.rule = K3.rule(72, 362, 430);
            T.qr = K.el('img', 'f3-qr'); T.qr.src = '/stage/qr3.svg'; K.css(T.qr, { left: '66px', top: '378px', opacity: 0 });
            T.url = K3.t('f3-mono'); K.css(T.url, { left: '188px', top: '400px', fontSize: '25px' });
            T.sub = K3.t('f3-p', L('扫码，或者输入网址。<br>免费，不用安装，打开就能用。', 'Scan it, or type it.<br>Free. Nothing to install. It runs in the browser.')); K.css(T.sub, { left: '188px', top: '436px', fontSize: '14.5px', opacity: 0 });
            T.rule2 = K3.rule(72, 536, 610);
            const STEPS = L(['打开网页', '给它声音', '选一种画法', '调成你的', '让它自己玩'], ['Open the page', 'Feed it sound', 'Pick a mode', 'Make it yours', 'Let it play']);
            T.steps = STEPS.map((s, i) => { const el = K.el('div', 'f3-recap', null, `<i>${i + 1}</i><span>${s}</span>`); K.css(el, { left: (72 + i * 123) + 'px', top: '552px', opacity: 0 }); return el; });
            T.ring = K3.line(`M ${PX + PR + 8} ${PY} a ${PR + 8} ${PR + 8} 0 1 1 -0.01 -0.2`);
            T.fig = K3.t('f3-fig', L('图 6 — 最后一个和弦，落在纸上', 'Fig. 6 — The last chord, landing on paper')); K.css(T.fig, { left: (PX - 170) + 'px', top: (PY + PR + 24) + 'px', width: '340px', textAlign: 'center', opacity: 0 });
            T.seal = K3.seal(PX - PR - 34, PY + PR - 96, -8, L('玩得<br>开心', 'HAVE<br>FUN<br>· III ·'));
            // the drop that lands as the full stop
            T.dot = K.el('div', 'f3-dot'); T.spl = K.el('div', 'f3-ring');
            T.flash = K.el('div', 'f3-flash');
        },
        before (ctx, f) {
            const w = FILM.w, d = FILM.d;
            if (f === 0) { const A = w.eval('AUTOPLAY'); A.kicks = C().kicks != null ? C().kicks : 10; A.since = 12; }
            if (f === INK) {                                         // a clean sheet, and the app's Ink
                w.setAutoplay(false); w.setSurround(false);
                const fs = w.eval('filterState'); fs.name = 'NONE'; w.applyFilter();
                w.eval('config').MATERIAL = 'DEFAULT'; w.applyMaterial();
                // the last chord is all there is: its ink stays on the page, and keeps drifting after the music has gone
                K3.mode('INK', Object.assign({ 'config.DENSITY_DISSIPATION': 0.14, 'AUDIO.COLOR_GAIN': 1.2, 'config.VELOCITY_DISSIPATION': 0.04, 'config.CURL': 14 }, C().plate || {}));
                FILM.resetFluid(31);
            }
        },
        tick (ctx, f) {
            if (C().debug && f >= -2) { const w = FILM.w, A = w.eval('AUTOPLAY'), R = FILM.app.audio().rhythm; const st = `kicks=${A.kicks} scene=${w.eval('currentPresetName')}/${w.eval('config').MATERIAL}`; if (st !== T.dbg) { T.dbg = st; console.log(`f${f} ${st} low=${R.low.strength.toFixed(2)}`); } }
        },
        after (ctx, f) {
            const g = ctx.g, card = f >= INK;
            K3.tick(g);
            K3.chromeAlpha(p(f, CARD + 6, CARD + 40));
            T.flash.style.opacity = (1 - p(f, 0, 14, E.outCubic)).toFixed(3);
            // ---- the picture: the whole frame, then the plate
            if (!card) K3.win({ x: 0, y: 0, w: 1280, frame: 0 });
            else K3.win({ x: PX - 640 * PS, y: PY - PA * PS, w: 1280 * PS, look: 'ink', clip: `circle(${(PR / PS).toFixed(2)}px at 640px ${PA}px)` });
            T.iris.ring(lerp(T.iris.far(PX, PY), PR, p(f, CLOSE[0], CLOSE[1], E.ioCubic)), PX, PY, f < CLOSE[0] || card);
            T.dark.disc(1, PX, PY); T.dark.el.style.clipPath = `circle(${PR + 1}px at ${PX}px ${PY}px)`; T.dark.el.style.opacity = card ? 0 : p(f, DARK[0], DARK[1]).toFixed(3);
            // ---- the finale's words
            K3.fade(T.k, p(f, 40, 64) * (1 - p(f, 224, 238)));
            K3.inout(T.hS, f, 44, 50, 222, 18);
            // ---- the back cover
            K3.up(T.wordS, p(f, CARD + 8, CARD + 66), 0.5);
            K3.up(T.nowS, p(f, CARD + 44, CARD + 92));
            K3.grow(T.rule, p(f, CARD + 66, CARD + 110));
            const qq = p(f, CARD + 84, CARD + 116, E.outCubic); K.css(T.qr, { opacity: qq.toFixed(3), transform: `translateY(${((1 - qq) * 10).toFixed(2)}px)` });
            const URL = 'swirl.ilililab.de', typed = Math.round(p(f, CARD + 92, CARD + 134) * URL.length);
            T.url.textContent = URL.slice(0, typed);
            K3.fade(T.sub, p(f, CARD + 126, CARD + 150) * 0.78);
            T.ring.set(p(f, CARD + 4, CARD + 60, E.ioCubic)); T.ring.svg.style.opacity = card ? 1 : 0;
            K3.fade(T.fig, p(f, CARD + 70, CARD + 96) * 0.62);
            T.seal.set(f, SEAL);
            const [tx, ty] = K3.thud(f, SEAL, 3.2);
            document.getElementById('stage').style.transform = tx || ty ? `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)` : '';
            K3.grow(T.rule2, p(f, SEAL + 10, SEAL + 60));
            T.steps.forEach((el, i) => { const a = SEAL + 22 + i * 13, q = p(f, a, a + 26, E.outExpo); K.css(el, { opacity: p(f, a, a + 14).toFixed(3), transform: `translateY(${((1 - q) * 12).toFixed(2)}px)` }); });
            // ---- the full stop after the wordmark: a drop that falls faster and faster and stays where it lands
            const r = T.base.getBoundingClientRect(), dx = r.left + 22, dy = r.bottom - 12, D = 1.75;
            const fall = clamp((f - (LAND - 26)) / 26), y = f >= LAND ? dy : -24 + (dy + 24) * fall * fall, sq = f >= LAND ? Math.exp(-(f - LAND) / 4) : 0;
            T.dot.style.opacity = f >= LAND - 26 ? 1 : 0;
            T.dot.style.transform = `translate(${dx.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(D * (f >= LAND ? 1 : 1 - 0.18 * fall) * (1 + 0.45 * sq)).toFixed(3)}, ${(D * (f >= LAND ? 1 : 1 + 0.5 * fall) * (1 - 0.35 * sq)).toFixed(3)})`;
            const sp = clamp((f - LAND) / 32), rad = 9 + 62 * E.outCubic(sp);
            K.css(T.spl, { opacity: f < LAND || sp >= 1 ? 0 : ((1 - sp) * 0.8).toFixed(3), width: 2 * rad + 'px', height: 2 * rad + 'px', transform: `translate(${(dx - rad).toFixed(2)}px, ${(dy - rad).toFixed(2)}px)` });
        },
    });
})();
