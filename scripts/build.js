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

// ---- Study mode: inline the controller + styles and inject the endpoint config ----
// Everything stays in the single-file app. Study code is inert unless study mode
// is on (?study=1 / #/study), so the normal shop build is unchanged in behaviour.
const studyCss = read('src/study/study.css').toString('utf8');
const studyJs = read('src/study/study.js').toString('utf8');

// Endpoint + token come from the environment at build time (Vercel project env
// vars, or a local .env exported into the shell). They are optional: with none
// set, study mode runs fully offline and offers a facilitator CSV download.
const endpoint = process.env.STUDY_ENDPOINT || '';
const token = process.env.STUDY_TOKEN || '';
// app_build: the Vercel commit SHA if present, else today's date.
const build =
  process.env.STUDY_BUILD ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  new Date().toISOString().slice(0, 10);
const j = s => JSON.stringify(String(s)); // safe JS string literal
const envJs =
  `window.STUDY_ENDPOINT=${j(endpoint)};` +
  `window.STUDY_TOKEN=${j(token)};` +
  `window.STUDY_BUILD=${j(build)};`;

const html = read('src/index.html').toString('utf8')
  .replace('/*__FONTS__*/', () => fontCss)
  .replace('/*__STUDY_CSS__*/', () => studyCss)
  .replace('/*__STUDY_ENV__*/', () => envJs)
  .replace('/*__STUDY_JS__*/', () => studyJs);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
console.log('built dist/index.html', Math.round(html.length / 1024) + ' KB',
  endpoint ? '(study endpoint set)' : '(study offline / no endpoint)');
