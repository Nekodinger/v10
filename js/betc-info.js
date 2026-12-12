/* ============================================================
   js/betc-info.js - Info login juri Edutransform Teaching
   Competition (BETC) 2026, khusus selama lomba.
   ------------------------------------------------------------
   Menampilkan akun siswa dan akun guru untuk juri:
   - index.html  : jendela info saat halaman masuk pertama kali dibuka
                   (sekali per sesi browser) + kartu tetap di halaman
                   masuk, dengan tombol isi otomatis.
   - teacher.html: kartu di atas formulir masuk Panel Guru + isi otomatis.
   Kartu hilang sendiri setelah login (berada di dalam gerbang masuk).
   Matikan setelah lomba: ubah ENABLED menjadi false, atau hapus
   tag <script src="js/betc-info.js"> di index.html dan teacher.html.
   ============================================================ */
(function () {
  "use strict";
  const ENABLED = true;
  const ACC = {
    student: { name: "argy", pin: "825508" },
    teacher: { user: "validator", pass: "12345678" }
  };
  if (!ENABLED) return;

  const en = () => (typeof getLang === "function" && getLang() === "en");
  const T = (id, enText) => (en() ? enText : id);
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function rows(kind) {
    if (kind === "student") {
      return `<dl class="betc-cred"><dt>${T("Nama", "Name")}</dt><dd><code>${esc(ACC.student.name)}</code></dd><dt>PIN</dt><dd><code>${esc(ACC.student.pin)}</code></dd></dl>`;
    }
    return `<dl class="betc-cred"><dt>${T("Nama pengguna", "Username")}</dt><dd><code>${esc(ACC.teacher.user)}</code></dd><dt>${T("Kata sandi", "Password")}</dt><dd><code>${esc(ACC.teacher.pass)}</code></dd></dl>`;
  }

  function steps() {
    return `<ol class="betc-steps">
      <li>${T("Masuk ke <strong>Panel Guru</strong> dengan akun guru, lalu mulai sesi kelas untuk mendapatkan kode kelas 6 huruf.", "Sign in to the <strong>Teacher Panel</strong> with the teacher account, then start a class session to get the 6-letter class code.")}</li>
      <li>${T("Masuk sebagai <strong>siswa</strong> dengan akun siswa, pilih <em>Belajar di kelas</em>, lalu masukkan kode kelas tersebut.", "Sign in as a <strong>student</strong> with the student account, choose <em>Learn in class</em>, then enter that class code.")}</li>
      <li>${T("Di sesi kelas, Tutor Fisika dan Makerspace (AI) aktif. Mode <em>Belajar mandiri</em> bisa dipakai tanpa kode, tetapi tanpa fitur AI.", "In a class session the Physics Tutor and Makerspace (AI) are active. <em>Self-study</em> needs no code but has no AI features.")}</li>
    </ol>`;
  }

  /* ---------------- index.html: halaman masuk siswa ---------------- */
  function fillStudent() {
    const roleBtn = document.getElementById("gate-role-student-btn");
    const nameIn = () => document.getElementById("gate-login-name-input");
    const step = document.getElementById("gate-step-student-login");
    if (step && step.hidden && roleBtn) roleBtn.click();
    setTimeout(() => {
      const n = nameIn(), p = document.getElementById("gate-login-pin-input");
      if (!n || !p) return;
      n.value = ACC.student.name; p.value = ACC.student.pin;
      n.dispatchEvent(new Event("input", { bubbles: true }));
      p.dispatchEvent(new Event("input", { bubbles: true }));
      const b = document.getElementById("gate-login-btn");
      if (b) b.focus();
    }, 120);
  }

  function studentPage() {
    const main = document.querySelector("#onboarding-gate .gate-main");
    if (!main || document.getElementById("betc-card")) return;
    const card = document.createElement("section");
    card.id = "betc-card";
    card.className = "betc-card";
    const top = main.querySelector(".gate-topbar");
    if (top) top.after(card); else main.prepend(card);
    const render = () => {
      card.innerHTML = `
        <p class="betc-eyebrow">Edutransform Teaching Competition 2026</p>
        <h3>${T("Info login untuk juri", "Sign-in details for judges")}</h3>
        <div class="betc-grid">
          <div class="betc-box"><p class="betc-label">${T("Akun siswa", "Student account")}</p>${rows("student")}
            <button type="button" class="btn btn-primary btn-small" id="betc-fill-student">${T("Isi otomatis & masuk sebagai siswa", "Fill in & sign in as a student")}</button></div>
          <div class="betc-box"><p class="betc-label">${T("Akun guru", "Teacher account")}</p>${rows("teacher")}
            <a class="btn btn-secondary btn-small" href="teacher.html?betc=1">${T("Buka Panel Guru", "Open the Teacher Panel")}</a></div>
        </div>
        <details class="betc-how"><summary>${T("Cara mencoba fitur AI", "How to try the AI features")}</summary>${steps()}</details>`;
      card.querySelector("#betc-fill-student").addEventListener("click", fillStudent);
    };
    render();
    document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest(".lang-switch-btn")) setTimeout(() => { render(); if (modal) renderModal(); }, 60); });

    // Jendela info saat halaman masuk dibuka (sekali per sesi browser).
    const gate = document.getElementById("onboarding-gate");
    let seen = false;
    try { seen = sessionStorage.getItem("emergent.betc.seen") === "1"; } catch (e) {}
    if (!gate || gate.hidden || seen) return;
    openModal();
  }

  let modal = null;
  function renderModal() {
    modal.querySelector(".modal-box").innerHTML = `
      <div class="modal-head"><h3>${T("Info login juri BETC 2026", "BETC 2026 judge sign-in")}</h3>
        <button type="button" class="icon-btn" data-betc-close aria-label="${T("Tutup", "Close")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <p class="muted small">${T("Gunakan akun berikut untuk mencoba EMERGENT. Info ini juga tetap tampil di halaman masuk.", "Use these accounts to try EMERGENT. The details also stay on the sign-in page.")}</p>
      <div class="betc-grid">
        <div class="betc-box"><p class="betc-label">${T("Akun siswa", "Student account")}</p>${rows("student")}</div>
        <div class="betc-box"><p class="betc-label">${T("Akun guru (Panel Guru)", "Teacher account (Teacher Panel)")}</p>${rows("teacher")}</div>
      </div>
      ${steps()}
      <div class="modal-actions"><button type="button" class="btn btn-primary" data-betc-close>${T("Mengerti", "Got it")}</button></div>`;
    modal.querySelectorAll("[data-betc-close]").forEach(b => b.addEventListener("click", closeModal));
  }
  function openModal() {
    modal = document.createElement("div");
    modal.className = "modal";
    modal.id = "betc-modal";
    modal.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"></div>`;
    document.body.appendChild(modal);
    renderModal();
    modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener("keydown", function onKey(e) { if (e.key === "Escape" && modal && !modal.hidden) { closeModal(); document.removeEventListener("keydown", onKey); } });
  }
  function closeModal() {
    if (modal) modal.hidden = true;
    try { sessionStorage.setItem("emergent.betc.seen", "1"); } catch (e) {}
  }

  /* ---------------- teacher.html: halaman masuk Panel Guru ---------------- */
  function teacherPage() {
    const loginCard = document.getElementById("teacher-login-card");
    if (!loginCard || document.getElementById("betc-card")) return;
    const card = document.createElement("div");
    card.id = "betc-card";
    card.className = "betc-card betc-card-teacher";
    const btn = document.getElementById("teacher-login-btn");
    const anchor = loginCard.querySelector("label");
    loginCard.insertBefore(card, anchor || btn);
    const render = () => {
      card.innerHTML = `<p class="betc-eyebrow">Edutransform Teaching Competition 2026</p>
        <p class="betc-label">${T("Akun guru untuk juri", "Teacher account for judges")}</p>${rows("teacher")}
        <button type="button" class="btn btn-secondary btn-small" id="betc-fill-teacher">${T("Isi otomatis", "Fill in")}</button>`;
      card.querySelector("#betc-fill-teacher").addEventListener("click", fill);
    };
    const fill = () => {
      const u = document.getElementById("teacher-username-input"), p = document.getElementById("teacher-password-input");
      if (!u || !p) return;
      u.value = ACC.teacher.user; p.value = ACC.teacher.pass;
      u.dispatchEvent(new Event("input", { bubbles: true }));
      p.dispatchEvent(new Event("input", { bubbles: true }));
      if (btn) btn.focus();
    };
    render();
    document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest(".lang-switch-btn")) setTimeout(render, 60); });
    if (/[?&]betc=1/.test(location.search)) fill();
  }

  function init() {
    if (document.getElementById("onboarding-gate")) studentPage();
    else if (document.getElementById("teacher-login-card")) teacherPage();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
