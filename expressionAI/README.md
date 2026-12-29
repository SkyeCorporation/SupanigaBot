# Ekspresi bot

Setiap bot punya stiker ekspresinya sendiri. Format gambar: `.png`, `.jpg`, atau `.jpeg`. Nama file menjadi nama ekspresi
(contoh `marah.jpg`, `senang.png`, `sedih.jpeg`, `bingung.png`).

- Michelle (bot utama): taruh gambarnya langsung di folder ini (`expressionAI/`).
- Personality Bot: buat folder dengan nama botnya, contoh bot "Rina" membaca `expressionAI/Rina/`
  (nama folder tidak membedakan huruf besar kecil dan boleh memakai ID bot). Bot tanpa folder tidak mengirim stiker,
  tidak memakai ekspresi Michelle.

Setelah menjawab, bot memilih ekspresi yang paling sesuai lalu mengirimnya sebagai stiker WhatsApp (PNG tanpa latar tetap transparan)
atau gambar di Facebook. Gambar baru langsung terbaca tanpa restart.
