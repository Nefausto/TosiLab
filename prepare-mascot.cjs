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

build(process.argv[2], process.argv[3]).catch(error => { console.error(error); process.exitCode = 1; });
