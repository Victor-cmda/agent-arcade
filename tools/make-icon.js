// Gera build/icon.png (256) e build/icon.ico (16..256) a partir do sprite pixel-art, sem dependências.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const S = require('../renderer/sprites');

const sprite = S.raster(S.CREATURES.slime.rows, S.paletteFor(45));

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  const small = size <= 32;
  // nos tamanhos pequenos o sprite ocupa o ícone inteiro (fica legível na barra de tarefas)
  const k = small ? size / 16 : Math.floor((size * 0.875) / 16);
  const off = (size - 16 * k) / 2;
  const m = Math.round(size * 0.078), cr = Math.round(size * 0.0625);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    if (!small) {
      const inside = x >= m && y >= m && x < size - m && y < size - m && !((x < m + cr || x >= size - m - cr) && (y < m + cr || y >= size - m - cr));
      if (inside) { px[o] = 35; px[o + 1] = 27; px[o + 2] = 61; px[o + 3] = 255; }
    }
    const sx = Math.floor((x - off) / k), sy = Math.floor((y - off) / k);
    if (sx >= 0 && sy >= 0 && sx < 16 && sy < 16) {
      const so = (sy * 16 + sx) * 4;
      if (sprite.data[so + 3]) { px[o] = sprite.data[so]; px[o + 1] = sprite.data[so + 1]; px[o + 2] = sprite.data[so + 2]; px[o + 3] = 255; }
    }
  }
  return png(size, px);
}

const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ICO com imagens PNG embutidas (suportado desde o Windows Vista)
function ico(images) {
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(([size, data], i) => {
    const o = i * 16;
    dir[o] = size >= 256 ? 0 : size; dir[o + 1] = size >= 256 ? 0 : size;
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([head, dir, ...images.map(i => i[1])]);
}

const out = path.join(__dirname, '..', 'build');
fs.mkdirSync(out, { recursive: true });
const sizes = [16, 24, 32, 48, 64, 128, 256];
const imgs = sizes.map(s => [s, render(s)]);
fs.writeFileSync(path.join(out, 'icon.png'), imgs[imgs.length - 1][1]);
fs.writeFileSync(path.join(out, 'icon.ico'), ico(imgs));
console.log('build/icon.png e build/icon.ico gerados');
