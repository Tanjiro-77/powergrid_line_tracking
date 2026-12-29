import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePng(filePath, width, height, drawPixel) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = drawPixel(x, y, width, height);
      const i = rowStart + 1 + x * 4;
      raw[i] = Math.max(0, Math.min(255, Math.round(r)));
      raw[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[i + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mix(c1, c2, t) {
  return [
    c1[0] + (c2[0] - c1[0]) * t,
    c1[1] + (c2[1] - c1[1]) * t,
    c1[2] + (c2[2] - c1[2]) * t,
  ];
}

function sdPin(x, y, cx, cy, r, tipY) {
  // Teardrop pin: circle top + cone down to tip
  const dx = x - cx;
  const dy = y - cy;
  const circleDist = Math.hypot(dx, dy) - r;
  if (y <= cy + r * 0.25) return circleDist;
  const t = Math.max(0, Math.min(1, (y - cy) / (tipY - cy)));
  const halfW = r * (1 - t);
  const coneDist = Math.max(Math.abs(dx) - halfW, y - tipY);
  return Math.min(circleDist, coneDist);
}

function renderPin(filePath, fillHex, rimHex = '#FFFFFF', innerHex = '#FFFFFF', scale = 1, badge = null) {
  const W = 64;
  const H = 84;
  const fill = hexToRgb(fillHex);
  const rim = hexToRgb(rimHex);
  const inner = hexToRgb(innerHex);
  const cx = W / 2;
  const cy = 28;
  const r = 20 * scale;
  const tipY = 78;

  writePng(filePath, W, H, (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    const dOuter = sdPin(px, py, cx, cy, r + 3.5, tipY + 1);
    const dInner = sdPin(px, py, cx, cy, r, tipY - 4);
    const shadowD = Math.hypot((px - cx) / 14, (py - (tipY + 1)) / 3.2) - 1;

    // Soft ground shadow
    let out = [0, 0, 0, 0];
    if (shadowD < 0.3) {
      const sa = Math.max(0, Math.min(1, (0.3 - shadowD) / 0.9)) * 0.38;
      out = [10, 15, 25, sa * 255];
    }

    if (dOuter < 1.2) {
      const cov = Math.max(0, Math.min(1, 1 - (dOuter - 0.1)));
      const rimColor = dInner < 0.6 ? fill : rim;
      let col = rimColor;
      if (dInner < 0.6) {
        const innerCov = Math.max(0, Math.min(1, 1 - (dInner + 0.1)));
        const grad = Math.max(0, Math.min(1, (py - (cy - r)) / (tipY - (cy - r))));
        const shadedFill = mix(fill, [15, 23, 42], grad * 0.28);
        col = mix(rim, shadedFill, innerCov);

        // Draw crisp inner symbol
        const dx = px - cx;
        const dy = py - cy;
        if (badge === 'bolt') {
          // Simple high-contrast bolt polygon approximation
          const inUpper = dy > -10 && dy < 1 && Math.abs(dx - (-dy * 0.45 - 2)) < 3.6;
          const inMid = dy >= -1 && dy <= 2 && dx > -6 && dx < 6;
          const inLower = dy > 1 && dy < 11 && Math.abs(dx - (2 - dy * 0.45)) < 3.2;
          if (inUpper || inMid || inLower) col = inner;
        } else {
          const distCenter = Math.hypot(dx, dy);
          if (distCenter < 7.5) {
            col = inner;
          } else if (distCenter < 9.0) {
            col = mix(col, inner, 0.3);
          }
        }
      }
      const alpha = Math.max(out[3], cov * 255);
      return [col[0], col[1], col[2], alpha];
    }
    return out;
  });
}

function renderSubstation(filePath, fillHex) {
  const W = 72;
  const H = 72;
  const fill = hexToRgb(fillHex);
  const dark = [15, 23, 42];
  const white = [255, 255, 255];
  const cx = W / 2;
  const cy = H / 2;

  writePng(filePath, W, H, (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    const ax = Math.abs(px - cx);
    const ay = Math.abs(py - cy);
    // Rounded square diamond-like badge
    const dOuter = Math.max(ax, ay) - 24;
    const dRim = Math.max(ax, ay) - 20;
    const dCorner = Math.hypot(Math.max(ax - 17, 0), Math.max(ay - 17, 0)) - 7;
    const shapeOuter = dCorner;
    if (ax <= 24 && ay <= 24 && shapeOuter < 1) {
      const cov = Math.max(0, Math.min(1, 1 - shapeOuter));
      if (ax > 19 || ay > 19) return [white[0], white[1], white[2], cov * 255];
      if (ax > 16 || ay > 16) return [dark[0], dark[1], dark[2], cov * 255];
      // White "S" / substation crossbar symbol (busbar + 2 bays)
      const isBus = Math.abs(py - cy) < 2.2 && ax < 11;
      const isBayL = Math.abs(px - (cx - 6)) < 2 && ay < 10;
      const isBayR = Math.abs(px - (cx + 6)) < 2 && ay < 10;
      const isDot = Math.hypot(ax - 6, ay) < 3.1;
      if (isBus || isBayL || isBayR || isDot) return [white[0], white[1], white[2], 255];
      return [fill[0], fill[1], fill[2], 255];
    }
    return [0, 0, 0, 0];
  });
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderAppIcon(filePath, size, transparentBg = false) {
  const bg1 = [11, 25, 44];
  const bg2 = [15, 48, 87];
  const cyan = [56, 189, 248];
  const amber = [251, 191, 36];
  const white = [241, 245, 249];

  const s = size / 512;
  const segs = [
    // Main tower legs
    [256 * s, 96 * s, 170 * s, 420 * s, 12 * s, white],
    [256 * s, 96 * s, 342 * s, 420 * s, 12 * s, white],
    // Base bar
    [150 * s, 420 * s, 362 * s, 420 * s, 10 * s, cyan],
    // Top cross-arm
    [138 * s, 178 * s, 374 * s, 178 * s, 11 * s, white],
    // Lower cross-arm
    [110 * s, 258 * s, 402 * s, 258 * s, 12 * s, white],
    // Cross-arm supports
    [212 * s, 178 * s, 138 * s, 178 * s, 8 * s, white],
    [138 * s, 178 * s, 224 * s, 145 * s, 7 * s, white],
    [374 * s, 178 * s, 288 * s, 145 * s, 7 * s, white],
    [110 * s, 258 * s, 206 * s, 212 * s, 8 * s, white],
    [402 * s, 258 * s, 306 * s, 212 * s, 8 * s, white],
    // Internal lattice X bracing
    [206 * s, 258 * s, 326 * s, 342 * s, 7 * s, white],
    [306 * s, 258 * s, 186 * s, 342 * s, 7 * s, white],
    [186 * s, 342 * s, 342 * s, 420 * s, 7 * s, white],
    [326 * s, 342 * s, 170 * s, 420 * s, 7 * s, white],
    [224 * s, 178 * s, 306 * s, 258 * s, 6.5 * s, white],
    [288 * s, 178 * s, 206 * s, 258 * s, 6.5 * s, white],
    // Insulator strings hanging from arms
    [138 * s, 178 * s, 138 * s, 208 * s, 7 * s, amber],
    [374 * s, 178 * s, 374 * s, 208 * s, 7 * s, amber],
    [110 * s, 258 * s, 110 * s, 294 * s, 7.5 * s, amber],
    [402 * s, 258 * s, 402 * s, 294 * s, 7.5 * s, amber],
  ];

  writePng(filePath, size, size, (x, y) => {
    let col;
    let alpha = 255;
    if (transparentBg) {
      col = [0, 0, 0];
      alpha = 0;
    } else {
      const grad = y / size;
      col = mix(bg1, bg2, grad);
      // Subtle grid lines
      const gx = x % Math.round(64 * s);
      const gy = y % Math.round(64 * s);
      if (gx < 2 || gy < 2) col = mix(col, cyan, 0.08);
      // Outer subtle map ring
      const rc = Math.hypot(x - size / 2, y - size / 2);
      if (Math.abs(rc - 210 * s) < 3 * s) col = mix(col, cyan, 0.35);
    }

    // Location pin top dot
    const peakDist = Math.hypot(x - 256 * s, y - 92 * s);
    if (peakDist < 16 * s) {
      col = amber;
      alpha = 255;
    }

    for (const [x1, y1, x2, y2, thick, sc] of segs) {
      const d = distToSegment(x, y, x1, y1, x2, y2);
      if (d <= thick) {
        const edge = Math.max(0, Math.min(1, thick - d + 0.8));
        if (transparentBg) {
          col = sc;
          alpha = Math.max(alpha, edge * 255);
        } else {
          col = mix(col, sc, edge);
          alpha = 255;
        }
      }
    }
    return [col[0], col[1], col[2], alpha];
  });
}

// Generate app icons
renderAppIcon(path.join(ROOT, 'assets', 'icon.png'), 512, false);
renderAppIcon(path.join(ROOT, 'assets', 'adaptive-icon.png'), 512, true);
renderAppIcon(path.join(ROOT, 'assets', 'splash-icon.png'), 512, true);

// Generate crisp tower map pins
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-hvdc.png'), '#9333EA');
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-765.png'), '#DC2626');
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-400.png'), '#0284C7');
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-220.png'), '#059669');
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-132.png'), '#D97706');
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-other.png'), '#475569');
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-selected.png'), '#0EA5E9', '#FDE047', '#FDE047', 1.12);
renderPin(path.join(ROOT, 'assets', 'markers', 'pin-fault.png'), '#E11D48', '#FEF08A', '#FEF08A', 1.12, 'bolt');
renderSubstation(path.join(ROOT, 'assets', 'markers', 'pin-substation.png'), '#1E293B');

console.log('Generated app icons and map marker PNG assets.');
