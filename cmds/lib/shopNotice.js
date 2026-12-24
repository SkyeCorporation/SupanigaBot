const TYPE_LABEL = { arkn: "Arkn", gi: "GI", ba: "BA", gfl: "GFL", gbf: "GBF", csgo: "CSGO" };

/** Pemberitahuan status penjualan shop: kartu teks seragam untuk pembatalan oleh pemilik atau admin. */
function shopNotice(listing, { status, reason } = {}) {
  const stars = "★".repeat(Math.max(0, Math.min(10, Number(listing.star) || 0)));
  const name = String(listing.name || "-").replace(/\s+/g, " ").trim();
  const lines = [
    "# Shop Information",
    "",
    `ID Market: ${listing.id}`,
    `Type: ${TYPE_LABEL[listing.itemType] || String(listing.itemType || "-").toUpperCase()}`,
    `Item: ${name}${stars ? ` ${stars}` : ""}`,
    `Status: ${status}`,
  ];
  if (reason) lines.push(`Alasan: "${reason}"`);
  return lines.join("\n");
}

module.exports = { shopNotice, TYPE_LABEL };
