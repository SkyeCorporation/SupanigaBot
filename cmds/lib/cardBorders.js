/** Preset border kartu status. Dipilih user lewat .setborder; "auto" = ikut tier level. */
const BORDERS = {
  auto: { name: "Auto (ikut tier)", color: null },
  gold: { name: "Gold", color: "#fbbf24" },
  crimson: { name: "Crimson", color: "#dc143c" },
  emerald: { name: "Emerald", color: "#34d399" },
  azure: { name: "Azure", color: "#38bdf8" },
  violet: { name: "Violet", color: "#a78bfa" },
  rose: { name: "Rose", color: "#fb7185" },
  mono: { name: "Mono", color: "#e2e8f0" },
  holo: { name: "Holo (pelangi)", color: "#a5b4fc", rainbow: true },
};

function getBorder(id) {
  const key = String(id || "").toLowerCase();
  return key && key !== "auto" ? BORDERS[key] || null : null;
}

module.exports = { BORDERS, getBorder };
