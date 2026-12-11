/* ============================================================
   js/study-refs.js - Umpan balik terarah (revisi pasca-sidang tesis)
   ------------------------------------------------------------
   Masukan Penguji 2: umpan balik jawaban siswa harus menunjukkan
   BAGIAN MATERI yang spesifik perlu dipelajari ulang, sesuai bagian
   jawaban yang kurang atau salah.

   Isi berkas ini:
   1. STUDY_REFS  : peta konsep -> subtopik silabus 9702 (20.1-20.5) dan
                    lokasi materinya (slide di deck Materi, atau subbab
                    "Versi teks" untuk konsep yang tidak ada di slide).
   2. FEEDBACK    : untuk setiap soal Konfirmasi Materi, Konfirmasi
                    Eksperimen, dan Latihan Soal: rujukan konsep (refs),
                    petunjuk per opsi salah (hints, TIDAK membocorkan
                    kunci), dan daftar periksa langkah untuk soal uraian.
                    Data ditempelkan ke objek topik di content.js saat
                    berkas ini dimuat (urutan soal = urutan asli).
   3. Tautan "Pelajari ulang": klik -> tutup jendela soal, buka tab
      Materi, lompat ke slide (atau subbab versi teks) yang dirujuk.
   4. Hasil Tes Sumatif untuk siswa (Menu -> Hasil Tes Sumatif): skor
      per butir setelah tes diakhiri guru, dan rujukan materi untuk
      butir yang belum penuh. Kunci jawaban tidak pernah dikirim.
   Dimuat SETELAH content.js, materi-slides.js, slides.js dan SEBELUM
   app.js (lihat index.html).
   ============================================================ */
(function () {
  "use strict";

  const L = (o) => (o == null ? "" : typeof o === "string" ? o : (typeof trContent === "function" ? trContent(o) : (o.id || o.en || "")));
  const lang = () => (typeof getLang === "function" ? getLang() : "id");
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ---------------- 1. Peta konsep -> materi ---------------- */
  // slide: id slide di window.MATERI_DECKS[topik].slides
  // text : nomor subbab <h3> di "Versi teks" Materi (1-based)
  const STUDY_REFS = {
    "magnetic-fields": {
      fieldlines:   { syl: "20.1", slide: "fieldlines",   label: { id: "Aturan garis medan magnet", en: "Rules for magnetic field lines" } },
      patterns:     { syl: "20.1", slide: "patterns",     label: { id: "Pola medan magnet permanen", en: "Field patterns of permanent magnets" } },
      notation:     { syl: "20.1", slide: "notation",     label: { id: "Notasi titik-silang dan medan homogen", en: "Dots, crosses and uniform fields" } },
      grip:         { syl: "20.1", slide: "wire",         label: { id: "Medan kawat lurus dan kaidah genggaman tangan kanan", en: "Field of a straight wire and the right-hand grip rule" } },
      solenoid:     { syl: "20.1", slide: "solenoid",     label: { id: "Medan kumparan datar dan solenoida", en: "Field of a flat coil and a solenoid" } },
      flhr:         { syl: "20.2", slide: "flhr",         label: { id: "Kaidah tangan kiri Fleming", en: "Fleming's left-hand rule" } },
      defineb:      { syl: "20.2", slide: "defineb",      label: { id: "Definisi rapat fluks B dan satuan tesla", en: "Defining B and the tesla" } },
      angle:        { syl: "20.2", slide: "angle",        label: { id: "F = BIL sin θ (sudut kawat terhadap medan)", en: "F = BIL sin θ (angle between wire and field)" } },
      example1:     { syl: "20.2", slide: "example1",     label: { id: "Contoh soal kawat membentuk sudut", en: "Worked example: wire at an angle" } },
      balance:      { syl: "20.2", slide: "balance",      label: { id: "Neraca arus: menimbang gaya magnet", en: "Current balance: weighing a magnetic force" } },
      balancemath:  { syl: "20.2", slide: "balancemath",  label: { id: "Dari pembacaan neraca ke B (Δm g = BIL)", en: "From a balance reading to B (Δm g = BIL)" } },
      gradient:     { syl: "20.2", slide: "example2",     label: { id: "Menentukan B dari gradien data neraca arus", en: "Finding B from the gradient of current balance data" } },
      pitfalls:     { syl: "20.2", slide: "pitfalls",     label: { id: "Enam kesalahan umum F = BIL", en: "Six common mistakes with F = BIL" } },
      wireformulas: { syl: "20.4", slide: "wireformulas", label: { id: "Rumus B kawat lurus dan solenoida", en: "B near a wire and inside a solenoid" } },
      paralleldir:  { syl: "20.4", slide: "paralleldir",  label: { id: "Arah gaya antara dua kawat sejajar", en: "Direction of the force between parallel wires" } },
      parallelmath: { syl: "20.4", slide: "parallelmath", label: { id: "Gaya per satuan panjang antara dua kawat", en: "Force per unit length between two wires" } },
      zeropoint:    { syl: "20.4", slide: "example3",     label: { id: "Titik medan nol di antara dua kawat", en: "Zero-field point between two wires" } },
      charge:       { syl: "20.3", text: 4,               label: { id: "Gaya pada muatan bergerak dan lintasan melingkar", en: "Force on a moving charge and circular paths" } },
      induction:    { syl: "20.5", text: 5,               label: { id: "Fluks magnetik dan hukum Faraday", en: "Magnetic flux and Faraday's law" } },
      lenz:         { syl: "20.5", text: 6,               label: { id: "Hukum Lenz", en: "Lenz's law" } }
    }
  };

  /* ---------------- 2. Umpan balik per soal ---------------- */
  // hints[i] = petunjuk bila siswa memilih opsi i (urutan ASLI, sebelum diacak).
  // Petunjuk menunjukkan letak kekeliruan tanpa menyebut jawaban benar.
  const FEEDBACK = {
    "magnetic-fields": {
      materiCheck: [
        { refs: ["grip"], hints: [
          { id: "Kaidah genggaman tangan kanan tidak menghasilkan besar suatu besaran. Perhatikan apa yang ditunjukkan ibu jari dan lengkungan jari.", en: "The right-hand grip rule does not give the size of any quantity. Look at what the thumb and the curled fingers show." },
          null,
          { id: "Massa jenis tidak berhubungan dengan kaidah ini. Kaidah ini dipakai pada medan di sekitar kawat berarus.", en: "Density has nothing to do with this rule. The rule is used for the field around a current-carrying wire." },
          { id: "Hambatan kawat bukan besaran magnetik. Kaidah ini dipakai pada medan di sekitar kawat berarus.", en: "Resistance is not a magnetic quantity. The rule is used for the field around a current-carrying wire." }
        ] },
        { refs: ["flhr", "pitfalls"], hints: [
          { id: "Kaidah genggaman tangan kanan menentukan arah MEDAN di sekitar kawat berarus, bukan arah GAYA pada kawat yang berada di medan luar.", en: "The right-hand grip rule gives the direction of the FIELD around a current, not the FORCE on a wire in an external field." },
          null,
          { id: "Hukum Lenz membahas arah arus INDUKSI saat fluks berubah. Pada soal ini arus berasal dari sumber, bukan dari induksi.", en: "Lenz's law is about the direction of an INDUCED current when flux changes. Here the current comes from a supply." },
          { id: "Hukum Faraday menghitung besar GGL induksi, bukan arah gaya pada kawat berarus.", en: "Faraday's law gives the size of an induced e.m.f., not the direction of the force on a current-carrying wire." }
        ] },
        { refs: ["angle", "pitfalls"], hints: [
          { id: "F = BIL hanya berlaku saat kawat TEGAK LURUS medan. Periksa nilai sin θ untuk sudut pada soal.", en: "F = BIL only holds when the wire is PERPENDICULAR to the field. Check sin θ for the angle in the question." },
          null,
          { id: "Setengah nilai maksimum terjadi bila sin θ = 0,5 (θ = 30°). Hitung sin θ untuk sudut pada soal.", en: "Half the maximum happens when sin θ = 0.5 (θ = 30°). Work out sin θ for the angle in the question." },
          { id: "Faktor sin θ sudah cukup untuk menjawab tanpa nilai B. Substitusikan sudutnya ke F = BIL sin θ.", en: "The sin θ factor is enough to answer without B. Substitute the angle into F = BIL sin θ." }
        ] },
        { refs: ["charge"], hints: [
          { id: "Tuliskan gaya magnet sebagai gaya sentripetal, BQv = mv²/r, lalu susun untuk r. Perhatikan apakah v ada di pembilang atau penyebut.", en: "Write the magnetic force as the centripetal force, BQv = mv²/r, then make r the subject. Check whether v ends up on top or bottom." },
          null,
          { id: "Jari-jari lintasan bergantung pada kelajuan. Turunkan r dari BQv = mv²/r.", en: "The radius does depend on the speed. Derive r from BQv = mv²/r." },
          { id: "Selama partikel bergerak tegak lurus medan, gaya BQv tetap tegak lurus kecepatan, jadi partikel tetap berbelok.", en: "While the particle moves at right angles to the field, BQv stays perpendicular to its velocity, so it keeps curving." }
        ] },
        { refs: ["lenz"], hints: [
          { id: "Arus induksi tidak selalu searah medan asal. Arahnya bergantung pada apakah fluks sedang bertambah atau berkurang.", en: "The induced current is not always in the direction of the original field. It depends on whether the flux is increasing or decreasing." },
          null,
          { id: "Hambatan kumparan memengaruhi BESAR arus induksi, bukan arahnya.", en: "The coil's resistance affects the SIZE of the induced current, not its direction." },
          { id: "Hukum Lenz berlaku saat medan bertambah maupun berkurang. Pikirkan apa yang terjadi pada energi jika arus induksi justru memperkuat perubahan.", en: "Lenz's law applies whether the field rises or falls. Think about energy if the induced current reinforced the change." }
        ] }
      ],
      eksperimenCheck: [
        { refs: ["balancemath", "gradient"], hints: [
          null,
          { id: "Dari F = BIL, semua besaran yang mengalikan I menjadi gradien grafik F terhadap I. Apakah L ikut mengalikan I?", en: "From F = BIL, everything that multiplies I becomes the gradient of F against I. Does L multiply I as well?" },
          { id: "Dari F = BIL, semua besaran yang mengalikan I menjadi gradien grafik F terhadap I. Apakah B ikut mengalikan I?", en: "From F = BIL, everything that multiplies I becomes the gradient of F against I. Does B multiply I as well?" },
          { id: "Pembacaan neraca dipakai untuk menghitung F (sumbu tegak), bukan gradien.", en: "The balance reading is used to calculate F (the vertical axis), not the gradient." }
        ] },
        { refs: ["balance", "balancemath"], hints: [
          { id: "Arus I dibaca dari amperemeter, bukan dari neraca.", en: "The current I is read from the ammeter, not from the balance." },
          null,
          { id: "Panjang L diukur dengan penggaris (lebar kutub magnet), bukan dari neraca.", en: "The length L is measured with a ruler (the width of the pole faces), not from the balance." },
          { id: "Neraca tidak mengukur hambatan. Pikirkan gaya apa yang membuat pembacaan neraca berubah.", en: "A balance does not measure resistance. Think about which force changes the balance reading." }
        ] }
      ],
      latihan: [
        { refs: ["defineb", "angle"], hints: [
          { id: "Hasilmu 10 kali terlalu kecil. Periksa lagi perkalian B × I × L dan letak koma desimal.", en: "Your answer is 10 times too small. Recheck the product B × I × L and the decimal point." },
          null,
          { id: "Hasilmu 10 kali terlalu besar. Periksa perkalian dan pastikan L dalam meter.", en: "Your answer is 10 times too large. Recheck the product and make sure L is in metres." },
          { id: "Hasilmu 100 kali terlalu besar. Kemungkinan ada satuan atau koma desimal yang keliru.", en: "Your answer is 100 times too large. A unit or a decimal point has probably slipped." }
        ] },
        { refs: ["flhr", "pitfalls"], hints: [
          null,
          { id: "Arahmu terbalik. Kemungkinan telunjuk dan jari tengah tertukar, atau kamu memakai tangan kanan. Telunjuk = medan, jari tengah = arus, ibu jari = gaya.", en: "Your direction is reversed. You may have swapped the first and second fingers, or used your right hand. First finger = field, second = current, thumb = force." },
          { id: "Gaya magnetik selalu tegak lurus arah arus DAN arah medan. Barat sejajar dengan arah arus, jadi tidak mungkin.", en: "The magnetic force is always perpendicular to BOTH the current and the field. West is along the current, so it cannot be the answer." },
          { id: "Gaya magnetik tegak lurus arah medan. Selatan sejajar dengan arah medan (utara-selatan), jadi tidak mungkin.", en: "The magnetic force is perpendicular to the field. South lies along the field (north-south), so it cannot be the answer." }
        ] },
        { refs: ["defineb"], checks: [
          { ref: "pitfalls", text: { id: "Panjang 25 cm sudah diubah ke meter (0,25 m) sebelum disubstitusi?", en: "Did you convert 25 cm to metres (0.25 m) before substituting?" } },
          { ref: "defineb", text: { id: "F = BIL sudah disusun ulang menjadi B = F/(IL)?", en: "Did you rearrange F = BIL to B = F/(IL)?" } },
          { ref: "defineb", text: { id: "Satuan akhir ditulis dalam tesla (T)?", en: "Is the final unit the tesla (T)?" } }
        ] },
        { refs: ["angle", "example1"], checks: [
          { ref: "pitfalls", text: { id: "Sudut θ adalah sudut antara kawat dan arah medan, bukan dari garis normal?", en: "Is θ the angle between the wire and the field, not from the normal?" } },
          { ref: "angle", text: { id: "Yang dipakai sin θ, bukan cos θ?", en: "Did you use sin θ, not cos θ?" } },
          { ref: "example1", text: { id: "Kalkulator dalam mode derajat saat menghitung sin 40°?", en: "Was your calculator in degree mode for sin 40°?" } }
        ] },
        { refs: ["charge"], checks: [
          { ref: "charge", text: { id: "0,50 mT sudah diubah ke tesla (5,0 × 10⁻⁴ T)?", en: "Did you convert 0.50 mT to tesla (5.0 × 10⁻⁴ T)?" } },
          { ref: "charge", text: { id: "Bagian (a) memakai F = BQv dengan sin θ = 1 karena gerak tegak lurus medan?", en: "Does part (a) use F = BQv with sin θ = 1 because the motion is perpendicular to the field?" } },
          { ref: "charge", text: { id: "Bagian (b) memakai gaya magnet sebagai gaya sentripetal, BQv = mv²/r, sehingga r = mv/(BQ)?", en: "Does part (b) use the magnetic force as the centripetal force, BQv = mv²/r, so r = mv/(BQ)?" } }
        ] },
        { refs: ["induction"], checks: [
          { ref: "induction", text: { id: "Fluks dihitung dengan Φ = BA karena garis normal kumparan sejajar medan?", en: "Did you use Φ = BA because the coil's normal is parallel to the field?" } },
          { ref: "induction", text: { id: "Yang dipakai perubahan fluks ΔΦ = Φ akhir − Φ awal, bukan fluks akhir saja?", en: "Did you use the change in flux ΔΦ = Φ final − Φ initial, not just the final flux?" } },
          { ref: "induction", text: { id: "Jumlah lilitan N = 200 sudah dikalikan pada ε = N ΔΦ/Δt?", en: "Did you multiply by the number of turns N = 200 in ε = N ΔΦ/Δt?" } }
        ] }
      ]
    }
  };

  // Rujukan butir Tes Sumatif bawaan (dipakai di halaman hasil siswa;
  // server juga memakai peta yang sama di lib/sumatif.js).
  const SUMATIF_REFS = {
    A1: ["fieldlines"], A2: ["grip"], A3: ["defineb"], A4: ["flhr"], A5: ["angle"],
    A6: ["balancemath"], A7: ["balance"], A8: ["wireformulas"], A9: ["wireformulas"], A10: ["parallelmath"],
    "B1.a": ["balance"], "B1.b": ["balancemath"], "B1.c": ["gradient"], "B1.d": ["balancemath"],
    "B2.a": ["parallelmath", "paralleldir"], "B2.b": ["zeropoint"],
    "B3.a": ["wireformulas"], "B3.b": ["wireformulas"], "B3.c": ["angle"],
    C1: ["balancemath", "defineb"], C2: ["flhr"], C3: ["flhr"], C4: ["balancemath"]
  };

  /* ---------------- Tempel data umpan balik ke objek topik ---------------- */
  function attach() {
    if (typeof TOPICS === "undefined") return;
    Object.keys(FEEDBACK).forEach(topicId => {
      const topic = TOPICS.find(tp => tp.id === topicId);
      if (!topic) return;
      ["materiCheck", "eksperimenCheck", "latihan"].forEach(kind => {
        const list = topic[kind];
        const fb = FEEDBACK[topicId][kind];
        if (!Array.isArray(list) || !fb) return;
        list.forEach((q, i) => {
          const f = fb[i];
          if (!f) return;
          q.refs = f.refs || [];
          if (f.hints) q.hints = f.hints;
          if (f.checks) q.checks = f.checks;
        });
      });
    });
  }

  /* ---------------- 3. Tautan "Pelajari ulang" ---------------- */
  function refInfo(topicId, key) {
    const r = (STUDY_REFS[topicId] || {})[key];
    if (!r) return null;
    const deck = (window.MATERI_DECKS || {})[topicId];
    let where = "";
    if (r.slide && deck) {
      const idx = deck.slides.findIndex(s => s.id === r.slide);
      if (idx < 0) return null;
      let sec = null;
      deck.sections.forEach(s => { if (deck.slides.findIndex(x => x.id === s.start) <= idx) sec = s; });
      where = (sec ? L(sec.label) + " · " : "") + "Slide " + (idx + 1);
    } else if (r.text) {
      where = (lang() === "en" ? "Text version, section " : "Versi teks, subbab ") + r.text;
    }
    return { key, syl: r.syl, label: L(r.label), where, slide: r.slide || null, text: r.text || null };
  }

  function refsHTML(topicId, keys, opts) {
    const o = opts || {};
    const uniq = Array.from(new Set((keys || []).filter(Boolean)));
    const items = uniq.map(k => refInfo(topicId, k)).filter(Boolean);
    if (!items.length) return "";
    const title = o.title || (lang() === "en" ? "Study again:" : "Pelajari ulang:");
    return `<div class="study-refs"><span class="study-refs-title">${esc(title)}</span><ul>${items.map(it =>
      `<li><button type="button" class="study-ref-link" data-study-topic="${esc(topicId)}" data-study-ref="${esc(it.key)}">` +
      `<span class="sr-where">${esc(it.where)}</span> <span class="sr-label">${esc(it.label)}</span> <span class="sr-syl">9702 §${esc(it.syl)}</span></button></li>`
    ).join("")}</ul></div>`;
  }

  // Satu baris petunjuk untuk opsi yang dipilih + daftar rujukan.
  function wrongFeedbackHTML(topicId, q, pickedOriginalIndex) {
    const hint = q && q.hints ? q.hints[pickedOriginalIndex] : null;
    const head = lang() === "en" ? "Not quite yet." : "Belum tepat.";
    return `<span class="fb-head">${esc(head)}</span> ${hint ? `<span class="fb-hint">${esc(L(hint))}</span>` : ""}` + refsHTML(topicId, q && q.refs);
  }

  function checksHTML(topicId, q) {
    if (!q || !q.checks || !q.checks.length) return "";
    const title = lang() === "en" ? "If your answer differs, check these steps:" : "Kalau jawabanmu berbeda, periksa langkah berikut:";
    return `<div class="study-checks"><p class="study-refs-title">${esc(title)}</p><ol>${q.checks.map(c => {
      const info = refInfo(topicId, c.ref);
      return `<li><span>${esc(L(c.text))}</span>${info ? ` <button type="button" class="study-ref-link inline" data-study-topic="${esc(topicId)}" data-study-ref="${esc(c.ref)}">${esc(info.where)}</button>` : ""}</li>`;
    }).join("")}</ol></div>`;
  }

  function openRef(topicId, key) {
    const info = refInfo(topicId, key);
    if (!info) return;
    // tutup jendela soal yang sedang terbuka (gate, kuis, hasil tes)
    ["confirm-modal", "quiz-modal", "study-result-modal"].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
    if (typeof currentTopic !== "undefined" && currentTopic && currentTopic.id !== topicId && typeof selectTopic === "function") selectTopic(topicId);
    if (typeof goToTab === "function") goToTab("materi");
    setTimeout(() => {
      if (info.slide && window.SlideViewer && SlideViewer.current()) {
        const deck = (window.MATERI_DECKS || {})[topicId];
        const idx = deck ? deck.slides.findIndex(s => s.id === info.slide) : -1;
        if (idx >= 0) SlideViewer.current().go(idx);
        const v = document.querySelector("#materi-slides .deck-viewer");
        if (v) { v.classList.add("study-flash"); setTimeout(() => v.classList.remove("study-flash"), 1600); }
      } else if (info.text) {
        const det = document.querySelector("#panel-materi .materi-text-version");
        const host = det || document.querySelector("#panel-materi .prose");
        if (det) det.open = true;
        const h = host ? host.querySelectorAll("h3")[info.text - 1] : null;
        if (h) {
          h.scrollIntoView({ behavior: "smooth", block: "start" });
          h.classList.add("study-flash");
          setTimeout(() => h.classList.remove("study-flash"), 1800);
        }
      }
      if (typeof showToast === "function") showToast((lang() === "en" ? "Opened: " : "Dibuka: ") + info.where + " · " + info.label);
    }, 120);
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-study-ref]");
    if (!b) return;
    e.preventDefault();
    openRef(b.dataset.studyTopic, b.dataset.studyRef);
  });

  /* ---------------- 4. Hasil Tes Sumatif untuk siswa ---------------- */
  let resultModal = null;
  function ensureResultModal() {
    if (resultModal) return resultModal;
    const el = document.createElement("div");
    el.className = "modal";
    el.id = "study-result-modal";
    el.hidden = true;
    el.innerHTML = `
      <div class="modal-box wide">
        <div class="modal-head">
          <h3 id="study-result-title"></h3>
          <button type="button" class="icon-btn" id="study-result-close" aria-label="Tutup">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div id="study-result-body"></div>
      </div>`;
    document.body.appendChild(el);
    el.querySelector("#study-result-close").addEventListener("click", () => { el.hidden = true; });
    el.addEventListener("click", (e) => { if (e.target === el) el.hidden = true; });
    resultModal = el;
    return el;
  }

  function fmt(n) { return n == null ? "-" : String(Math.round(Number(n) * 10) / 10).replace(".", lang() === "en" ? "." : ","); }

  async function openResult() {
    const el = ensureResultModal();
    const en = lang() === "en";
    document.getElementById("study-result-title").textContent = en ? "Summative Test results" : "Hasil Tes Sumatif";
    const body = document.getElementById("study-result-body");
    body.innerHTML = `<p class="muted">${en ? "Loading..." : "Memuat..."}</p>`;
    el.hidden = false;
    const drawer = document.getElementById("menu-drawer");
    if (drawer && !drawer.hidden) { const c = document.getElementById("menu-close-btn"); if (c) c.click(); }
    let data;
    try { data = await apiCall("student_test_result", {}); }
    catch (err) { body.innerHTML = `<p class="teacher-note">${esc(err.message)}</p>`; return; }
    if (!data || data.error) { body.innerHTML = `<p class="teacher-note">${esc((data && data.error) || "")}</p>`; return; }
    if (!data.result) {
      body.innerHTML = `<p class="muted">${esc(data.reason === "active"
        ? (en ? "The test is still running. Results appear after your teacher ends it." : "Tes masih berlangsung. Hasil muncul setelah guru mengakhiri tes.")
        : (en ? "No submitted Summative Test yet." : "Belum ada Tes Sumatif yang kamu kumpulkan."))}</p>`;
      return;
    }
    const r = data.result;
    const topicId = r.topicId || "magnetic-fields";
    const rows = r.items.map(it => {
      const full = it.score != null && it.score >= it.max;
      const pending = it.score == null;
      const status = pending ? (en ? "Not graded yet" : "Belum dinilai guru") : (full ? (en ? "Full marks" : "Skor penuh") : (en ? "Review this" : "Perlu dipelajari ulang"));
      const cls = pending ? "pending" : (full ? "full" : "review");
      const refs = (!pending && !full && it.refs && it.refs.length) ? refsHTML(topicId, it.refs, { title: en ? "Study:" : "Pelajari:" }) : "";
      const ffoe = it.indicator ? ` <span class="muted small">(${esc(it.indicator)})</span>` : "";
      return `<tr class="sr-row ${cls}"><td class="sr-item">${esc(it.label)}${ffoe}</td><td class="sr-score">${fmt(it.score)} / ${fmt(it.max)}</td>` +
        `<td><span class="sr-status">${esc(status)}</span>${it.syl ? ` <span class="sr-syl">9702 §${esc(it.syl)}</span>` : ""}${refs}</td></tr>`;
    }).join("");
    const reviewSyl = {};
    r.items.forEach(it => { if (it.score != null && it.score < it.max && it.syl) reviewSyl[it.syl] = (reviewSyl[it.syl] || 0) + (it.max - it.score); });
    const sylList = Object.keys(reviewSyl).sort((a, b) => reviewSyl[b] - reviewSyl[a]);
    const summary = sylList.length
      ? `<p>${en ? "Marks lost most in syllabus section" : "Skor paling banyak hilang pada subtopik silabus"}: <strong>${sylList.map(s => "§" + s).join(", ")}</strong>. ${en ? "Start with the links next to those items." : "Mulai dari tautan materi di butir-butir tersebut."}</p>`
      : "";
    body.innerHTML = `
      <p class="muted small">${esc(r.title || "")}</p>
      <p><strong>${en ? "Score" : "Skor"}: ${fmt(r.total)} / ${fmt(r.max)}</strong>${r.gradedAll ? "" : ` <span class="muted small">(${en ? "some essay items are not graded yet" : "sebagian soal uraian belum dinilai guru"})</span>`}</p>
      ${summary}
      <p class="muted small">${en ? "Answer keys are not shown. Use the study links to find the part of the material you need to review, then try the related Practice questions." : "Kunci jawaban tidak ditampilkan. Pakai tautan materi untuk menemukan bagian yang perlu dipelajari ulang, lalu coba lagi Latihan Soal yang berkaitan."}</p>
      <div class="table-wrap"><table class="study-result-table"><thead><tr><th>${en ? "Item" : "Butir"}</th><th>${en ? "Score" : "Skor"}</th><th>${en ? "Feedback" : "Umpan balik"}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function addMenuButton() {
    const chat = document.getElementById("menu-chat-btn");
    if (!chat || document.getElementById("menu-result-btn")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "drawer-link";
    b.id = "menu-result-btn";
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l1 2h3v14H5V6h3z"/><path d="M9 12l2 2 4-4"/></svg><span class="menu-result-label"></span>`;
    chat.parentNode.insertBefore(b, chat.nextSibling);
    const setLabel = () => { b.querySelector(".menu-result-label").textContent = lang() === "en" ? "Summative Test results" : "Hasil Tes Sumatif"; };
    setLabel();
    document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest(".lang-switch-btn")) setTimeout(setLabel, 50); });
    b.addEventListener("click", openResult);
  }

  attach();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addMenuButton);
  else addMenuButton();

  window.StudyRefs = { STUDY_REFS, FEEDBACK, SUMATIF_REFS, refInfo, refsHTML, wrongFeedbackHTML, checksHTML, openRef, openResult };
})();
