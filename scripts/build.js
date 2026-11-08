// Build step: inline the web fonts into the single-file app so it runs offline
// with no network requests. Reads src/index.html, writes dist/index.html.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p));

function faces(family, dir, weights) {
  return weights.map(w => {
    const b64 = read(`node_modules/@fontsource/${dir}/files/${dir}-latin-${w}-normal.woff2`).toString('base64');
    return `@font-face{font-family:${family};font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
  }).join('\n');
}

const fontCss = [
  faces('Roboto', 'roboto', [400, 500, 700]),
  faces('"Atkinson Hyperlegible"', 'atkinson-hyperlegible', [400, 700]),
].join('\n');

const html = read('src/index.html').toString('utf8').replace('/*__FONTS__*/', () => fontCss);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('built dist/index.html', Math.round(html.length / 1024) + ' KB');
