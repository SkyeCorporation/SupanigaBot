const MAX_ALBUM_IMAGES = 10;

async function sendImageAlbum(api, images) {
 if (!images.length) return [];
 if (images.length > MAX_ALBUM_IMAGES) {
  throw new Error(`Album dibatasi ${MAX_ALBUM_IMAGES} gambar per pesan.`);
 }
 if (images.length === 1) {
  await api.sendMessage({ image: images[0].buffer, caption: images[0].caption });
  return [];
 }

 const album = await api.sendMessage({ album: { expectedImageCount: images.length } });
 if (!album?.key?.id) throw new Error("Pesan album tidak mengembalikan kunci yang valid.");

 const failed = [];
 for (let index = 0; index < images.length; index++) {
  const image = images[index];
  try {
   await api.sendMessage({
    image: image.buffer,
    caption: image.caption,
    albumParentKey: album.key,
   });
  } catch (error) {
   failed.push({ index, error });
  }
 }
 return failed;
}

module.exports = { sendImageAlbum };
