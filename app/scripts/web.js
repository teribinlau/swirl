// Copies the site (../public in the repository) into the app, for the desktop app (app/) and the mobile app
// (mobile/), which both run it from inside themselves so that it works offline.
//   node scripts/web.js <out dir>        run from the app's own folder (app/ or mobile/)
// The one thing the site fetches from elsewhere is its webfont (JetBrains Mono, from Google Fonts): the copy uses
// the same font bundled from @fontsource/jetbrains-mono instead, so the app asks no one for anything.
const fs = require('fs');
const path = require('path');

const out = path.resolve(process.argv[2] || 'www');
const site = path.resolve(__dirname, '..', '..', 'public');
const WEIGHTS = [400, 500, 700];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const name of fs.readdirSync(site)) {
    if (name.startsWith('.')) continue;
    fs.cpSync(path.join(site, name), path.join(out, name), { recursive: true });
}

// the webfont: the @font-face rules of the weights the page uses, with their woff2 files (every browser engine the
// apps run on reads woff2, so the woff fallbacks are left out)
const pkg = path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json', { paths: [process.cwd()] }));
fs.mkdirSync(path.join(out, 'fonts', 'files'), { recursive: true });
let css = '/* JetBrains Mono (SIL Open Font License 1.1), from @fontsource/jetbrains-mono */\n';
for (const w of WEIGHTS) {
    const rules = fs.readFileSync(path.join(pkg, `${w}.css`), 'utf8')
        .replace(/, url\(\.\/files\/[^)]+\.woff\) format\('woff'\)/g, '');
    for (const m of rules.matchAll(/url\(\.\/files\/([^)]+\.woff2)\)/g)) fs.copyFileSync(path.join(pkg, 'files', m[1]), path.join(out, 'fonts', 'files', m[1]));
    css += rules + '\n';
}
fs.writeFileSync(path.join(out, 'fonts', 'jetbrains-mono.css'), css);
fs.copyFileSync(path.join(pkg, 'LICENSE'), path.join(out, 'fonts', 'LICENSE-JetBrains-Mono.txt'));

// ... and the page points at it. If the site ever loads its fonts another way, stop here rather than ship an app that
// quietly reaches out to Google.
const index = path.join(out, 'index.html');
let html = fs.readFileSync(index, 'utf8');
const before = html;
html = html.replace(/\s*<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>/g, '');
html = html.replace(/<link href="https:\/\/fonts\.googleapis\.com\/css2\?family=JetBrains\+Mono[^"]*" rel="stylesheet">/, '<link href="./fonts/jetbrains-mono.css" rel="stylesheet">');
if (html === before || /fonts\.(googleapis|gstatic)\.com/.test(html)) {
    console.error('scripts/web.js: the page no longer loads JetBrains Mono from Google Fonts the way this script expects; update it');
    process.exit(1);
}
fs.writeFileSync(index, html);

const files = [];
(function walk (d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name)); })(out);
const bytes = files.reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(`web: ${path.relative(process.cwd(), out) || '.'} ← public/ (${files.length} files, ${(bytes / 1048576).toFixed(1)} MB, fonts bundled)`);
