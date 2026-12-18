/** Generator soal Math Random per tingkat kesulitan. Semua jawaban bilangan bulat. */
const ri = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));

const LEVELS = {
  easy: { name: "Easy", point: 0.1 },
  normal: { name: "Normal", point: 0.2 },
  hard: { name: "Hard", point: 0.35 },
  extreme: { name: "Extreme", point: 0.6 },
  god: { name: "God", point: 1 },
};

const G = {
  easy: [
    () => { const a = ri(1, 30), b = ri(1, 30); return [`${a} + ${b}`, a + b]; },
    () => { const a = ri(10, 50), b = ri(1, a); return [`${a} - ${b}`, a - b]; },
    () => { const a = ri(2, 9), b = ri(2, 9); return [`${a} × ${b}`, a * b]; },
  ],
  normal: [
    () => { const a = ri(30, 300), b = ri(30, 300); return [`${a} + ${b}`, a + b]; },
    () => { const a = ri(100, 400), b = ri(30, a - 1); return [`${a} - ${b}`, a - b]; },
    () => { const a = ri(3, 12), b = ri(5, 20); return [`${a} × ${b}`, a * b]; },
    () => { const b = ri(2, 12), q = ri(2, 20); return [`${b * q} ÷ ${b}`, q]; },
    () => { const a = ri(20, 99), b = ri(10, 60), c = ri(5, 40); return [`${a} + ${b} - ${c}`, a + b - c]; },
  ],
  hard: [
    () => { const a = ri(11, 60), b = ri(6, 25); return [`${a} × ${b}`, a * b]; },
    () => { const a = ri(10, 40), b = ri(10, 40), c = ri(2, 9); return [`(${a} + ${b}) × ${c}`, (a + b) * c]; },
    () => { const a = ri(11, 30), b = ri(3, 12), c = ri(10, 99); return [`${a} × ${b} + ${c}`, a * b + c]; },
    () => { const b = ri(3, 14), q = ri(12, 90); return [`${b * q} ÷ ${b}`, q]; },
    () => { const p = pick([5, 10, 15, 20, 25, 30, 40, 50, 75]), n = ri(5, 48) * 20; return [`${p}% dari ${n}`, (p * n) / 100]; },
    () => { const a = ri(13, 35); return [`${a}²`, a * a]; },
  ],
  extreme: [
    () => { const a = ri(101, 999), b = ri(11, 99); return [`${a} × ${b}`, a * b]; },
    () => { const a = ri(12, 60), b = ri(12, 60), c = ri(12, 60), d = ri(12, 60); return [`${a} × ${b} + ${c} × ${d}`, a * b + c * d]; },
    () => { const a = ri(30, 80), b = ri(10, a - 1); return [`${a}² - ${b}²`, a * a - b * b]; },
    () => { const a = ri(10, 60), b = ri(10, 60), c = ri(5, 30), d = ri(1, c - 1); return [`(${a} + ${b}) × (${c} - ${d})`, (a + b) * (c - d)]; },
    () => { const b = ri(11, 97), a = ri(100, 999); return [`${a} mod ${b}`, a % b]; },
    () => { const r = ri(11, 40), m = ri(5, 25); return [`√${r * r} + ${m}²`, r + m * m]; },
    () => { const z = ri(3, 12), x = z * ri(3, 12), y = ri(6, 30); return [`(${x} × ${y}) ÷ ${z}`, (x * y) / z]; },
  ],
  god: [
    () => { const a = ri(112, 987), b = ri(112, 987); return [`${a} × ${b}`, a * b]; },
    () => { const a = ri(5, 20), b = ri(10, 60); return [`${a}³ + ${b}²`, a ** 3 + b * b]; },
    () => { const a = ri(2, 9), n = ri(4, 6); return [`${a}^${n}`, a ** n]; },
    () => { let g, m, n; do { g = ri(2, 30); m = ri(2, 15); n = ri(2, 15); } while (gcd(m, n) !== 1 || m === n); return [`FPB(${g * m}, ${g * n})`, g]; },
    () => { let g, m, n; do { g = ri(2, 20); m = ri(2, 12); n = ri(2, 12); } while (gcd(m, n) !== 1 || m === n); return [`KPK(${g * m}, ${g * n})`, g * m * n]; },
    () => { const a = ri(5, 8), b = ri(3, a - 1); return [`${a}! ÷ ${b}!`, fact(a) / fact(b)]; },
    () => { const a = ri(20, 99), b = ri(1, 19); return [`(${a} + ${b})² - (${a} - ${b})²`, 4 * a * b]; },
    () => { const a = ri(12, 50), b = ri(3, 12), c = ri(100, 999); return [`${a}² × ${b} - ${c}`, a * a * b - c]; },
  ],
};

/** Buat satu soal: { text, answer } */
function makeQuestion(level, prevText) {
  const list = G[level] || G.easy;
  for (let i = 0; i < 6; i++) {
    const [text, answer] = pick(list)();
    if (text !== prevText && Number.isInteger(answer) && Number.isSafeInteger(answer)) return { text, answer };
  }
  const [text, answer] = pick(list)();
  return { text, answer };
}

module.exports = { LEVELS, makeQuestion };
