// Film 2, U02 — bars 7-22 (frames 720-2639). Eight modes, two bars each, a cut on every second
// downbeat; each its own pre-rolled simulation of the mode exactly as the app ships it. The display in
// the corner keeps showing what the app hears, and next to each drum, what this mode does with it.
(() => {
    const { E, p, lerp, clamp } = FILM;
    const S0 = FILM.bar(7), SLOT = 240;
    const TOUR = ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET'];
    FILM.TOUR = TOUR;

    function build () {
        const G = {};
        G.big = K.big();
        G.seq = K.seq(K.DRUMS, 'mini');
        G.kick = K.kicker(); G.kick.set('九种模式，九套舞步', 'nine modes · nine routines');
        return G;
    }
    function draw (G, L) {                       // L: frame of the tour, 0..1919
        const i = Math.floor(L / SLOT), mode = TOUR[i], a = L - i * SLOT, g = S0 + L, M = K.MOVES[mode];
        K.place(1, 0, 0);
        G.big.set(mode, K.ORDER.indexOf(mode) + 1, 9, M.zh, mode, M.desc);
        G.big.update(a, g, 1);
        G.seq.update(g, { vis: [0, 1, 2].map(k => p(L, k * 3, k * 3 + 14)), legends: M.moves, legendIn: a - 3 });
        G.kick.update(L - 6, p(L, 204, 226), g);
    }

    TOUR.forEach((mode, i) => {
        let G;
        FILM.define('tour' + (i + 1), {
            audio: 'audio/features2', start: S0 + i * SLOT, frames: SLOT, preroll: 200,
            setup () { K.mode2(mode); FILM.app.ui(false); G = build(); },
            after (ctx, f) { draw(G, i * SLOT + f); },
        });
    });
})();
