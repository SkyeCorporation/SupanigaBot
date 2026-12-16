/**
 * Konversi WebP -> PNG (resvg tidak bisa menggambar WebP). Urutan: ffmpeg bawaan paket
 * (@ffmpeg-installer), ffmpeg sistem, lalu sharp bila terpasang. Dipakai sekali saat unduh; hasil PNG disimpan permanen.
 */
const { spawn } = require("node:child_process");

const isWebp = (b) => b && b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";

function ffmpegBin() {
  const bins = [];
  try { bins.push(require("@ffmpeg-installer/ffmpeg").path); } catch {}
  bins.push("ffmpeg");
  return bins;
}

function viaFfmpeg(buf, bin) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ["-v", "error", "-i", "pipe:0", "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "pipe:1"], { stdio: ["pipe", "pipe", "pipe"] });
    const out = [], err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", reject);
    p.on("close", (code) => {
      const png = Buffer.concat(out);
      if (code === 0 && png.length > 200 && png[0] === 0x89) resolve(png);
      else reject(new Error(`ffmpeg gagal (${code}): ${Buffer.concat(err).toString().slice(0, 200)}`));
    });
    p.stdin.on("error", () => {});
    p.stdin.end(buf);
  });
}

async function webpToPng(buf) {
  let last;
  for (const bin of ffmpegBin()) {
    try { return await viaFfmpeg(buf, bin); } catch (e) { last = e; }
  }
  try {
    const sharp = require("sharp");
    return await sharp(buf).png().toBuffer();
  } catch (e) { last = e; }
  throw new Error(`konversi WebP gagal: ${last?.message || last}`);
}

module.exports = { isWebp, webpToPng };
