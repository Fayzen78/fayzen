// Redessine les images : node tools/images.cjs (Playwright requis).
const { chromium } = require('playwright'), path = require('node:path');
const disc = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}<circle cx="256" cy="256" r="222" fill="#21101f"/>${[204, 186, 168, 150].map((r) => `<circle cx="256" cy="256" r="${r}" fill="none" stroke="#402438" stroke-width="4"/>`).join('')}<path d="M256 256 96 103A222 222 0 0 1 170 51ZM256 256 416 409A222 222 0 0 1 342 461Z" fill="#fff" opacity=".17"/><circle cx="256" cy="256" r="112" fill="#f3bd55"/><path d="M222 196 322 256 222 316Z" fill="#21101f"/></svg>`;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#2447d6"/><rect x="92" y="92" width="150" height="150" rx="38" fill="#fff"/><rect x="270" y="92" width="150" height="150" rx="38" fill="#fff"/><rect x="92" y="270" width="150" height="150" rx="38" fill="#fff"/><rect x="258" y="258" width="174" height="174" rx="44" fill="#ff7f6a"/><path d="M318 306 386 345 318 384Z" fill="#21101f"/></svg>`;
(async () => {
  const b = await chromium.launch(), root = path.join(__dirname, '..');
  for (const [svg, size, file] of [[icon, 512, 'build/icon.png'], [disc('<rect width="512" height="512" fill="#ff7f6a"/>'), 256, 'catalogue/platine.png'], [disc('').replace('0 0 512 512', '30 30 452 452'), 1200, 'catalogue/platine-affiche.png']]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${svg}`); await p.screenshot({ path: path.join(root, file), omitBackground: true }); await p.close();
  }
  await b.close();
})();
