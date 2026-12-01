// Film 3, bars 7-14 (frames 864-2015): steps 1 and 2, one take of the app.
// Step 1, "Open the page" (bars 7-10)
//   0-34      the red sheet of the page before goes off to the left; the number 1, the headline
//   44-140    a browser window unrolls on the page; the address types itself
//   144       return: the page loads — the app's own first page, where a source is chosen
//   252       a click on "Microphone"; the browser asks
//   288       a click on "Allow": the page clears and the fluid starts (the app's default mode, Smoke)
//   336-540   the green light: it is listening
// Step 2, "Feed it sound" (bars 11-14)
//   548-610   1 rolls over to 2; the browser's bar folds away
//   612-800   five kinds of source, each with a cable into the screen; a bead runs down the live ones on every kick
//   864       [+] Settings: the mixer, seen close. 972: "+ File", a second source. 1012: its fader
//   1112-1151 a blue disc grows out of the screen and takes the page
(() => {
    const { E, p, lerp, clamp } = FILM, { L } = K3;
    const SX = 440, SY = 152, SW = 776, SH = SW * 9 / 16, S = SW / 1280;          // the screen on the page
    const LOAD = 144, MIC = 252, ALLOW = 288, ROLL = 548, STEP2 = 576, PANEL = 864, ADD = 972, DRAG = [1012, 1052], WIPE = [1112, 1151];
    const URL = 'swirl.ilililab.de';
    let T = {};

    FILM.define('f3_start', {
        start: K3.B(7), frames: 1152, preroll: 0, audio: 'audio/features3',
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            const w = FILM.w, d = FILM.d;
            K3.begin({ step: L('第 1 步 · 打开网页', 'Step 1 · Open the page'), page: 3 });
            K3.mode('SMOKE');
            // a first visit: the chooser is up and nothing is listening yet
            w.__showSourceOverlay();
            d.getElementById('mic-label').textContent = K3.tr('OFF'); d.getElementById('mic-dot').classList.remove('active');
            T.overlay = d.getElementById('overlay');

            T.s1 = K3.step(1, L('打开*网页*', 'Open *the page*'));
            T.s2 = K3.step(2, L('给它*声音*', 'Feed it *sound*'));
            T.list = K3.list(L(['输入网址，回车。', '点「麦克风」。', '浏览器来问，点「允许」。'], ['Type the address. Press return.', 'Click Microphone.', 'The browser asks. Say Allow.']), 76, 374, 42);
            T.note = K3.t('f3-p'); K.css(T.note, { left: '76px', top: '520px', width: '330px', fontSize: '15px', opacity: 0 });
            T.note.innerHTML = L('不用下载，不用注册。<br>电脑、手机都能开。', 'Nothing to install. No account.<br>Works on a laptop or a phone.');
            T.bar = K3.bar();
            T.cap = K3.caption(SX + 2, SY + SH + 17, 520, [
                [LOAD + 10, L('图 2 — 第一次打开：先选一种音源', 'Fig. 2 — First visit: choose a source')],
                [ALLOW + 6, L('图 3 — 默认的画法：烟雾', 'Fig. 3 — The default mode: Smoke')],
                [PANEL + 20, L('图 4 — 设置 › 音源：一路一个推子', 'Fig. 4 — Settings › Sources: a fader each')]]);
            // the browser asks for the microphone: inside the window, under the pointer
            T.ask = K.el('div', 'f3-ask', document.getElementById('inapp'),
                `<small>${URL}</small>${L('想使用你的麦克风', 'wants to use your microphone')}<div class="row"><span class="btn no">${L('不允许', 'Block')}</span><span class="btn yes">${L('允许', 'Allow')}</span></div>`);
            T.yes = T.ask.querySelector('.yes');
            // the green light, bottom right of the app
            const dot = FILM.app.rect('#mic-dot'), gx = SX + dot.cx * S, gy = SY + dot.cy * S;
            T.green = K3.leader([[gx, gy + 11], [gx, SY + SH + 26]], L('绿灯亮了：它在听。', 'Green light: it is listening.'), 'right');

            // ---- step 2: five kinds of source, each with a cable into the screen
            T.body2 = K3.t('f3-p'); K.css(T.body2, { left: '76px', top: '362px', width: '340px' });
            T.body2S = K3.lines(T.body2, [L('它听见什么，就画什么。', 'Whatever it hears, it draws.')]);
            T.body3 = K3.t('f3-p'); K.css(T.body3, { left: '76px', top: '362px', width: '340px' });
            T.body3S = K3.lines(T.body3, [L('可以同时接几路，各有各的推子。', 'Several at once. A fader for each.')]);
            const SRC = [['mic', L('麦克风', 'Microphone')], ['tab', L('标签页 / 系统声音', 'A tab / system audio')], ['file', L('音频文件', 'An audio file')], ['box', L('声卡 / 乐器', 'Audio interface')], ['keys', L('MIDI 乐器', 'MIDI instrument')]];
            T.src = SRC.map(([icon, label], i) => {
                const y = 420 + i * 37, row = K.el('div', 'f3-src'); K.css(row, { left: '76px', top: y + 'px' });
                const ico = K3.icon(icon, 0, 0, 26, row), lab = K.el('span', '', row, label), on = K.el('em', '', row);
                const y1 = y + 13, y2 = SY + 262 + i * 30;
                const cable = K3.line(`M 292 ${y1} C 356 ${y1}, 372 ${y2}, ${SX - 8} ${y2}`, null, 'f3-cable');
                const plug = K.el('div', 'f3-plug'); K.css(plug, { left: SX + 'px', top: y2 + 'px', opacity: 0 });
                return { row, ico, lab, on, cable, plug, bead: K.el('div', 'f3-bead'), len: cable.path.getTotalLength(), a: 612 + i * 36 };
            });

            // ---- the pointer: one for each visit to the window
            T.ptr = K.pointer()
                .key(176, [880, 590], 1)
                .key(MIC - 8, () => { const r = FILM.app.rect('.src-btn[data-source="mic"]'); return [r.x + 84, r.y + r.h / 2 + 4]; }, 52).click(MIC)
                .key(ALLOW - 5, () => { const r = T.yes.getBoundingClientRect(); return K3.toApp(r.left + r.width / 2 + 4, r.top + r.height / 2 + 4); }, 22).click(ALLOW)
                .key(350, [1010, 470], 40).hideFrom(392);
            T.ptr.tips = false;
            T.ptr2 = K.pointer()
                .key(PANEL - 44, [420, 300], 1)
                .key(PANEL - 3, K.at('#panel-toggle', 6, 1), 36).click(PANEL)
                .key(ADD - 3, () => { const b = d.querySelectorAll('.mixer-add-btn')[2], r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2 + 2]; }, 44).click(ADD)
                .key(DRAG[0] - 3, () => { const fd = d.querySelectorAll('.mixer-fader')[1]; return fd ? K.thumb(fd)() : [140, 378]; }, 26);
            T.ptr2.tips = false;

            T.sheet = K3.sheet('red flat');
            T.iris = K3.iris('blue');
        },

        before (ctx, f) {
            const w = FILM.w, d = FILM.d;
            if (f === ALLOW) {                                    // the microphone is on
                T.overlay.classList.add('hidden');
                w.__audio.onSourcesChanged();
                FILM.resetFluid(2025);
            }
            if (f === PANEL) d.getElementById('panel-toggle').click();
            if (f >= PANEL) d.getElementById('panel').scrollTop = 40 * p(f, PANEL + 4, PANEL + 52, E.ioCubic);
            if (f === ADD) { const a = w.__audio; a._registerSource({ kind: 'file', node: a.ctx.createGain(), label: 'FILE: LATE-NIGHT-MIX.MP3' }); }
            if (f > DRAG[0] && f <= DRAG[1]) { const fd = d.querySelectorAll('.mixer-fader')[1]; if (fd) K.setRange(fd, lerp(1, 0.58, E.ioCubic((f - DRAG[0]) / (DRAG[1] - DRAG[0]))).toFixed(2)); }
        },

        after (ctx, f) {
            const g = ctx.g;
            K3.tick(g);
            T.sheet.leave(p(f, 0, 34), 'left');
            const two = f >= STEP2; if (T.two !== two) { T.two = two; K3.page(two ? L('第 2 步 · 给它声音', 'Step 2 · Feed it sound') : L('第 1 步 · 打开网页', 'Step 1 · Open the page'), two ? 4 : 3); }
            T.s1.set(f, 4, ROLL, g); T.s2.set(f, ROLL + 20, null, g);

            // ---- the window: unrolls blank, loads, and from step 2 on is a plain screen
            // it comes closer to the chooser while a source is picked, and to the mixer in step 2
            const fold = p(f, ROLL, ROLL + 28, E.ioCubic), zc = p(f, LOAD + 16, LOAD + 60, E.ioCubic) * (1 - p(f, ALLOW + 2, ALLOW + 54, E.ioCubic)), zp = p(f, PANEL + 4, PANEL + 52, E.ioCubic);
            K3.win({ x: SX, y: SY, w: SW, r: [18 * fold, 18 * fold, 18, 18], open: p(f, 70, 116, E.ioCubic), content: p(f, LOAD + 6, LOAD + 20),
                     zoom: 1 + 0.5 * zc + 0.7 * zp, cx: lerp(640, 0, zp), cy: lerp(lerp(360, 330, zc), 0, zp) });
            T.bar.place(SX, SY, SW, p(f, 44, 80) * (1 - fold));
            const typed = Math.round(p(f, 86, 138) * URL.length);
            T.bar.url(URL, typed, f >= 80 && f < LOAD && (typed < URL.length || Math.floor(f / 18) % 2 === 0));
            T.bar.loading(p(f, LOAD, LOAD + 22, E.outCubic));
            T.overlay.style.opacity = f < ALLOW ? 1 : 1 - p(f, ALLOW, ALLOW + 24, E.ioQuad);          // the app's own 0.4 s
            K.panelSlide(f, PANEL);
            // the browser's question hangs from the top left corner of the window, the same size however close the app is
            const aq = p(f, MIC + 4, MIC + 22, E.outBack) * (1 - p(f, ALLOW + 2, ALLOW + 8)), W = K3.W, k = 0.63 / W.s;
            K.css(T.ask, { left: (W.ax + 14 / W.s).toFixed(2) + 'px', top: (W.ay + 12 / W.s).toFixed(2) + 'px', opacity: clamp(aq * 2.5).toFixed(3),
                           transform: `translateY(${((1 - aq) * -12 / W.s).toFixed(2)}px) scale(${(k * (0.92 + 0.08 * aq)).toFixed(4)})` });
            T.yes.classList.toggle('film-press', f >= ALLOW - 1 && f < ALLOW + 8);

            // ---- step 1 on the page
            T.list.set(f, [[60, LOAD + 4], [176, MIC + 3], [MIC + 12, ALLOW + 3]], ROLL - 8);
            K3.fade(T.note, p(f, 300, 330) * 0.7 * (1 - p(f, ROLL - 12, ROLL)));
            T.cap.set(f);
            T.green.set(p(f, 336, 384), p(f, ROLL - 12, ROLL + 4));

            // ---- step 2 on the page
            K3.inout(T.body2S, f, ROLL + 50, 40, PANEL + 8, 14);
            K3.up(T.body3S, p(f, PANEL + 24, PANEL + 64));
            const beat = K3.sinceKick(g);
            T.src.forEach((o, i) => {
                const a = o.a, live = i === 0 || (i === 2 && f >= ADD), since = i === 2 ? f - ADD : f - a - 40;
                o.row.style.opacity = (p(f, a, a + 14) * (live ? 1 : 0.6)).toFixed(3);
                o.row.style.transform = `translateX(${((1 - p(f, a, a + 26, E.outExpo)) * -14).toFixed(2)}px)`;
                K3.draw(o.ico, p(f, a + 2, a + 34));
                o.lab.style.opacity = p(f, a + 8, a + 24).toFixed(3);
                o.cable.set(p(f, a + 10, a + 46, E.ioCubic));
                o.cable.svg.style.opacity = live ? 1 : 0.34; o.cable.path.style.strokeWidth = live ? 1.9 : 1.2;
                o.plug.style.opacity = (p(f, a + 40, a + 48) * (live ? 1 : 0.4)).toFixed(3);
                o.on.style.transform = `scale(${live ? E.outBack(clamp(since / 14)).toFixed(3) : 0})`;
                // a bead down the cable on every kick
                const q = beat / 15, show = live && f >= a + 46 && q < 1;
                o.bead.style.opacity = show ? 1 : 0;
                if (show) { const pt = o.cable.path.getPointAtLength(o.len * E.ioQuad(q)); o.bead.style.transform = `translate(${pt.x.toFixed(2)}px, ${pt.y.toFixed(2)}px) scale(${(1 - 0.35 * q).toFixed(3)})`; }
            });

            T.ptr.update(f); T.ptr2.update(f);
            T.iris.disc(p(f, WIPE[0], WIPE[1], E.inQuad), SX + SW / 2, SY + SH / 2);
        },
    });
})();
