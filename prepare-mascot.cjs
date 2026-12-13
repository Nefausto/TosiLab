const fs = require("node:fs");
const path = require("node:path");
const sharp = require(process.env.TOSILAB_SHARP || "sharp");

const sources = {
  idle: "respiración",
  blink: "parpadeando",
  greeting: "saludo",
  walk: "Caminata",
  peek: "asomándose",
  curious: "médico curioso",
  review: "personaje con estrella",
  point: "señalando",
  push: "empuje",
  massage: "masaje terapéutico",
  thinking: "pensativo",
  celebrate: "Celebración",
  social: "blandiendo un hueso"
};
const width = 128;
const height = 112;
const columns = 4;

async function build(root, starsSource) {
  const files = fs.readdirSync(root).filter(file => file.endsWith(".gif"));
  const dir = path.join(__dirname, "assets", "mascot");
  fs.mkdirSync(dir, { recursive: true });
  const manifest = {};
  for (const [name, match] of Object.entries(sources)) {
    const names = files.filter(file => file.includes(match));
    if (names.length !== 1) throw new Error("Missing or ambiguous GIF: " + match);
    const source = path.join(root, names[0]);
    const gif = sharp(source, { animated: true });
    const { width: sw, pageHeight: sh, pages, delay } = await gif.metadata();
    const { data } = await gif.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const stride = sw * sh * 4;
    let left = sw, right = -1, top = sh, bottom = -1;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      const pixel = (i % stride) / 4;
      const x = pixel % sw;
      const y = Math.floor(pixel / sw);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (left === 0 && right === sw - 1 && top === 0 && bottom === sh - 1) {
      throw new Error("Untrimmed canvas: " + name);
    }
    // One crop per sequence preserves intentional jumps, steps and the empty peek frame.
    const crop = { left, top, width: right - left + 1, height: bottom - top + 1 };
    const scale = Math.min(120 / crop.width, (name === "curious" ? 62 : name === "peek" ? 78 : 104) / crop.height);
    const rw = Math.round(crop.width * scale);
    const rh = Math.round(crop.height * scale);
    const frames = [];
    for (let i = 0; i < pages; i++) {
      const frame = await sharp(data.subarray(i * stride, (i + 1) * stride),
        { raw: { width: sw, height: sh, channels: 4 } })
        .extract(crop).resize(rw, rh, { kernel: "nearest" }).png().toBuffer();
      frames.push({ input: frame,
        left: (i % columns) * width + Math.floor((width - rw) / 2),
        top: Math.floor(i / columns) * height + height - rh - 3 });
    }
    const filename = path.join(dir, name + ".webp");
    await sharp({ create: { width: columns * width, height: Math.ceil(pages / columns) * height,
      channels: 4, background: "#00000000" } }).composite(frames)
      .webp({ lossless: true }).toFile(filename);
    manifest[name] = delay;
    console.log(name, pages, fs.statSync(source).size, fs.statSync(filename).size);
  }
  fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify({ width, height, columns, frames: manifest }) + "\n");

  const plaza = path.join(root, "Zoom animado de Plaza Moreno.gif");
  const previewWidth = 96;
  const previewHeight = 63;
  const metadata = await sharp(plaza, { animated: true }).metadata();
  if (metadata.pages !== 16 || metadata.delay.some(delay => delay !== 150)) {
    throw new Error("Plaza Moreno preview needs 16 frames of 150 ms");
  }
  const previewFrames = await Promise.all(Array.from({ length: 16 }, async (_, index) => ({
    input: await sharp(plaza, { page: index, pages: 1 }).resize(previewWidth, previewHeight).png().toBuffer(),
    left: index % 4 * previewWidth,
    top: Math.floor(index / 4) * previewHeight
  })));
  const plazaOutput = path.join(__dirname, "assets", "plaza-moreno-preview.webp");
  await sharp({ create: { width: previewWidth * 4, height: previewHeight * 4,
    channels: 3, background: "#081724" } }).composite(previewFrames).webp({ quality: 82 }).toFile(plazaOutput);
  console.log("Plaza Moreno", metadata.pages, fs.statSync(plaza).size, fs.statSync(plazaOutput).size);
  if (starsSource) await buildStars(starsSource);
}

async function buildStars(source) {
  const gif = sharp(source, { animated: true });
  const metadata = await gif.metadata();
  if (metadata.width !== 640 || metadata.pageHeight !== 360 || metadata.pages !== 30 ||
      metadata.delay.some(delay => delay !== 100)) throw new Error("Unexpected review stars GIF format");
  const { data } = await gif.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const stride = 640 * 360 * 4;
  const frames = [];
  for (let i = 0; i < 30; i++) {
    const rgba = data.subarray(i * stride, (i + 1) * stride);
    for (let pixel = 0; pixel < rgba.length; pixel += 4) {
      const [r, g, b] = rgba.subarray(pixel, pixel + 3);
      const max = Math.max(r, g, b);
      if (max < 48 && max - Math.min(r, g, b) < 25) rgba.fill(0, pixel, pixel + 4);
      else if (max < 105 && max - Math.min(r, g, b) < 22) {
        // Lift the dark outlines so the empty stars read against the site's blue.
        rgba[pixel] = 168;
        rgba[pixel + 1] = 187;
        rgba[pixel + 2] = 199;
      }
    }
    const input = await sharp(rgba, { raw: { width: 640, height: 360, channels: 4 } })
      .extract({ left: 70, top: 92, width: 505, height: 152 })
      .resize(120, 36, { kernel: "nearest" }).png().toBuffer();
    frames.push({ input, left: i % 5 * 120, top: Math.floor(i / 5) * 36 });
  }
  const output = path.join(__dirname, "assets", "review-stars.webp");
  await sharp({ create: { width: 600, height: 216, channels: 4, background: "#00000000" } })
    .composite(frames).webp({ lossless: true }).toFile(output);
  console.log("Review stars", metadata.pages, fs.statSync(source).size, fs.statSync(output).size);
}

function clearReviewBackdrop(rgba, width, height) {
  const pending = new Int32Array(width * height);
  let head = 0, tail = 0;
  function visit(pixel) {
    const i = pixel * 4;
    if (!rgba[i + 3]) return;
    const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (min < 195 || max - min > 27) return;
    rgba[i + 3] = 0;
    pending[tail++] = pixel;
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit((y + 1) * width - 1);
  }
  // Clear the exterior matte without punching holes in the eyes or stars.
  while (head < tail) {
    const pixel = pending[head++];
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x + 1 < width) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < width * (height - 1)) visit(pixel + width);
  }
}

function cleanReviewEdges(rgba, width, height) {
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = rgba[p * 4 + 3];
  const clear = pixel => { rgba[pixel * 4 + 3] = 0; };
  const dark = p => alpha[p] && Math.max(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]) < 85;
  let floor = 0;
  for (let y = 2; y < height - 2; y++) {
    let content = 0;
    for (let x = 2; x < width - 2; x++) {
      const p = y * width + x;
      if (!alpha[p]) continue;
      const i = p * 4;
      const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
      const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
      const onEdge = !alpha[p - 2] || !alpha[p + 2] || !alpha[p - 2 * width] || !alpha[p + 2 * width];
      const hairFringe = y < 216 && min >= 88 && max - min <= 43 &&
        (dark(p - 2) || dark(p + 2) || dark(p - 2 * width) || dark(p + 2 * width));
      // This gap closes around the thumb in the source; border flood fill cannot reach it.
      const thumbGap = x >= 365 && y >= 228 && min >= 140 && max - min <= 34;
      if (thumbGap || (onEdge && ((min >= 105 && max - min <= 24) || hairFringe))) clear(p);
      else content++;
    }
    if (content >= 12) floor = y;
  }

  // The GIF draws a thin guide line under the hands, not part of the silhouette.
  for (let y = Math.max(12, floor - 24); y <= Math.min(height - 9, floor + 4); y++) {
    for (let x = 3; x < width - 3; x++) {
      const p = y * width + x;
      if (!rgba[p * 4 + 3]) continue;
      let supported = false;
      for (let dx = -2; dx <= 2 && !supported; dx++) {
        let neighbors = 0;
        for (let dy = -9; dy <= 7; dy++) if (alpha[p + dy * width + dx]) neighbors++;
        supported = neighbors >= 7;
      }
      if (!supported) clear(p);
    }
  }

  const seen = new Uint8Array(alpha.length);
  const component = new Int32Array(alpha.length);
  for (let p = 0; p < alpha.length; p++) {
    if (seen[p] || !rgba[p * 4 + 3]) continue;
    seen[p] = 1;
    component[0] = p;
    let count = 1;
    for (let head = 0; head < count; head++) {
      const q = component[head], x = q % width, y = Math.floor(q / width);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue;
        const next = q + dy * width + dx;
        if (seen[next] || !rgba[next * 4 + 3]) continue;
        seen[next] = 1;
        component[count++] = next;
      }
    }
    if (count < 18) for (let i = 0; i < count; i++) clear(component[i]);
  }
}

async function buildReview(source) {
  const dir = path.join(__dirname, "assets", "mascot");
  const manifestPath = path.join(dir, "frames.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.width !== width || manifest.height !== height || manifest.columns !== columns) {
    throw new Error("Unexpected mascot sprite grid");
  }
  const gif = sharp(source, { animated: true });
  const { width: sw, pageHeight: sh, pages, delay } = await gif.metadata();
  if (sw !== 640 || sh !== 360 || pages !== 30 || !delay?.every(ms => ms > 0)) {
    throw new Error("Unexpected experiences GIF format");
  }
  const data = await gif.ensureAlpha().raw().toBuffer();
  const stride = sw * sh * 4;
  let left = sw, right = -1, top = sh, bottom = -1;
  for (let offset = 0; offset < data.length; offset += stride) {
    const frame = data.subarray(offset, offset + stride);
    clearReviewBackdrop(frame, sw, sh);
    cleanReviewEdges(frame, sw, sh);
    const occupiedColumns = new Uint16Array(sw), occupiedRows = new Uint16Array(sh);
    for (let i = 0; i < stride; i += 4) {
      if (!frame[i + 3]) continue;
      const x = (i / 4) % sw, y = Math.floor(i / 4 / sw);
      occupiedColumns[x]++;
      occupiedRows[y]++;
    }
    // A stray GIF speck should not shrink the character by expanding the shared crop.
    occupiedColumns.forEach((count, x) => { if (count >= 7) { left = Math.min(left, x); right = Math.max(right, x); } });
    occupiedRows.forEach((count, y) => { if (count >= 7) { top = Math.min(top, y); bottom = Math.max(bottom, y); } });
  }
  if (left >= right || top >= bottom || left + top === 0 || right === sw - 1 || bottom === sh - 1) {
    throw new Error("Experiences GIF matte could not be isolated");
  }
  const crop = { left, top, width: right - left + 1, height: bottom - top + 1 };
  const scale = Math.min(104 / crop.width, 92 / crop.height);
  const rw = Math.round(crop.width * scale), rh = Math.round(crop.height * scale);
  const frames = [];
  for (let i = 0; i < pages; i++) {
    const input = await sharp(data.subarray(i * stride, (i + 1) * stride),
      { raw: { width: sw, height: sh, channels: 4 } })
      .extract(crop).resize(rw, rh, { kernel: "nearest" }).png().toBuffer();
    frames.push({ input, left: i % columns * width + Math.floor((width - rw) / 2),
      top: Math.floor(i / columns) * height + height - rh - 3 });
  }
  const output = await sharp({ create: { width: columns * width, height: Math.ceil(pages / columns) * height,
    channels: 4, background: "#00000000" } }).composite(frames)
    .webp({ quality: 70, alphaQuality: 100, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(dir, "review.webp"), output);
  manifest.frames.review = delay;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest) + "\n");
  console.log("Experiences", pages, crop, fs.statSync(source).size, output.length);
}

const [source, second] = process.argv.slice(2);
const job = source === "--review" ? buildReview(second) : build(source, second);
job.catch(error => { console.error(error); process.exitCode = 1; });
