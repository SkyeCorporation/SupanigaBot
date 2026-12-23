import { downloadMediaMessage } from "baileys";

const activeTasks = new Map();

function taskKey(number, chatJid) {
  return `${number}:${chatJid}`;
}

export function startTask(type, number, chatJid, data = {}) {
  const key = taskKey(number, chatJid);
  activeTasks.set(key, {
    type,
    number,
    chatJid,
    startedAt: Date.now(),
    expiresAt: Date.now() + (data.durationMs || 45_000),
    ...data,
  });
  const timer = setTimeout(() => {
    const current = activeTasks.get(key);
    if (current?.timer === timer) {
      activeTasks.delete(key);
      if (typeof current.onExpire === "function") current.onExpire(current);
    }
  }, data.durationMs || 45_000);
  activeTasks.get(key).timer = timer;
  return activeTasks.get(key);
}

export function cancelTask(number, chatJid) {
  const key = taskKey(number, chatJid);
  const task = activeTasks.get(key);
  if (task?.timer) clearTimeout(task.timer);
  activeTasks.delete(key);
}

export function getTask(number, chatJid) {
  const key = taskKey(number, chatJid);
  const task = activeTasks.get(key);
  if (!task) return null;
  if (Date.now() >= task.expiresAt) {
    cancelTask(number, chatJid);
    return null;
  }
  return task;
}

const rock = "Rock";
const paper = "Paper";
const scissors = "Scissors";

function rpsText(task, outcome, botChoice, userChoice) {
  const pointChange = outcome === "Menang" ? 1 : 0;
  const streak = outcome === "Menang" ? task.streak : 0;
  const result = outcome === "Menang" ? "Kamu menang" : outcome === "Kalah" ? "Kamu kalah" : "Seri";
  const basePoint = outcome === "Menang" ? task.point - 1 : task.point;
  return [
    "RPS Game",
    `Bot: ${botChoice}, Kamu: ${userChoice}`,
    `Streak: ${streak}`,
    `Point: ${basePoint}+${pointChange}`,
    "",
    `${result} ${task.losses}/${3}`,
  ].join("\n");
}

export async function handleTask({ message, content, text, chatJid, senderNumber, api, usersData }) {
  const task = getTask(senderNumber, chatJid);
  if (!task) return false;

  if (task.type === "rps") {
    const choice = text.trim().toLowerCase();
    if (!["r", "p", "s", "rock", "paper", "scissors"].includes(choice)) return true;

    const normalized = choice === "r" || choice === "rock" ? rock
      : choice === "p" || choice === "paper" ? paper : scissors;
    const choices = [rock, paper, scissors];
    const botChoice = choices[Math.floor(Math.random() * choices.length)];
    let outcome;
    if (botChoice === normalized) outcome = "Seri";
    else if (
      (normalized === rock && botChoice === scissors)
      || (normalized === paper && botChoice === rock)
      || (normalized === scissors && botChoice === paper)
    ) outcome = "Menang";
    else outcome = "Kalah";

    if (outcome === "Menang") {
      task.streak++;
      task.point++;
    } else if (outcome === "Kalah") {
      task.streak = 0;
      task.losses++;
    }

    await api.reply(rpsText(task, outcome, botChoice, normalized));
    if (task.losses >= 3) {
      await usersData.addMoney(senderNumber, task.point);
      cancelTask(senderNumber, chatJid);
    }
    return true;
  }

  if (task.type === "upscale") {
    const image = content?.imageMessage;
    if (!image) {
      await api.reply("📷 Kirim gambar format apa saja untuk diproses.");
      return true;
    }

    await api.reply("Sedang diproses..");
    try {
      const buffer = await downloadMediaMessage(message, "buffer", {}, {});
      let sharp;
      try {
        ({ default: sharp } = await import("sharp"));
      } catch {
        await api.sendMessage({ image: buffer, caption: "✅ Gambar berhasil diproses.\n_(Upscale engine belum tersedia)_ " });
        cancelTask(senderNumber, chatJid);
        return true;
      }
      const metadata = await sharp(buffer).metadata();
      const width = Math.min((metadata.width || 512) * 2, 4096);
      const height = metadata.height ? Math.round((metadata.height * width) / metadata.width) : undefined;
      const result = await sharp(buffer).resize(width, height, { fit: "inside", kernel: "lanczos3" }).png().toBuffer();
      await api.sendMessage({ image: result, caption: "✅ Upscale selesai." });
    } catch (err) {
      await api.reply("⚠️ Gagal memproses gambar. Pastikan lampiran adalah gambar.");
    }
    cancelTask(senderNumber, chatJid);
    return true;
  }

  return false;
}
