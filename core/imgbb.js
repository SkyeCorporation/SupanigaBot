/**
 * Upload buffer gambar ke ImgBB (preview Alpha Tester & util bersama).
 */
const IMGBB_API_KEY = process.env.IMGBB_API_KEY || "51f50b26a2d10f76116ec6a6a06ffeb3";

function toBuffer(image) {
  if (!image) return null;
  if (Buffer.isBuffer(image)) return image;
  if (image instanceof Uint8Array) return Buffer.from(image);
  if (typeof image === "string" && image.startsWith("data:")) {
    const b64 = image.split(",")[1] || "";
    return Buffer.from(b64, "base64");
  }
  if (typeof image === "object" && image.data) return toBuffer(image.data);
  return null;
}

/**
 * @param {Buffer|Uint8Array|string} image
 * @returns {Promise<{ ok: boolean, url?: string, thumb?: string, deleteUrl?: string, error?: string }>}
 */
export async function uploadToImgbb(image) {
  const buffer = toBuffer(image);
  if (!buffer?.length) return { ok: false, error: "Buffer gambar kosong" };
  try {
    const body = new URLSearchParams();
    body.set("key", IMGBB_API_KEY);
    body.set("image", buffer.toString("base64"));
    // Sengaja tanpa parameter "expiration": gambar yang diupload bersifat permanen.
    const response = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(60000),
    });
    const resData = await response.json().catch(() => ({}));
    if (!response.ok || !resData?.success || !resData?.data?.url) {
      return { ok: false, error: resData?.error?.message || `ImgBB HTTP ${response.status}` };
    }
    return {
      ok: true,
      url: resData.data.url,
      thumb: resData.data.thumb?.url || resData.data.medium?.url || resData.data.url,
      deleteUrl: resData.data.delete_url || "",
    };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
}
