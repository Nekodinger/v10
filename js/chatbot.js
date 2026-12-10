/* ============================================================
   chatbot.js - Tutor Fisika (gaya Socratic)
   ------------------------------------------------------------
   V9: setiap pesan dikirim ke /api/ai (mode "chat") dan dijawab AI
   secara streaming (teks muncul bertahap). API key berada di
   server; siswa cukup punya token akses dari gerbang masuk. Bahan dari
   js/chatbot-data.js + lembar rumus topik dikirim sebagai acuan, dan soal
   latihan/kuis aktif dikirim sebagai "soal terlindungi" supaya tutor
   tidak membocorkan jawabannya.
   Jika AI tidak tersedia (server belum dikonfigurasi / offline), dipakai
   skrip tanya-jawab lokal berbasis kata kunci sebagai cadangan.

   V12 (Des 2026):
   - Jawaban tutor dirender sebagai Markdown ringan (tebal, miring, daftar,
     judul kecil, kode) supaya tidak ada lagi tanda * atau # yang tampil
     mentah. Rumus $...$, \(...\), \[...\], $$...$$ dilindungi dulu sehingga
     tetap dirender MathJax seperti sebelumnya.
   - Preview simulasi Makerspace disisipi skrip kecil yang merapikan sisa
     markdown (**tebal**, *miring*, # judul) di teks simulasi, termasuk teks
     yang digambar di canvas.
   ============================================================ */

window.Chatbot = (function () {
  let topicId = null;
  let pendingConcept = null; // dipakai skrip lokal (fallback)
  let history = []; // riwayat obrolan giliran-AI: [{role:"user"|"model", text}]
  let initialized = false;
  let aiUnavailable = false; // true setelah server menjawab AI belum dikonfigurasi
  let sending = false;
  // Naik setiap kali topik berganti. Balasan tutor yang datang TERLAMBAT (dari
  // topik sebelumnya) dibuang berdasarkan nomor ini, supaya tidak muncul di
  // obrolan topik yang baru.
  let epoch = 0;

  function currentKB() {
    return (topicId && CHATBOT_KB[topicId]) ? CHATBOT_KB[topicId] : CHATBOT_KB.general;
  }

  function currentTopicTitle() {
    const topic = (typeof TOPICS !== "undefined" ? TOPICS : []).find(tp => tp.id === topicId);
    return topic ? trContent(topic.title) : t("chatbot.generaltopic");
  }

  function buildKbContext(kb) {
    const parts = [];
    if (kb && Array.isArray(kb.concepts)) parts.push(kb.concepts.map(c => "- " + c.explain).join("\n"));
    // Topik yang belum punya bahan khusus di chatbot-data.js (mis. Temperature,
    // Ideal Gases, Thermodynamics) tetap dibekali lembar rumus topiknya dari
    // content.js supaya tutor tidak menjawab "secara umum" saja.
    if (!(topicId && CHATBOT_KB[topicId])) {
      const topic = (typeof TOPICS !== "undefined" ? TOPICS : []).find(tp => tp.id === topicId);
      if (topic && topic.formulaSheet) parts.push(trContent(topic.formulaSheet));
    }
    return parts.filter(Boolean).join("\n\n");
  }
  function currentLevelForTutor() {
    return (typeof getStudentLevel === "function") ? getStudentLevel(topicId) : "menengah";
  }

  function stripHtml(html) {
    const div = document.createElement("div");
    div.innerHTML = html || "";
    return (div.textContent || div.innerText || "").trim();
  }

  // Teks soal Latihan Soal topik ini + soal Kuis dari guru yang sedang aktif
  // (kalau ada) - dikirim ke tutor AI supaya tutor tahu soal MANA yang tidak
  // boleh langsung dijawab (lihat aturan "SOAL ASESMEN TERLINDUNGI" di system
  // prompt, lib/prompts.js) - siswa tetap boleh berdiskusi/menghitung
  // untuk soal fisika lain di luar daftar ini.
  function buildRestrictedQuestions() {
    const qs = [];
    const topic = (typeof TOPICS !== "undefined" ? TOPICS : []).find(tp => tp.id === topicId);
    if (topic && Array.isArray(topic.latihan)) {
      topic.latihan.forEach(q => {
        const txt = stripHtml(trContent(q.question));
        if (txt) qs.push(txt);
      });
    }
    if (typeof activeQuizData !== "undefined" && activeQuizData && Array.isArray(activeQuizData.questions)) {
      activeQuizData.questions.forEach(q => {
        if (q && q.question) qs.push(stripHtml(String(q.question)));
      });
    }
    return qs;
  }

  function normalize(text) {
    return (text || "").toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, " ");
  }

  // Cocokkan pesan siswa ke concept dengan skor keyword terbanyak yang cocok
  // (substring sederhana, bukan NLP). Mengembalikan concept terbaik atau null.
  // Dipakai HANYA di jalur fallback lokal (tanpa API key).
  function matchConcept(message) {
    const text = normalize(message);
    const kb = currentKB();
    let best = null;
    let bestScore = 0;
    kb.concepts.forEach(c => {
      let score = 0;
      c.keywords.forEach(kw => {
        if (text.includes(normalize(kw))) score += normalize(kw).split(" ").length; // frasa lebih panjang -> skor lebih tinggi
      });
      if (score > bestScore) { bestScore = score; best = c; }
    });
    return bestScore > 0 ? best : null;
  }

  function appendMessage(role, html) {
    const wrap = document.getElementById("chatbot-messages");
    const msg = document.createElement("div");
    msg.className = "chatbot-msg " + (role === "bot" ? "bot" : "user");
    msg.innerHTML = html;
    wrap.appendChild(msg);
    wrap.scrollTop = wrap.scrollHeight;
    if (role === "bot" && window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise([msg]);
    }
    return msg;
  }

  function setSending(state) {
    sending = state;
    const input = document.getElementById("chatbot-input");
    const btn = document.querySelector("#chatbot-form button[type=submit]");
    if (input) input.disabled = state;
    if (btn) btn.disabled = state;
  }

  async function handleUserMessage(text) {
    text = (text || "").trim();
    if (!text || sending) return;
    appendMessage("user", escapeHTML(text));
    const token = (typeof getAccessToken === "function") ? getAccessToken() : "";
    if (!token || aiUnavailable) { handleLocalFallback(text); return; }
    askTutor(text, token);
  }

  // ---- Markdown ringan -> HTML rapi (rumus tetap utuh untuk MathJax) ----
  // Urutan: (1) amankan blok kode, kode inline, dan rumus ke "slot", (2) escape
  // HTML sisanya, (3) susun blok (paragraf, daftar, judul kecil, kutipan),
  // (4) format inline (tebal, miring, coret), (5) kembalikan slot.
  const MATH_RE = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?\$/g;

  function formatInline(s) {
    s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^\w])__(?=\S)([^_]*?\S)__(?!\w)/g, "$1<strong>$2</strong>");
    s = s.replace(/(^|[^\w*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?![\w*])/g, "$1<em>$2</em>");
    s = s.replace(/(^|[^\w])_([^\s_](?:[^_\n]*?[^\s_])?)_(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/~~(?=\S)([^~]*?\S)~~/g, "<del>$1</del>");
    // Penanda tebal yang belum berpasangan (mis. saat teks masih mengalir)
    // tidak ditampilkan.
    s = s.replace(/\*\*/g, "");
    return s;
  }

  function renderRich(text) {
    const slots = [];
    const keep = html => { slots.push(html); return "" + (slots.length - 1) + ""; };
    let src = String(text || "").replace(/\r\n?/g, "\n");
    src = src.replace(/```[\w-]*\n?([\s\S]*?)(?:```|$)/g, (m, code) => keep('<pre class="tutor-code"><code>' + escapeHTML(code.replace(/\n$/, "")) + "</code></pre>"));
    src = src.replace(/`([^`\n]+)`/g, (m, code) => keep("<code>" + escapeHTML(code) + "</code>"));
    src = src.replace(MATH_RE, m => keep(escapeHTML(m)));
    src = escapeHTML(src);

    const out = [];
    let para = [];
    let list = null; // { tag: "ul"|"ol", items: [], start }
    const flushPara = () => {
      if (para.length) out.push("<p>" + para.map(formatInline).join("<br>") + "</p>");
      para = [];
    };
    const flushList = () => {
      if (list) {
        const start = list.tag === "ol" && list.start > 1 ? ' start="' + list.start + '"' : "";
        out.push("<" + list.tag + start + ">" + list.items.map(it => "<li>" + formatInline(it) + "</li>").join("") + "</" + list.tag + ">");
      }
      list = null;
    };
    const flushAll = () => { flushPara(); flushList(); };

    src.split("\n").forEach(line => {
      let m;
      if (!line.trim()) { flushAll(); return; }
      if (/^\s*\d+\s*$/.test(line) && /^<pre/.test(slots[+line.replace(/\D/g, "")] || "")) {
        flushAll(); out.push(line.trim()); return;
      }
      if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/))) {
        flushAll();
        const tag = m[1].length <= 2 ? "h4" : "h5";
        out.push("<" + tag + ">" + formatInline(m[2]) + "</" + tag + ">");
        return;
      }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flushAll(); out.push("<hr>"); return; }
      if ((m = line.match(/^\s*[-*•]\s+(.+)$/))) {
        flushPara();
        if (!list || list.tag !== "ul") { flushList(); list = { tag: "ul", items: [] }; }
        list.items.push(m[1]);
        return;
      }
      if ((m = line.match(/^\s*(\d{1,3})[.)]\s+(.+)$/))) {
        flushPara();
        if (!list || list.tag !== "ol") { flushList(); list = { tag: "ol", items: [], start: parseInt(m[1], 10) || 1 }; }
        list.items.push(m[2]);
        return;
      }
      if ((m = line.match(/^\s*&gt;\s?(.*)$/))) {
        flushAll();
        out.push("<blockquote>" + formatInline(m[1]) + "</blockquote>");
        return;
      }
      // Baris lanjutan yang menjorok di bawah butir daftar ikut ke butir itu.
      if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += "<br>" + line.trim(); return; }
      flushList();
      para.push(line.trim());
    });
    flushAll();

    return out.join("").replace(/(\d+)/g, (m, i) => slots[+i] || "");
  }

  function renderReply(el, text) {
    el.classList.add("tutor-md");
    el.innerHTML = renderRich(text);
    const wrap = document.getElementById("chatbot-messages");
    wrap.scrollTop = wrap.scrollHeight;
  }

  function askTutor(message, token) {
    setSending(true);
    const myEpoch = epoch;
    const el = appendMessage("bot", "<em>" + t("chatbot.typing") + "</em>");
    el.classList.add("streaming");
    let reply = "";
    const finish = () => {
      el.classList.remove("streaming");
      setSending(false);
      const input = document.getElementById("chatbot-input");
      if (input && !document.getElementById("chatbot-panel").hidden) input.focus();
    };
    aiStream({
      mode: "chat",
      token,
      studentId: (typeof getStudentId === "function") ? getStudentId() : "",
      topicId: topicId,
      topic: currentTopicTitle(),
      level: currentLevelForTutor(),
      kbContext: buildKbContext(currentKB()),
      restrictedQuestions: buildRestrictedQuestions(),
      history: history,
      message: message
    }, {
      onDelta: (d) => { if (myEpoch !== epoch) return; reply += d; renderReply(el, reply); },
      onDone: (ev) => {
        if (myEpoch !== epoch) return finish();
        if (!reply.trim()) { el.innerHTML = t("chatbot.emptyreply"); return finish(); }
        if (ev.stop === "max_tokens") reply += "\n\n" + t("chatbot.truncated");
        renderReply(el, reply);
        if (window.MathJax && window.MathJax.typesetPromise) window.MathJax.typesetPromise([el]).catch(() => {});
        history.push({ role: "user", text: message });
        history.push({ role: "model", text: reply });
        if (history.length > 24) history = history.slice(-24);
        finish();
      },
      onTimeout: () => {
        if (reply) {
          renderReply(el, reply + "\n\n" + t("chatbot.truncated"));
          if (window.MathJax && window.MathJax.typesetPromise) window.MathJax.typesetPromise([el]).catch(() => {});
        } else el.innerHTML = t("chatbot.emptyreply");
        finish();
      },
      onError: (msg, status) => {
        if (myEpoch !== epoch) return finish();
        if (status === 503) aiUnavailable = true;
        el.innerHTML = escapeHTML(msg);
        finish();
        if (status === 503) handleLocalFallback(message);
      }
    });
  }

  // ---- Jalur cadangan (tanpa API key): skrip Socratic 2-giliran lokal ----
  function handleLocalFallback(text) {
    const matched = matchConcept(text);

    if (matched && (!pendingConcept || pendingConcept.id !== matched.id)) {
      // Konsep baru terdeteksi -> tanya balik dulu (gaya Socratic).
      pendingConcept = matched;
      appendMessage("bot", escapeHTML(matched.ask));
      return;
    }

    if (pendingConcept) {
      // Siswa sudah membalas pertanyaan balik -> ungkap penjelasan + lanjutan.
      appendMessage("bot", escapeHTML(pendingConcept.explain) + "<br><br><em>" + escapeHTML(pendingConcept.followUp) + "</em>");
      pendingConcept = null;
      return;
    }

    // Tidak ada konsep yang cocok sama sekali.
    appendMessage("bot", t("chatbot.fallback.nomatch"));
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  return {
    init() {
      if (initialized) return;
      initialized = true;
      document.getElementById("chatbot-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const input = document.getElementById("chatbot-input");
        const text = input.value;
        input.value = "";
        handleUserMessage(text);
      });
    },

    setTopic(id) {
      topicId = id;
      epoch += 1;
      pendingConcept = null;
      history = [];
      const label = document.getElementById("chatbot-topic-label");
      const kb = currentKB();
      const topic = (typeof TOPICS !== "undefined" ? TOPICS : []).find(tp => tp.id === id);
      label.textContent = (topic && (CHATBOT_KB[id] || topic.formulaSheet))
        ? t("chatbot.topiclabel.context", { title: trContent(topic.title) })
        : t("chatbot.topiclabel.nocontext");
      // SELALU mulai percakapan baru untuk topik ini, juga saat panel sedang
      // tertutup (dulu obrolan topik lama tetap terlihat begitu panel dibuka
      // lagi padahal riwayat/konteks tutor sudah untuk topik baru).
      document.getElementById("chatbot-messages").innerHTML = "";
      setSending(false);
      if (!document.getElementById("chatbot-panel").hidden) {
        appendMessage("bot", escapeHTML(trContent(kb.greeting)));
      }
    },

    // Membuka panel (kalau tertutup) lalu mengirim pesan atas nama siswa -
    // dipakai tombol "Minta Tutor..." di panduan tingkat belajar.
    ask(text) {
      const panel = document.getElementById("chatbot-panel");
      if (panel.hidden) { panel.hidden = false; this.onOpen(); }
      handleUserMessage(text);
    },

    onOpen() {
      const wrap = document.getElementById("chatbot-messages");
      if (wrap.children.length === 0) {
        appendMessage("bot", escapeHTML(trContent(currentKB().greeting)));
      }
    },

    // Dipakai untuk pengujian/fitur lain yang ingin merender teks AI yang sama.
    renderRich: renderRich
  };
})();

/* ---- Gaya tampilan jawaban tutor (disisipkan sekali) ---- */
(function () {
  if (document.getElementById("tutor-md-style")) return;
  const css = [
    ".chatbot-msg.tutor-md{line-height:1.55}",
    ".chatbot-msg.tutor-md p{margin:0 0 .55em}",
    ".chatbot-msg.tutor-md>*:last-child{margin-bottom:0}",
    ".chatbot-msg.tutor-md ul,.chatbot-msg.tutor-md ol{margin:.15em 0 .6em;padding-left:1.3em}",
    ".chatbot-msg.tutor-md li{margin:.2em 0}",
    ".chatbot-msg.tutor-md li::marker{color:#525FE1;font-weight:700}",
    ".chatbot-msg.tutor-md h4,.chatbot-msg.tutor-md h5{font-size:1em;font-weight:700;margin:.7em 0 .3em;line-height:1.35}",
    ".chatbot-msg.tutor-md h4:first-child,.chatbot-msg.tutor-md h5:first-child{margin-top:0}",
    ".chatbot-msg.tutor-md strong{font-weight:700}",
    ".chatbot-msg.tutor-md code{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:.88em;background:rgba(82,95,225,.09);padding:.05em .35em;border-radius:4px}",
    ".chatbot-msg.tutor-md pre.tutor-code{background:rgba(82,95,225,.07);padding:.6em .75em;border-radius:8px;overflow-x:auto;margin:.3em 0 .6em}",
    ".chatbot-msg.tutor-md pre.tutor-code code{background:none;padding:0}",
    ".chatbot-msg.tutor-md blockquote{margin:.3em 0 .6em;padding:.15em .75em;border-left:3px solid #525FE1;background:rgba(82,95,225,.05);border-radius:0 6px 6px 0}",
    ".chatbot-msg.tutor-md hr{border:0;border-top:1px solid rgba(0,0,0,.12);margin:.6em 0}",
    ".chatbot-msg.tutor-md mjx-container[display=true]{margin:.5em 0!important;max-width:100%;overflow-x:auto;overflow-y:hidden}"
  ].join("\n");
  const style = document.createElement("style");
  style.id = "tutor-md-style";
  style.textContent = css;
  document.head.appendChild(style);
})();

/* ---- Makerspace: rapikan sisa markdown di dalam simulasi buatan AI ----
   Skrip kecil disisipkan ke srcdoc iframe preview (TIDAK mengubah kode yang
   ditampilkan di "Lihat Kode" atau yang diunduh siswa). Skrip ini:
   - mengubah **tebal** / __tebal__ menjadi <strong> dan *miring* menjadi <em>
     pada teks halaman (bukan di dalam <script>, <style>, <code>, <pre>, input);
   - membuang tanda # di awal judul yang tertulis sebagai teks;
   - membuang tanda ** dan __ dari teks yang digambar di canvas atau SVG. */
(function () {
  const MARK = "data-emergent-fix";

  function simTextFix() {
    var BOLD = /\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/;
    var ITALIC = /(^|[^\w*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?![\w*])/;
    var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1, NOSCRIPT: 1, INPUT: 1, SELECT: 1, OPTION: 1 };
    function strip(s) { return s.replace(/\*\*|__/g, "").replace(/^\s*#{1,6}\s+/, ""); }
    try {
      ["fillText", "strokeText"].forEach(function (fn) {
        var proto = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
        if (!proto || !proto[fn]) return;
        var orig = proto[fn];
        proto[fn] = function (text) {
          var args = Array.prototype.slice.call(arguments);
          if (typeof args[0] === "string") args[0] = strip(args[0]);
          return orig.apply(this, args);
        };
      });
    } catch (e) { /* abaikan */ }
    function skipped(node) {
      for (var p = node.parentNode; p && p.nodeType === 1; p = p.parentNode) {
        if (SKIP[p.nodeName] || p.isContentEditable) return true;
      }
      return false;
    }
    function inSvg(node) {
      var p = node.parentNode;
      return !!(p && p.namespaceURI === "http://www.w3.org/2000/svg");
    }
    function toFragment(text) {
      var frag = document.createDocumentFragment();
      var rest = text.replace(/^\s*#{1,6}\s+/, "");
      while (rest) {
        var mb = BOLD.exec(rest), mi = ITALIC.exec(rest);
        var bi = mb ? mb.index : Infinity;
        var ii = mi ? mi.index + mi[1].length : Infinity;
        if (bi === Infinity && ii === Infinity) { frag.appendChild(document.createTextNode(rest)); break; }
        if (bi <= ii) {
          if (bi > 0) frag.appendChild(document.createTextNode(rest.slice(0, bi)));
          var b = document.createElement("strong");
          b.textContent = mb[1] || mb[2];
          frag.appendChild(b);
          rest = rest.slice(bi + mb[0].length);
        } else {
          if (ii > 0) frag.appendChild(document.createTextNode(rest.slice(0, ii)));
          var em = document.createElement("em");
          em.textContent = mi[2];
          frag.appendChild(em);
          rest = rest.slice(mi.index + mi[0].length);
        }
      }
      return frag;
    }
    function fix(root) {
      if (!root || !document.body) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var todo = [], n;
      while ((n = walker.nextNode())) {
        var v = n.nodeValue;
        if (!v || (v.indexOf("*") === -1 && v.indexOf("__") === -1 && !/^\s*#{1,6}\s/.test(v))) continue;
        if (skipped(n)) continue;
        todo.push(n);
      }
      todo.forEach(function (node) {
        var v = node.nodeValue;
        if (inSvg(node)) { var s = strip(v); if (s !== v) node.nodeValue = s; return; }
        if (!BOLD.test(v) && !ITALIC.test(v) && !/^\s*#{1,6}\s/.test(v)) return;
        node.parentNode.replaceChild(toFragment(v), node);
      });
    }
    var queued = false;
    function schedule() {
      if (queued) return;
      queued = true;
      (window.requestAnimationFrame || setTimeout)(function () { queued = false; fix(document.body); });
    }
    function start() {
      fix(document.body);
      if (window.MutationObserver && document.body) {
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
      }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }

  const FIX_TAG = "<script " + MARK + ">(" + simTextFix.toString() + ")();<\/script>";

  function injectSimFix(html) {
    if (!html || html.indexOf(MARK) !== -1) return html;
    const head = html.match(/<head[^>]*>/i);
    if (head) return html.replace(head[0], head[0] + FIX_TAG);
    const doctype = html.match(/<!doctype[^>]*>/i);
    if (doctype) return html.replace(doctype[0], doctype[0] + FIX_TAG);
    return FIX_TAG + html;
  }

  function watchFrame() {
    const frame = document.getElementById("preview-frame");
    if (!frame || !window.MutationObserver) return;
    const patch = () => {
      const html = frame.getAttribute("srcdoc");
      if (!html || html.indexOf(MARK) !== -1) return;
      frame.setAttribute("srcdoc", injectSimFix(html));
    };
    new MutationObserver(patch).observe(frame, { attributes: true, attributeFilter: ["srcdoc"] });
    patch();
  }

  window.EmergentSimFix = { inject: injectSimFix };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchFrame);
  else watchFrame();
})();
