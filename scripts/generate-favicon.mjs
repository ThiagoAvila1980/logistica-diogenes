// Gera favicon, ícones (web, PWA e Android) e o logotipo a partir das logos
// vetoriais.
//
// Fontes: public/icon.svg (só a marca) e public/logotipo.svg (marca + nome,
// usado no login e no PDF). Ambas foram vetorizadas a partir das logos do
// cliente, por isso ficam nítidas em qualquer tamanho. Para mudar a marca,
// troque o SVG e rode `node scripts/generate-favicon.mjs`. Também atualiza
// os arquivos da landing em site/public.
import sharp from "sharp";
import { copyFileSync, existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const PUBLIC = join(ROOT, "public");
const ANDROID_RES = join(ROOT, "android/app/src/main/res");
const SITE_PUBLIC = join(ROOT, "site/public");
const SVG = readFileSync(join(PUBLIC, "icon.svg"));

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** Logo quadrada (a marca ocupa a largura toda) com `px` de lado, fundo transparente. */
async function renderMark(px) {
  // Renderiza em 4x e reduz: bordas suaves mesmo em 16 px.
  const big = px * 4;
  const raster = await sharp(SVG, { density: (72 * big) / 512 })
    .resize(big, big)
    .png()
    .toBuffer();
  return sharp(raster).resize(px, px, { kernel: sharp.kernel.lanczos3 }).png().toBuffer();
}

/**
 * Tela `width`x`height` com a logo centralizada ocupando `scale` do lado menor.
 * `shape` desenha um fundo branco: "square", "rounded", "circle" ou nenhum.
 */
async function compose({ width, height = width, scale, background = CLEAR, shape, inset: insetRatio = 0.04, radius = 0.2 }) {
  const markPx = Math.round(Math.min(width, height) * scale);
  const mark = await renderMark(markPx);
  const layers = [];
  if (shape === "rounded" || shape === "circle") {
    const inset = Math.round(width * insetRatio);
    const size = width - inset * 2;
    const r = shape === "circle" ? size / 2 : size * radius;
    layers.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
          `<rect x="${inset}" y="${inset}" width="${size}" height="${size}" rx="${r}" fill="#fff"/></svg>`,
      ),
      left: 0,
      top: 0,
    });
  }
  layers.push({
    input: mark,
    left: Math.round((width - markPx) / 2),
    top: Math.round((height - markPx) / 2),
  });
  return sharp({ create: { width, height, channels: 4, background } })
    .composite(layers)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

/** ICO com PNGs embutidos (aceito por todos os navegadores atuais). */
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + dir.length;
  entries.forEach(({ size, png }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

async function web() {
  // Favicons: placa branca arredondada atrás da marca, senão o azul-marinho
  // some na aba escura do navegador.
  const favicons = [];
  for (const size of [16, 32, 48]) {
    const png = await compose({ width: size, scale: 0.84, shape: "rounded", inset: 0, radius: 0.22 });
    writeFileSync(join(PUBLIC, `favicon-${size}x${size}.png`), png);
    favicons.push({ size, png });
  }
  writeFileSync(join(PUBLIC, "favicon.ico"), buildIco(favicons));

  // PWA "any": fundo branco opaco. Transparente, o Windows e alguns launchers
  // Android preenchem o fundo com uma cor própria (ficava azulado).
  for (const size of [192, 512]) {
    writeFileSync(
      join(PUBLIC, `icon-${size}.png`),
      await compose({ width: size, scale: 0.8, background: WHITE }),
    );
  }
  // PWA "maskable": fundo branco e marca dentro do círculo seguro (80%).
  for (const size of [192, 512]) {
    writeFileSync(
      join(PUBLIC, `icon-maskable-${size}.png`),
      await compose({ width: size, scale: 0.62, background: WHITE }),
    );
  }
  // iOS pinta transparência de preto: fundo branco opaco.
  writeFileSync(
    join(PUBLIC, "apple-touch-icon.png"),
    await compose({ width: 180, scale: 0.76, background: WHITE }),
  );
  writeFileSync(join(PUBLIC, "logo-icon.png"), await compose({ width: 512, scale: 0.9, background: WHITE }));

  // Logotipo completo, transparente, com folga para telas de alta densidade.
  const logotipo = readFileSync(join(PUBLIC, "logotipo.svg"));
  const viewBoxWidth = Number(/viewBox="[\d.-]+ [\d.-]+ ([\d.]+)/.exec(logotipo.toString())[1]);
  const width = 1600;
  const raster = await sharp(logotipo, { density: 72 * 4 * (width / viewBoxWidth) }).png().toBuffer();
  writeFileSync(
    join(PUBLIC, "logotipo.png"),
    await sharp(raster)
      .resize({ width, kernel: sharp.kernel.lanczos3 })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer(),
  );
}

async function android() {
  if (!existsSync(ANDROID_RES)) return;
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [density, k] of Object.entries(densities)) {
    const dir = join(ANDROID_RES, `mipmap-${density}`);
    const legacy = Math.round(48 * k);
    writeFileSync(join(dir, "ic_launcher.png"), await compose({ width: legacy, scale: 0.68, shape: "rounded" }));
    writeFileSync(join(dir, "ic_launcher_round.png"), await compose({ width: legacy, scale: 0.62, shape: "circle" }));
    // Adaptativo: 108dp com zona segura de 66dp; o fundo branco vem do XML.
    writeFileSync(
      join(dir, "ic_launcher_foreground.png"),
      await compose({ width: Math.round(108 * k), scale: 0.56 }),
    );
  }
  // Splash: mantém o tamanho de cada arquivo existente.
  for (const dir of readdirSync(ANDROID_RES)) {
    const file = join(ANDROID_RES, dir, "splash.png");
    if (!existsSync(file)) continue;
    const { width, height } = await sharp(file).metadata();
    const png = await compose({ width, height, scale: 0.32, background: WHITE });
    writeFileSync(file, await sharp(png).flatten({ background: WHITE }).png({ compressionLevel: 9 }).toBuffer());
  }
}

async function site() {
  if (!existsSync(SITE_PUBLIC)) return;
  // Mesmos favicons e ícone do iOS do sistema.
  for (const name of ["favicon.ico", "apple-touch-icon.png", "icon-192.png"]) {
    copyFileSync(join(PUBLIC, name), join(SITE_PUBLIC, name));
  }
  copyFileSync(join(PUBLIC, "logotipo.png"), join(SITE_PUBLIC, "logotipo.png"));
  // Marca transparente: cabeçalho e máscara dourada do hero (usa o alpha).
  writeFileSync(join(SITE_PUBLIC, "logo-icon.png"), await compose({ width: 1024, scale: 1 }));
}

async function main() {
  await web();
  await android();
  await site();
  // Substituído por apple-touch-icon.png.
  const legacy = join(PUBLIC, "logo 01.png");
  if (existsSync(legacy)) unlinkSync(legacy);
  console.log("Ícones e logotipo gerados a partir de public/icon.svg e public/logotipo.svg");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
