// Film 2, U03 — bars 23-42 (frames 2640-5039), one simulation of the app with its UI.
//   0-239     one beat, nine moves: the nine modes side by side (tiles rendered by the tile_* shots)
//   240-479   breakdown: the tiles fall away; the camera moves in on the tabs, the pointer finds 混合
//   480-959   the drop lands on the click: MIX
//   960-1439  RANDOM (set in the panel's Audio → Fluid › Trajectory); in bar 34 the pointer goes to autoplay
//   1440-2399 AUTOPLAY: a whole scene — mode, filter, material — every four bars, and on the drop
// The random picks (MIX's layers, RANDOM's modes, autoplay's scenes) are chosen for the film; when and how
// they change is the app's own doing.
(() => {
    const { E, p, lerp, clamp } = FILM;
    const S0 = FILM.bar(23);
    const TILE_FRAMES = 264;                               // bars 23-24 and the fall-away
    const MIX_LAYERS = ['VORTEX', 'COMET', 'AQUA'];
    // pickOne is asked three times: by MIX when it swaps a layer (on its sixteenth kick, the last beat of bar
    // 30), then by RANDOM for its first mode and on its eighth kick (bar 33)
    const RANDOM_PICKS = ['PULSE', 'RAINBOW', 'SMOKE'];
    const SCENES = [['AQUA', 'FROST', 'DEFAULT'], ['KALEIDO', 'HALFTONE', 'DEFAULT'], ['PULSE', 'NONE', 'CHROME']];
    const CLICK_MIX = 478, CLICK_AUTO = 1438;              // two frames before the downbeats of bars 27 and 35
    // RANDOM counts eight kicks from the frame it starts on. Started just after the analyser has called the
    // downbeat of bar 31 (frame 962), it takes that kick as its first and changes mode on the downbeat of bar 33.
    const RANDOM_ON = 963;

    // the tiles: each mode exactly as the app ships it, over bars 23-24 (tools/render_all.py --film 2 renders them first)
    K.ORDER.forEach(mode => FILM.define('tile_' + mode, {
        audio: 'audio/features2', start: S0, frames: TILE_FRAMES, preroll: 200,
        setup () { K.mode2(mode); FILM.app.ui(false); },
    }));

    // a name block, bottom-left: small line, big name that rises in when it changes, a line under it, a note
    function nameBlock () {
        const root = K.el('div', 'nb');
        const k = K.el('div', 'nb-k', root), zh = K.el('div', 'nb-zh', root), sub = K.el('div', 'nb-sub', root), desc = K.el('div', 'nb-desc', root);
        let cur = null, spans = [], since = 0;
        return {
            root,
            // at: the frame the name changed, so a block drawn from the middle of a section matches one drawn from its start
            set (kText, zhText, subHtml, descText, at) {
                if (zhText !== cur) { cur = zhText; spans = K.chars(zh, zhText); }
                since = at;
                k.textContent = kText; if (sub.innerHTML !== subHtml) sub.innerHTML = subHtml; desc.textContent = descText;
            },
            update (f, vis, g) {
                const a = f - since;
                root.style.opacity = vis;
                spans.forEach((s, i) => { const q = E.outExpo(clamp((a - i * 2.2) / 16)); s.style.transform = `translateY(${((1 - q) * 105).toFixed(2)}%)`; });
                zh.style.transform = `scale(${(1 + 0.014 * K.kick(g)).toFixed(5)})`;
                k.style.opacity = p(a, 0, 10) * 0.9;
                sub.style.opacity = p(a, 8, 22); desc.style.opacity = p(a, 14, 28) * 0.9;
            },
        };
    }

    const G = {};
    const cam = K.track(K.pose(1), [
        [262, 334, ...K.TABS(), E.ioCubic],                               // in on the tabs for the breakdown
        [480, 500, ...K.pose(1), E.outExpo],                              // out on the drop
        [1322, 1394, ...K.pose(1.6, 1180, 640), E.ioCubic],               // in on the autoplay button
        [1440, 1460, ...K.pose(1), E.outExpo],
    ]);

    FILM.define('live', {
        audio: 'audio/features2', start: S0, frames: 2400, preroll: 200,
        setup () {
            const w = FILM.w;
            FILM.app.preset('PULSE');
            FILM.app.ui(true);
            // ---- the film's picks for the app's random choices
            const C = window.SHOTCFG || {};                                     // look development: other picks
            const RIGS = w.eval('RIGS'), mixInit = RIGS.MIX.init;
            RIGS.MIX.init = () => Object.assign(mixInit(), { layers: (C.mix || MIX_LAYERS).map(n => w.newLayer(n)) });
            const pick = w.pickOne, queue = (C.random || RANDOM_PICKS).slice();
            w.pickOne = (list, not = []) => (queue.length && list.includes(queue[0]) && !not.includes(queue[0])) ? queue.shift() : pick(list, not);
            const scenes = SCENES.slice();
            w.autoplayScene = () => {
                const [mode, filter, material] = scenes.length ? scenes.shift() : SCENES[0];
                w.applyPreset(mode);
                const fs = w.eval('filterState');
                fs.name = filter;
                if (filter !== 'NONE') { [fs.intensity, fs.scale] = w.eval('AUTOPLAY_FILTERS')[filter]; if (w.isGlassFilter(filter)) w.loadGlassPreset(filter); }
                w.applyFilter();
                w.eval('config').MATERIAL = material; w.applyMaterial(); w.refreshPanel();
            };

            // ---- one beat, nine moves
            G.g9 = K.el('div', 'g9');
            const grid = K.el('div', 'g9-grid', G.g9);
            G.tiles = K.ORDER.map((mode, i) => {
                const t = K.el('div', 'g9-tile', grid, `<img><span><small>${String(i + 1).padStart(2, '0')}</small>${K.MOVES[mode].zh}</span><em></em>`);
                return { mode, t, img: t.querySelector('img'), lab: t.querySelector('span'), em: t.querySelector('em'), r: Math.floor(i / 3), c: i % 3 };
            });
            G.cap = K.el('div', 'g9-cap', G.g9, '<b></b><span>one beat · nine moves</span>');
            G.capS = K.chars(G.cap.firstChild, '同一拍，九种动作');

            // ---- breakdown, mix, random, autoplay
            G.caption = K.caption('还可以，一起来。', 'mix — two or three modes on one canvas');
            G.kick = K.kicker();
            G.shade = K.el('div', 'big-shade');
            G.nb = nameBlock();
            G.scene = K.scene();
            G.sceneNote = K.el('div', 'nb-desc'); K.css(G.sceneNote, { position: 'absolute', left: '56px', bottom: '70px', textShadow: '0 0 20px rgba(0,0,0,.7), 0 1px 2px rgba(0,0,0,.6)' });
            G.sceneNote.textContent = '每四小节，或者鼓点重新落下，换一整套';
            G.callMix = K.callout('', 'bottom');            // the tab says 混合 itself
            G.callAuto = K.callout('', 'left');
            G.ptrMix = K.pointer(); G.ptrMix.tips = false;
            G.ptrMix.key(300, [900, 300], 1).key(386, K.at('.modes button[data-mode="MIX"]', 0, 3), 70).click(CLICK_MIX).hideFrom(506);
            G.ptrAuto = K.pointer(); G.ptrAuto.tips = false;
            G.ptrAuto.key(1340, [980, 470], 1).key(1408, K.at('#autoplay-toggle', 6, 2), 60).click(CLICK_AUTO).hideFrom(1470);
        },

        before (ctx, f) {
            const w = FILM.w;
            if (f === CLICK_MIX) FILM.app.el('.modes button[data-mode="MIX"]').click();
            if (f === RANDOM_ON) w.eval("currentTrajectory = 'RANDOM'");          // 设置 › 音频 → 流体 › 轨迹 › 随机
            if (f === CLICK_AUTO) FILM.app.el('#autoplay-toggle').click();
        },

        // what is playing, for the name blocks (runs in the preroll too, so any chunk knows when a name changed)
        tick (ctx, f) {
            const w = FILM.w, S = w.eval('rigState');
            // --cfg '{"debug":true}': log how the app counts kicks around each switch (render.js prints page logs);
            // this is how RANDOM_ON and the click frames were found
            if (window.SHOTCFG && window.SHOTCFG.debug && f >= 440) {
                const R = FILM.app.audio().rhythm, A = w.eval('AUTOPLAY'), tr = w.eval('currentTrajectory');
                const st = `${tr} k=${S && S.kicks} L=${S && (S.layers ? S.layers.map(l => l.name).join('+') : S.layer ? S.layer.name : '')} auto=${A.on ? A.kicks : '-'} scene=${w.eval('currentPresetName')}/${w.eval('filterState').name}/${w.eval('config').MATERIAL}`;
                const solid = R.low.strength >= 0.85 && R.low.last !== G.dbgLast;
                if (solid) G.dbgLast = R.low.last;
                if (st !== G.dbgSt || solid) console.log(`f${f} g${S0 + f}${solid ? ' SOLID' : ''} struck=${R.low.struck} str=${R.low.strength.toFixed(2)} drop=${R.drop} ${st}`);
                G.dbgSt = st;
            }
            const tr = w.eval('currentTrajectory');
            G.now = tr === 'MIX' && S && S.layers ? S.layers.map(l => l.name)
                  : tr === 'RANDOM' && S && S.layer ? [S.layer.name] : [];
            const nk = G.now.join('+');
            if (nk !== G.nowKey) { G.nowKey = nk; G.nowSince = f; }
            const scn = [w.eval('currentPresetName'), w.eval('filterState').name, w.eval('config').MATERIAL], sk = scn.join('|');
            if (sk !== G.scnKey) { G.scnPrev = G.scnCur || null; G.scnCur = scn; G.scnKey = sk; G.scnSince = f; }
        },

        after (ctx, f) {
            const g = S0 + f, d = FILM.d;
            const [s, left, top] = cam(f);
            K.place(s, left, top);
            // ---- the app's UI: there for the clicks, gone for the pictures
            const ui = d.querySelector('.ui');
            ui.style.opacity = (f < 1300 ? 1 - p(f, 560, 580) : p(f, 1310, 1330) * (1 - p(f, 1474, 1494))).toFixed(3);

            // ---- one beat, nine moves (and the fall-away into the breakdown)
            let wait = null;
            if (f < TILE_FRAMES) {
                const beatFlash = K.flash('low', g, 8);
                const loads = [];
                G.tiles.forEach((T, i) => {
                    const inQ = E.outExpo(clamp((f - (T.r + T.c) * 2) / 12));
                    const outQ = E.inCubic(clamp((f - 240 - K.hash(i, 7) * 10) / 12));
                    T.t.style.opacity = (inQ * (1 - outQ)).toFixed(3);
                    T.t.style.transform = `scale(${(1.08 - 0.08 * inQ - 0.1 * outQ).toFixed(4)})`;
                    T.lab.style.opacity = p(f, 10 + i, 26 + i) * (1 - p(f, 236, 244));
                    T.em.style.opacity = (0.75 * beatFlash * (1 - outQ)).toFixed(3);
                    const src = `/out/tiles/${T.mode}/${String(f).padStart(4, '0')}.png`;
                    if (T.img.getAttribute('src') !== src) { T.img.src = src; loads.push(T.img.decode().catch(() => {})); }
                });
                K.rise(G.capS, p(f, 6, 34), 14);
                G.cap.lastChild.style.opacity = p(f, 20, 36) * 0.85;
                G.cap.style.opacity = 1 - p(f, 232, 244);
                G.g9.style.display = '';
                G.g9.style.background = `rgba(0,0,0,${(1 - p(f, 246, 262)).toFixed(3)})`;
                wait = Promise.all(loads);
            } else G.g9.style.display = 'none';

            // ---- breakdown: find 混合
            G.caption.update(f - 286, p(f, 462, 476));
            G.caption.root.style.display = f >= 280 && f < 480 ? '' : 'none';
            const mixBtn = FILM.app.rect('.modes button[data-mode="MIX"]');
            G.callMix.update(p(f, 340, 372) * (1 - p(f, 486, 496)), { x: mixBtn.x, y: mixBtn.y, w: mixBtn.w, h: mixBtn.h }, 4);
            G.ptrMix.update(f);

            // ---- the section line, top-left
            if (f >= 480 && f < 960) G.kick.set('混合', 'mix · two or three at once');
            else if (f >= 960 && f < 1440) G.kick.set('随机', 'random · a new mode every two bars');
            else if (f >= 1440) G.kick.set('自动播放', 'autoplay · a new scene every four bars');
            const kin = f >= 1440 ? f - 1452 : f >= 960 ? f - 966 : f - 506;
            G.kick.update(kin, f < 480 ? 1 : f < 960 ? p(f, 944, 956) : f < 1440 ? p(f, 1306, 1320) : p(f, 2380, 2396), g);
            G.kick.root.style.display = f >= 480 && !(f >= 1320 && f < 1440) ? '' : 'none';

            // ---- the name block: mix, then random
            const names = (G.now || []).map(n => K.MODE_ZH[n] || n);
            if (f >= 480 && f < 960) G.nb.set('MIX', '混合', names.join('<i>+</i>'), '两三种效果，同一块画布', 500);
            else if (f >= RANDOM_ON && f < 1440) G.nb.set('RANDOM · 随机', names[0] || '', '每两小节，换一种', '设置 › 音频 → 流体 › 轨迹 › 随机', Math.max(RANDOM_ON + 2, G.nowSince || 0));
            // the mix block leaves before MIX swaps a layer on the last beat of bar 30
            const nbVis = f < RANDOM_ON ? p(f, 500, 512) * (1 - p(f, 912, 926)) : p(f, RANDOM_ON + 2, RANDOM_ON + 12) * (1 - p(f, 1306, 1320));
            G.nb.update(f, nbVis, g); G.nb.root.style.display = nbVis > 0 ? '' : 'none';
            G.shade.style.opacity = Math.max(nbVis, f >= 1440 ? p(f, 1452, 1470) : 0) * (f < 480 ? 0 : 1);

            // ---- autoplay: find the button, then the scene card
            const auto = FILM.app.rect('#autoplay-toggle');
            G.callAuto.update(p(f, 1372, 1400) * (1 - p(f, 1444, 1454)), { x: auto.x, y: auto.y, w: auto.w, h: auto.h }, 5);
            G.ptrAuto.update(f);
            const sv = f >= 1440 ? p(f, 1446, 1458) * (1 - p(f, 2384, 2398)) : 0;
            const zhs = v => v && [K.MODE_ZH[v[0]] || v[0], K.FILTER_ZH[v[1]] || v[1], K.MATERIAL_ZH[v[2]] || v[2]];
            const first = (G.scnSince || 0) <= 1446;                 // the first scene appears, the later ones roll in
            G.scene.update(zhs(G.scnCur || ['', 'NONE', 'DEFAULT']), first ? null : zhs(G.scnPrev), G.scnSince || 0, f, sv);
            G.scene.root.style.display = sv > 0 ? '' : 'none';
            G.sceneNote.style.opacity = (f >= 1440 ? p(f, 1470, 1490) * (1 - p(f, 2384, 2398)) : 0) * 0.9;
            return wait;
        },
    });
})();
