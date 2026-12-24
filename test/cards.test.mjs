import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import sharp from "sharp";

const requireCmd = createRequire(new URL("../cmds/ai.js", import.meta.url));
const { renderProfileCard, formatMoney } = requireCmd("./lib/profile-card.js");
const { renderAchievementCard, getAchievement, loadAchievements } = requireCmd("./lib/achievements.js");
const achCommand = requireCmd("./ach.js");

test("format saldo tetap kompatibel dengan status dan pay", () => {
  assert.equal(formatMoney(12500000), "$12,500,000");
  assert.equal(formatMoney(12.5), "$12.50");
});

test("foto profil terang tidak digelapkan oleh kartu status", async () => {
  const brightAvatar = await sharp({
    create: { width: 80, height: 80, channels: 3, background: { r: 240, g: 240, b: 240 } },
  }).png().toBuffer();
  const image = await renderProfileCard({
    name: "Test User",
    userID: 1,
    money: 1000,
    level: 10,
    exp: 50,
    expToNext: 100,
    avatarUrl: `data:image/png;base64,${brightAvatar.toString("base64")}`,
  });
  const metadata = await sharp(image).metadata();
  assert.equal(metadata.width, 2100);
  assert.equal(metadata.height, 1260);
  const avatarCrop = await sharp(image).extract({ left: 235, top: 502, width: 100, height: 100 }).png().toBuffer();
  const { channels } = await sharp(avatarCrop).stats();
  const brightness = channels.slice(0, 3).reduce((sum, channel) => sum + channel.mean, 0) / 3;
  assert.ok(brightness > 220, `Foto menjadi gelap: rata-rata RGB ${brightness}`);
});

test("kartu achievement baru dan koleksi berhasil dirender", async () => {
  const achievement = getAchievement("0005");
  const unlocked = await renderAchievementCard(achievement, "1");
  const unlockedMeta = await sharp(unlocked).metadata();
  assert.equal(unlockedMeta.width, 1100);
  assert.equal(unlockedMeta.height, 640);

  const all = Object.values(loadAchievements());
  const collection = await achCommand.renderOwnedPage({
    owned: all,
    page: 1,
    totalPages: 1,
    equipped: "0005",
    userID: 1,
    userName: "Test User",
    ownedCount: all.length,
    totalCount: all.length,
  });
  const collectionMeta = await sharp(collection).metadata();
  assert.equal(collectionMeta.width, 1200);
  assert.equal(collectionMeta.height, 920);
});
