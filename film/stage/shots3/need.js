// Film 3, bars 5-6 (frames 576-863): "You will need". Three things, the way a manual lists what is in the box:
// a browser, some sound, a pair of eyes. The sound is alive: the app's Pulse mode, seen as ink in a circle.
//   0-71     the heading; A, a browser
//   72-143   B, some sound
//   144-215  C, a pair of eyes
//   216-249  the footnote
//   250-287  a red sheet comes across from the right
(() => {
    const { E, p, lerp, clamp } = FILM, { B, L } = K3;
    const CY = 372, R = 112, XS = [272, 640, 1008];
    let G, T = {};

    FILM.define('f3_need', {
        start: K3.B(5), frames: 288, preroll: 150, audio: 'audio/features3',
        get bootOptions () { return { lang: K3.lang() }; },
        setup () {
            G = K3.begin({ step: L('开始之前', 'Before you start'), page: 2 });
            K3.mode('PULSE'); FILM.app.ui(false);
            T.k = K3.t('f3-k', L('开始之前', 'Before you start')); K.css(T.k, { left: '72px', top: '96px' });
            T.h = K3.t('f3-h2'); K.css(T.h, { left: '72px', top: '116px' });
            T.hS = K3.rise(T.h, L('你*需要*：', 'You *will* need'));
            const items = [
                { icon: 'browser', name: L('一个浏览器', 'A browser'), note: L('电脑、手机、平板都行。', 'On a laptop, a phone, a tablet.') },
                { icon: null, name: L('一点声音', 'Some sound'), note: L('音乐、说话、拍手，都可以。', 'Music. Talking. Clapping. Anything.') },
                { icon: 'eye', name: L('一双眼睛', 'A pair of eyes'), note: L('或者一面墙，加一台投影。', 'Or a wall and a projector.') },
            ];
            T.items = items.map((it, i) => {
                const cx = XS[i], o = {};
                o.ring = K3.line(`M ${cx + R} ${CY} a ${R} ${R} 0 1 1 -0.01 -0.2`);
                o.tag = K3.t('f3-num', 'ABC'[i]); K.css(o.tag, { left: (cx - R - 10) + 'px', top: (CY - R - 40) + 'px', fontSize: '64px' });
                if (it.icon) o.icon = K3.icon(it.icon, cx - 50, CY - 50, 100);
                o.name = K3.t('f3-h3'); K.css(o.name, { left: (cx - 160) + 'px', top: (CY + R + 28) + 'px', width: '320px', textAlign: 'center' });
                o.nameS = K3.lines(o.name, [it.name]);
                o.note = K3.t('f3-p', it.note); K.css(o.note, { left: (cx - 160) + 'px', top: (CY + R + 72) + 'px', width: '320px', textAlign: 'center', fontSize: '16px', opacity: 0 });
                return o;
            });
            T.foot = K3.t('f3-fig', L('* 不含电池。也用不着。', '* Batteries not included. None required.')); K.css(T.foot, { left: '72px', top: '634px', opacity: 0 });
            T.sheet = K3.sheet('red flat');
        },
        after (ctx, f) {
            K3.tick(ctx.g);
            K3.up(T.hS, p(f, 2, 44));
            K3.fade(T.k, p(f, 0, 20));
            T.items.forEach((o, i) => {
                const a = 8 + i * 72;
                o.ring.set(p(f, a, a + 34, E.ioCubic));
                K3.fade(o.tag, p(f, a + 4, a + 18)); o.tag.style.transform = `translateY(${(1 - p(f, a + 4, a + 30, E.outExpo)) * 16}px)`;
                if (o.icon) K3.draw(o.icon, p(f, a + 12, a + 54));
                K3.up(o.nameS, p(f, a + 22, a + 58));
                K3.fade(o.note, p(f, a + 36, a + 60) * 0.78);
            });
            // B is the sound itself: rings going out on every kick, in ink
            const s = 0.42, a = 8 + 72;
            K3.win({ x: XS[1] - 640 * s, y: CY - 360 * s, w: 1280 * s, look: 'ink', alpha: p(f, a + 6, a + 30), clip: `circle(${((R - 3) / s).toFixed(1)}px at 640px 360px)` });
            K3.fade(T.foot, p(f, 216, 236));
            T.sheet.cover(p(f, 250, 287), 'right');
        },
    });
})();
