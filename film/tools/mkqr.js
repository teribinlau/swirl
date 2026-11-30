// QR codes for the end cards: stage/qr.svg (films 1 and 2: dark modules on cream, quiet zone included) and
// stage/qr3.svg (film 3: ink on nothing, so the paper shows through; the page is its quiet zone)
const QR = require('qrcode');
const fs = require('fs'), path = require('path');
const make = (file, opts) => QR.toString('https://swirl.ilililab.de', Object.assign({ type: 'svg', errorCorrectionLevel: 'M' }, opts), (e, svg) => {
    if (e) throw e;
    fs.writeFileSync(path.join(__dirname, '../stage', file), svg);
    console.log(file, svg.length, 'bytes', (svg.match(/viewBox="([^"]+)"/) || [])[1]);
});
make('qr.svg', { margin: 3, color: { dark: '#201d1d', light: '#fdfcfc' } });
make('qr3.svg', { margin: 1, color: { dark: '#1B1817', light: '#00000000' } });
