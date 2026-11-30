// SWIRL film 2 — extra graphics: a drum machine's step display fed by the app's own rhythm analyser,
// a mode tag, a scene card for autoplay. Pure functions of the frame, like kit.js.
(() => {
    const { E, p, lerp, clamp } = FILM;

    // ------------------------------------------------------------ what the app hears
    // FILM.hits (tools/rhythm_eval.js --hits): for each range, [frame, strength] of every hit the app's
    // rhythm analyser calls in this soundtrack, on the frame it calls it. The film shows these, so the
    // display and the app's picture answer the same hits.
    const STEP = FILM.BAR / 16;                                  // 7.5 frames
    const stepOf = f => Math.round((f - 1) / STEP);              // a hit is called about a frame after it sounds
    K.hitsIn = (key, a, b) => {                                  // hits of a range with a <= frame <= b
        const h = (FILM.hits && FILM.hits[key]) || [];
        let lo = 0, hi = h.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (h[m][0] < a) lo = m + 1; else hi = m; }
        const out = [];
        for (let i = lo; i < h.length && h[i][0] <= b; i++) out.push(h[i]);
        return out;
    };
    // envelope 1 -> 0 after the latest hit of a range up to frame g (decay in frames)
    K.flash = (key, g, decay = 7) => { const h = K.hitsIn(key, g - 60, g); return h.length ? Math.exp(-(g - h[h.length - 1][0]) / decay) : 0; };

    // ------------------------------------------------------------ step sequencer
    // rows: [{ key: 'low', zh: '底鼓', en: 'KICK' }, ...]. One bar of sixteen steps per row, lit where
    // the app heard a hit; the step under the playhead is outlined. A lit step stays lit, fading, until
    // the playhead comes round to it again, so the display always shows the last bar's pattern.
    K.seq = (rows, cls = '') => {
        const root = K.el('div', 'seq ' + cls);
        K.el('div', 'seq-shade', root);
        const R = rows.map(r => {
            const row = K.el('div', 'seq-row', root);
            const lab = K.el('div', 'seq-lab', row, `<b>${r.zh}</b><small>${r.en}</small>`);
            const box = K.el('div', 'seq-cells', row);
            const cells = [...Array(16)].map((_, s) => K.el('i', s % 4 === 0 ? 'beat' : '', box));
            const leg = K.el('div', 'seq-leg', row, '<span></span>');
            return Object.assign({}, r, { row, lab, cells, leg, span: leg.firstChild, text: null, since: 0 });
        });
        return {
            root, rows: R,
            // g: global frame; o.vis: per-row visibility 0..1; o.legends: per-row text (null hides it);
            // o.legendIn: frames since the legends were set (for their entrance)
            update (g, o = {}) {
                const P = Math.floor(g / STEP);
                R.forEach((r, i) => {
                    const vis = o.vis ? o.vis[i] : 1;
                    r.row.style.opacity = vis;
                    r.row.style.transform = `translateY(${((1 - E.outCubic(clamp(vis))) * 10).toFixed(2)}px)`;
                    const lit = new Array(16).fill(null);
                    for (const [f, st] of K.hitsIn(r.key, g - FILM.BAR - 12, g)) {
                        const s = stepOf(f);
                        if (s <= P - 16 || vis <= 0) continue;
                        const k = ((s % 16) + 16) % 16;
                        if (!lit[k] || lit[k][0] < f) lit[k] = [f, st, s];
                    }
                    let flash = 0;
                    r.cells.forEach((c, k) => {
                        const now = k === ((P % 16) + 16) % 16;
                        c.classList.toggle('now', now);
                        const L = lit[k];
                        if (!L) { c.style.background = ''; c.style.boxShadow = ''; c.style.transform = ''; return; }
                        const [f, st, s] = L, age = g - f, fl = Math.exp(-age / 6);
                        const mem = 1 - 0.55 * clamp((P - s) / 15);                  // fades as the bar goes by
                        const a = clamp(0.4 + 0.5 * Math.min(1, st)) * mem;
                        flash = Math.max(flash, fl * Math.min(1, st + 0.2));
                        c.style.background = `rgba(253,252,252,${Math.max(a, fl).toFixed(3)})`;
                        c.style.boxShadow = fl > 0.02 ? `0 0 ${(14 * fl).toFixed(1)}px rgba(253,252,252,${(0.85 * fl).toFixed(3)})` : '';
                        c.style.transform = `scale(${(1 + 0.3 * fl).toFixed(3)})`;
                    });
                    r.lab.style.opacity = (0.62 + 0.38 * flash).toFixed(3);
                    const text = o.legends ? o.legends[i] : null;
                    if (text !== r.text) { r.text = text; r.span.textContent = text || ''; }
                    // o.legendIn: frames since the legends came in (staggered by row), or one count per row
                    const li = Array.isArray(o.legendIn) ? o.legendIn[i] : o.legendIn == null ? 1e9 : o.legendIn - i * 3;
                    const q = E.outCubic(clamp(li / 14));
                    r.leg.style.opacity = (text ? q * (0.6 + 0.4 * flash) : 0).toFixed(3);
                    r.span.style.transform = `translateX(${((1 - q) * -10 + 4 * flash).toFixed(2)}px)`;
                });
            },
        };
    };
    K.DRUMS = [{ key: 'low', zh: '底鼓', en: 'KICK' }, { key: 'snare', zh: '军鼓', en: 'SNARE' }, { key: 'high', zh: '镲', en: 'HATS' }];

    // ------------------------------------------------------------ what each mode does with each drum
    // (from the comments on the rigs in public/script.js)
    K.MOVES = {
        SMOKE:   { zh: '烟雾',   desc: '舞台烟机，跟着鼓点喷发',   moves: ['中央烟柱冲起', '两侧烟柱', '内侧小喷口'] },
        INK:     { zh: '墨色',   desc: '音乐在湿纸上写字',         moves: ['一笔竖', '横向一划', '墨点'] },
        RAINBOW: { zh: '彩虹',   desc: '光，和一面棱镜',           moves: ['升起一道彩虹', '白光穿过棱镜', '闪光'] },
        AQUA:    { zh: '水母',   desc: '收缩，滑行，一起上浮',     moves: ['整群收缩上浮', '闪光、转向', '浮游生物'] },
        BLINK:   { zh: '涟漪',   desc: '夜里，雨落在静水上',       moves: ['落点和涟漪', '对侧落点', '小水滴'] },
        VORTEX:  { zh: '漩涡',   desc: '每一拍，多一条旋臂',       moves: ['新旋臂，核心搏动', '核心闪耀', '星星'] },
        KALEIDO: { zh: '万花筒', desc: '一拍画一圈的曼陀罗',       moves: ['一圈花瓣，由内向外', '向内折的花瓣', '边缘闪光'] },
        COMET:   { zh: '流星',   desc: '一场流星雨',               moves: ['亮流星，逐拍换轨', '末端爆开的流星', '短火花'] },
        PULSE:   { zh: '脉冲',   desc: '正面看一只喇叭',           moves: ['圆环向外推出', '圆环从边缘收拢', '小涟漪'] },
    };
    K.ORDER = ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE'];
    // The modes are shown as the app ships them, except two that are mostly black between their hits and
    // read as nothing on a screen: for those the film turns up the panel's colour gain (音频 → 流体 › 颜色增益).
    K.LOOK2 = { KALEIDO: { 'AUDIO.COLOR_GAIN': 1.3 }, COMET: { 'AUDIO.COLOR_GAIN': 0.9 } };
    K.mode2 = mode => { FILM.app.preset(mode); FILM.app.set(Object.assign({ 'AUDIO.COLOR_GAIN': 0.41 }, K.LOOK2[mode] || {})); };
    K.FILTER_ZH = { NONE: '无', FROST: '磨砂', DREAM: '梦境', GRAIN: '颗粒', VIGNETTE: '暗角', HALFTONE: '半调', ASCII: '字符画', DITHER: '抖动',
                    REEDED: '凹槽', RIPPLE: '波纹', PEBBLED: '鹅卵石', DIAMOND: '菱形', MOLTEN: '熔融' };
    K.MATERIAL_ZH = { DEFAULT: '默认', CHROME: '液态铬', OIL: '油膜' };
    K.MODE_ZH = Object.assign({ MIX: '混合' }, ...K.ORDER.map(m => ({ [m]: K.MOVES[m].zh })));

    // ------------------------------------------------------------ kicker: a small line of type with a rule
    // ("模式 · 脉冲  PULSE"), top-left
    K.kicker = (cls = '') => {
        const root = K.el('div', 'kicker ' + cls);
        const a = K.el('b', '', root), rule = K.el('i', '', root), b = K.el('span', '', root);
        let cur = null, spans = [];
        return {
            root,
            set (zh, en) { if (cur === zh + en) return; cur = zh + en; spans = K.chars(a, zh); b.textContent = en || ''; },
            update (t, out = 0, frame = 0) {
                root.style.opacity = 1 - E.inCubic(clamp(out));
                K.rise(spans, p(t, 0, 22), 10);
                rule.style.transform = `scaleX(${p(t, 6, 30, E.outExpo)})`;
                b.style.opacity = p(t, 12, 26) * 0.85;
            },
        };
    };

    // ------------------------------------------------------------ scene card: mode x filter x material
    // Three reels that roll to a new value when the scene changes (autoplay).
    K.scene = () => {
        const root = K.el('div', 'scene');
        const names = ['模式', '滤镜', '材质'];
        const cells = names.map((n, i) => {
            if (i) K.el('div', 'scene-x', root, '×');
            const c = K.el('div', 'scene-cell', root, `<small>${n}</small><div class="reel"><b></b><b></b></div>`);
            const [b0, b1] = c.querySelectorAll('b');
            return { c, b0, b1 };
        });
        return {
            root,
            // cur / prev: three strings each (prev null: nothing to roll away from); since: the frame the scene
            // changed; f: this frame; vis: 0..1. A reel only rolls if its own value changed.
            update (cur, prev, since, f, vis = 1) {
                root.style.opacity = vis;
                cells.forEach((c, i) => {
                    const moved = !prev || prev[i] !== cur[i];
                    c.b1.textContent = cur[i]; c.b0.textContent = moved && prev ? prev[i] : '';
                    const q = moved ? E.outExpo(clamp((f - since - i * 3) / 16)) : 1;
                    c.b0.style.transform = `translateY(${(-q * 100).toFixed(2)}%)`; c.b0.style.opacity = 1 - q;
                    c.b1.style.transform = `translateY(${((1 - q) * 100).toFixed(2)}%)`; c.b1.style.opacity = q;
                });
            },
        };
    };
})();
