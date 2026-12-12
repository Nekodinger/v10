/* ============================================================
   tests/e2e.mjs - uji ujung-ke-ujung V9 di browser (Playwright)
   Menjalankan tests/dev-server.mjs (PGlite + mock Claude) lalu
   menelusuri alur siswa dan guru. Jalankan: node tests/e2e.mjs
   ============================================================ */
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4710, BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = path.join(ROOT, "tests", "screenshots");
fs.mkdirSync(SHOTS, { recursive: true });
const srv = spawn(process.execPath, ["tests/dev-server.mjs"], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
srv.stderr.on("data", d => process.stderr.write("[srv] " + d));
await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error("server timeout")), 20000); srv.stdout.on("data", d => { if (String(d).includes("dev server")) { clearTimeout(to); res(); } }); });

const api = async (body) => (await fetch(BASE + "/api/backend", { method: "POST", body: JSON.stringify(body) })).json();
const browser = await chromium.launch();
let passed = 0;
const pageErrors = [];
async function newPage(viewport, opts) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1360, height: 900 }, acceptDownloads: true });
  // Tutorial interaktif dimatikan di uji alur; diuji tersendiri (opts.tour)
  if (!(opts && opts.tour)) await ctx.addInitScript(() => { try { localStorage.setItem("emergent.tour.disabled", "1"); } catch (e) { /* abaikan */ } });
  // Jendela info juri BETC 2026 diuji tersendiri; tes lain mulai dengan jendela itu sudah ditutup.
  if (!(opts && opts.betc)) await ctx.addInitScript(() => { try { sessionStorage.setItem("emergent.betc.seen", "1"); } catch (e) { /* abaikan */ } });
  const pg = await ctx.newPage();
  // CDN tidak bisa diakses dari lingkungan tes: MathJax dilayani dari node_modules
  // (versi sama dengan yang dimuat index.html), font Google diblokir (fallback).
  await pg.route("**/*", r => {
    const u = r.request().url();
    if (/cdn\.jsdelivr\.net\/npm\/mathjax@3\.2\.2\/es5\/(.+)$/.test(u)) {
      const f = path.join(ROOT, "node_modules/mathjax/es5", u.match(/es5\/(.+)$/)[1]);
      return fs.existsSync(f) ? r.fulfill({ path: f, contentType: "text/javascript" }) : r.abort();
    }
    // FONT_DIR (opsional): folder berisi file woff2 Jost/DM Sans untuk screenshot yang akurat
    if (process.env.FONT_DIR && /fonts\.googleapis\.com\/css2/.test(u)) {
      const css = fs.readdirSync(process.env.FONT_DIR).filter(f => /\.woff2$/.test(f)).map(f => {
        const m = f.match(/^(jost|dm-sans)-latin-(\d00)-normal\.woff2$/); if (!m) return "";
        return `@font-face{font-family:"${m[1] === "jost" ? "Jost" : "DM Sans"}";font-weight:${m[2]};src:url(https://fonts.gstatic.com/local/${f}) format("woff2")}`;
      }).join("\n");
      return r.fulfill({ body: css, contentType: "text/css" });
    }
    if (process.env.FONT_DIR && /fonts\.gstatic\.com\/local\//.test(u)) return r.fulfill({ path: path.join(process.env.FONT_DIR, u.split("/local/")[1]), contentType: "font/woff2" });
    return /googleapis|gstatic|jsdelivr/.test(u) ? r.abort() : r.continue();
  });
  pg.on("pageerror", e => pageErrors.push(String(e)));
  pg.on("console", m => { if (/Content Security Policy|Refused to (load|execute|apply|frame|connect)/i.test(m.text())) pageErrors.push("CSP: " + m.text()); });
  return pg;
}
async function step(name, fn) {
  try { await fn(); passed++; console.log("  ok  " + name); }
  catch (e) {
    console.error("  FAIL " + name + "\n", e);
    try {
      await pg.screenshot({ path: path.join(SHOTS, "FAIL.png") });
      console.error("state:", await pg.evaluate(() => ({ steps: [...document.querySelectorAll(".gate-step")].filter(x => !x.hidden).map(x => x.id), ls: { ...localStorage }, status: [...document.querySelectorAll(".onboarding-status")].map(x => x.textContent) })));
    } catch (err) { /* abaikan */ }
    await browser.close(); srv.kill(); process.exit(1);
  }
}
// V10: admin membuat akun guru; guru masuk dengan nama pengguna + kata sandi.
const ADM = (await api({ mode: "admin_login", username: "admin", password: "admin-uji" })).token;
assert.ok(ADM, "admin can sign in with ADMIN_PASSWORD");
const tcr = await api({ mode: "admin_teacher_create", adminToken: ADM, name: "Guru Uji", username: "guru.uji", password: "sandi-guru-uji" });
assert.ok(tcr.teacher, "teacher account created: " + JSON.stringify(tcr));
const TT = (await api({ mode: "teacher_login", username: "guru.uji", password: "sandi-guru-uji" })).token;
assert.ok(TT, "teacher can sign in");
async function teacherLoginUI(tp) {
  await tp.goto(BASE + "/teacher.html");
  await tp.fill("#teacher-username-input", "guru.uji");
  await tp.fill("#teacher-password-input", "sandi-guru-uji");
  await tp.click("#teacher-login-btn");
  await tp.waitForSelector("#teacher-panel:not([hidden])");
}
// Akun dibuat guru lebih dulu (Panel Guru -> Group Management)
const reg = await api({ mode: "teacher_accounts_add", teacherToken: TT, lines: [
  { name: "Rina Putri", className: "XII IPA 1", group: "Kelompok 1" },
  { name: "Budi Santoso", className: "XII IPA 1", group: "Kelompok 1" }
] });
const PIN = Object.fromEntries(reg.created.map(c => [c.name, c.pin]));
async function loginStudent(p, name, pin, mode) {
  await p.goto(BASE + "/");
  await p.click("#gate-role-student-btn");
  await p.fill("#gate-login-name-input", name);
  await p.fill("#gate-login-pin-input", pin);
  await p.click("#gate-login-btn");
  if (!mode) return;
  await p.click("#gate-mode-" + mode + "-btn");
}
async function joinClassAtGate(p, code) {
  await p.click("#gate-mode-class-btn");
  await p.fill("#gate-student-code-input", code);
  await p.click("#gate-student-code-btn");
}
const tabDone = (p, tab) => p.evaluate(t => document.querySelector(`.tab-btn[data-tab="${t}"]`).classList.contains("done") && getComputedStyle(document.querySelector(`.tab-btn[data-tab="${t}"] .tab-done`)).display !== "none", tab);
let classCode = null;
async function passMateri(p) {
  // Dalam sesi kelas guru langsung membawa siswa ke topik (tanpa layar sambutan)
  await p.waitForFunction(() => { const w = document.getElementById("welcome-start-btn"); return (w && w.offsetParent) || document.querySelector(".deck-slide"); });
  if (await p.isVisible("#welcome-start-btn")) await p.click("#welcome-start-btn");
  await p.waitForSelector(".deck-slide");
  await p.click("#progress-next-btn");
  const corr = await p.evaluate(() => currentTopic.materiCheck.map(q => q.correct));
  for (let i = 0; i < corr.length; i++) await p.check(`#confirm-modal input[name="cq-${i}"][value="${corr[i]}"]`);
  await p.click("#confirm-modal-submit-btn");
}

const pg = await newPage();
await pg.addInitScript(() => { Math.random = () => 0.9999; }); // urutan soal deterministik di tes

await step("no API-key UI anywhere; brand & logo present", async () => {
  await pg.goto(BASE + "/");
  const text = await pg.evaluate(() => document.documentElement.outerHTML);
  assert.ok(!/gemini|aistudio|AIza|apikey|api key/i.test(text), "no API key wording in index.html");
  assert.ok(await pg.isVisible("#gate-step-role"));
  await pg.screenshot({ path: path.join(SHOTS, "01-gate.png") });
});
await step("account login (name + PIN), class code checked, self-study enters", async () => {
  assert.equal(await pg.getAttribute("#gate-role-teacher-link", "href"), "teacher.html");
  await loginStudent(pg, "Rina Putri", "000000");
  await pg.waitForFunction(() => /tidak cocok/i.test(document.getElementById("gate-login-status").textContent));
  await pg.fill("#gate-login-pin-input", PIN["Rina Putri"]);
  await pg.click("#gate-login-btn");
  await pg.waitForSelector("#gate-step-student-mode:not([hidden])");
  await pg.click("#gate-mode-class-btn");
  await pg.fill("#gate-student-code-input", "SALAH1");
  await pg.click("#gate-student-code-btn");
  await pg.waitForFunction(() => /tidak valid/i.test(document.getElementById("gate-student-code-status").textContent));
  await pg.click("#gate-student-code-back-btn");
  await pg.click("#gate-mode-self-btn");
  await pg.waitForSelector("#site-shell:not([hidden])");
  await pg.waitForFunction(() => document.getElementById("user-chip-mode").textContent.trim() !== "", null, { timeout: 10000 });
  assert.equal(await pg.textContent("#user-chip-mode"), "Mandiri");
  await pg.screenshot({ path: path.join(SHOTS, "02-home.png") });
});
await step("Materi: slide viewer renders 31 slides with embeds and builds", async () => {
  await pg.click("#welcome-start-btn");
  await pg.waitForSelector(".deck-slide");
  assert.equal(await pg.textContent(".deck-counter"), "01 / 31");
  assert.ok(await pg.isHidden("#plan-toggle-btn"), "project plan button hidden before the Experiment tab is reached");
  await pg.evaluate(() => SlideViewer.current().go(7));
  assert.equal(await pg.locator(".deck-stage iframe.deck-embed").count(), 1, "x-embed becomes sandboxed iframe");
  await pg.evaluate(() => SlideViewer.current().go(12));
  await pg.click('[data-act="next"]');
  assert.equal(await pg.textContent(".deck-counter"), "14 / 31");
  assert.ok(await pg.locator(".deck-stage .build-hidden").count() >= 4, "builds hidden at start");
  await pg.click('[data-act="next"]');
  assert.ok(await pg.locator(".deck-stage .build-hidden").count() >= 3);
  await pg.keyboard.press("ArrowRight");
  await pg.waitForTimeout(3000); // laporan progres slide (debounce 2,5 s)
  await pg.screenshot({ path: path.join(SHOTS, "03-materi.png") });
});
await step("Materi gate: fail keeps modal open, pass unlocks Eksperimen", async () => {
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.click("#progress-next-btn");
  const n = await pg.locator("#confirm-modal .question-card").count();
  assert.equal(n, 5);
  const corr = await pg.evaluate(() => currentTopic.materiCheck.map(q => q.correct));
  for (let i = 0; i < n; i++) await pg.check(`#confirm-modal input[name="cq-${i}"][value="${(corr[i] + 1) % 4}"]`);
  await pg.click("#confirm-modal-submit-btn");
  assert.ok(await pg.isVisible("#confirm-modal"), "modal stays open on fail");
  // Revisi pasca-sidang: jawaban salah memberi petunjuk + rujukan slide, tanpa membocorkan pembahasan
  const fbText = await pg.locator("#confirm-modal .confirm-feedback").first().textContent();
  assert.match(fbText, /Belum tepat/); assert.match(fbText, /9702 §20\.[1-5]/);
  assert.ok(await pg.locator("#confirm-modal .study-ref-link").count() >= 5, "every wrong answer links to the material");
  for (let i = 0; i < n; i++) await pg.check(`#confirm-modal input[name="cq-${i}"][value="${corr[i]}"]`);
  await pg.click("#confirm-modal-submit-btn");
  await pg.waitForSelector("#panel-eksperimen.active .lkpd");
  // V11: tidak ada lagi progress bar; status selesai tampil di tab, tombol lanjut di bawah konten
  assert.equal(await pg.locator("#progress-steps, .progress-step").count(), 0, "old progress bar removed");
  assert.ok(await tabDone(pg, "materi"), "Materi shows the green done mark");
  await pg.waitForSelector("#plan-toggle-btn:not([hidden])", { timeout: 4000 });
  assert.ok(!(await tabDone(pg, "eksperimen")), "Eksperimen not done yet");
  const order = await pg.evaluate(() => document.querySelector(".tab-panels").compareDocumentPosition(document.getElementById("topic-progress")) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(order, "continue button sits below the tab content");
  const yTabs = await pg.waitForFunction(() => { const y = document.querySelector(".topic-view .tabs").getBoundingClientRect().top; return y >= 0 && y < 260 ? y : false; }, null, { timeout: 4000 }).then(h => h.jsonValue()).catch(async () => pg.evaluate(() => document.querySelector(".topic-view .tabs").getBoundingClientRect().top));
  assert.ok(yTabs >= 0 && yTabs < 260, "after continuing, page scrolls back to the top of the new tab (" + yTabs + ")");
});
await step("LKPD virtual: readings, graph, save, checks without leaking values, submit", async () => {
  await pg.waitForSelector("#group-banner-eksperimen.gb-leader");
  assert.match(await pg.textContent("#group-banner-eksperimen"), /ketua Kelompok 1/);
  // Alat Sederhana & Lab: tabel No | Alat | Jumlah | Gambar
  await pg.click('.eks-variant-btn[data-variant="sederhana"]');
  await pg.waitForSelector(".lkpd-mat-table");
  assert.equal(await pg.locator(".lkpd-mat-table tbody tr").count(), 10);
  assert.ok((await pg.getAttribute(".lkpd-mat-table img", "src")).startsWith("https://thumb.wikimedia.org/"));
  assert.match(await pg.textContent(".lkpd-mat-credit"), /Wikimedia Commons/);
  await pg.locator(".lkpd-mat-table").scrollIntoViewIfNeeded();
  await pg.screenshot({ path: path.join(SHOTS, "18-materials-simple.png") });
  await pg.click('.eks-variant-btn[data-variant="laboratorium"]');
  await pg.waitForFunction(() => document.querySelectorAll(".lkpd-mat-table tbody tr").length === 7);
  assert.equal(await pg.locator(".lkpd-mat-svg svg").count(), 1, "current balance row shows the set-up illustration");
  await pg.click('.eks-variant-btn[data-variant="virtual"]');
  await pg.waitForSelector('.lkpd[data-mode="virtual"]');
  // Rakit alat dulu: kontrol pengukuran tersembunyi, urutan salah diberi petunjuk
  assert.ok(await pg.isHidden('[data-act="vlab-read"]'), "measuring locked until assembled");
  await pg.click('[data-asm-part="ammeter"]');
  assert.match(await pg.textContent("[data-asm-msg]"), /neraca elektronik harus diletakkan dulu/);
  await pg.click('[data-asm-part="balance"]');
  // seret magnet ke meja kerja (pointer drag)
  const mg = await pg.locator('[data-asm-part="magnets"]').boundingBox();
  const bench = await pg.locator("[data-asm-drop]").boundingBox();
  await pg.mouse.move(mg.x + mg.width / 2, mg.y + mg.height / 2);
  await pg.mouse.down();
  await pg.mouse.move(bench.x + bench.width / 2, bench.y + bench.height / 2, { steps: 8 });
  await pg.mouse.up();
  await pg.waitForFunction(() => LKPD._ctx().st.asm === 2);
  assert.match(await pg.textContent("#vlab-balance-display"), /41,37 g/, "balance shows magnet mass before tare");
  await pg.locator("[data-asm]").scrollIntoViewIfNeeded();
  await pg.screenshot({ path: path.join(SHOTS, "17-assemble.png") });
  for (const part of ["tare", "wire", "ammeter", "supply", "leads"]) await pg.click(`[data-asm-part="${part}"]`);
  assert.match(await pg.textContent("[data-asm-msg]"), /Rangkaian lengkap/);
  assert.match(await pg.textContent("#vlab-balance-display"), /0,00 g/);
  assert.ok(await pg.isVisible('[data-act="vlab-read"]'));
  const I = ["0.5", "1", "1.5", "2", "2.5"];
  for (let k = 0; k < 15; k++) {
    await pg.selectOption("[data-vlab-i]", I[Math.floor(k / 3)]);
    await pg.click('[data-act="vlab-read"]');
    await pg.waitForFunction(() => !document.querySelector('[data-act="vlab-read"]').disabled);
  }
  await pg.click('[data-act="save-table"]');
  await pg.waitForFunction(() => /tersimpan/i.test(document.querySelector("[data-table-status]").textContent));
  const gradient = await pg.evaluate(() => {
    const rows = LKPD._ctx().st.table.rows.map(r => ({ x: Number(r.I), y: r.values.map(v => parseFloat(String(v).replace(",", "."))).reduce((a, b) => a + b, 0) / 3 * 9.81 / 1000 }));
    const n = rows.length, sx = rows.reduce((a, r) => a + r.x, 0), sy = rows.reduce((a, r) => a + r.y, 0), sxx = rows.reduce((a, r) => a + r.x * r.x, 0), sxy = rows.reduce((a, r) => a + r.x * r.y, 0);
    return (n * sxy - sx * sy) / (n * sxx - sx * sx);
  });
  const B = gradient / 0.045;
  await pg.fill('[data-calc="calcB"]', (B * 3).toFixed(3));
  await pg.click('[data-check="calcB"]');
  const fbWrong = await pg.textContent('[data-fb="calcB"]');
  assert.match(fbWrong, /terlalu besar/);
  assert.ok(!fbWrong.includes(B.toFixed(2)) && !fbWrong.includes(B.toFixed(2).replace(".", ",")), "wrong feedback must not reveal B");
  await pg.fill('[data-calc="calcB"]', B.toFixed(3).replace(".", ","));
  await pg.click('[data-check="calcB"]');
  assert.match(await pg.textContent('[data-fb="calcB"]'), /Tepat/);
  for (const id of ["predict", "gradient", "reverse", "intercept"]) {
    const correct = await pg.evaluate(i => LKPD._ctx().def.sections.find(s => s.id === i).correct, id);
    await pg.check(`input[name="lk-${id}"][value="${correct}"]`);
    await pg.click(`[data-check="${id}"]`);
  }
  await pg.click('[data-reveal="conclusion"]');
  assert.ok(await pg.isHidden('[data-model="conclusion"]'), "sample answer locked until student writes");
  await pg.fill('[data-open="conclusion"]', "F sebanding dengan I karena grafik lurus melalui titik asal; B sekitar 0,2 T.");
  await pg.fill('[data-open="virtual-vs-real"]', "Pemanasan kawat dan kawat menyentuh magnet tidak muncul pada alat virtual.");
  assert.match(await pg.textContent(".lkpd-identity"), /Kelompok 1/);
  const steps = await pg.locator(".lkpd [data-tick]").count();
  for (let i = 0; i < steps; i++) await pg.locator(".lkpd [data-tick]").nth(i).check();
  assert.equal(await pg.textContent(".lkpd-score-big"), "5/5");
  await pg.click('[data-act="submit"]');
  await pg.waitForSelector("[data-submitted]:not([hidden])");
  await pg.locator(".lkpd-head").scrollIntoViewIfNeeded();
  await pg.screenshot({ path: path.join(SHOTS, "04-lkpd.png") });
});
await step("Eksperimen gate -> teacher approves -> Latihan & Makerspace unlock", async () => {
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.click("#progress-next-btn");
  const corr = await pg.evaluate(() => currentTopic.eksperimenCheck.map(q => q.correct));
  for (let i = 0; i < corr.length; i++) await pg.check(`#confirm-modal input[name="cq-${i}"][value="${corr[i]}"]`);
  await pg.click("#confirm-modal-submit-btn");
  await pg.waitForSelector("#eksperimen-gate-banner.gate-pending");
  const ro = await api({ mode: "teacher_roster", teacherToken: TT });
  const req = ro.gatePending.find(g => g.stage === "eksperimen" && g.label === "Kelompok 1 (XII IPA 1)");
  assert.ok(req && /5\/5/.test(req.summary), "gate summary includes LKPD score: " + (req && req.summary));
  await api({ mode: "teacher_gate_decide", teacherToken: TT, topicId: req.topicId, studentId: req.studentId, stage: "eksperimen", decision: "approved" });
  await pg.waitForSelector("#eksperimen-gate-banner.gate-approved", { timeout: 15000 });
  assert.ok(!(await pg.getAttribute('.tab-btn[data-tab="lab"]', "class")).includes("locked"));
  assert.ok(await tabDone(pg, "eksperimen"), "Eksperimen done after teacher approval");
  assert.ok(!(await tabDone(pg, "latihan")), "Latihan not done yet");
});
await step("Latihan answers are recorded", async () => {
  await pg.click('.tab-btn[data-tab="latihan"]');
  await pg.locator("#panel-latihan input[type=radio]").first().check();
  await pg.locator("[data-latihan-check]").first().click();
  await pg.waitForSelector(".latihan-fb:not([hidden])");
  // Revisi pasca-sidang: soal 2 dijawab salah -> petunjuk + tautan ke slide Fleming, kunci belum dibuka
  const card2 = pg.locator("#panel-latihan .question-card").nth(1);
  await card2.locator('input[type=radio][value="1"]').check();
  await card2.locator("[data-latihan-check]").click();
  const fb2 = await card2.locator(".latihan-fb").textContent();
  assert.match(fb2, /Belum tepat/); assert.match(fb2, /tangan kiri Fleming/); assert.match(fb2, /9702 §20\.2/);
  assert.equal(await card2.locator(".opt-correct").count(), 0, "correct option not revealed after a wrong try");
  assert.ok(!(await card2.locator(".solution").evaluate(el => el.classList.contains("show"))), "worked solution stays hidden");
  await pg.screenshot({ path: path.join(SHOTS, "30-latihan-feedback.png") });
  await card2.locator(".study-ref-link").first().click();
  await pg.waitForSelector("#panel-materi.active");
  await pg.waitForFunction(() => (document.querySelector("#materi-slides .deck-counter") || {}).textContent === "13 / 31", null, { timeout: 4000 });
  await pg.click('.tab-btn[data-tab="latihan"]');
  await card2.locator('input[type=radio][value="0"]').check();
  await card2.locator("[data-latihan-check]").click();
  assert.match(await card2.locator(".latihan-fb").textContent(), /Benar/);
  assert.ok(await card2.locator(".solution").evaluate(el => el.classList.contains("show")), "solution shown after the correct answer");
  // soal uraian: pembahasan + daftar periksa langkah dengan tautan materi
  const card3 = pg.locator("#panel-latihan .question-card").nth(2);
  await card3.locator("[data-latihan-reveal]").click();
  assert.ok(await card3.locator(".study-checks li").count() >= 3, "structured question shows a step checklist");
  // tombol lanjut di bawah soal terakhir -> Makerspace, Latihan ditandai selesai
  assert.match(await pg.textContent("#progress-next-btn"), /Makerspace/);
  await pg.click("#progress-next-btn");
  await pg.waitForSelector("#panel-lab.active");
  assert.ok(await tabDone(pg, "latihan"), "Latihan done after continuing");
  assert.ok(!(await tabDone(pg, "lab")), "Makerspace not done before teacher confirms");
});
await step("Self-study: no AI (Tutor & Makerspace hidden, server refuses)", async () => {
  await pg.click('.tab-btn[data-tab="lab"]');
  await pg.waitForSelector("#lab-class-only:not([hidden])");
  assert.ok(await pg.isHidden("#generate-btn"), "generator hidden in self-study");
  assert.ok(await pg.isHidden("#chatbot-toggle-btn"), "tutor hidden in self-study");
  const r = await pg.evaluate(() => fetch("/api/ai", { method: "POST", headers: { "Content-Type": "text/plain" },
    body: JSON.stringify(Object.assign({ mode: "chat", message: "halo", topicId: "magnetic-fields" }, authFields())) }).then(async x => ({ s: x.status, d: await x.json() })));
  assert.equal(r.s, 403); assert.equal(r.d.code, "CLASS_ONLY");
  await pg.screenshot({ path: path.join(SHOTS, "16-self-no-ai.png") });
});
await step("Makerspace: streaming generate, edit, reflection to teacher", async () => {
  const s = await api({ mode: "teacher_session", teacherToken: TT, action: "start", topicId: "magnetic-fields", tabIndex: 0 });
  classCode = s.state.code;
  await pg.click("#lab-class-only-join-btn");
  await pg.fill("#class-session-code-input", classCode);
  await pg.click("#class-session-join-btn");
  await pg.waitForFunction(() => /Kelas/.test(document.getElementById("user-chip-mode").textContent));
  await pg.click("#settings-close-btn");
  await pg.click('.tab-btn[data-tab="lab"]');
  await pg.waitForSelector("#lab-class-only", { state: "hidden" });
  await pg.fill("#pf-goal", "mengamati hubungan arus dan gaya pada kawat");
  await pg.click("#pf-build-btn");
  await pg.click("#generate-btn");
  await pg.waitForFunction(() => /selesai/.test(document.getElementById("generate-status").textContent), null, { timeout: 15000 });
  const src = await pg.getAttribute("#preview-frame", "srcdoc");
  assert.ok(src.startsWith("<!DOCTYPE html>"));
  // Koneksi putus di tengah streaming -> dilanjutkan otomatis tanpa klik
  await pg.evaluate(() => fetch("/__dropnext"));
  await pg.click("#generate-btn");
  await pg.waitForFunction(() => /otomatis/.test(document.getElementById("generate-status").textContent), null, { timeout: 15000 });
  await pg.waitForFunction(() => /selesai|dilanjutkan/.test(document.getElementById("generate-status").textContent), null, { timeout: 20000 });
  const src2 = await pg.getAttribute("#preview-frame", "srcdoc");
  assert.ok(src2.startsWith("<!DOCTYPE html>") && /<\/html>\s*$/.test(src2), "auto-resumed HTML must be complete");
  assert.equal(await pg.isHidden("#continue-gen-btn"), true);
  await pg.fill("#edit-followup-input", "tambahkan label satuan");
  await pg.click("#edit-followup-btn");
  await pg.waitForFunction(() => /direvisi/.test(document.getElementById("edit-followup-status").textContent), null, { timeout: 15000 });
  await pg.fill("#lab-reflection-input", "Saat arus nol gaya juga nol, sesuai F = BIL; saat arus dua kali gaya dua kali.");
  await pg.click("#lab-reflection-submit-btn");
  await pg.waitForSelector("#lab-gate-banner.gate-pending");
  await pg.locator(".lab-grid").scrollIntoViewIfNeeded();
  await pg.screenshot({ path: path.join(SHOTS, "05-makerspace.png") });
});
await step("Makerspace confirmed by teacher -> all four tabs show the done mark", async () => {
  const ro = await api({ mode: "teacher_roster", teacherToken: TT });
  const req = ro.gatePending.find(g => g.stage === "lab");
  assert.ok(req, "lab reflection is pending at the teacher");
  await api({ mode: "teacher_gate_decide", teacherToken: TT, topicId: req.topicId, studentId: req.studentId, stage: "lab", decision: "approved" });
  await pg.waitForSelector("#lab-gate-banner.gate-approved", { timeout: 15000 });
  for (const tab of ["materi", "eksperimen", "latihan", "lab"]) assert.ok(await tabDone(pg, tab), tab + " done");
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.screenshot({ path: path.join(SHOTS, "21-tabs-done.png") });
});
await step("Group member: leader name + read-only LKPD & simulation on own device", async () => {
  const bp = await newPage();
  await bp.addInitScript(() => { Math.random = () => 0.9999; });
  await loginStudent(bp, "Budi", PIN["Budi Santoso"]);
  await bp.waitForSelector("#gate-step-student-mode:not([hidden])");
  await joinClassAtGate(bp, classCode);
  await bp.waitForSelector("#site-shell:not([hidden])");
  await passMateri(bp);
  await bp.waitForSelector("#group-banner-eksperimen.gb-member");
  assert.match(await bp.textContent("#group-banner-eksperimen"), /Rina Putri/);
  await bp.waitForFunction(() => document.querySelector(".lkpd-score-big") && document.querySelector(".lkpd-score-big").textContent === "5/5", null, { timeout: 20000 });
  assert.ok(await bp.locator(".lkpd.lkpd-readonly").count() === 1);
  assert.ok(await bp.locator('.lkpd [data-open="conclusion"]').isDisabled());
  assert.ok(await bp.isHidden('.lkpd [data-act="submit"]'));
  await bp.click('.eks-variant-btn[data-variant="laboratorium"]');
  assert.equal(await bp.getAttribute('.eks-variant-btn[data-variant="virtual"]', "class"), "eks-variant-btn active", "member cannot switch variant");
  await bp.screenshot({ path: path.join(SHOTS, "13-member-eksperimen.png") });
  // Eksperimen kelompok sudah disetujui guru -> Latihan & Makerspace anggota ikut terbuka
  await bp.waitForFunction(() => !document.querySelector('.tab-btn[data-tab="lab"]').classList.contains("locked"), null, { timeout: 20000 });
  await bp.click('.tab-btn[data-tab="lab"]');
  await bp.waitForSelector("#group-banner-lab.gb-member");
  assert.ok(await bp.isHidden("#generate-btn"), "member cannot generate");
  await bp.waitForFunction(() => (document.getElementById("preview-frame").getAttribute("srcdoc") || "").includes("</html>"), null, { timeout: 20000 });
  assert.match(await bp.textContent("#group-lab-note"), /tambahkan label satuan/);
  assert.ok(await bp.isHidden("#lab-reflection-section"));
  await bp.screenshot({ path: path.join(SHOTS, "14-member-lab.png") });
  await bp.close();
});
await step("Leader on a second device: read-only until moved, then takes over", async () => {
  const rp = await newPage();
  await loginStudent(rp, "Rina Putri", PIN["Rina Putri"]);
  await rp.waitForSelector("#gate-step-student-mode:not([hidden])");
  await joinClassAtGate(rp, classCode);
  await rp.waitForSelector("#site-shell:not([hidden])");
  await rp.waitForFunction(() => { const w = document.getElementById("welcome-start-btn"); return (w && w.offsetParent) || document.querySelector(".deck-slide"); });
  if (await rp.isVisible("#welcome-start-btn")) await rp.click("#welcome-start-btn");
  await rp.waitForFunction(() => !document.querySelector('.tab-btn[data-tab="lab"]').classList.contains("locked"), null, { timeout: 20000 });
  await rp.click('.tab-btn[data-tab="lab"]');
  await rp.waitForSelector("#group-banner-lab.gb-blocked");
  assert.ok(await rp.isHidden("#generate-btn"));
  await rp.click("[data-group-takeover]");
  await rp.waitForSelector("#group-banner-lab.gb-leader");
  assert.ok(await rp.isVisible("#generate-btn"));
  await rp.close();
  // perangkat pertama sekarang ditolak server saat menulis
  const r = await pg.evaluate(() => apiCall("lkpd_save", { topicId: "magnetic-fields", lkpdMode: "virtual", data: {}, progress: 0 }));
  assert.equal(r._status, 409);
});
await step("Project plan: one shared sheet per group, live updates, presence, Makerspace fill", async () => {
  const ra = await newPage(), ba = await newPage();
  for (const [p, n] of [[ra, "Rina Putri"], [ba, "Budi Santoso"]]) {
    await loginStudent(p, n, PIN[n], "self");
    await p.waitForSelector("#site-shell:not([hidden])");
    await p.waitForFunction(() => { const w = document.getElementById("welcome-start-btn"); return (w && w.offsetParent) || document.querySelector(".deck-slide"); });
    if (await p.isVisible("#welcome-start-btn")) await p.click("#welcome-start-btn");
    await p.waitForSelector("#plan-toggle-btn:not([hidden])", { timeout: 8000 });
    await p.click("#plan-toggle-btn");
    await p.waitForSelector('#plan-overlay:not([hidden]) [data-k="p_vars"]');
  }
  // Rina menulis; Budi melihat isinya muncul tanpa memuat ulang
  await ra.click('[data-k="p_vars"]');
  await ra.keyboard.type("arus I 0-3 A, panjang kawat L 2-8 cm");
  await ra.waitForFunction(() => /Tersimpan/.test(document.getElementById("plan-save-state").textContent), null, { timeout: 8000 });
  await ba.waitForFunction(() => document.querySelector('[data-k="p_vars"]').value === "arus I 0-3 A, panjang kawat L 2-8 cm", null, { timeout: 10000 });
  // kehadiran: Budi melihat Rina sedang mengisi kolom variabel
  await ra.click('[data-k="p_vars"]');
  await ba.waitForFunction(() => /Rina Putri sedang mengisi/.test(document.querySelector('[data-pres-for="p_vars"]').textContent), null, { timeout: 10000 });
  assert.match(await ba.textContent("#plan-members"), /Rina/);
  // Budi mengisi kolom lain di saat yang sama; tidak saling menimpa
  await ba.fill('[data-k="idea_1"]', "Slider arus dan pembacaan neraca dalam gram");
  await ba.selectOption('[data-k="cat_1"]', "a");
  await ra.fill('[data-k="p_goal"]', "siswa menemukan bahwa gradien grafik F-I sama dengan BL");
  await ra.fill('[data-k="full_prompt"]', "Buat alat peraga virtual neraca arus dengan slider arus 0-3 A dan grafik F terhadap I.");
  await ra.waitForFunction(() => document.querySelector('[data-k="idea_1"]').value.startsWith("Slider arus"), null, { timeout: 10000 });
  await ba.waitForFunction(() => document.querySelector('[data-k="p_goal"]').value.startsWith("siswa menemukan"), null, { timeout: 10000 });
  // konflik pada kolom yang sama: versi lama ditolak server, tidak menimpa diam-diam
  const before = await api({ mode: "plan_get", token: await ra.evaluate(() => getAccessToken()), topicId: "magnetic-fields" });
  const ver = before.fields.unique ? before.fields.unique.ver : 0;
  const tokB = await ba.evaluate(() => getAccessToken());
  const w1 = await api({ mode: "plan_save", token: tokB, topicId: "magnetic-fields", patches: [{ k: "unique", v: "Mode tebak nilai B", base: ver }] });
  assert.equal(w1.results.unique.ok, true);
  const w2 = await api({ mode: "plan_save", token: tokB, topicId: "magnetic-fields", patches: [{ k: "unique", v: "versi usang", base: ver }] });
  assert.equal(w2.results.unique.ok, false, "stale write rejected");
  assert.equal(w2.fields.unique.v, "Mode tebak nilai B");
  assert.equal((await api({ mode: "plan_save", token: tokB, topicId: "magnetic-fields", patches: [{ k: "bad key!", v: "x", base: 0 }] })).results["bad key!"], undefined, "invalid field names ignored");
  await ra.screenshot({ path: path.join(SHOTS, "24-project-plan.png") });
  // tutup dengan tombol di kanan atas
  await ra.click("#plan-close-btn");
  await ra.waitForSelector("#plan-overlay", { state: "hidden" });
  // Makerspace: isi Generator dari rencana proyek
  await ra.evaluate(() => { document.getElementById("pf-variables").value = ""; });
  await ra.evaluate(() => window.ProjectPlan.fillGenerator());
  assert.equal(await ra.inputValue("#pf-variables"), "arus I 0-3 A, panjang kawat L 2-8 cm");
  assert.match(await ra.inputValue("#final-prompt"), /alat peraga virtual neraca arus/);
  await ra.context().close(); await ba.context().close();
});
await step("Tutor chat streams a reply", async () => {
  await pg.click("#chatbot-toggle-btn");
  await pg.fill("#chatbot-input", "Kenapa F = BIL?");
  await pg.press("#chatbot-input", "Enter");
  await pg.waitForFunction(() => /Pertanyaan bagus/.test(document.getElementById("chatbot-messages").textContent));
  await pg.screenshot({ path: path.join(SHOTS, "06-chat.png") });
  await pg.click("#chatbot-close-btn");
  // Sesi kelas berakhir -> kembali mandiri, AI mati lagi
  await api({ mode: "teacher_session", teacherToken: TT, action: "end" });
  await pg.evaluate(() => syncClassSession());
  await pg.waitForFunction(() => document.getElementById("user-chip-mode").textContent === "Mandiri");
  assert.ok(await pg.isHidden("#chatbot-toggle-btn"));
});
await step("Class session: join, quiz, session end keeps student inside (V7 bug fixed)", async () => {
  const s = await api({ mode: "teacher_session", teacherToken: TT, action: "start", topicId: "magnetic-fields", tabIndex: 0 });
  await api({ mode: "quiz_bank_save", teacherToken: TT, topicId: "magnetic-fields", questions: [{ type: "mcq", question: "Satuan B adalah", options: ["T", "N", "A", "Wb"], correct: 0 }, { type: "short", question: "Definisikan tesla." }] });
  const bank = await api({ mode: "quiz_bank_get", teacherToken: TT, topicId: "magnetic-fields" });
  await pg.click("#menu-btn");
  await pg.waitForSelector("#menu-drawer.open");
  await pg.click("#settings-btn");
  await pg.fill("#class-session-code-input", s.state.code);
  await pg.click("#class-session-join-btn");
  await pg.waitForFunction(() => /Kelas/.test(document.getElementById("user-chip-mode").textContent));
  await pg.click("#settings-close-btn");
  await api({ mode: "quiz_publish", teacherToken: TT, topicId: "magnetic-fields", questions: bank.questions });
  await pg.evaluate(() => syncClassSession());
  await pg.waitForSelector("#quiz-toggle-btn:not([hidden])");
  await pg.click("#quiz-toggle-btn");
  await pg.locator("#quiz-modal-body input[type=radio]").first().check();
  await pg.fill("#quiz-modal-body textarea", "1 T = 1 N A^-1 m^-1");
  await pg.click("#quiz-modal-submit-btn");
  await pg.waitForFunction(() => document.getElementById("quiz-modal-submit-btn").disabled && document.getElementById("quiz-modal-status").textContent.length > 3);
  await pg.click("#quiz-modal-close-btn");
  // Tes sumatif: lembar tes di web (pilih, ketik, persamaan, tulis tangan), simpan & kumpulkan
  const pub = await api({ mode: "test_publish", teacherToken: TT, topicId: "magnetic-fields", durationMin: 45 });
  assert.ok(pub.test && pub.test.active, "test published: " + JSON.stringify(pub));
  await pg.evaluate(() => syncClassSession());
  await pg.waitForSelector("#ts-toggle-btn:not([hidden])");
  await pg.click("#ts-toggle-btn");
  await pg.waitForSelector("#ts-sheet .ts-paper .ts-answer .ts-ans-text");
  assert.equal(await pg.locator("#ts-sheet .ts-key").count(), 0, "no keys for students");
  assert.ok(!(await pg.textContent("#ts-sheet")).includes("Kerapatan garis menunjukkan"), "explanations never reach students");
  assert.match(await pg.textContent("#ts-timer"), /^4[45]:\d\d$/);
  await pg.check('#ts-sheet input[data-mcq="A1"][value="2"]');
  await pg.check('#ts-sheet input[data-mcq="A2"][value="0"]');
  await pg.fill('#ts-sheet [data-answer-key="B1.a"] .ts-ans-text', "Gradien grafik $\\Delta m$ terhadap $I$ konstan, jadi $F \\propto I$.");
  await pg.waitForSelector('#ts-sheet [data-answer-key="B1.a"] .ts-ans-preview:not([hidden]) mjx-container', { timeout: 8000 });
  // persamaan lewat MathLive
  await pg.click('#ts-sheet [data-answer-key="C1"] [data-tool="eq"]');
  await pg.waitForSelector("#ts-eq-field", { timeout: 10000 });
  await pg.waitForTimeout(300);
  await pg.evaluate(() => document.getElementById("ts-eq-field").setValue("B=\\frac{F}{IL}"));
  await pg.click("#ts-eq-insert");
  assert.match(await pg.inputValue('#ts-sheet [data-answer-key="C1"] .ts-ans-text'), /\$B=\\frac\{F\}\{IL\}\$/);
  // tulis tangan
  await pg.click('#ts-sheet [data-answer-key="B2.a"] [data-tool="ink"]');
  const cv = pg.locator('#ts-sheet [data-answer-key="B2.a"] canvas');
  await cv.scrollIntoViewIfNeeded();
  const bb = await cv.boundingBox();
  await pg.mouse.move(bb.x + 30, bb.y + 40); await pg.mouse.down();
  for (let i = 1; i <= 12; i++) await pg.mouse.move(bb.x + 30 + i * 18, bb.y + 40 + (i % 2) * 30);
  await pg.mouse.up();
  await pg.screenshot({ path: path.join(SHOTS, "20-student-test.png") });
  await pg.click("#ts-save-now");
  await pg.waitForFunction(() => /Tersimpan/.test(document.getElementById("ts-save-state").textContent));
  pg.once("dialog", d => d.accept());
  await pg.click("#ts-submit-btn");
  await pg.waitForFunction(() => /dikumpulkan/.test(document.getElementById("ts-save-state").textContent));
  assert.ok(await pg.isDisabled('#ts-sheet [data-answer-key="B1.a"] .ts-ans-text'), "read-only after submit");
  await pg.click("#ts-close-btn");
  assert.match(await pg.textContent("#ts-toggle-label"), /terkumpul/);
  const tr = await api({ mode: "test_results", teacherToken: TT });
  const rr = tr.rows.find(r => r.name === "Rina Putri");
  assert.equal(rr.status, "submitted"); assert.equal(rr.autoScore, 2); assert.equal(tr.test.max, 48);
  const det = await api({ mode: "test_answer_detail", teacherToken: TT, quizId: tr.test.id, studentId: rr.studentId });
  assert.match(det.answers["B2.a"].ink, /^data:image\/png;base64,/);
  assert.match(det.answers.C1.text, /frac/);
  await api({ mode: "teacher_session", teacherToken: TT, action: "end" });
  await pg.evaluate(() => syncClassSession());
  await pg.waitForFunction(() => document.getElementById("user-chip-mode").textContent === "Mandiri");
  assert.ok(await pg.isVisible("#site-shell"), "student stays in the site");
  assert.ok(await pg.isHidden("#onboarding-gate"));
});
await step("Teacher panel: records, detail with LKPD answers, Excel & PDF export", async () => {
  const tp = await newPage({ width: 1400, height: 900 });
  await teacherLoginUI(tp);
  // Guru hanya bisa memilih topik yang terlihat oleh siswa (VISIBLE_TOPIC_IDS)
  const topicOpts = await tp.$$eval("#teacher-topic-select option, #quiz-topic-select option", os => os.map(o => o.value));
  assert.ok(topicOpts.length >= 2 && topicOpts.every(v => v === "magnetic-fields"), "teacher topic lists: " + topicOpts.join(","));
  await tp.screenshot({ path: path.join(SHOTS, "07-teacher-session.png") });
  await tp.click('.t-tab[data-pane="accounts"]');
  await tp.waitForSelector(".acc-group");
  assert.match(await tp.textContent("#acc-groups"), /Kelompok 1/);
  assert.equal(await tp.locator(".acc-pin").first().textContent(), "••••••", "PINs hidden by default");
  await tp.check("#acc-show-pin");
  assert.match(await tp.textContent("#acc-groups"), new RegExp(PIN["Budi Santoso"]));
  assert.equal(await tp.$eval('[data-group-leader]', el => el.selectedOptions[0].textContent), "Rina Putri");
  await tp.fill("#acc-add-class", "XII IPA 2");
  await tp.fill("#acc-add-lines", "Sari Dewi; Kelompok A\nDoni\tKelompok A");
  await tp.click("#acc-add-btn");
  await tp.waitForFunction(() => /2 siswa terdaftar/.test(document.getElementById("acc-add-status").textContent));
  await tp.waitForFunction(() => /Kelompok A/.test(document.getElementById("acc-groups").textContent));
  const [pop] = await Promise.all([tp.waitForEvent("popup"), tp.click("#acc-print-btn")]);
  await pop.waitForLoadState();
  assert.equal(await pop.locator(".card").count(), 2, "cards for the filtered class");
  assert.match(await pop.textContent("body"), /Sari Dewi/);
  await pop.close();
  const [dA] = await Promise.all([tp.waitForEvent("download"), tp.click("#acc-xlsx-btn")]);
  const aPath = path.join(SHOTS, "akun.xlsx"); await dA.saveAs(aPath);
  const accRows = require("xlsx").utils.sheet_to_json(require("xlsx").readFile(aPath).Sheets["Akun siswa"]);
  assert.equal(accRows.length, 2); assert.match(String(accRows[0].PIN), /^\d{6}$/);
  await tp.selectOption("#acc-class-filter", "");
  // Pilih banyak: centang satu kelompok -> pindah kelas; lalu hapus satu siswa
  tp.on("dialog", d => d.accept());
  const gA = await tp.evaluate(() => accCache.groups.find(g => g.name === "Kelompok A").groupId);
  await tp.check(`[data-acc-selgroup="${gA}"]`);
  await tp.waitForFunction(() => /2 dipilih/.test(document.getElementById("acc-bulk-count").textContent));
  await tp.selectOption("#acc-bulk-action", "class");
  await tp.fill("#acc-bulk-class", "XII IPA 3");
  await tp.fill("#acc-bulk-group", "Kelompok B");
  await tp.screenshot({ path: path.join(SHOTS, "19-bulk-select.png") });
  await tp.click("#acc-bulk-apply");
  await tp.waitForFunction(() => /2 siswa dipindahkan/.test(document.getElementById("acc-status").textContent));
  const moved = await tp.evaluate(() => accCache.accounts.filter(a => a.className === "XII IPA 3").map(a => a.studentId).sort());
  assert.deepEqual(moved, ["Doni (XII IPA 3)", "Sari Dewi (XII IPA 3)"]);
  await tp.check('[data-acc-sel="Doni (XII IPA 3)"]');
  await tp.selectOption("#acc-bulk-action", "delete");
  await tp.click("#acc-bulk-apply");
  await tp.waitForFunction(() => /1 siswa dihapus/.test(document.getElementById("acc-status").textContent));
  assert.ok(!(await tp.evaluate(() => accCache.accounts.some(a => a.name === "Doni"))));
  await tp.screenshot({ path: path.join(SHOTS, "15-teacher-accounts.png") });
  await tp.click('.t-tab[data-pane="records"]');
  await tp.waitForSelector("#records-body .student-link");
  const rowText = await tp.textContent("#records-body");
  assert.match(rowText, /Rina Putri/); assert.match(rowText, /terkumpul/);
  await tp.screenshot({ path: path.join(SHOTS, "08-teacher-records.png") });
  await tp.click('#records-body .student-link:has-text("Rina Putri")');
  await tp.waitForSelector("#student-modal-body .detail-section");
  const detail = await tp.textContent("#student-modal-body");
  assert.match(detail, /F sebanding dengan I/); assert.match(detail, /LKPD/);
  assert.match(detail, /Rencana Proyek/); assert.match(detail, /Mode tebak nilai B/); assert.match(detail, /Satuan B adalah/); assert.match(detail, /Saat arus nol/);
  await tp.screenshot({ path: path.join(SHOTS, "09-teacher-detail.png") });
  const [d1] = await Promise.all([tp.waitForEvent("download"), tp.click("#student-pdf-btn")]);
  const pdfPath = path.join(SHOTS, "student.pdf"); await d1.saveAs(pdfPath);
  assert.ok(fs.statSync(pdfPath).size > 3000 && fs.readFileSync(pdfPath).slice(0, 4).toString() === "%PDF");
  await tp.click("#student-modal-close-btn");
  const [d2] = await Promise.all([tp.waitForEvent("download"), tp.click("#export-xlsx-btn")]);
  const xPath = path.join(SHOTS, "rekap.xlsx"); await d2.saveAs(xPath);
  const XLSX = require("xlsx");
  const wb = XLSX.readFile(xPath);
  assert.deepEqual(wb.SheetNames, ["Rekap", "Konfirmasi", "LKPD", "Data Eksperimen", "Latihan", "Kuis", "Rencana Proyek", "Makerspace", "Checkpoint"]);
  const planRows = XLSX.utils.sheet_to_json(wb.Sheets["Rencana Proyek"]);
  assert.ok(planRows.find(r => r.Siswa === "Rina Putri" && /0-3 A/.test(r.Jawaban)), "project plan exported");
  const lk = XLSX.utils.sheet_to_json(wb.Sheets.LKPD);
  assert.ok(lk.find(r => /^\d\d · Uraian$/.test(r.Butir) && /sebanding/.test(r.Jawaban)), "LKPD conclusion exported");
  const exp = XLSX.utils.sheet_to_json(wb.Sheets["Data Eksperimen"]);
  assert.equal(exp.filter(r => r.Siswa === "Rina Putri").length, 5);
  const quiz = XLSX.utils.sheet_to_json(wb.Sheets.Kuis);
  assert.ok(quiz.find(r => r.Siswa === "Rina Putri" && r["Benar (1/0)"] === 1));
  const lat = XLSX.utils.sheet_to_json(wb.Sheets.Latihan);
  assert.ok(lat.find(r => r.Siswa === "Rina Putri"));
  const [d3] = await Promise.all([tp.waitForEvent("download"), tp.click("#export-pdf-btn")]);
  await d3.saveAs(path.join(SHOTS, "rekap.pdf"));
  // Tab baru: Class Management / Group Management / Group Monitoring / Quiz; tidak ada AI generate & usage
  assert.deepEqual(await tp.$$eval(".t-tab span:not(.tab-num)", xs => xs.map(x => x.textContent)), ["Class Management", "Group Management", "Group Monitoring", "Quiz", "Presentation"]);
  assert.equal(await tp.locator("#quiz-generate-btn, .t-tab[data-pane=usage]").count(), 0);
  await tp.click('.t-tab[data-pane="quiz"]');
  await tp.waitForSelector("#quiz-question-list .quiz-question-item");
  const nQ = await tp.locator("#quiz-question-list .quiz-question-item").count();
  await tp.click('[data-qadd="mcq"]');
  await tp.fill("#qz-ed-question", "Arah gaya pada kawat ditentukan dengan kaidah ....");
  // Editor kuis memakai alat persamaan + pratinjau yang sama dengan Tes Sumatif siswa
  assert.equal(await tp.locator(".quiz-editor-box .mi-wrap [data-mi-eq]").count(), 6, "equation button on question, 4 options, model answer");
  await tp.fill("#qz-ed-modelanswer", "Gaya $F = BIL$ tegak lurus arus dan medan.");
  await tp.waitForSelector(".quiz-editor-box .mi-preview mjx-container", { timeout: 10000 });
  const opts = tp.locator(".qz-ed-option");
  await opts.nth(0).fill("tangan kiri Fleming"); await opts.nth(1).fill("tangan kanan"); await opts.nth(2).fill("Lenz");
  await tp.click("#qz-ed-save");
  await tp.waitForFunction(n => document.querySelectorAll("#quiz-question-list .quiz-question-item").length === n + 1, nQ);
  await tp.waitForFunction(() => /otomatis/.test(document.getElementById("quiz-save-status").textContent));
  await tp.click("#qz-import-toggle");
  await tp.fill("#qz-import-text", "1. Satuan fluks magnet adalah ....\nA. tesla\nB. weber\nC. henry\nD. ampere\nKunci: B\n\n2. Tuliskan rumus gaya Lorentz pada kawat.\nJawaban: F = BIL sin θ");
  await tp.click("#qz-import-btn");
  await tp.waitForFunction(n => document.querySelectorAll("#quiz-question-list .quiz-question-item").length === n + 3, nQ);
  const bankNow = await api({ mode: "quiz_bank_get", teacherToken: TT, topicId: "magnetic-fields" });
  assert.equal(bankNow.questions.find(q => /fluks/.test(q.question)).correct, 1);
  await tp.screenshot({ path: path.join(SHOTS, "10-teacher-quiz.png") });
  // Tes sumatif: pratinjau default, edit, simpan, kembalikan default, nilai jawaban siswa
  await tp.click('.qz-seg-btn[data-qmode="test"]');
  await tp.waitForSelector("#ts-paper .ts-paper .ts-item");
  assert.equal(await tp.locator("#ts-paper .ts-item").count(), 17);
  assert.match(await tp.textContent("#ts-paper .ts-meta"), /48/);
  await tp.check("#ts-showkeys");
  await tp.waitForSelector("#ts-paper .ts-key");
  await tp.screenshot({ path: path.join(SHOTS, "21-teacher-test-preview.png") });
  await tp.click("#ts-edit-btn");
  await tp.fill('[data-ed="title"]', "Tes Sumatif Medan Magnet (versi kelas)");
  await tp.click('[data-act="item-add"][data-type="open"][data-s="2"]');
  await tp.fill('[data-ed="s.2.i.4.stem"]', "Rancang eksperimen sederhana untuk mengukur $B$ magnet ponsel.");
  // Kolom soal guru: pratinjau LaTeX dan editor persamaan MathLive seperti siswa
  const stemWrap = tp.locator('.mi-wrap:has([data-ed="s.2.i.4.stem"])');
  await stemWrap.locator(".mi-preview mjx-container").first().waitFor({ timeout: 10000 });
  await stemWrap.locator("[data-mi-eq]").click();
  await tp.waitForSelector("#mi-eq-field", { timeout: 10000 });
  await tp.evaluate(() => document.getElementById("mi-eq-field").setValue("B=\\frac{F}{IL}"));
  await tp.click("#mi-eq-insert");
  assert.match(await tp.inputValue('[data-ed="s.2.i.4.stem"]'), /\$B=\\frac\{F\}\{IL\}\$/);
  await tp.waitForFunction(() => document.querySelectorAll('.mi-wrap:has([data-ed="s.2.i.4.stem"]) .mi-preview mjx-container').length >= 2, null, { timeout: 10000 });
  assert.ok(await tp.locator('.ts-ed-opt .mi-wrap [data-mi-eq]').count() > 0, "MCQ options have the equation button");
  await tp.screenshot({ path: path.join(SHOTS, "22-teacher-test-editor.png") });
  await tp.click("#ts-save-btn");
  await tp.waitForFunction(() => /editan/.test(document.getElementById("ts-source-note").textContent));
  assert.equal(await tp.locator("#ts-paper .ts-item").count(), 18);
  assert.match(await tp.textContent("#ts-paper .ts-title"), /versi kelas/);
  await tp.click("#ts-reset-btn");
  await tp.waitForFunction(() => /default/.test(document.getElementById("ts-source-note").textContent));
  assert.equal(await tp.locator("#ts-paper .ts-item").count(), 17);
  await tp.waitForSelector('#ts-results-body [data-grade]');
  await tp.click('#ts-results-body [data-grade][data-name="Rina Putri"]');
  await tp.waitForSelector("#ts-grade-body .ts-paper [data-score-key]");
  assert.equal(await tp.locator("#ts-grade-body .ts-ink-view").count(), 1, "handwriting visible to the teacher");
  await tp.fill('#ts-grade-body [data-score-key="B1.a"]', "2");
  await tp.fill('#ts-grade-body [data-score-key="C1"]', "3");
  await tp.click("#ts-grade-save-btn");
  await tp.waitForFunction(() => /7 \/ 48/.test(document.getElementById("ts-grade-total").textContent));
  await tp.screenshot({ path: path.join(SHOTS, "23-teacher-test-grade.png") });
  await tp.click("#ts-grade-close-btn");
  await tp.waitForFunction(() => /Sudah dinilai|Perlu dinilai/.test(document.getElementById("ts-results-body").textContent));
});
await step("Admin panel: teacher accounts and token usage per account & overall", async () => {
  const ap = await newPage({ width: 1400, height: 900 });
  await ap.goto(BASE + "/admin.html");
  await ap.fill("#admin-password-input", "salah-salah");
  await ap.click("#admin-login-btn");
  await ap.waitForFunction(() => document.getElementById("admin-login-status").textContent.length > 3);
  await ap.fill("#admin-password-input", "admin-uji");
  await ap.click("#admin-login-btn");
  await ap.waitForSelector("#admin-panel:not([hidden])");
  assert.ok(await ap.isVisible("#admin-mustchange"), "asks to change env password");
  await ap.waitForSelector('#adm-teachers-body [data-tact="edit"]');
  assert.match(await ap.textContent("#adm-teachers-body"), /Guru Uji/);
  await ap.fill("#adm-new-name", "Bu Sari");
  await ap.fill("#adm-new-username", "bu.sari");
  await ap.click("#adm-create-btn");
  await ap.waitForSelector("#adm-secret:not([hidden])");
  const pw = await ap.textContent("#adm-secret-pw");
  assert.ok(pw.length >= 8);
  assert.ok((await api({ mode: "teacher_login", username: "bu.sari", password: pw })).token, "generated password works");
  await ap.waitForFunction(() => /Bu Sari/.test(document.getElementById("adm-teachers-body").textContent));
  await ap.screenshot({ path: path.join(SHOTS, "11-admin-teachers.png") });
  await ap.click('.t-tab[data-pane="usage"]');
  await ap.waitForSelector("#adm-stats .admin-stat");
  await ap.selectOption("#adm-period", "all");
  await ap.waitForFunction(() => /Rina Putri/.test(document.getElementById("adm-byaccount").textContent));
  assert.match(await ap.textContent("#adm-byteacher"), /Guru Uji/);
  assert.ok(await ap.locator("#adm-byday .admin-bar-row").count() >= 1);
  await ap.screenshot({ path: path.join(SHOTS, "12-admin-usage.png"), fullPage: true });
  // satu-satunya admin: teacher token tidak bisa membuka data admin
  assert.equal((await api({ mode: "admin_usage", teacherToken: TT })).code, "ADMIN_AUTH");
  await ap.context().close();
});
await step("Security: student-supplied text is never executed in the Teacher Panel (XSS)", async () => {
  const X = n => `<img src=x onerror=window.__xss=${n}><script>window.__xss=${n}</script>`;
  const add = await api({ mode: "teacher_accounts_add", teacherToken: TT, lines: [{ name: "Eve " + X(1), className: "XSS " + X(2), group: "G " + X(3) }] });
  assert.equal(add.created.length, 1);
  const ev = add.created[0];
  const tok = (await api({ mode: "student_login", name: ev.name, pin: ev.pin })).token;
  assert.ok(tok, "payload-named student can log in");
  for (const kind of ["latihan", "lab_prompt", "lab_reflection", "materi_check"]) await api({ mode: "record_event", token: tok, topicId: "magnetic-fields", kind, item: X(4), payload: { answer: X(5), text: X(6), prompt: X(7) }, score: 0 });
  await api({ mode: "lkpd_save", token: tok, topicId: "magnetic-fields", lkpdMode: "virtual", data: { open: { conclusion: X(8) }, a: { calcB: X(9) }, group: X(10) }, progress: 50, submit: true });
  const tp = await newPage({ width: 1400, height: 900 });
  await teacherLoginUI(tp);
  await tp.click('.t-tab[data-pane="accounts"]'); await tp.waitForSelector(".acc-group");
  await tp.check("#acc-show-pin");
  await tp.click('.t-tab[data-pane="records"]'); await tp.waitForSelector("#records-body .student-link");
  await tp.click('#records-body .student-link:has-text("Eve")');
  await tp.waitForSelector("#student-modal-body .detail-section");
  await tp.waitForTimeout(500);
  const r = await tp.evaluate(() => ({ xss: window.__xss, imgs: document.querySelectorAll('img[src="x"]').length, scripts: [...document.querySelectorAll("script")].filter(s => /__xss/.test(s.textContent)).length }));
  assert.deepEqual(r, { xss: undefined, imgs: 0, scripts: 0 }, "payload rendered as text only");
  assert.match(await tp.textContent("#student-modal-body"), /onerror=window.__xss=4/, "payload is visible as plain text");
  await tp.context().close();
  // tampilan siswa juga aman (nama & kelompok di menu)
  const sp = await newPage();
  await loginStudent(sp, ev.name, ev.pin, "self");
  await sp.waitForSelector("#site-shell:not([hidden])");
  await sp.waitForTimeout(400);
  assert.equal(await sp.evaluate(() => window.__xss), undefined);
  await sp.context().close();
});
await step("English UI and phone layout", async () => {
  const mp = await newPage({ width: 390, height: 844 });
  await mp.goto(BASE + "/");
  await Promise.all([mp.waitForEvent("load"), mp.click('.lang-switch-btn[data-lang="en"]')]);
  await mp.waitForSelector("#gate-step-role");
  assert.match(await mp.textContent("#gate-step-role h2"), /Who is signing in/);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.ok(!overflow, "no horizontal scroll on phone gate");
  await mp.screenshot({ path: path.join(SHOTS, "12-phone-gate.png"), fullPage: true });
});
await step("Transparent header + burger menu: nothing overlaps, keyboard friendly", async () => {
  for (const vp of [{ width: 1360, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
    const hp = await newPage(vp);
    await loginStudent(hp, "Rina Putri", PIN["Rina Putri"], "self");
    await hp.waitForSelector("#site-shell:not([hidden])");
    await hp.evaluate(() => window.scrollTo(0, 0)); await hp.waitForTimeout(400);
    const bg = await hp.evaluate(() => [window.scrollY, getComputedStyle(document.getElementById("site-header")).backgroundColor].join(" "));
    assert.match(bg, /rgba\(0, 0, 0, 0\)|transparent/, "header is transparent at the top: " + bg);
    // tombol menu & logo tidak saling menutupi, tidak ada scroll horizontal
    const boxes = await hp.evaluate(() => ["#brand-home", "#menu-btn", "#header-mode"].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return { q, l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; }));
    const vis = boxes.filter(b => b.w > 0);
    for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i], b = vis[j];
      assert.ok(a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t || b.b <= a.t, `${a.q} overlaps ${b.q} at ${vp.width}px`);
    }
    assert.ok(!(await hp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "no horizontal scroll at " + vp.width);
    await hp.click("#welcome-start-btn");
    await hp.waitForSelector(".deck-slide");
    const top = await hp.evaluate(() => document.getElementById("topic-badge").getBoundingClientRect().top - document.getElementById("site-header").getBoundingClientRect().bottom);
    assert.ok(top >= 0, "topic title is not hidden under the header (" + top + ")");
    await hp.click("#menu-btn");
    await hp.waitForSelector("#menu-drawer.open");
    assert.equal(await hp.getAttribute("#menu-btn", "aria-expanded"), "true");
    assert.ok(await hp.isVisible('#topic-nav .nav-item[data-id="magnetic-fields"]'));
    if (vp.width === 390) await hp.screenshot({ path: path.join(SHOTS, "20-phone-menu.png") });
    await hp.keyboard.press("Escape");
    await hp.waitForSelector("#menu-drawer", { state: "hidden" });
    await hp.click("#menu-btn");
    await hp.waitForSelector("#menu-drawer.open");
    await hp.click("#settings-btn");
    await hp.waitForSelector("#settings-modal:not([hidden])");
    await hp.waitForSelector("#menu-drawer", { state: "hidden", timeout: 2000 }); // menu menutup, modal tidak tertimpa
    await hp.context().close();
  }
});
// Tombol tutup harus tetap terlihat & bisa diklik di kanan atas walau isi panel sudah digulir ke bawah
async function closeBtnReachable(p, boxSel, btnSel) {
  return p.evaluate(([bs, cs]) => {
    const box = document.querySelector(bs), btn = document.querySelector(cs);
    box.scrollTop = box.scrollHeight;
    const r = btn.getBoundingClientRect(), b = box.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { scrolled: box.scrollTop > 0, onTop: !!hit && (hit === btn || btn.contains(hit)), topRight: r.top - b.top < 40 && b.right - r.right < 40 };
  }, [boxSel, btnSel]);
}
await step("Close buttons stay at the top right while a panel is scrolled (phone + desktop)", async () => {
  for (const vp of [{ width: 390, height: 640 }, { width: 1360, height: 700 }]) {
    const cp = await newPage(vp);
    await loginStudent(cp, "Rina Putri", PIN["Rina Putri"], "self");
    await cp.waitForSelector("#site-shell:not([hidden])");
    await cp.click("#menu-btn"); await cp.waitForSelector("#menu-drawer.open"); await cp.waitForTimeout(350);
    let r = await closeBtnReachable(cp, "#menu-drawer", "#menu-close-btn");
    assert.ok(r.onTop && r.topRight, "menu close reachable at " + vp.width + ": " + JSON.stringify(r));
    await cp.click("#menu-close-btn"); await cp.waitForSelector("#menu-drawer", { state: "hidden" });
    await cp.click("#menu-btn"); await cp.waitForSelector("#menu-drawer.open"); await cp.click("#settings-btn");
    await cp.waitForSelector("#settings-modal:not([hidden])");
    await cp.evaluate(() => document.querySelectorAll("#settings-modal details").forEach(d => d.open = true));
    r = await closeBtnReachable(cp, "#settings-modal .modal-box", "#settings-close-x");
    assert.ok(r.scrolled && r.onTop && r.topRight, "settings close reachable at " + vp.width + ": " + JSON.stringify(r));
    if (vp.width === 390) await cp.screenshot({ path: path.join(SHOTS, "22-phone-modal-scrolled.png") });
    await cp.click("#settings-close-x"); await cp.waitForSelector("#settings-modal", { state: "hidden" });
    await cp.context().close();
  }
  const tp = await newPage({ width: 390, height: 640 });
  await teacherLoginUI(tp);
  await tp.click('.t-tab[data-pane="records"]');
  await tp.waitForSelector("#records-body .student-link");
  await tp.locator("#records-body .student-link").first().click();
  await tp.waitForSelector("#student-modal:not([hidden])");
  await tp.waitForTimeout(500);
  const r = await closeBtnReachable(tp, "#student-modal .modal-box", "#student-modal-close-x");
  assert.ok(r.scrolled && r.onTop && r.topRight, "teacher student-detail close reachable: " + JSON.stringify(r));
  assert.ok(!(await tp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "teacher panel: no horizontal scroll on phone");
  await tp.context().close();
});
await step("Phone layout: no page wider than the screen (student tabs, teacher panes, admin)", async () => {
  const W = 390;
  const wide = p => p.evaluate(w => document.documentElement.scrollWidth > w + 1, W);
  const sp = await newPage({ width: W, height: 844 });
  await loginStudent(sp, "Rina Putri", PIN["Rina Putri"], "self");
  await sp.waitForSelector("#site-shell:not([hidden])");
  await sp.click("#welcome-start-btn"); await sp.waitForSelector(".deck-slide");
  for (const tab of ["materi", "eksperimen", "latihan", "lab"]) {
    await sp.click(`.tab-btn[data-tab="${tab}"]`); await sp.waitForTimeout(600);
    assert.ok(!(await wide(sp)), "student " + tab + " fits the phone");
    const clipped = await sp.evaluate(() => { const L = document.querySelector(".tab-panel.active .lkpd"); if (!L) return 0; const lb = L.getBoundingClientRect(); return [...L.querySelectorAll("h4, .lkpd-desc, .lkpd-q")].filter(e => e.getBoundingClientRect().right > lb.right + 1).length; });
    assert.equal(clipped, 0, "LKPD text not cut off on " + tab);
  }
  await sp.context().close();
  const tp = await newPage({ width: W, height: 844 });
  await tp.goto(BASE + "/teacher.html");
  assert.ok(!(await wide(tp)), "teacher login fits the phone");
  await teacherLoginUI(tp);
  for (const pane of ["session", "accounts", "records", "quiz"]) {
    await tp.click(`.t-tab[data-pane="${pane}"]`); await tp.waitForTimeout(500);
    const culprits = await tp.evaluate(w => [...document.querySelectorAll("#teacher-panel *")].filter(el => { if (!el.offsetParent) return false; const b = el.getBoundingClientRect(); if (!(b.width && b.right > w + 1)) return false; for (let a = el.parentElement; a; a = a.parentElement) { if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowX) && a.getBoundingClientRect().right <= w + 1) return false; } return true; }).slice(0, 6).map(el => el.tagName + "#" + el.id + "." + el.className + " W" + Math.round(el.getBoundingClientRect().width)), W);
    assert.ok(!(await wide(tp)), "teacher " + pane + " fits the phone: " + culprits.join(" | "));
  }
  await tp.context().close();
  const ap = await newPage({ width: W, height: 844 });
  await ap.goto(BASE + "/admin.html");
  assert.ok(!(await wide(ap)), "admin login fits the phone");
  await ap.context().close();
});
await step("Validator: explore code via gate link", async () => {
  const vp = await newPage();
  await vp.goto(BASE + "/");
  await vp.click("#gate-role-guest-btn");
  await vp.fill("#gate-guest-code-input", "kode-salah");
  await vp.click("#gate-guest-code-btn");
  await vp.waitForFunction(() => document.getElementById("gate-guest-code-status").textContent.length > 3);
  await vp.fill("#gate-guest-code-input", "  jelajah-uji ");
  await vp.click("#gate-guest-code-btn");
  await vp.waitForSelector("#site-shell:not([hidden])");
  await vp.close();
});
await step("Teacher Presentation: slides with notes, pen, class code overlay, stopwatch", async () => {
  const tp = await newPage({ width: 1400, height: 900 });
  await teacherLoginUI(tp);
  await api({ mode: "teacher_session", teacherToken: TT, action: "start", topicId: "magnetic-fields", tabIndex: 0 });
  await tp.reload(); await tp.waitForSelector("#teacher-has-session:not([hidden])", { timeout: 10000 });
  const code = (await tp.textContent("#teacher-code-display")).trim();
  await tp.click('.t-tab[data-pane="present"]');
  await tp.waitForSelector("#pane-present .deck-slide");
  assert.equal(await tp.textContent("#pane-present .deck-counter"), "01 / 31");
  assert.ok(await tp.isVisible("#pane-present .deck-notes"), "teaching notes open by default");
  await tp.click('#pane-present [data-act="next"]');
  const ctr = await tp.textContent("#pane-present .deck-counter");
  await tp.click('#pane-present [data-pr="pen"]');
  assert.ok(await tp.isVisible('#pane-present [data-pr="clear"]'));
  const cb = await tp.locator("#pane-present .present-ink").boundingBox();
  await tp.mouse.move(cb.x + 100, cb.y + 100); await tp.mouse.down(); await tp.mouse.move(cb.x + 300, cb.y + 160, { steps: 6 }); await tp.mouse.up();
  assert.ok(await tp.evaluate(() => { const c = document.querySelector("#pane-present .present-ink"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }), "pen draws on the slide");
  assert.equal(await tp.textContent("#pane-present .deck-counter"), ctr, "drawing does not change slide");
  await tp.click('#pane-present [data-pr="pen"]');
  await tp.click('#pane-present [data-pr="code"]');
  assert.equal((await tp.textContent("#pane-present .present-code b")).trim(), code);
  await tp.screenshot({ path: path.join(SHOTS, "26-teacher-present.png") });
  await tp.click("#pane-present .present-code");
  await tp.waitForSelector("#pane-present .present-code", { state: "hidden" });
  await tp.click('#pane-present [data-pr="timer"]');
  await tp.waitForFunction(() => /^00:0[1-9]$/.test(document.querySelector('#pane-present [data-pr="timer"]').textContent), null, { timeout: 5000 });
  // panah di pane lain tidak memindahkan slide
  await tp.click('.t-tab[data-pane="session"]');
  await tp.keyboard.press("ArrowRight");
  await tp.click('.t-tab[data-pane="present"]');
  assert.equal(await tp.textContent("#pane-present .deck-counter"), ctr, "arrow keys ignored while another pane is open");
  await api({ mode: "teacher_session", teacherToken: TT, action: "end" });
  await tp.context().close();
});
await step("Interactive tutorial: only after sign-in (student & teacher), counter, skip, Guide, PDF; none for admin", async () => {
  const pdf = await fetch(BASE + "/assets/panduan/Modul-Penggunaan-Emergent.pdf");
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).slice(0, 4).toString(), "%PDF");
  const p = await newPage(null, { tour: true });
  await p.goto(BASE + "/");
  await p.waitForTimeout(1600);
  assert.equal(await p.locator("#tour-modal, #tour-root, #tour-help-gate").count(), 0, "nothing before sign-in");
  await loginStudent(p, "Rina Putri", PIN["Rina Putri"], "self");
  await p.waitForSelector("#tour-modal.tour-welcome", { timeout: 8000 });
  assert.match(await p.textContent("#tour-modal"), /4 tutorial/);
  assert.equal(await p.getAttribute("#tour-modal [data-pdf]", "href"), "assets/panduan/Modul-Penggunaan-Emergent.pdf");
  await p.click("#tour-modal [data-start]");
  await p.waitForSelector("#tour-root .tour-card [data-next]");
  assert.match(await p.textContent(".tour-chip"), /Tutorial 1 dari 4/);
  assert.match(await p.textContent(".tour-count"), /Langkah 1 dari \d+/);
  await p.click("#tour-root [data-next]");
  await p.waitForFunction(() => /Langkah 2 dari/.test(document.querySelector(".tour-count").textContent));
  await p.waitForTimeout(400);
  const sp = await p.locator(".tour-spot").boundingBox(), tg = await p.locator(".stage-strip").boundingBox();
  assert.ok(sp.x <= tg.x && sp.x + sp.width >= tg.x + tg.width, "spotlight covers the target");
  await p.click("#tour-root [data-back]");
  await p.waitForFunction(() => /Langkah 1 dari/.test(document.querySelector(".tour-count").textContent));
  await p.click("#tour-root .tour-actions [data-skip]");
  await p.waitForSelector("#tour-root", { state: "detached" });
  assert.equal(await p.evaluate(() => localStorage.getItem("emergent.tour.student.home")), "skipped");
  await p.reload(); await p.waitForSelector("#site-shell:not([hidden])"); await p.waitForTimeout(1600);
  assert.equal(await p.locator("#tour-root, #tour-modal").count(), 0, "skipped tutorial stays closed");
  await p.click("#menu-btn"); await p.click("#tour-help-link");
  await p.waitForSelector("#tour-modal.tour-help");
  await p.click('#tour-modal [data-tour="home"]');
  await p.waitForSelector("#tour-root .tour-card");
  await p.keyboard.press("Escape");
  await p.waitForSelector("#tour-root", { state: "detached" });
  // guru: tidak ada apa pun di halaman masuk; setelah masuk tutorial panel berpindah pane otomatis
  const tp = await newPage(null, { tour: true });
  await tp.goto(BASE + "/teacher.html"); await tp.waitForTimeout(1600);
  assert.equal(await tp.locator("#tour-modal, #tour-root").count(), 0);
  assert.ok(await tp.isHidden("#tour-help-btn"), "guide button hidden before sign-in");
  await tp.fill("#teacher-username-input", "guru.uji"); await tp.fill("#teacher-password-input", "sandi-guru-uji"); await tp.click("#teacher-login-btn");
  await tp.waitForSelector("#tour-modal.tour-welcome", { timeout: 8000 });
  await tp.click("#tour-modal [data-start]");
  await tp.waitForSelector("#tour-root .tour-card", { timeout: 8000 });
  assert.match(await tp.textContent(".tour-count"), /dari 13/);
  for (let i = 0; i < 2; i++) { await tp.click("#tour-root [data-next]"); await tp.waitForTimeout(450); }
  assert.ok(await tp.isVisible("#pane-accounts"), "tour opened Group Management");
  await tp.screenshot({ path: path.join(SHOTS, "25-tour-teacher.png") });
  // admin: tidak ada tutorial maupun modul
  const ap = await newPage(null, { tour: true });
  await ap.goto(BASE + "/admin.html"); await ap.waitForTimeout(1600);
  assert.equal(await ap.locator("#tour-modal, #tour-root, #tour-help-btn").count(), 0);
  await p.context().close(); await tp.context().close(); await ap.context().close();
});
await step("BETC 2026: judge sign-in info on first open (student gate + Teacher Panel)", async () => {
  const jp = await newPage({ width: 1280, height: 860 }, { betc: true });
  await jp.goto(BASE + "/");
  await jp.waitForSelector("#betc-modal:not([hidden])");
  const mt = await jp.textContent("#betc-modal");
  assert.match(mt, /argy/); assert.match(mt, /825508/); assert.match(mt, /validator/); assert.match(mt, /12345678/);
  await jp.screenshot({ path: path.join(SHOTS, "31-betc-modal.png") });
  await jp.click("#betc-modal .modal-actions button");
  assert.ok(await jp.isHidden("#betc-modal"));
  assert.match(await jp.textContent("#betc-card"), /argy/, "card stays on the sign-in page");
  await jp.click("#betc-fill-student");
  await jp.waitForSelector("#gate-step-student-login:not([hidden])");
  await jp.waitForFunction(() => document.getElementById("gate-login-name-input").value === "argy" && document.getElementById("gate-login-pin-input").value === "825508");
  await jp.reload();
  await jp.waitForSelector("#betc-card");
  assert.equal(await jp.locator("#betc-modal").count(), 0, "modal shows once per browser session");
  await jp.goto(BASE + "/teacher.html?betc=1");
  await jp.waitForSelector("#betc-card");
  await jp.waitForFunction(() => document.getElementById("teacher-username-input").value === "validator" && document.getElementById("teacher-password-input").value === "12345678");
  await jp.screenshot({ path: path.join(SHOTS, "32-betc-teacher.png") });
  await jp.setViewportSize({ width: 390, height: 844 });
  await jp.goto(BASE + "/");
  await jp.waitForSelector("#betc-card");
  const wide = await jp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.ok(!wide, "no horizontal scroll on phone");
  await jp.screenshot({ path: path.join(SHOTS, "33-betc-phone.png"), fullPage: false });
  await jp.context().close();
});
await step("no uncaught page errors", async () => {
  assert.deepEqual(pageErrors, []);
});
console.log(`\n${passed} E2E steps passed`);
await browser.close();
srv.kill();
process.exit(0);
