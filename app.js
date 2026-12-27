import { firebaseConfig } from "./firebase-config.js";

let isCloudMode = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
let fb = null;
let isEditorLoggedIn = false;

let dictionary = {};
let baseArticles = [];
let publishedArticles = [];
let pendingSubmissions = [];
let savedWords = JSON.parse(localStorage.getItem("lernova_saved_words") || "[]");
let completedIds = JSON.parse(localStorage.getItem("lernova_completed_ids") || "[]");

let currentCategory = "all";
let currentLevel = "all";
let searchQuery = "";
let currentArticleId = null;
let showTranslations = false;
let readerFontSize = 1.18;
let isSpeakingFull = false;

const draftImages = { sub: "", ed: "" };
const savedRanges = { sub: null, ed: null };

let flashcardDeck = [];
let flashcardIndex = 0;

const CATEGORY_META = {
  bilim: { label: "Bilim & Teknoloji", letter: "W", color: "linear-gradient(135deg, #1b3b6f, #2c5282)" },
  spor: { label: "Spor", letter: "S", color: "linear-gradient(135deg, #9a3412, #c2410c)" },
  sanat: { label: "Sanat & Kültür", letter: "K", color: "linear-gradient(135deg, #6b21a8, #7e22ce)" },
  kitap: { label: "Kitap & Hikaye", letter: "B", color: "linear-gradient(135deg, #14532d, #166534)" }
};

// ================= BAŞLATMA =================
window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  initRichEditor("sub");
  initRichEditor("ed");
  bindEvents();
  updateCardPreview("sub");
  updateCardPreview("ed");

  if (isCloudMode) await initFirebase();
  await loadAllData();
  renderLibraryCards();
  renderSavedWords();
  updateHeroStats();
});

// ================= WORD TARZI ZENGİN METİN EDİTÖRÜ =================
function initRichEditor(prefix) {
  const toolbar = document.getElementById(`${prefix}-editor-toolbar`);
  const canvas = document.getElementById(`${prefix}-rich-editor`);
  if (!toolbar || !canvas) return;

  toolbar.innerHTML = `
    <div class="wt-group">
      <select class="wt-select" data-action="fontName" title="Yazı Tipi">
        <option value="Georgia, serif">Georgia (Dergi)</option>
        <option value="'Segoe UI', sans-serif">Modern (Sans)</option>
        <option value="'Times New Roman', serif">Times New Roman</option>
        <option value="Verdana, sans-serif">Verdana</option>
        <option value="'Courier New', monospace">Daktilo</option>
      </select>
      <select class="wt-select" data-action="formatBlock" title="Paragraf / Başlık">
        <option value="P">Normal Metin</option>
        <option value="H2">Büyük Başlık</option>
        <option value="H3">Alt Başlık</option>
        <option value="BLOCKQUOTE">Alıntı</option>
      </select>
      <select class="wt-select" data-action="fontSize" title="Yazı Boyutu">
        <option value="3">Boyut: Normal</option>
        <option value="2">Küçük</option>
        <option value="4">Büyük</option>
        <option value="5">Çok Büyük</option>
      </select>
    </div>

    <div class="wt-group">
      <button type="button" class="wt-btn" data-cmd="bold" title="Kalın (Ctrl+B)"><b>B</b></button>
      <button type="button" class="wt-btn" data-cmd="italic" title="İtalik (Ctrl+I)"><i>I</i></button>
      <button type="button" class="wt-btn" data-cmd="underline" title="Altı Çizili (Ctrl+U)"><u>U</u></button>
      <button type="button" class="wt-btn" data-cmd="strikeThrough" title="Üstü Çizili"><s>S</s></button>
    </div>

    <div class="wt-group">
      <button type="button" class="wt-btn" data-cmd="justifyLeft" title="Sola Hizala">⫷</button>
      <button type="button" class="wt-btn" data-cmd="justifyCenter" title="Ortala">☰</button>
      <button type="button" class="wt-btn" data-cmd="justifyFull" title="İki Yana Yasla">≣</button>
    </div>

    <div class="wt-group">
      <button type="button" class="wt-btn" data-cmd="insertUnorderedList" title="Madde İşaretli Liste">• Liste</button>
      <button type="button" class="wt-btn" data-cmd="insertOrderedList" title="Numaralı Liste">1. Liste</button>
    </div>

    <div class="wt-group">
      <label class="wt-color-wrap" title="Metin Rengi">
        A <input type="color" data-color="foreColor" value="#18181b">
      </label>
      <button type="button" class="wt-btn" data-highlight="#fef08a" title="Sarı Fosforlu Vurgu">🖍️</button>
      <button type="button" class="wt-btn" data-cmd="removeFormat" title="Biçimlendirmeyi Temizle">🧹</button>
    </div>
  `;

  // Seçimi hatırla (select ve renk seçici açılınca kaybolmasın)
  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && canvas.contains(sel.anchorNode)) {
      savedRanges[prefix] = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    canvas.focus();
    const range = savedRanges[prefix];
    if (range) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  canvas.addEventListener("keyup", saveSelection);
  canvas.addEventListener("mouseup", saveSelection);
  canvas.addEventListener("mouseleave", saveSelection);

  toolbar.querySelectorAll(".wt-btn").forEach(btn => {
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", () => {
      canvas.focus();
      if (btn.dataset.highlight) {
        document.execCommand("hiliteColor", false, btn.dataset.highlight);
      } else if (btn.dataset.cmd) {
        document.execCommand(btn.dataset.cmd, false, null);
      }
      saveSelection();
    });
  });

  toolbar.querySelectorAll(".wt-select").forEach(sel => {
    sel.addEventListener("change", () => {
      restoreSelection();
      const action = sel.dataset.action;
      const val = action === "formatBlock" ? `<${sel.value}>` : sel.value;
      document.execCommand(action, false, val);
      saveSelection();
    });
  });

  toolbar.querySelectorAll("input[type='color']").forEach(inp => {
    inp.addEventListener("input", () => {
      restoreSelection();
      document.execCommand(inp.dataset.color, false, inp.value);
      saveSelection();
    });
  });
}

// Güvenli HTML Temizleyici (Sadece güvenli Word etiketlerine ve stillerine izin verir)
function sanitizeRichHtml(rawHtml) {
  const allowedTags = new Set([
    "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "STRIKE",
    "H2", "H3", "BLOCKQUOTE", "UL", "OL", "LI", "DIV", "SPAN", "FONT", "MARK"
  ]);
  const allowedStyles = new Set(["font-family", "font-size", "color", "background-color", "text-align", "font-weight", "font-style", "text-decoration"]);

  const doc = new DOMParser().parseFromString(`<div>${rawHtml || ""}</div>`, "text/html");
  const root = doc.body.firstChild;

  function cleanNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.remove();
      return;
    }

    if (!allowedTags.has(node.tagName)) {
      const text = doc.createTextNode(node.textContent || "");
      node.replaceWith(text);
      return;
    }

    [...node.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      if (name === "style") {
        const safeParts = attr.value
          .split(";")
          .map(s => s.trim())
          .filter(Boolean)
          .filter(rule => {
            const prop = rule.split(":")[0]?.trim().toLowerCase();
            return prop && allowedStyles.has(prop) && !rule.toLowerCase().includes("expression") && !rule.toLowerCase().includes("url(");
          });
        if (safeParts.length > 0) node.setAttribute("style", safeParts.join("; "));
        else node.removeAttribute("style");
      } else if (node.tagName === "FONT" && (name === "face" || name === "size" || name === "color")) {
        // izinli font özellikleri
      } else {
        node.removeAttribute(attr.name);
      }
    });

    [...node.childNodes].forEach(cleanNode);
  }

  [...root.childNodes].forEach(cleanNode);
  return root.innerHTML;
}

// Zengin HTML içindeki her Almanca kelimeyi biçimlendirmeyi bozmadan tıklanabilir yapar
function renderClickableRichHtml(container, rawHtml, article) {
  container.innerHTML = sanitizeRichHtml(rawHtml);

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeValue && n.nodeValue.trim().length > 0) {
      textNodes.push(n);
    }
  }

  textNodes.forEach(textNode => {
    const frag = document.createDocumentFragment();
    const tokens = textNode.nodeValue.split(/(\s+)/);

    tokens.forEach(token => {
      if (!token) return;
      if (/^\s+$/.test(token)) {
        frag.appendChild(document.createTextNode(token));
        return;
      }

      const cleanWord = token.replace(/[.,!?:;"„“'()–—]/g, "").toLowerCase();
      const info = dictionary[cleanWord];
      const isKeyWord = article.keyWords && article.keyWords.includes(cleanWord);

      const span = document.createElement("span");
      span.className = `word ${isKeyWord ? "key-word" : ""}`;
      span.textContent = token;
      span.setAttribute("data-tr", info ? info.tr : "Anlam ekleniyor");
      span.addEventListener("click", () => inspectWord(token.replace(/[.,!?:;"„“'()–—]/g, ""), cleanWord, span));
      frag.appendChild(span);
    });

    textNode.parentNode.replaceChild(frag, textNode);
  });
}

function getArticlePlainGerman(article) {
  if (article.bodyHtml) {
    const temp = document.createElement("div");
    temp.innerHTML = article.bodyHtml;
    return (temp.textContent || "").trim();
  }
  return (article.sentences || []).map(s => s.de).join(" ");
}

function getArticlePlainTurkish(article) {
  if (article.translationText) return article.translationText;
  return (article.sentences || []).map(s => s.tr).filter(Boolean).join(" ");
}

// ================= FIREBASE =================
async function initFirebase() {
  try {
    const [appMod, fsMod, authMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js")
    ]);
    const app = appMod.initializeApp(firebaseConfig);
    const db = fsMod.getFirestore(app);
    const auth = authMod.getAuth(app);
    fb = { db, auth, ...fsMod, ...authMod };

    fb.onAuthStateChanged(auth, async (user) => {
      isEditorLoggedIn = Boolean(user);
      if (isEditorLoggedIn) await loadPendingSubmissions();
    });
  } catch (err) {
    console.error("Firebase hatası:", err);
    isCloudMode = false;
    showToast("Bulut bağlantısı kurulamadı, Yerel Mod aktif.", true);
  }
}

async function loadAllData() {
  try {
    const res = await fetch("articles.json");
    if (res.ok) {
      const data = await res.json();
      baseArticles = data.articles || [];
      dictionary = { ...(data.dictionary || {}) };
    }
  } catch (err) {
    console.warn("articles.json okunamadı:", err);
  }

  if (isCloudMode && fb) {
    try {
      const snap = await fb.getDocs(fb.collection(fb.db, "articles"));
      publishedArticles = snap.docs
        .map(d => ({ docId: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      const dictSnap = await fb.getDoc(fb.doc(fb.db, "meta", "dictionary"));
      if (dictSnap.exists()) {
        dictionary = { ...dictionary, ...(dictSnap.data().words || {}) };
      }
    } catch (err) {
      console.error("Firestore okuma hatası:", err);
    }
  } else {
    publishedArticles = JSON.parse(localStorage.getItem("lernova_published_articles") || "[]");
    pendingSubmissions = JSON.parse(localStorage.getItem("lernova_pending_submissions") || "[]");
    const localDict = JSON.parse(localStorage.getItem("lernova_custom_dict") || "{}");
    dictionary = { ...dictionary, ...localDict };
  }

  const autoDict = JSON.parse(localStorage.getItem("lernova_auto_dict") || "{}");
  dictionary = { ...autoDict, ...dictionary };
}


async function loadPendingSubmissions() {
  if (isCloudMode && fb && isEditorLoggedIn) {
    try {
      const snap = await fb.getDocs(fb.collection(fb.db, "submissions"));
      pendingSubmissions = snap.docs
        .map(d => ({ docId: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch (err) {
      console.error("Başvurular çekilemedi:", err);
    }
  } else if (!isCloudMode) {
    pendingSubmissions = JSON.parse(localStorage.getItem("lernova_pending_submissions") || "[]");
  }
  renderPendingList();
}

function getAllArticles() {
  return [...publishedArticles, ...baseArticles];
}

// ================= OLAYLAR =================
function bindEvents() {
  const goHome = () => {
    currentCategory = "all";
    currentLevel = "all";
    syncFilterUI();
    showView("library");
    renderLibraryCards();
  };

  document.getElementById("brand-home").addEventListener("click", goHome);

  document.querySelectorAll(".nav-pill[data-cat]").forEach(btn => {
    btn.addEventListener("click", () => {
      currentCategory = btn.dataset.cat;
      syncFilterUI();
      showView("library");
      renderLibraryCards();
    });
  });

  document.querySelectorAll("[data-footer-cat]").forEach(btn => {
    btn.addEventListener("click", () => {
      currentCategory = btn.dataset.footerCat;
      syncFilterUI();
      showView("library");
      renderLibraryCards();
    });
  });

  document.querySelectorAll(".level-chip[data-level]").forEach(btn => {
    btn.addEventListener("click", () => {
      currentLevel = btn.dataset.level;
      syncFilterUI();
      renderLibraryCards();
    });
  });

  const searchInput = document.getElementById("search-input");
  const clearBtn = document.getElementById("clear-search-btn");
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    clearBtn.classList.toggle("hidden", !searchQuery);
    renderLibraryCards();
  });
  clearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearBtn.classList.add("hidden");
    renderLibraryCards();
  });

  ["nav-submit-btn", "footer-submit-btn"].forEach(id => {
    document.getElementById(id).addEventListener("click", openSubmitView);
  });
  ["nav-vocab-btn", "link-open-flashcards", "btn-open-flashcards"].forEach(id => {
    document.getElementById(id).addEventListener("click", openFlashcards);
  });

  document.getElementById("theme-toggle").addEventListener("click", toggleTheme);

  document.getElementById("btn-back-library").addEventListener("click", () => showView("library"));
  document.getElementById("btn-reader-vocab-jump").addEventListener("click", () => {
    document.getElementById("section-vocab").scrollIntoView({ behavior: "smooth" });
  });
  document.getElementById("btn-reader-quiz-jump").addEventListener("click", () => {
    document.getElementById("section-quiz").scrollIntoView({ behavior: "smooth" });
  });
  document.getElementById("font-dec").addEventListener("click", () => changeFontSize(-0.1));
  document.getElementById("font-inc").addEventListener("click", () => changeFontSize(0.1));
  document.getElementById("btn-audio-full").addEventListener("click", toggleFullArticleAudio);
  document.getElementById("toggle-translation").addEventListener("click", toggleTranslationsView);
  document.getElementById("btn-mark-completed").addEventListener("click", toggleCurrentArticleCompleted);

  document.getElementById("btn-close-flashcards").addEventListener("click", () => {
    document.getElementById("flashcard-modal").classList.add("hidden");
  });
  document.getElementById("fc-card").addEventListener("click", (e) => {
    if (e.target.closest("#fc-audio-btn")) return;
    document.getElementById("fc-card").classList.toggle("flipped");
  });
  document.getElementById("fc-audio-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (flashcardDeck[flashcardIndex]) speakGerman(flashcardDeck[flashcardIndex].de);
  });
  document.getElementById("fc-prev").addEventListener("click", () => stepFlashcard(-1));
  document.getElementById("fc-next").addEventListener("click", () => stepFlashcard(1));
  document.getElementById("fc-shuffle").addEventListener("click", shuffleFlashcards);

  bindImageControls("sub");
  bindImageControls("ed");
  document.getElementById("ed-clear-img").addEventListener("click", () => {
    draftImages.ed = "";
    document.getElementById("ed-img-url").value = "";
    document.getElementById("ed-img-file").value = "";
    updateCardPreview("ed");
  });

  document.getElementById("public-submit-form").addEventListener("submit", handlePublicSubmit);
  document.getElementById("btn-submit-another").addEventListener("click", () => {
    document.getElementById("submit-success-box").classList.add("hidden");
    document.getElementById("public-submit-form").classList.remove("hidden");
  });
  document.getElementById("btn-success-home").addEventListener("click", goHome);

  document.getElementById("btn-open-login").addEventListener("click", handleOpenEditorAccess);
  document.getElementById("btn-close-login").addEventListener("click", () => {
    document.getElementById("login-modal").classList.add("hidden");
  });
  document.getElementById("login-form").addEventListener("submit", handleEditorLogin);
  document.getElementById("btn-editor-back").addEventListener("click", goHome);
  document.getElementById("btn-editor-logout").addEventListener("click", handleEditorLogout);
  document.getElementById("btn-export-json").addEventListener("click", exportArticlesJson);
  document.getElementById("tab-pending").addEventListener("click", () => switchEditorTab("pending"));
  document.getElementById("tab-publish").addEventListener("click", () => switchEditorTab("publish"));
  document.getElementById("editor-publish-form").addEventListener("submit", handleEditorPublish);
  document.getElementById("btn-cancel-review").addEventListener("click", resetEditorForm);
}

// ================= GÖRSEL YÜKLEME & ÖNİZLEME =================
function bindImageControls(prefix) {
  const fileInput = document.getElementById(`${prefix}-img-file`);
  const urlInput = document.getElementById(`${prefix}-img-url`);

  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      draftImages[prefix] = await compressImageFile(file, 820, 0.75);
      urlInput.value = "";
      updateCardPreview(prefix);
      showToast("Kapak görseli yüklendi!");
    } catch {
      showToast("Görsel okunamadı, başka bir fotoğraf deneyin.", true);
    }
  });

  urlInput.addEventListener("input", () => {
    draftImages[prefix] = urlInput.value.trim();
    updateCardPreview(prefix);
  });

  ["title", "subtitle", "category", "level"].forEach(field => {
    document.getElementById(`${prefix}-${field}`).addEventListener("input", () => updateCardPreview(prefix));
  });
}

function compressImageFile(file, maxWidth = 820, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function buildMediaInnerHTML(article, showDone = false) {
  const meta = CATEGORY_META[article.category] || CATEGORY_META.bilim;
  const isDone = showDone && article.id && completedIds.includes(String(article.id));
  return `
    ${article.imageUrl
      ? `<img src="${escapeHtml(article.imageUrl)}" alt="${escapeHtml(article.title)}" onerror="this.style.display='none'">`
      : `<span class="media-fallback-letter">${meta.letter}</span>`}
    <div class="media-badges-top">
      <span class="glass-pill level">${escapeHtml(article.level || "A2")}</span>
      <span class="glass-pill">${escapeHtml(article.typeLabel || meta.label)}</span>
    </div>
    ${isDone ? `<span class="done-pill">✓ Tamamlandı</span>` : ""}
  `;
}

function updateCardPreview(prefix) {
  const box = document.getElementById(`${prefix}-preview-box`);
  if (!box) return;
  const category = document.getElementById(`${prefix}-category`).value;
  const meta = CATEGORY_META[category] || CATEGORY_META.bilim;
  const fakeArticle = {
    title: document.getElementById(`${prefix}-title`).value.trim() || "Almanca Makale Başlığı",
    subtitle: document.getElementById(`${prefix}-subtitle`).value.trim() || "Kısa Türkçe açıklama burada görünecek.",
    category,
    typeLabel: meta.label,
    level: document.getElementById(`${prefix}-level`).value,
    imageUrl: draftImages[prefix],
    bannerColor: meta.color
  };

  box.innerHTML = `
    <div class="article-card">
      <div class="card-media" style="background:${meta.color}">
        ${buildMediaInnerHTML(fakeArticle, false)}
      </div>
      <div class="article-card-body">
        <h3>${escapeHtml(fakeArticle.title)}</h3>
        <p style="margin-bottom:0;">${escapeHtml(fakeArticle.subtitle)}</p>
      </div>
    </div>
  `;
}

// ================= GÖRÜNÜM & TEMA =================
function showView(viewName) {
  stopSpeech();
  ["library", "reader", "submit", "editor"].forEach(v => {
    document.getElementById(`${v}-view`).classList.toggle("hidden", v !== viewName);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function syncFilterUI() {
  document.querySelectorAll(".nav-pill[data-cat]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.cat === currentCategory);
  });
  document.querySelectorAll(".level-chip[data-level]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.level === currentLevel);
  });
}

function openSubmitView() {
  document.getElementById("submit-success-box").classList.add("hidden");
  document.getElementById("public-submit-form").classList.remove("hidden");
  updateCardPreview("sub");
  showView("submit");
}

function initTheme() {
  const saved = localStorage.getItem("lernova_theme") || "light";
  document.documentElement.setAttribute("data-theme", saved);
  document.getElementById("theme-toggle").textContent = saved === "dark" ? "☀️" : "🌙";
}

function toggleTheme() {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("lernova_theme", next);
  document.getElementById("theme-toggle").textContent = next === "dark" ? "☀️" : "🌙";
}

function changeFontSize(delta) {
  readerFontSize = Math.min(1.68, Math.max(0.95, +(readerFontSize + delta).toFixed(2)));
  document.documentElement.style.setProperty("--reader-font-size", `${readerFontSize}rem`);
}

function updateHeroStats() {
  const total = getAllArticles().length;
  document.getElementById("hero-stats").textContent = `${total} Makale • ${isCloudMode ? "☁️ Canlı Bulut" : "💻 Yerel Mod"}`;
}

function formatDateMeta(article) {
  const d = article.createdAt ? new Date(article.createdAt) : new Date();
  const dateStr = d.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
  return `${dateStr} • ${article.readTime || "3 dk okuma"}`;
}

// ================= 1. EKRAN: VİTRİN =================
function renderLibraryCards() {
  const featuredSlot = document.getElementById("featured-article-slot");
  const grid = document.getElementById("cards-grid");
  const infoEl = document.getElementById("results-info");
  featuredSlot.innerHTML = "";
  grid.innerHTML = "";

  const filtered = getAllArticles().filter(a => {
    const catMatch = currentCategory === "all" || a.category === currentCategory;
    const lvlMatch = currentLevel === "all" || a.level === currentLevel;
    const pool = [
      a.title, a.subtitle, a.typeLabel, a.sourceType || "", a.author || "",
      getArticlePlainGerman(a), getArticlePlainTurkish(a)
    ].join(" ").toLowerCase();
    return catMatch && lvlMatch && (!searchQuery || pool.includes(searchQuery));
  });

  if (searchQuery || currentCategory !== "all" || currentLevel !== "all") {
    infoEl.classList.remove("hidden");
    infoEl.textContent = `${filtered.length} okuma metni listeleniyor`;
  } else {
    infoEl.classList.add("hidden");
  }

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state">Seçtiğiniz filtrelere uygun Almanca metin bulunamadı.</div>`;
    return;
  }

  const [lead, ...rest] = filtered;
  const leadMeta = CATEGORY_META[lead.category] || CATEGORY_META.bilim;
  const leadCard = document.createElement("div");
  leadCard.className = "featured-card";
  leadCard.addEventListener("click", () => openArticleReader(lead.id));

  leadCard.innerHTML = `
    <div class="featured-media" style="background:${lead.bannerColor || leadMeta.color}">
      ${buildMediaInnerHTML(lead, true)}
    </div>
    <div class="featured-content">
      <div class="meta-line">ÖNE ÇIKAN • ${escapeHtml(formatDateMeta(lead))}</div>
      <h2>${escapeHtml(lead.title)}</h2>
      <p>${escapeHtml(lead.subtitle)}</p>
      <div class="card-cta">Okumaya Başla →</div>
    </div>
  `;
  featuredSlot.appendChild(leadCard);

  rest.forEach(article => {
    const meta = CATEGORY_META[article.category] || CATEGORY_META.bilim;
    const card = document.createElement("div");
    card.className = "article-card";
    card.addEventListener("click", () => openArticleReader(article.id));

    card.innerHTML = `
      <div class="card-media" style="background:${article.bannerColor || meta.color}">
        ${buildMediaInnerHTML(article, true)}
      </div>
      <div class="article-card-body">
        <div class="meta-line">${escapeHtml(formatDateMeta(article))}</div>
        <h3>${escapeHtml(article.title)}</h3>
        <p>${escapeHtml(article.subtitle)}</p>
        <div class="article-card-foot">
          <span>${escapeHtml(article.sourceType || "Özgün Metin")}</span>
          <span>Oku →</span>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ================= 2. EKRAN: OKUMA ODASI =================
function openArticleReader(id) {
  currentArticleId = id;
  const article = getAllArticles().find(a => String(a.id) === String(id));
  if (!article) return;

  const meta = CATEGORY_META[article.category] || CATEGORY_META.bilim;
  showView("reader");

  document.getElementById("reader-level-pill").textContent = `${article.level} Seviye`;
  document.getElementById("reader-cat-pill").textContent = article.typeLabel || meta.label;
  document.getElementById("reader-source-pill").textContent = article.sourceType || "Özgün Metin";
  document.getElementById("reader-title").textContent = article.title;
  document.getElementById("reader-subtitle-text").textContent = article.subtitle;
  document.getElementById("reader-meta-line").textContent = `${formatDateMeta(article)}${article.author ? ` • Yazar: ${article.author}` : ""}`;

  const cover = document.getElementById("reader-hero-img-wrap");
  cover.style.background = article.bannerColor || meta.color;
  cover.innerHTML = article.imageUrl
    ? `<img src="${escapeHtml(article.imageUrl)}" alt="${escapeHtml(article.title)}" onerror="this.style.display='none'">`
    : `<span class="media-fallback-letter">${meta.letter}</span>`;

  document.getElementById("reader-image-credit").textContent = article.imageCredit
    ? `Görsel kaynağı: ${article.imageCredit}`
    : "";

  updateCompletedButtonUI();

  // Metin İçeriği (Zengin Word HTML veya Eski Cümle Yapısı -> İkisi de Akıcı Düz Metin!)
  const contentEl = document.getElementById("article-content");
  const trPanel = document.getElementById("article-translation-panel");
  const trTextEl = document.getElementById("article-translation-text");
  contentEl.innerHTML = "";
  contentEl.classList.remove("with-translations");

  if (article.bodyHtml) {
    renderClickableRichHtml(contentEl, article.bodyHtml, article);
    trTextEl.textContent = article.translationText || "Bu makale için Türkçe çeviri eklenmemiş.";
    trPanel.classList.toggle("hidden", !showTranslations);
  } else {
    trPanel.classList.add("hidden");
    contentEl.classList.toggle("with-translations", showTranslations);

    let currentPara = document.createElement("div");
    currentPara.className = "article-paragraph";
    contentEl.appendChild(currentPara);

    (article.sentences || []).forEach((item, idx) => {
      if (item.newParagraph && idx > 0) {
        currentPara = document.createElement("div");
        currentPara.className = "article-paragraph";
        contentEl.appendChild(currentPara);
      }

      const block = document.createElement("span");
      block.className = "sentence-block";
      const germanLine = document.createElement("span");
      germanLine.className = "german-line";

      item.de.split(/\s+/).forEach(rawWord => {
        if (!rawWord) return;
        const cleanWord = rawWord.replace(/[.,!?:;"„“'()–—]/g, "").toLowerCase();
        const info = dictionary[cleanWord];
        const isKeyWord = article.keyWords && article.keyWords.includes(cleanWord);

        const span = document.createElement("span");
        span.className = `word ${isKeyWord ? "key-word" : ""}`;
        span.textContent = rawWord;
        span.setAttribute("data-tr", info ? info.tr : "Anlam ekleniyor");
        span.addEventListener("click", () => inspectWord(rawWord.replace(/[.,!?:;"„“'()–—]/g, ""), cleanWord, span));

        germanLine.appendChild(span);
        germanLine.appendChild(document.createTextNode(" "));
      });

      const trLine = document.createElement("span");
      trLine.className = "tr-sentence";
      trLine.textContent = item.tr;

      block.append(germanLine, trLine);
      currentPara.appendChild(block);
    });
  }

  // Kelime Listesi
  const vocabContainer = document.getElementById("article-vocab-list");
  vocabContainer.innerHTML = "";
  if (article.vocabList && article.vocabList.length > 0) {
    article.vocabList.forEach(v => {
      const card = document.createElement("div");
      card.className = "vocab-card";
      card.innerHTML = `<strong>${escapeHtml(v.de)}</strong><span>${escapeHtml(v.tr)}</span>`;
      vocabContainer.appendChild(card);
    });
  } else {
    vocabContainer.innerHTML = "<p class='muted-text'>Bu metin için öne çıkan kelime listesi eklenmemiş.</p>";
  }

  // Quiz
  const quizContainer = document.getElementById("article-quiz");
  quizContainer.innerHTML = "";
  if (!article.quiz || article.quiz.length === 0) {
    quizContainer.innerHTML = "<p class='muted-text'>Bu makale için henüz soru eklenmemiş.</p>";
  } else {
    article.quiz.forEach(q => {
      const qDiv = document.createElement("div");
      qDiv.className = "quiz-question";
      const qTitle = document.createElement("p");
      qTitle.textContent = q.question;
      qDiv.appendChild(qTitle);

      q.options.forEach((optText, optIndex) => {
        const btn = document.createElement("button");
        btn.className = "quiz-option";
        btn.textContent = optText;
        btn.addEventListener("click", () => {
          qDiv.querySelectorAll(".quiz-option").forEach(b => (b.disabled = true));
          const ok = optIndex === q.answer;
          btn.classList.add(ok ? "correct" : "wrong");
          if (ok && !completedIds.includes(String(article.id))) {
            completedIds.push(String(article.id));
            localStorage.setItem("lernova_completed_ids", JSON.stringify(completedIds));
            updateCompletedButtonUI();
          }
        });
        qDiv.appendChild(btn);
      });
      quizContainer.appendChild(qDiv);
    });
  }

  // Sıradaki Okumalar
  const relatedList = document.getElementById("related-articles-list");
  relatedList.innerHTML = "";
  getAllArticles()
    .filter(a => String(a.id) !== String(article.id))
    .slice(0, 4)
    .forEach(rel => {
      const rMeta = CATEGORY_META[rel.category] || CATEGORY_META.bilim;
      const item = document.createElement("div");
      item.className = "related-item";
      item.addEventListener("click", () => openArticleReader(rel.id));
      item.innerHTML = `
        <div class="related-thumb" style="background:${rel.bannerColor || rMeta.color}">
          ${rel.imageUrl ? `<img src="${escapeHtml(rel.imageUrl)}" alt="" onerror="this.style.display='none'">` : `<span style="color:rgba(255,255,255,0.4);font-weight:700;">${rMeta.letter}</span>`}
        </div>
        <div class="related-info">
          <strong>${escapeHtml(rel.title)}</strong>
          <span>${escapeHtml(rel.level)} • ${escapeHtml(rel.typeLabel || rMeta.label)}</span>
        </div>
      `;
      relatedList.appendChild(item);
    });
}

function toggleTranslationsView() {
  showTranslations = !showTranslations;
  document.getElementById("toggle-tr-label").textContent = showTranslations ? "Türkçe Çeviri: Açık" : "Türkçe Çeviri: Kapalı";

  const article = getAllArticles().find(a => String(a.id) === String(currentArticleId));
  if (!article) return;

  if (article.bodyHtml) {
    document.getElementById("article-translation-panel").classList.toggle("hidden", !showTranslations);
  } else {
    document.getElementById("article-content").classList.toggle("with-translations", showTranslations);
  }
}

function toggleCurrentArticleCompleted() {
  const key = String(currentArticleId);
  if (completedIds.includes(key)) {
    completedIds = completedIds.filter(id => id !== key);
    showToast("Okundu işareti kaldırıldı.");
  } else {
    completedIds.push(key);
    showToast("Makale tamamlandı olarak işaretlendi!");
  }
  localStorage.setItem("lernova_completed_ids", JSON.stringify(completedIds));
  updateCompletedButtonUI();
  renderLibraryCards();
}

function updateCompletedButtonUI() {
  const isDone = completedIds.includes(String(currentArticleId));
  document.getElementById("mark-completed-label").textContent = isDone ? "Tamamlandı ✓ (Kaldır)" : "Okundu Olarak İşaretle";
}

async function inspectWord(originalWord, cleanKey, element) {
  if (!cleanKey) return;

  document.querySelectorAll(".word").forEach(w => w.classList.remove("selected"));
  element.classList.add("selected");

  let info = dictionary[cleanKey];

  if (!info) {
    element.setAttribute("data-tr", "Çevriliyor...");
    renderWordDetailBox(originalWord, {
      tr: "Çevriliyor...",
      base: originalWord,
      type: "Otomatik aranıyor"
    }, false);

    const translated = await fetchAutoTranslation(originalWord);

    if (translated) {
      info = { tr: translated, base: originalWord, type: "Otomatik Çeviri" };
      dictionary[cleanKey] = info;

      const autoDict = JSON.parse(localStorage.getItem("lernova_auto_dict") || "{}");
      autoDict[cleanKey] = info;
      localStorage.setItem("lernova_auto_dict", JSON.stringify(autoDict));
    } else {
      info = { tr: "Çeviri alınamadı", base: originalWord, type: "Sözlükte yok" };
    }
  }

  element.setAttribute("data-tr", info.tr);

  // Kullanıcı çeviri beklerken başka kelimeye tıklamadıysa sağ paneli güncelle
  if (element.classList.contains("selected")) {
    renderWordDetailBox(originalWord, info, info.tr !== "Çeviri alınamadı");
  }
}

function renderWordDetailBox(originalWord, info, canSave = true) {
  const titleWord = info.base || originalWord;
  const box = document.getElementById("word-detail");
  box.innerHTML = "";

  const head = document.createElement("div");
  head.className = "word-head";
  const title = document.createElement("div");
  title.className = "word-title";
  title.textContent = titleWord;

  const speakBtn = document.createElement("button");
  speakBtn.className = "mini-btn";
  speakBtn.textContent = "🔊";
  speakBtn.addEventListener("click", () => speakGerman(originalWord));
  head.append(title, speakBtn);

  const meaning = document.createElement("div");
  meaning.className = "word-meaning";
  meaning.textContent = info.tr;

  const meta = document.createElement("div");
  meta.className = "word-meta";
  meta.textContent = `Tür: ${info.type}`;

  box.append(head, meaning, meta);

  if (canSave) {
    const saveBtn = document.createElement("button");
    saveBtn.className = "btn-save";
    saveBtn.textContent = "+ Kelime Defterime Ekle";
    saveBtn.addEventListener("click", () => saveWord(titleWord, info.tr));
    box.appendChild(saveBtn);
  }
}

async function fetchAutoTranslation(word) {
  // 1. Birincil servis (çekimli Almanca kelimelerde en temiz sonucu verir)
  try {
    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=de&tl=tr&dt=t&q=${encodeURIComponent(word)}`
    );
    if (res.ok) {
      const data = await res.json();
      const tr = data?.[0]?.map(part => part[0]).join("").trim();
      if (tr) return tr;
    }
  } catch (err) {
    console.warn("Birincil çeviri servisi yanıt vermedi, yedeğe geçiliyor:", err);
  }

  // 2. Yedek servis
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=de|tr`
    );
    if (res.ok) {
      const data = await res.json();
      const tr = data?.responseData?.translatedText?.trim();
      if (tr && !tr.toUpperCase().includes("MYMEMORY WARNING")) return tr;
    }
  } catch (err) {
    console.warn("Yedek çeviri servisi yanıt vermedi:", err);
  }

  return null;
}


// ================= SESLENDİRME & KELİME DEFTERİ =================
function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  isSpeakingFull = false;
  const btn = document.getElementById("btn-audio-full");
  if (btn) btn.querySelector("span:last-child").textContent = "Metni Sesli Dinle";
}

function speakGerman(text, onEnd) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "de-DE";
  u.rate = 0.9;
  if (onEnd) u.onend = onEnd;
  window.speechSynthesis.speak(u);
}

function toggleFullArticleAudio() {
  if (isSpeakingFull) {
    stopSpeech();
    return;
  }
  const article = getAllArticles().find(a => String(a.id) === String(currentArticleId));
  if (!article) return;
  isSpeakingFull = true;
  document.getElementById("btn-audio-full").querySelector("span:last-child").textContent = "Seslendirmeyi Durdur";
  speakGerman(getArticlePlainGerman(article), stopSpeech);
}

function saveWord(de, tr) {
  if (savedWords.some(w => w.de === de)) {
    showToast("Bu kelime zaten defterinde kayıtlı.");
    return;
  }
  savedWords.push({ de, tr });
  localStorage.setItem("lernova_saved_words", JSON.stringify(savedWords));
  renderSavedWords();
  showToast(`"${de}" kelime defterine eklendi.`);
}

function renderSavedWords() {
  document.getElementById("saved-count").textContent = savedWords.length;
  document.getElementById("nav-saved-count").textContent = savedWords.length;
  document.getElementById("btn-open-flashcards").classList.toggle("hidden", savedWords.length === 0);

  const list = document.getElementById("saved-words-list");
  list.innerHTML = "";
  savedWords.forEach((w, idx) => {
    const li = document.createElement("li");
    li.className = "saved-item";
    const textWrap = document.createElement("div");
    textWrap.innerHTML = `<strong>${escapeHtml(w.de)}</strong> — <span>${escapeHtml(w.tr)}</span>`;
    const del = document.createElement("button");
    del.className = "btn-remove-word";
    del.textContent = "×";
    del.addEventListener("click", () => {
      savedWords.splice(idx, 1);
      localStorage.setItem("lernova_saved_words", JSON.stringify(savedWords));
      renderSavedWords();
    });
    li.append(textWrap, del);
    list.appendChild(li);
  });
}

// ================= 3D FLASHCARD =================
function openFlashcards() {
  if (savedWords.length === 0) {
    showToast("Henüz kelime defterinde kayıtlı kelime yok. Bir makaleden kelime tıklayıp ekleyebilirsin!");
    return;
  }
  flashcardDeck = [...savedWords];
  flashcardIndex = 0;
  renderFlashcard();
  document.getElementById("flashcard-modal").classList.remove("hidden");
}

function renderFlashcard() {
  document.getElementById("fc-card").classList.remove("flipped");
  const item = flashcardDeck[flashcardIndex];
  document.getElementById("fc-front-word").textContent = item.de;
  document.getElementById("fc-back-meaning").textContent = item.tr;
  document.getElementById("fc-counter").textContent = `${flashcardIndex + 1} / ${flashcardDeck.length}`;
}

function stepFlashcard(dir) {
  flashcardIndex = (flashcardIndex + dir + flashcardDeck.length) % flashcardDeck.length;
  renderFlashcard();
}

function shuffleFlashcards() {
  for (let i = flashcardDeck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [flashcardDeck[i], flashcardDeck[j]] = [flashcardDeck[j], flashcardDeck[i]];
  }
  flashcardIndex = 0;
  renderFlashcard();
  showToast("Kartlar karıştırıldı!");
}

// ================= FORM PAYLOAD & BAŞVURU =================
function buildArticlePayload(prefix) {
  const category = document.getElementById(`${prefix}-category`).value;
  const meta = CATEGORY_META[category] || CATEGORY_META.bilim;

  const editorEl = document.getElementById(`${prefix}-rich-editor`);
  const plainText = (editorEl.textContent || "").trim();
  if (!plainText) {
    showToast("Lütfen Almanca metin alanını doldurun!", true);
    editorEl.focus();
    return null;
  }

  const bodyHtml = sanitizeRichHtml(editorEl.innerHTML);
  const translationText = document.getElementById(`${prefix}-tr-text`).value.trim();

  const vocabList = [];
  const keyWords = [];
  const newDictEntries = {};

  document.getElementById(`${prefix}-vocab`).value
    .split("\n").map(l => l.trim()).filter(Boolean)
    .forEach(l => {
      const [de, tr, type] = l.split("|").map(p => p.trim());
      if (de && tr) {
        vocabList.push({ de, tr, type: type || "Kelime" });
        const cleanKey = de.replace(/^(der|die|das)\s+/i, "").toLowerCase();
        keyWords.push(cleanKey);
        newDictEntries[cleanKey] = { tr, base: de, type: type || "Kelime" };
      }
    });

  const quiz = [];
  const qText = document.getElementById(`${prefix}-quiz-q`).value.trim();
  const o1 = document.getElementById(`${prefix}-quiz-o1`).value.trim();
  const o2 = document.getElementById(`${prefix}-quiz-o2`).value.trim();
  const o3 = document.getElementById(`${prefix}-quiz-o3`).value.trim();
  const ans = parseInt(document.getElementById(`${prefix}-quiz-ans`).value, 10);
  if (qText && o1 && o2 && o3) {
    quiz.push({ question: qText.startsWith("1.") ? qText : `1. ${qText}`, options: [o1, o2, o3], answer: ans });
  }

  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(1, Math.ceil(wordCount / 110));

  const article = {
    id: Date.now(),
    createdAt: Date.now(),
    author: document.getElementById(`${prefix}-author`).value.trim() || "Lernova Ekibi",
    title: document.getElementById(`${prefix}-title`).value.trim(),
    subtitle: document.getElementById(`${prefix}-subtitle`).value.trim(),
    category,
    typeLabel: meta.label,
    sourceType: document.getElementById(`${prefix}-source`).value,
    level: document.getElementById(`${prefix}-level`).value,
    readTime: `${readMins} dk okuma`,
    bannerColor: meta.color,
    imageUrl: draftImages[prefix] || "",
    imageCredit: document.getElementById(`${prefix}-img-credit`).value.trim(),
    keyWords,
    bodyHtml,
    translationText,
    vocabList,
    quiz
  };

  return { article, newDictEntries };
}

async function handlePublicSubmit(e) {
  e.preventDefault();
  const payload = buildArticlePayload("sub");
  if (!payload) return;

  const { article, newDictEntries } = payload;
  const submission = { ...article, newDictEntries, status: "pending" };

  if (isCloudMode && fb) {
    try {
      await fb.addDoc(fb.collection(fb.db, "submissions"), submission);
    } catch (err) {
      console.error(err);
      showToast("Gönderim sırasında bulut hatası oluştu.", true);
      return;
    }
  } else {
    pendingSubmissions.unshift(submission);
    localStorage.setItem("lernova_pending_submissions", JSON.stringify(pendingSubmissions));
  }

  document.getElementById("public-submit-form").reset();
  document.getElementById("sub-rich-editor").innerHTML = "";
  draftImages.sub = "";
  updateCardPreview("sub");
  document.getElementById("public-submit-form").classList.add("hidden");
  document.getElementById("submit-success-box").classList.remove("hidden");
  showToast("Başvurun editör ekibine ulaştı!");
}

// ================= EDİTÖR PANELİ =================
function handleOpenEditorAccess() {
  if (isEditorLoggedIn) {
    openEditorDashboard();
    return;
  }
  const hint = document.getElementById("login-mode-hint");
  const emailGroup = document.getElementById("login-email-group");
  const emailInput = document.getElementById("login-email");

  if (isCloudMode) {
    hint.textContent = "Firebase Editör hesabınızla (e-posta ve şifre) giriş yapın.";
    emailGroup.classList.remove("hidden");
    emailInput.required = true;
  } else {
    hint.textContent = "Yerel Test Modu aktif. Demo şifre: lernova2026";
    emailGroup.classList.add("hidden");
    emailInput.required = false;
  }
  document.getElementById("login-modal").classList.remove("hidden");
}

async function handleEditorLogin(e) {
  e.preventDefault();
  const password = document.getElementById("login-password").value;

  if (isCloudMode && fb) {
    const email = document.getElementById("login-email").value.trim();
    try {
      await fb.signInWithEmailAndPassword(fb.auth, email, password);
      isEditorLoggedIn = true;
      document.getElementById("login-modal").classList.add("hidden");
      document.getElementById("login-form").reset();
      showToast("Editör paneline giriş yapıldı.");
      openEditorDashboard();
    } catch {
      showToast("E-posta veya şifre hatalı!", true);
    }
  } else if (password === "lernova2026") {
    isEditorLoggedIn = true;
    document.getElementById("login-modal").classList.add("hidden");
    document.getElementById("login-form").reset();
    showToast("Editör paneline giriş yapıldı.");
    openEditorDashboard();
  } else {
    showToast("Şifre yanlış! (Demo şifre: lernova2026)", true);
  }
}

async function handleEditorLogout() {
  if (isCloudMode && fb) await fb.signOut(fb.auth);
  isEditorLoggedIn = false;
  showView("library");
  showToast("Editör oturumu kapatıldı.");
}

async function openEditorDashboard() {
  document.getElementById("editor-mode-badge").textContent = isCloudMode ? "☁️ Bulut Modu (Firebase)" : "💻 Yerel Mod";
  await loadPendingSubmissions();
  renderLiveArticlesList();
  switchEditorTab("pending");
  showView("editor");
}

function switchEditorTab(tab) {
  document.getElementById("tab-pending").classList.toggle("active", tab === "pending");
  document.getElementById("tab-publish").classList.toggle("active", tab === "publish");
  document.getElementById("editor-panel-pending").classList.toggle("hidden", tab !== "pending");
  document.getElementById("editor-panel-publish").classList.toggle("hidden", tab !== "publish");
}

function renderPendingList() {
  document.getElementById("pending-badge").textContent = pendingSubmissions.length;
  const container = document.getElementById("pending-list");
  container.innerHTML = "";

  if (pendingSubmissions.length === 0) {
    container.innerHTML = `<div class="empty-state">Şu an onay bekleyen makale başvurusu yok.</div>`;
    return;
  }

  pendingSubmissions.forEach(sub => {
    const meta = CATEGORY_META[sub.category] || CATEGORY_META.bilim;
    const card = document.createElement("div");
    card.className = "pending-card";

    card.innerHTML = `
      <div class="card-media" style="background:${sub.bannerColor || meta.color}">
        ${buildMediaInnerHTML(sub, false)}
      </div>
    `;

    const body = document.createElement("div");
    body.className = "pending-body";

    const head = document.createElement("div");
    head.innerHTML = `
      <div class="meta-line">Gönderen: <strong>${escapeHtml(sub.author)}</strong></div>
      <h3 style="font-family:var(--serif); font-size:1.1rem;">${escapeHtml(sub.title)}</h3>
    `;

    const preview = document.createElement("div");
    preview.className = "pending-preview";
    preview.textContent = getArticlePlainGerman(sub).slice(0, 260);

    const actions = document.createElement("div");
    actions.className = "pending-actions";

    const btnEdit = document.createElement("button");
    btnEdit.className = "btn-outline";
    btnEdit.textContent = "✏️ İncele";
    btnEdit.addEventListener("click", () => fillEditorForm(sub, "submission"));

    const btnApprove = document.createElement("button");
    btnApprove.className = "btn-primary-sm";
    btnApprove.textContent = "✓ Yayınla";
    btnApprove.addEventListener("click", () => approveSubmissionDirectly(sub));

    const btnReject = document.createElement("button");
    btnReject.className = "btn-danger";
    btnReject.textContent = "✕ Reddet";
    btnReject.addEventListener("click", () => removeSubmission(sub));

    actions.append(btnEdit, btnApprove, btnReject);
    body.append(head, preview, actions);
    card.appendChild(body);
    container.appendChild(card);
  });
}

function fillEditorForm(item, mode) {
  document.getElementById("editing-submission-id").value = mode === "submission" ? (item.docId || item.id) : "";
  document.getElementById("editing-article-docid").value = mode === "live" ? (item.docId || item.id) : "";

  document.getElementById("ed-author").value = item.author || "";
  document.getElementById("ed-title").value = item.title || "";
  document.getElementById("ed-subtitle").value = item.subtitle || "";
  document.getElementById("ed-category").value = item.category || "bilim";
  document.getElementById("ed-level").value = item.level || "A2";
  document.getElementById("ed-source").value = item.sourceType || "Özgün Metin";
  document.getElementById("ed-img-credit").value = item.imageCredit || "";
  document.getElementById("ed-img-file").value = "";

  draftImages.ed = item.imageUrl || "";
  document.getElementById("ed-img-url").value = item.imageUrl && !item.imageUrl.startsWith("data:") ? item.imageUrl : "";
  updateCardPreview("ed");

  // Zengin metni veya eski cümle yapısını Word editörüne aktar
  const editorEl = document.getElementById("ed-rich-editor");
  if (item.bodyHtml) {
    editorEl.innerHTML = sanitizeRichHtml(item.bodyHtml);
  } else {
    editorEl.innerHTML = `<p>${escapeHtml((item.sentences || []).map(s => s.de).join(" "))}</p>`;
  }

  document.getElementById("ed-tr-text").value = item.translationText || (item.sentences || []).map(s => s.tr).join(" ");
  document.getElementById("ed-vocab").value = (item.vocabList || []).map(v => `${v.de} | ${v.tr} | ${v.type || "Kelime"}`).join("\n");

  if (item.quiz && item.quiz[0]) {
    document.getElementById("ed-quiz-q").value = item.quiz[0].question || "";
    document.getElementById("ed-quiz-o1").value = item.quiz[0].options[0] || "";
    document.getElementById("ed-quiz-o2").value = item.quiz[0].options[1] || "";
    document.getElementById("ed-quiz-o3").value = item.quiz[0].options[2] || "";
    document.getElementById("ed-quiz-ans").value = String(item.quiz[0].answer || 0);
  } else {
    ["ed-quiz-q", "ed-quiz-o1", "ed-quiz-o2", "ed-quiz-o3"].forEach(id => (document.getElementById(id).value = ""));
  }

  document.getElementById("editor-form-title").textContent = mode === "live" ? "Yayındaki Makaleyi Düzenle" : "Başvuruyu İncele & Yayınla";
  document.getElementById("btn-publish-submit").textContent = mode === "live" ? "💾 Değişiklikleri Kaydet" : "✓ Onayla & Yayınla";
  document.getElementById("btn-cancel-review").classList.remove("hidden");
  switchEditorTab("publish");
}

function resetEditorForm() {
  document.getElementById("editor-publish-form").reset();
  document.getElementById("ed-rich-editor").innerHTML = "";
  document.getElementById("editing-submission-id").value = "";
  document.getElementById("editing-article-docid").value = "";
  draftImages.ed = "";
  updateCardPreview("ed");
  document.getElementById("editor-form-title").textContent = "Yeni Makale Yayınla";
  document.getElementById("btn-publish-submit").textContent = "🚀 Canlı Yayınla";
  document.getElementById("btn-cancel-review").classList.add("hidden");
}

async function saveOrUpdateArticle(article, newDictEntries, existingKey = "") {
  dictionary = { ...dictionary, ...newDictEntries };

  if (isCloudMode && fb) {
    if (existingKey) {
      await fb.setDoc(fb.doc(fb.db, "articles", existingKey), article, { merge: true });
      const idx = publishedArticles.findIndex(a => a.docId === existingKey);
      if (idx > -1) publishedArticles[idx] = { docId: existingKey, ...article };
    } else {
      const docRef = await fb.addDoc(fb.collection(fb.db, "articles"), article);
      publishedArticles.unshift({ docId: docRef.id, ...article });
    }
    if (Object.keys(newDictEntries).length > 0) {
      await fb.setDoc(fb.doc(fb.db, "meta", "dictionary"), { words: newDictEntries }, { merge: true });
    }
  } else {
    if (existingKey) {
      const idx = publishedArticles.findIndex(a => String(a.id) === String(existingKey));
      if (idx > -1) publishedArticles[idx] = { ...article, id: publishedArticles[idx].id };
    } else {
      publishedArticles.unshift(article);
    }
    localStorage.setItem("lernova_published_articles", JSON.stringify(publishedArticles));
    const localDict = JSON.parse(localStorage.getItem("lernova_custom_dict") || "{}");
    localStorage.setItem("lernova_custom_dict", JSON.stringify({ ...localDict, ...newDictEntries }));
  }

  renderLibraryCards();
  renderLiveArticlesList();
  updateHeroStats();
}

async function approveSubmissionDirectly(sub) {
  const { newDictEntries = {}, docId, status, ...cleanArticle } = sub;
  await saveOrUpdateArticle(cleanArticle, newDictEntries);
  await removeSubmission(sub, true);
  showToast(`"${cleanArticle.title}" yayınlandı!`);
}

async function removeSubmission(sub, silent = false) {
  if (isCloudMode && fb && sub.docId) {
    await fb.deleteDoc(fb.doc(fb.db, "submissions", sub.docId));
  }
  pendingSubmissions = pendingSubmissions.filter(s => (s.docId || s.id) !== (sub.docId || sub.id));
  if (!isCloudMode) localStorage.setItem("lernova_pending_submissions", JSON.stringify(pendingSubmissions));
  renderPendingList();
  if (!silent) showToast("Başvuru kaldırıldı.");
}

async function handleEditorPublish(e) {
  e.preventDefault();
  const payload = buildArticlePayload("ed");
  if (!payload) return;

  const { article, newDictEntries } = payload;
  const reviewId = document.getElementById("editing-submission-id").value;
  const editDocId = document.getElementById("editing-article-docid").value;

  try {
    await saveOrUpdateArticle(article, newDictEntries, editDocId);
    if (reviewId) {
      const sub = pendingSubmissions.find(s => String(s.docId || s.id) === String(reviewId));
      if (sub) await removeSubmission(sub, true);
    }
    resetEditorForm();
    showToast(editDocId ? "Makale güncellendi!" : `"${article.title}" yayınlandı!`);
  } catch (err) {
    console.error(err);
    showToast("Kaydedilirken bulut hatası oluştu.", true);
  }
}

function renderLiveArticlesList() {
  const list = document.getElementById("live-articles-list");
  list.innerHTML = "";
  if (publishedArticles.length === 0) {
    list.innerHTML = "<li class='muted-text'>Henüz panelden yayınlanmış makale yok.</li>";
    return;
  }

  publishedArticles.forEach(a => {
    const li = document.createElement("li");
    li.className = "live-item";
    const info = document.createElement("div");
    info.innerHTML = `<strong>${escapeHtml(a.title)}</strong><br><small class="muted-text">${escapeHtml(a.level)} • ${a.imageUrl ? "🖼️ Görselli" : "Görselsiz"}</small>`;

    const btns = document.createElement("div");
    btns.className = "live-item-btns";

    const editBtn = document.createElement("button");
    editBtn.className = "btn-outline";
    editBtn.style.padding = "5px 9px";
    editBtn.textContent = "Düzenle";
    editBtn.addEventListener("click", () => fillEditorForm(a, "live"));

    const delBtn = document.createElement("button");
    delBtn.className = "btn-danger";
    delBtn.style.padding = "5px 9px";
    delBtn.textContent = "Sil";
    delBtn.addEventListener("click", async () => {
      if (isCloudMode && fb && a.docId) await fb.deleteDoc(fb.doc(fb.db, "articles", a.docId));
      publishedArticles = publishedArticles.filter(x => (x.docId || x.id) !== (a.docId || a.id));
      if (!isCloudMode) localStorage.setItem("lernova_published_articles", JSON.stringify(publishedArticles));
      renderLiveArticlesList();
      renderLibraryCards();
      updateHeroStats();
      showToast("Makale yayından kaldırıldı.");
    });

    btns.append(editBtn, delBtn);
    li.append(info, btns);
    list.appendChild(li);
  });
}

function exportArticlesJson() {
  const blob = new Blob([JSON.stringify({ dictionary, articles: getAllArticles() }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "articles.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Güncel articles.json indirildi.");
}

// ================= YARDIMCILAR =================
function showToast(message, isError = false) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${isError ? "error" : ""}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
