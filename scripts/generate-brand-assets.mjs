import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { cleanEventBrief } from '../shared/event-schema.mjs';
import { buildDemoWorkhorsePlan } from '../shared/demo-engine.mjs';
import { generatePlaybookPdf } from '../src/server/pdf/playbook-pdf.mjs';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const DOCS_DIR = path.join(ROOT, 'docs');
const DOCS_ASSETS_DIR = path.join(DOCS_DIR, 'assets');
mkdirSync(ASSETS_DIR, { recursive: true });
mkdirSync(DOCS_ASSETS_DIR, { recursive: true });

export const BRAND_COLORS = Object.freeze({
  forest: '#102b22',
  teal: '#0f5c54',
  sage: '#a7c59b',
  amber: '#e2b776',
  jade: '#6d9e86',
  ivory: '#f4f3ee',
  ink: '#131b26',
});

// Canonical three-petal path geometry derived from download.svg reference
const PETAL_PATH = 'M -8 3 C -37 -10 -30 -42 -10 -40 C 12 -38 20 -12 7 2 L 0 10 Z';

function buildMaskedMarkGroup({ maskId, cx = 50, cy = 50, scale = 1, cutoutR = 10.5 }) {
  const halfExtent = 65 * scale;
  return `<defs>
    <mask id="${maskId}" maskUnits="userSpaceOnUse">
      <rect x="${(cx - halfExtent).toFixed(2)}" y="${(cy - halfExtent).toFixed(2)}" width="${(halfExtent * 2).toFixed(2)}" height="${(halfExtent * 2).toFixed(2)}" fill="#ffffff"/>
      <circle cx="${cx}" cy="${cy}" r="${(cutoutR * scale).toFixed(2)}" fill="#000000"/>
    </mask>
  </defs>
  <g mask="url(#${maskId})">
    <g transform="translate(${cx} ${cy}) scale(${scale})">
      <g transform="rotate(0)"><path d="${PETAL_PATH}" fill="${BRAND_COLORS.sage}"/></g>
      <g transform="rotate(120)"><path d="${PETAL_PATH}" fill="${BRAND_COLORS.amber}"/></g>
      <g transform="rotate(240)"><path d="${PETAL_PATH}" fill="${BRAND_COLORS.jade}"/></g>
    </g>
  </g>`;
}

export function createCanonicalSvgs() {
  // 1. Transparent standalone three-petal mark (genuine central negative space via SVG mask)
  const brandMarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">
  ${buildMaskedMarkGroup({ maskId: 'pm-center-cutout', cx: 50, cy: 50, scale: 1.04, cutoutR: 10.5 })}
</svg>
`;

  // 2. Rounded-square application icon & SVG favicon
  const appIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">
  <rect width="100" height="100" rx="24" fill="${BRAND_COLORS.forest}"/>
  ${buildMaskedMarkGroup({ maskId: 'pm-app-cutout', cx: 50, cy: 50, scale: 0.94, cutoutR: 10.5 })}
</svg>
`;

  // 3. Horizontal logo lockups (uses <tspan> for the accent dot so font metrics never overlap)
  const buildHorizontalLogo = ({
    textFill,
    dotFill,
    withTile,
  }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 226 48" width="226" height="48" fill="none">
  ${withTile ? `<rect x="2" y="4" width="40" height="40" rx="11" fill="${BRAND_COLORS.forest}"/>` : ''}
  ${buildMaskedMarkGroup({
    maskId: withTile ? 'pm-logo-tile-cutout' : 'pm-logo-open-cutout',
    cx: 22,
    cy: 24,
    scale: withTile ? 0.38 : 0.44,
    cutoutR: 10.5,
  })}
  <text x="52" y="32" fill="${textFill}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="27" font-weight="800" letter-spacing="-0.8">planorama<tspan fill="${dotFill}">.</tspan></text>
</svg>
`;

  const logoDarkInk = buildHorizontalLogo({
    textFill: BRAND_COLORS.ink,
    dotFill: BRAND_COLORS.teal,
    withTile: true,
  });

  const logoLightInk = buildHorizontalLogo({
    textFill: BRAND_COLORS.ivory,
    dotFill: BRAND_COLORS.sage,
    withTile: false,
  });

  // 4. Dedicated 1280x400 GitHub README Hero Banner (single wordmark, sage italic tagline, subtle orbital geometry)
  const readmeHeroSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 400" fill="none">
  <rect width="1280" height="400" rx="22" fill="${BRAND_COLORS.forest}"/>
  <!-- Restrained orbital rings centered on the three-petal mark -->
  <circle cx="640" cy="116" r="96" stroke="${BRAND_COLORS.jade}" stroke-opacity="0.24" stroke-width="1.2" stroke-dasharray="6 8"/>
  <circle cx="640" cy="116" r="144" stroke="${BRAND_COLORS.sage}" stroke-opacity="0.14" stroke-width="1"/>
  <circle cx="640" cy="116" r="204" stroke="${BRAND_COLORS.amber}" stroke-opacity="0.11" stroke-width="1" stroke-dasharray="3 10"/>
  <!-- Centered canonical three-petal mark -->
  ${buildMaskedMarkGroup({ maskId: 'pm-hero-cutout', cx: 640, cy: 116, scale: 1.45, cutoutR: 10.5 })}
  <!-- Single lowercase wordmark -->
  <text x="640" y="254" text-anchor="middle" fill="${BRAND_COLORS.ivory}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="56" font-weight="800" letter-spacing="-1.6">planorama<tspan fill="${BRAND_COLORS.sage}">.</tspan></text>
  <!-- Sage italic tagline -->
  <text x="640" y="298" text-anchor="middle" fill="${BRAND_COLORS.sage}" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="25">Big ideas. Brilliantly planned.</text>
  <!-- Restrained competition & architecture subtitle -->
  <text x="640" y="348" text-anchor="middle" fill="#b7c6be" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="15" font-weight="600" letter-spacing="1.4">THREE MINDS. ONE MASTER PLAN.  ·  PROMPTWARS × SYNTAX SQUAD</text>
</svg>
`;

  return {
    brandMarkSvg,
    appIconSvg,
    faviconSvg: appIconSvg,
    logoSvg: logoDarkInk,
    logoDarkSvg: logoDarkInk,
    logoLightSvg: logoLightInk,
    readmeHeroSvg,
  };
}

/**
 * Encodes one or more PNG images into a valid multi-resolution Windows .ico container.
 */
function buildIcoFromPngBuffers(entries) {
  const headerSize = 6;
  const dirEntrySize = 16;
  const dirTotal = headerSize + entries.length * dirEntrySize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type: 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirBuffers = [];
  let offset = dirTotal;

  for (const { size, buffer } of entries) {
    const dir = Buffer.alloc(dirEntrySize);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2); // Color palette
    dir.writeUInt8(0, 3); // Reserved
    dir.writeUInt16LE(1, 4); // Color planes
    dir.writeUInt16LE(32, 6); // Bits per pixel
    dir.writeUInt32LE(buffer.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...entries.map((e) => e.buffer)]);
}

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => existsSync(p));
}

async function generateRasterAssets(svgs) {
  const exe = findBrowserExecutable();
  const browser = await chromium.launch({
    ...(exe ? { executablePath: exe } : { channel: 'chrome' }),
    headless: true,
  });

  try {
    const page = await browser.newPage();

    const renderIconPng = async (size, svgText) => {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        `<!doctype html><html><body style="margin:0;padding:0;background:transparent;width:${size}px;height:${size}px;display:grid;place-items:center">${svgText.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`
      );
      return page.screenshot({ omitBackground: true });
    };

    const png16 = await renderIconPng(16, svgs.faviconSvg);
    const png32 = await renderIconPng(32, svgs.faviconSvg);
    const png180 = await renderIconPng(180, svgs.appIconSvg);
    const png192 = await renderIconPng(192, svgs.appIconSvg);
    const png512 = await renderIconPng(512, svgs.appIconSvg);

    writeFileSync(path.join(ASSETS_DIR, 'favicon-32.png'), png32);
    writeFileSync(path.join(ASSETS_DIR, 'apple-touch-icon.png'), png180);
    writeFileSync(path.join(ASSETS_DIR, 'icon-192.png'), png192);
    writeFileSync(path.join(ASSETS_DIR, 'icon-512.png'), png512);
    writeFileSync(
      path.join(ASSETS_DIR, 'favicon.ico'),
      buildIcoFromPngBuffers([
        { size: 16, buffer: png16 },
        { size: 32, buffer: png32 },
      ])
    );

    // Generate 1200x630 Open Graph social preview card (PNG + WebP)
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.setContent(`<!doctype html>
<html>
<body style="margin:0;width:1200px;height:630px;background:${BRAND_COLORS.ivory};font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:${BRAND_COLORS.ink};display:flex;flex-direction:column;justify-content:space-between;padding:64px 72px;box-sizing:border-box;position:relative;overflow:hidden;">
  <div style="position:absolute;top:0;left:0;right:0;height:10px;background:${BRAND_COLORS.forest};"></div>
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <div>${svgs.logoDarkSvg.replace('width="226" height="48"', 'width="270" height="58"')}</div>
    <span style="background:#e8f3ee;color:#124c3b;border:1px solid ${BRAND_COLORS.jade};padding:10px 20px;border-radius:999px;font-weight:700;font-size:18px;">Three minds. One master plan.</span>
  </div>
  <div>
    <div style="font-size:74px;font-weight:800;line-height:1.03;letter-spacing:-2.2px;margin-bottom:22px;">
      Big ideas.<br><span style="color:${BRAND_COLORS.teal};font-family:Georgia,serif;font-style:italic;font-weight:400;">Brilliantly planned.</span>
    </div>
    <div style="font-size:28px;color:#344050;max-width:860px;line-height:1.38;">
      Three AI agents. One reviewed event playbook.
    </div>
  </div>
  <div style="display:flex;gap:16px;font-size:20px;font-weight:700;color:${BRAND_COLORS.ink};">
    <span style="background:#fff;border:1px solid #d5dad2;padding:12px 22px;border-radius:12px;border-left:5px solid ${BRAND_COLORS.sage};">Voice &amp; Text Intake</span>
    <span style="background:#fff;border:1px solid #d5dad2;padding:12px 22px;border-radius:12px;border-left:5px solid ${BRAND_COLORS.amber};">Self-Correcting Agents</span>
    <span style="background:#fff;border:1px solid #d5dad2;padding:12px 22px;border-radius:12px;border-left:5px solid ${BRAND_COLORS.jade};">A4 Event Playbook</span>
  </div>
</body>
</html>`);

    const ogPng = await page.screenshot({ path: path.join(ASSETS_DIR, 'og-preview.png') });

    // Encode crisp WebP counterpart using Chromium Canvas API (no extra native dependency needed)
    const ogWebpBase64 = await page.evaluate(async (pngB64) => {
      const img = new window.Image();
      img.src = `data:image/png;base64,${pngB64}`;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 630;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return canvas.toDataURL('image/webp', 0.92).split(',')[1];
    }, ogPng.toString('base64'));
    writeFileSync(path.join(ASSETS_DIR, 'og-preview.webp'), Buffer.from(ogWebpBase64, 'base64'));
  } finally {
    await browser.close();
  }
}

function generateSamplePdf() {
  const sampleEvent = cleanEventBrief({
    type: 'College hackathon',
    name: 'Campus BuildHack 2027',
    date: '2027-02-20',
    budget: 80000,
    guests: 150,
    location: 'Bengaluru Campus Auditorium',
    durationHours: 10,
    venuePreference: 'Indoor auditorium with breakout rooms',
    audienceType: 'Undergraduate student developers',
    dietaryNeeds: 'Vegetarian & vegan meals',
    accessibilityNeeds: 'Step-free access, accessible washrooms, quiet zone',
    equipmentNeeds: 'High-density Wi-Fi, projector, 2 wireless mics, extension boards',
    priorities: ['Stay within ₹80,000', 'Reliable Wi-Fi & power', 'Safety & accessibility'],
    specialInstructions: 'Include mentor office hours and demo showcase.',
    briefConfirmed: true,
  });

  const samplePlan = buildDemoWorkhorsePlan(sampleEvent, { introduceDefect: false });
  const pdfBytes = generatePlaybookPdf({
    event: sampleEvent,
    plan: samplePlan,
    aiFindings: [],
    mode: 'demo',
    edited: false,
    generatedAt: '2026-12-09T10:30:00Z',
  });
  writeFileSync(path.join(DOCS_DIR, 'sample-playbook.pdf'), pdfBytes);
  console.log(`Generated sample Playbook PDF (${pdfBytes.length} bytes).`);
}

const svgs = createCanonicalSvgs();
writeFileSync(path.join(ASSETS_DIR, 'brand-mark.svg'), svgs.brandMarkSvg);
writeFileSync(path.join(ASSETS_DIR, 'icon.svg'), svgs.appIconSvg);
writeFileSync(path.join(ASSETS_DIR, 'favicon.svg'), svgs.faviconSvg);
writeFileSync(path.join(ASSETS_DIR, 'logo.svg'), svgs.logoSvg);
writeFileSync(path.join(ASSETS_DIR, 'logo-dark.svg'), svgs.logoDarkSvg);
writeFileSync(path.join(ASSETS_DIR, 'logo-light.svg'), svgs.logoLightSvg);
writeFileSync(path.join(DOCS_ASSETS_DIR, 'readme-hero.svg'), svgs.readmeHeroSvg);

await generateRasterAssets(svgs);
generateSamplePdf();
console.log('Generated all canonical SVG, PNG, ICO, WebP, README hero, and Playbook PDF assets.');
