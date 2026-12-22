const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const directory = __dirname;
const read = filename => fs.readFileSync(path.join(directory, filename), 'utf8');

function inlineStyles(source) {
  return source.replace(/<link rel="stylesheet" href="([a-z.-]+)">/g, (_, filename) => `<style>\n${read(`dist/${filename}`)}\n</style>`);
}

function inlineScripts(source) {
  return source.replace(/<script defer src="([a-z.-]+)"><\/script>/g, (_, filename) => `<script>document.addEventListener('DOMContentLoaded', () => {\n${read(`dist/${filename}`).replace(/<\/script/gi, '<\\/script')}\n});</script>`);
}

function html() {
  const licenses = ['ANUPHAN-OFL.txt', 'NEWSREADER-OFL.txt'].map(read).join('\n\n').replace(/-->/g, '-- >');
  return inlineScripts(inlineStyles(read('dist/index.html')))
    .replace('</head>', () => `<!--\n${licenses}\n-->\n</head>`);
}

function contentPolicy(document) {
  const hashes = [...document.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, source]) => `'sha256-${createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  return `default-src 'none'; script-src ${hashes.length ? hashes.join(' ') : "'none'"}; style-src 'unsafe-inline'; img-src 'self' data:; font-src data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'`;
}

function worker() {
  const document = html();
  const landing = inlineScripts(inlineStyles(read('dist/landing.html')));
  const manifest = read('dist/term-nee.webmanifest');
  const serviceWorker = read('term-nee-sw.js');
  const icons = JSON.parse(read('pwa-icons.json'));
  const ogImagePath = path.join(directory, 'dist', 'og-image.png');
  const ogImage = fs.existsSync(ogImagePath) ? { '/og-image.png': { contentType: 'image/png', base64: fs.readFileSync(ogImagePath).toString('base64') } } : {};
  const version = createHash('sha256').update(document).update(landing).update(manifest).update(serviceWorker).update(JSON.stringify(icons)).update(JSON.stringify(ogImage)).digest('hex').slice(0, 16);
  const files = {
    '/term-nee.webmanifest': { contentType: 'application/manifest+json; charset=utf-8', body: manifest },
    '/term-nee-sw.js': { contentType: 'text/javascript; charset=utf-8', body: serviceWorker.replace('__BUILD_VERSION__', version) },
    ...Object.fromEntries(Object.entries(icons).map(([name, base64]) => [`/icons/${name}`, { contentType: 'image/png', base64 }])),
    ...ogImage,
  };
  return `const appHtml = ${JSON.stringify(document)};\nconst landingHtml = ${JSON.stringify(landing)};\nconst securityPolicy = ${JSON.stringify(contentPolicy(document))};\nconst landingPolicy = ${JSON.stringify(contentPolicy(landing))};\nconst publicFiles = ${JSON.stringify(files)};\n${read('dist/plan-data.js')}\n${read('google-auth.mjs')}\n${read('dist/calendar.js')}\nconst calendarReference = (()=>{ const window={};\n${read('dist/curriculum.js')}\n${read('dist/schedule-templates.js')}\n${read('dist/course-titles.js')}\nreturn window; })();\n${read('calendar-feed.mjs')}\n${read('catalog-worker.mjs')}`;
}

if (require.main === module) {
  const mode = process.argv[2];
  if (mode === '--html') process.stdout.write(html());
  else if (mode === '--worker') process.stdout.write(worker());
  else {
    const output = path.join(directory, 'dist', 'server');
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'index.js'), worker());
  }
}

module.exports = { html, worker };
