const MAX_NAME = 14;
const MIN_NAME = 2;

/** Nama: 2-14 karakter, hanya alfabet, angka, underscore dan strip (tanpa spasi). */
function validateName(input) {
 const nama = String(input ?? "").trim();
 if (!nama) return { ok: false, error: "Nama kosong." };
 if (nama.length < MIN_NAME) return { ok: false, error: `Nama minimal ${MIN_NAME} karakter.` };
 if (nama.length > MAX_NAME) return { ok: false, error: `Nama maksimal ${MAX_NAME} karakter (kamu memakai ${nama.length}).` };
 if (!/^[A-Za-z0-9_-]+$/.test(nama)) return { ok: false, error: "Nama hanya boleh huruf (A-Z), angka, _ dan - (tanpa spasi atau simbol lain)." };
 return { ok: true, value: nama };
}

module.exports = {
 _validateName: validateName,
 config: {
 name: "setname",
 aliases: ["setn"],
 cooldown: 30,
 description: "Mengubah nama Anda di database bot",
 usage: "setname <nama>",
 category: "User",
 price: 4,
 role: 0,
 },
 onStart: async function ({ api, args, usersData, event, prefix }) {
 const nama = args.join(" ").trim();
 if (!nama) return api.reply(`Contoh: *${prefix}setname Demian*\nAturan: ${MIN_NAME}-${MAX_NAME} karakter, hanya huruf (A-Z), angka, _ dan -.`);
 const check = validateName(nama);
 if (!check.ok) return api.reply(check.error);
 await usersData.set(event.senderNumber, { nama: check.value });
 await api.reply(` Nama kamu sekarang: *${check.value}*`);
 },
};
