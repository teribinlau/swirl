// Film 2, U01 — bars 1-6 (frames 0-719), one simulation of PULSE.
//   0-479    the kit comes in one drum at a time — kick, snare, hats — and a drum machine's display shows
//            what the app hears and what each drum does to the picture
//   480-719  title: SWIRL / 节拍，看得见。
(() => {
    const { E, p, lerp, clamp } = FILM;
    const G = {};
    const ENTER = [0, 120, 240];                 // the bars the kick, the snare and the hats come in

    FILM.define('o2', {
        audio: 'audio/features2', start: 0, frames: 720, preroll: 0,
        setup () {
            FILM.app.preset('PULSE');
            FILM.app.ui(false);
            G.seq = K.seq(K.DRUMS, 'hero');
            G.kick = K.kicker(); G.kick.set('模式 · 脉冲', 'pulse');
            G.line = K.el('div', 'o2-line', null, '<b></b><span>every drum, its own move</span>');
            G.lineS = K.chars(G.line.firstChild, '每一种鼓，都有自己的动作');
            G.title = K.el('div', 't2-title'); G.titleS = K.chars(G.title, 'SWIRL');
            G.tag = K.el('div', 't2-tag'); G.tagS = K.chars(G.tag, '节拍，看得见。');
            G.en = K.el('div', 't2-en'); G.en.textContent = 'the beat, made visible';
        },
        after (ctx, f) {
            K.place(1, 0, 0);
            // ---- the kit, one drum at a time
            const out = p(f, 474, 488, E.inCubic);
            G.seq.update(f, {
                vis: ENTER.map(e => p(f, e - 2, e + 12) * (1 - out)),
                legends: K.MOVES.PULSE.moves.map((m, i) => f >= ENTER[i] + 4 ? m : null),
                legendIn: ENTER.map(e => f - e - 6),
            });
            G.seq.root.style.transform = `translateX(-50%) translateY(${(out * 16).toFixed(2)}px)`;
            G.kick.update(f - 20, p(f, 470, 484), f);
            K.rise(G.lineS, p(f, 362, 398), 14);
            G.line.lastChild.style.opacity = p(f, 380, 396) * 0.8;
            G.line.style.opacity = 1 - p(f, 470, 482);
            // ---- title on the downbeat of bar 5, every letter thumping with the kick
            const on = f >= 480;
            G.title.style.opacity = on ? 1 : 0;
            G.titleS.forEach((s, i) => {
                const q = E.outExpo(clamp((f - 480 - i * 1.5) / 18));
                s.style.transform = `translateY(${((1 - q) * 100).toFixed(2)}%) scale(${(1 + 0.035 * K.kick(f)).toFixed(4)})`;
            });
            K.rise(G.tagS, p(f, 494, 530), 12); G.tag.style.opacity = on ? 1 : 0;
            G.en.style.opacity = p(f, 520, 540) * 0.8;
        },
    });
})();
