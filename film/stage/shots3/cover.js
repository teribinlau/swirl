// Film 3, bars 1-4 (frames 0-575): the cover.
//   0-35     a blank page; a drop of ink falls and lands on beat 2
//   36-287   it splashes, and ink begins to move in the paper with the music (the app's Ink mode, seen as
//            ink); two lines of type say what this is
//   288-535  the cover: the wordmark, the title, the plate drawn into a circle, the seal on bar 4
//   536-575  the next page slides over
(() => {
    const { E, p, lerp, clamp } = FILM, { B, L } = K3;
    const LAND = 36, LOCK = B(3), SEAL = B(4), TURN = 536, END = 575;
    const CX = 928, CY = 352, R = 226;                     // the plate's circle on the cover, stage px
    let G, T = {};

    FILM.define('f3_cover', {
        start: 0, frames: 576, preroll: 0, audio: 'audio/features3',
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            G = K3.begin({ step: L('封面', 'Cover'), page: 1 });
            K3.mode('INK'); FILM.app.ui(false);
            // the drop and its splash
            T.dot = K.el('div', 'f3-dot');
            T.ring = K.el('div', 'f3-ring'); T.ring2 = K.el('div', 'f3-ring');
            T.bits = Array.from({ length: 9 }, (_, i) => ({ el: K.el('div', 'f3-dot'), a: (i / 9) * 6.2832 + 0.4 * K.hash(i, 3), d: 34 + 58 * K.hash(i, 7), s: 0.25 + 0.4 * K.hash(i, 11) }));
            // two lines that say what this is
            T.a = K3.t('f3-h1'); K.css(T.a, { left: '72px', top: '212px' });
            T.aS = K3.rise(T.a, L('这是一份*说明书*。', 'This is a *manual*'));
            T.b = K3.t('f3-h1'); K.css(T.b, { left: '72px', top: L('312px', '306px') });
            T.bS = K3.rise(T.b, L('教你*看见*声音。', 'for *seeing* sound.'));
            // the cover
            T.word = K3.t('f3-word'); K.css(T.word, { left: '64px', top: '150px' });
            T.wordS = [...'SWIRL'].map(ch => { const o = K.el('span', 'f3-ch', T.word); return K.el('span', '', o, ch); });
            T.sub = K3.t('f3-h2'); K.css(T.sub, { left: '72px', top: '352px' });
            T.subS = K3.rise(T.sub, L('使用*说明*', 'Instructions *for use*'));
            T.rule = K3.rule(72, 432, 430);
            T.body = K3.t('f3-p'); K.css(T.body, { left: '72px', top: '452px', width: '470px' });
            T.bodyS = K3.lines(T.body, L(['一共五步，大约九十秒。', '看完，就会用了。'], ['Five steps. About ninety seconds.', 'After that, you know how.']));
            T.circle = K3.line(`M ${CX + R + 8} ${CY} a ${R + 8} ${R + 8} 0 1 1 -0.01 -0.2`);
            T.fig = K3.t('f3-fig', L('图 1 — 声音，落在纸上', 'Fig. 1 — Sound, landing on paper')); K.css(T.fig, { left: (CX - 150) + 'px', top: (CY + R + 26) + 'px', width: '300px', textAlign: 'center' });
            T.seal = K3.seal(CX - R - 26, CY + R - 92, -8);
            T.sheet = K3.sheet();
        },
        before (ctx, f) {
            // where the drop lands, ink goes into the water and sinks: a dab of dye and a push, as a touch of the
            // screen would give, in the colour of the app's Ink
            if (f >= LAND && f < LAND + 14) {
                const w = FILM.w, k = 1 - (f - LAND) / 14, c = w.HSVtoRGB(0.6, 0.8, 1), y = 1 - 334 / 720, a = (window.SHOTCFG && window.SHOTCFG.dab) || [0.8, 0.38, 500, 0.36];      // dye, its radius, the push, its radius
                w.dotDye(0.5, y, { r: c.r * a[0] * k, g: c.g * a[0] * k, b: c.b * a[0] * k }, a[1]);
                w.splatPush(0.5, y, 0, -a[2] * k, a[3]);
            }
        },
        after (ctx, f) {
            const g = ctx.g;
            K3.tick(g);
            K3.chromeAlpha(p(f, 0, 24));
            // ---- the drop: it falls faster and faster, a little stretched, and is gone into its splash
            const fall = clamp((f - 10) / (LAND - 10)), y = -14 + (334 + 14) * fall * fall;
            T.dot.style.opacity = f >= 10 && f < LAND ? 1 : 0;
            T.dot.style.transform = `translate(640px, ${y.toFixed(2)}px) scale(${(1 - 0.18 * fall).toFixed(3)}, ${(1 + 0.5 * fall).toFixed(3)})`;
            const sp = (f - LAND) / 30;
            [T.ring, T.ring2].forEach((r, i) => {
                const q = clamp(sp - i * 0.22), rad = 6 + (i ? 150 : 96) * E.outCubic(q);
                K.css(r, { opacity: f < LAND || q >= 1 ? 0 : (1 - q) * (i ? 0.45 : 0.9), width: 2 * rad + 'px', height: 2 * rad + 'px', transform: `translate(${640 - rad}px, ${334 - rad}px)` });
            });
            for (const b of T.bits) {
                const q = clamp(sp * 1.15), d = b.d * E.outCubic(q), lift = -26 * Math.sin(Math.PI * Math.min(1, q)) * b.s * 2;
                b.el.style.opacity = f < LAND || q >= 1 ? 0 : 1;
                b.el.style.transform = `translate(${(640 + Math.cos(b.a) * d).toFixed(2)}px, ${(334 + Math.sin(b.a) * d * 0.55 + lift).toFixed(2)}px) scale(${(b.s * (1 - 0.7 * q)).toFixed(3)})`;
            }
            // ---- the plate: the whole page at first, then drawn into the circle of the cover
            const k = p(f, LOCK, LOCK + 54, E.ioCubic);
            const s = lerp(1, 0.78, k), rad = lerp(1500, R / 0.78, k);
            K3.win({ x: lerp(0, CX - 640 * 0.78, k), y: lerp(0, CY - 360 * 0.78, k), w: 1280 * s, look: 'ink', alpha: f < LAND ? 0 : 1,
                     clip: `circle(${rad.toFixed(2)}px at 640px 360px)` });
            // ---- what this is
            K3.inout(T.aS, f, 62, 46, LOCK - 30, 16);
            K3.inout(T.bS, f, B(2) - 6, 46, LOCK - 24, 16);
            // ---- the cover
            K3.up(T.wordS, p(f, LOCK + 6, LOCK + 62), 0.5);
            K3.up(T.subS, p(f, LOCK + 34, LOCK + 80));
            K3.grow(T.rule, p(f, LOCK + 52, LOCK + 96));
            K3.up(T.bodyS, p(f, LOCK + 62, LOCK + 110), 0.7);
            T.circle.set(p(f, LOCK + 20, LOCK + 74, E.ioCubic));
            K3.fade(T.fig, p(f, LOCK + 70, LOCK + 96));
            T.seal.set(f, SEAL);
            const [tx, ty] = K3.thud(f, SEAL, 3.2);
            document.getElementById('stage').style.transform = tx || ty ? `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)` : '';      // (the whole stage: a transform on #world alone would cut the ink off from the paper it is multiplied into)
            // ---- the next page
            T.sheet.cover(p(f, TURN, END), 'bottom');
        },
    });
})();
