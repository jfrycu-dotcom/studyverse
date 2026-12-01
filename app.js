const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const API = {
  register: "auth/register.php",
  login: "auth/login.php",
  checkSession: "auth/check_session.php",
  logout: "auth/logout.php",
  data: "api/data.php",
};

const REMEMBER_KEY = "studyverse_remember_email";
const FOCUS_MINUTES = 25;
const QUIZ_XP = 50;

let QUIZ_TOTAL = 10;

const achievementDefs = [
  { icon: "🔥", name: "Membara", desc: "Belajar 7 hari berturut-turut tanpa terputus.", how: "Setiap hari lakukan minimal satu aktivitas: sesi fokus, menyelesaikan tugas, atau mengerjakan kuis. Jika satu hari terlewat, rentetan kembali ke 0.", value: (s) => s.streak, target: 7, unit: "hari" },
  { icon: "📚", name: "Kutu Buku", desc: "Selesaikan 10 tugas.", how: "Centang tugas di halaman Tugas Saya. Setiap tugas hanya dihitung satu kali, meskipun kamu mencentangnya ulang.", value: (s) => s.tasks.filter((t) => t.done).length, target: 10, unit: "tugas" },
  { icon: "⏱️", name: "Fokus Mendalam", desc: "Selesaikan 5 sesi fokus penuh.", how: "Jalankan Mode Fokus sampai timer habis. Sesi yang dihentikan di tengah jalan tidak dihitung.", value: (s) => s.sessions, target: 5, unit: "sesi" },
  { icon: "🧠", name: "Kutu Kuis", desc: "Selesaikan 3 kuis.", how: "Jawab semua 10 soal sampai muncul halaman hasil kuis. Satu kuis utuh dihitung satu kali.", value: (s) => s.quizzesDone, target: 3, unit: "kuis" },
  { icon: "⭐", name: "Cendekiawan", desc: "Capai level 5 (4.000 XP).", how: "Dapatkan XP dari sesi fokus (+50), tugas selesai (+25), dan setiap jawaban kuis yang benar (+50). Setiap 1.000 XP naik satu level.", value: (s) => s.xp, target: 4000, unit: "XP" },
];

let state = emptyState();
let currentUser = null;
let currentPage = "dashboard";
let authMode = "login";

let timer = null;
let remaining = FOCUS_MINUTES * 60;
let sessionActive = false;
let sessionLength = 0;

let quizOrder = [];
let quizIndex = 0;
let quizScore = 0;
let selectedAnswer = -1;
let quizAnswered = false;
let lastAnswerCorrect = false;
let quizFinished = false;
let quizCorrectIds = [];
let quizStarted = false;
let quizStartedAt = 0;
let adminHistoryOpen = false;
let adminManageOpen = false;
let sidebarHiddenAdmin = false;
let quizLastDuration = 0;
let quizPlayerName = "";

function emptyState() {
  return {
    name: "Penjelajah", email: "", avatar: null, isAdmin: false,
    xp: 0, streak: 0, longestStreak: 0, activeToday: false,
    sessions: 0, focusSeconds: 0, quizzesDone: 0, quizCorrect: 0, quizTotal: 0,
    settings: { theme: "dark", reminder: true, sound: true },
    tasks: [],
    quizResults: [],
    leaderboard: [],
    questions: [],
  };
}

// =====================================================
// SUARA
// =====================================================

let audioCtx = null;

function tone(freqs, step = 0.12, type = "sine", volume = 0.12) {
  if (!state.settings.sound) return;

  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const start = audioCtx.currentTime;
    freqs.forEach((freq, i) => {
      const t = start + i * step;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + step);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + step + 0.02);
    });
  } catch (error) {
    console.warn("Suara tidak tersedia:", error);
  }
}

const sounds = {
  click: () => tone([760], 0.06, "triangle", 0.07),
  correct: () => tone([523, 659, 784], 0.11, "sine", 0.14),
  wrong: () => tone([247, 196], 0.18, "sawtooth", 0.08),
  complete: () => tone([523, 659, 784, 1047], 0.16, "sine", 0.14),
};

// =====================================================
// UTILITAS
// =====================================================

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function header(title, description) {
  return `<h1 class="page-title">${title}</h1><p class="page-intro">${description}</p>`;
}

function levelOf(xp) {
  return Math.floor(xp / 1000) + 1;
}

function rankOf(level) {
  const ranks = [[8, "Master"], [5, "Cendekiawan"], [3, "Pelajar"], [1, "Pemula"]];
  return (ranks.find(([min]) => level >= min) || ranks[3])[1];
}

function doneCount() {
  return state.tasks.filter((t) => t.done).length;
}

function formatTime(seconds) {
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? "pagi" : h < 15 ? "siang" : h < 18 ? "sore" : "malam";
}

function priorityLabel(priority) {
  return { Low: "Rendah", Medium: "Sedang", High: "Tinggi", Today: "Hari Ini" }[priority] || priority;
}

function avatarInner() {
  return state.avatar
    ? `<img src="${state.avatar}" alt="Foto profil">`
    : esc((state.name[0] || "S").toUpperCase());
}

function toast(message) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2400);
}

function modal(title, description, yes) {
  $("#modalRoot").innerHTML = `
    <div class="modal-backdrop">
      <div class="modal glass">
        <h3>${title}</h3>
        <p class="muted">${description}</p>
        <div class="modal-actions">
          <button class="input-dark" id="cancelModal">Batal</button>
          <button class="primary-btn" id="confirmModal">Ya, Lanjutkan</button>
        </div>
      </div>
    </div>`;
  $("#cancelModal").onclick = () => ($("#modalRoot").innerHTML = "");
  $("#confirmModal").onclick = () => {
    $("#modalRoot").innerHTML = "";
    yes();
  };
}

function infoModal(title, body) {
  $("#modalRoot").innerHTML = `
    <div class="modal-backdrop" id="infoBackdrop">
      <div class="modal glass">
        <h3>${title}</h3>
        <div class="muted modal-body">${body}</div>
        <div class="modal-actions">
          <button class="primary-btn" id="closeInfo">Mengerti</button>
        </div>
      </div>
    </div>`;
  $("#closeInfo").onclick = () => ($("#modalRoot").innerHTML = "");
  $("#infoBackdrop").onclick = (e) => {
    if (e.target.id === "infoBackdrop") $("#modalRoot").innerHTML = "";
  };
}

// =====================================================
// KOMUNIKASI DENGAN PHP
// =====================================================

async function requestAPI(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", ...options });

  try {
    return await response.json();
  } catch (error) {
    throw new Error("Respons server tidak dapat dibaca.");
  }
}

async function postData(action, body = {}) {
  return requestAPI(API.data, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...body }),
  });
}

// Mengambil seluruh data akun dari database
async function loadAccount() {
  const res = await postData("get");
  if (!res.success) return false;
  applySnapshot(res.data);
  return true;
}

// Setiap aksi yang mengubah data: kirim ke server, lalu perbarui tampilan dari data server
async function mutate(action, body = {}) {
  try {
    const res = await postData(action, body);

    if (!res.success) {
      toast(res.message || "Terjadi kesalahan.");
      return null;
    }

    applySnapshot(res.data);
    return res.data;
  } catch (error) {
    console.error(error);
    toast("Tidak dapat terhubung ke server.");
    return null;
  }
}

function applySnapshot(data) {
  if (Array.isArray(data.questions)) QUIZ_TOTAL = Math.min(10, data.questions.length);
  state = {
    ...state,
    ...data,
    settings: { ...state.settings, ...(data.settings || {}) },
  };

  applyTheme();
  updateChrome();

  if (!$("#appView").classList.contains("hidden")) {
    render(currentPage);
  }
}

// =====================================================
// TEMA DAN TAMPILAN UMUM
// =====================================================

function applyTheme() {
  document.body.classList.toggle("light", state.settings.theme === "light");
  const themeBtn = $("#themeBtn");
  if (themeBtn) themeBtn.textContent = state.settings.theme === "light" ? "☀" : "☾";
}

function updateChrome() {
  const top = $("#topAvatar");
  if (top) top.innerHTML = avatarInner();

  const xpBar = $("#sideXp");
  if (xpBar) xpBar.style.width = `${(state.xp % 1000) / 10}%`;

  const hint = $("#sideHint");
  if (hint) {
    const level = levelOf(state.xp);
    hint.textContent = `Level ${level} · ${rankOf(level)}. Butuh ${1000 - (state.xp % 1000)} XP lagi untuk naik level.`;
  }
}

// =====================================================
// AUTENTIKASI
// =====================================================

function setAuth(mode) {
  authMode = mode;

  $$("[data-auth]").forEach((button) => {
    button.classList.toggle("active", button.dataset.auth === mode && button.classList.contains("tab"));
  });

  $("#nameField").classList.toggle("hidden", mode !== "register");
  $("#authTitle").textContent = mode === "login" ? "Selamat Datang Kembali!" : "Buat Akun Baru";
  $("#authSubtitle").textContent = mode === "login"
    ? "Lanjutkan perjalanan belajarmu."
    : "Mulai perjalanan belajarmu bersama StudyVerse.";
  $("#authSubmit").innerHTML = (mode === "login" ? "Masuk" : "Daftar Sekarang") + " <span>→</span>";
  $("#authPassword").value = "";
}

$$("[data-auth]").forEach((button) => {
  button.addEventListener("click", () => setAuth(button.dataset.auth));
});

$("#authForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("#authEmail").value.trim();
  const password = $("#authPassword").value;

  if (!email || !email.includes("@")) return toast("Masukkan alamat email yang valid.");
  if (password.length < 8) return toast("Kata sandi minimal harus 8 karakter.");

  const submitButton = $("#authSubmit");
  submitButton.disabled = true;

  try {
    let result;

    if (authMode === "register") {
      const name = $("#authName").value.trim();
      if (!name) return toast("Nama lengkap wajib diisi.");

      result = await requestAPI(API.register, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
    } else {
      result = await requestAPI(API.login, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    }

    if (!result.success) return toast(result.message || "Permintaan gagal diproses.");

    // Ingat saya: hanya menyimpan email di perangkat ini
    if ($("#remember").checked) {
      localStorage.setItem(REMEMBER_KEY, email);
    } else {
      localStorage.removeItem(REMEMBER_KEY);
    }

    currentUser = result.data;
    $("#authPassword").value = "";

    await loadAccount();
    showApp();

    toast(authMode === "register"
      ? "Pendaftaran berhasil! Selamat datang di StudyVerse."
      : "Login berhasil! Selamat belajar kembali.");

    if (state.settings.reminder && !state.activeToday) {
      setTimeout(() => toast("Pengingat: yuk mulai belajar hari ini!"), 1400);
    }
  } catch (error) {
    console.error("Kesalahan autentikasi:", error);
    toast("Tidak dapat terhubung ke server. Periksa XAMPP dan koneksi PHP.");
  } finally {
    submitButton.disabled = false;
  }
});

$("#togglePass").onclick = () => {
  const input = $("#authPassword");
  input.type = input.type === "password" ? "text" : "password";
};

$("#forgotBtn").onclick = () => toast("Fitur pemulihan kata sandi belum tersedia.");

async function checkSession() {
  try {
    const result = await requestAPI(API.checkSession);

    if (result.success) {
      currentUser = result.data;
      await loadAccount();
      showApp();
    } else {
      showAuth();
    }
  } catch (error) {
    console.error("Gagal memeriksa session:", error);
    showAuth();
    toast("Tidak dapat memeriksa sesi login. Periksa koneksi server.");
  }
}

function showAuth() {
  $("#appView").classList.add("hidden");
  $("#authView").classList.remove("hidden");
}

function showApp() {
  $("#authView").classList.add("hidden");
  $("#appView").classList.remove("hidden");
  render("dashboard");
}

$("#logoutBtn").onclick = async () => {
  stopTimer();

  try {
    const result = await requestAPI(API.logout, { method: "POST" });

    if (!result.success) return toast(result.message || "Gagal keluar dari akun.");

    currentUser = null;
    state = emptyState();
    setSidebarHidden(false);
    adminHistoryOpen = false;
    resetQuizState();
    sessionActive = false;
    remaining = FOCUS_MINUTES * 60;

    showAuth();
    setAuth("login");
    prefillRememberedEmail();
    toast("Kamu berhasil keluar dari StudyVerse.");
  } catch (error) {
    console.error("Kesalahan logout:", error);
    toast("Tidak dapat terhubung ke server.");
  }
};

function prefillRememberedEmail() {
  const saved = localStorage.getItem(REMEMBER_KEY);
  $("#remember").checked = !!saved;
  if (saved) $("#authEmail").value = saved;
}

// =====================================================
// SIDEBAR ADMIN: swipe ke kiri untuk menyembunyikan
// =====================================================

function isMobileView() {
  return window.matchMedia("(max-width: 760px)").matches;
}

function setSidebarHidden(hidden) {
  sidebarHiddenAdmin = hidden;
  $("#appView").classList.toggle("sidebar-hidden", hidden);
}

let swipeStartX = null;
$(".sidebar").addEventListener("pointerdown", (event) => {
  swipeStartX = event.clientX;
});
$(".sidebar").addEventListener("pointerup", (event) => {
  if (swipeStartX === null) return;
  const dx = event.clientX - swipeStartX;
  swipeStartX = null;

  if (dx < -60 && state.isAdmin) {
    if (isMobileView()) $(".sidebar").classList.remove("open");
    else setSidebarHidden(true);
  }
});

// =====================================================
// NAVIGASI DAN RENDER
// =====================================================

function navigate(page) {
  render(page);
  $(".sidebar")?.classList.remove("open");
}

$("#mainNav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (button) navigate(button.dataset.page);
});

$("#mobileMenu").onclick = () => {
  if (state.isAdmin && !isMobileView()) {
    setSidebarHidden(!sidebarHiddenAdmin);
  } else {
    $(".sidebar")?.classList.toggle("open");
  }
};

$("#topAvatar").onclick = () => navigate("profile");

$("#themeBtn").onclick = () => {
  const next = state.settings.theme === "dark" ? "light" : "dark";
  mutate("settings", { settings: { theme: next } });
};

$("#notifyBtn").onclick = () => {
  const unfinished = state.tasks.length - doneCount();
  toast(`${unfinished} tugas masih perlu diselesaikan.`);
};

$("#globalSearch").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const query = event.target.value.toLowerCase();
  const found = state.tasks.filter((task) =>
    (task.title + " " + task.subject).toLowerCase().includes(query)
  );
  render("tasks", found);
});

function render(page, filtered = null) {
  if (page !== "quiz" && quizFinished) resetQuizState();
  currentPage = page;

  const pages = {
    dashboard,
    tasks: () => tasksPage(filtered),
    focus: focusPage,
    quiz: quizPage,
    achievements: achievementsPage,
    statistics: statsPage,
    profile: profilePage,
    settings: settingsPage,
  };

  $("#pageContent").innerHTML = (pages[page] || dashboard)();

  $$(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.page === page);
  });

  updateChrome();
  if (page === "focus") updateTimer();
}

// =====================================================
// BERANDA
// =====================================================

function dashboard() {
  const done = doneCount();
  const unfinished = state.tasks.length - done;
  const level = levelOf(state.xp);
  const quizPct = state.quizTotal ? `${Math.round((state.quizCorrect / state.quizTotal) * 100)}%` : "—";

  const reminder = state.settings.reminder && !state.activeToday
    ? `<div class="reminder-banner">🔔 Kamu belum belajar hari ini. Mulai sesi fokus atau selesaikan satu tugas agar rentetanmu tetap berjalan.</div>`
    : "";

  const todo = [];
  if (!state.activeToday) todo.push(["focus", "Mulai sesi fokus 25 menit untuk memulai rentetan hari ini"]);
  if (unfinished > 0) todo.push(["tasks", `Selesaikan ${unfinished} tugas yang masih terbuka`]);
  if (state.quizzesDone === 0) todo.push(["quiz", "Coba kuis pertamamu (10 soal dasar pemrograman)"]);

  const todoHtml = todo.length
    ? todo.map(([page, text]) => `<button class="todo-item" data-go="${page}">${text} →</button>`).join("")
    : `<p class="todo-empty">Semua langkah hari ini sudah selesai. Luar biasa!</p>`;

  return `
    ${reminder}
    <div class="welcome-row">
      <div class="welcome">
        <h1>Selamat ${greeting()}, ${esc(state.name)}! ✨</h1>
        <p>Terus semangat, setiap aktivitas kecil membuat rentetanmu bertambah.</p>
      </div>

      <div class="rank-card">
        <div class="rank-badge">⬡</div>
        <div>
          <b>${rankOf(level)} · Level ${level}</b>
          <small>${state.xp.toLocaleString("id-ID")} XP · ${(1000 - (state.xp % 1000)).toLocaleString("id-ID")} XP lagi ke level ${level + 1}</small>
          <div class="progress-track" style="margin-top:7px"><i style="width:${(state.xp % 1000) / 10}%"></i></div>
        </div>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card"><div class="stat-icon">✅</div><div><strong>${done}</strong><small>Tugas Selesai</small></div></div>
      <div class="stat-card"><div class="stat-icon">◷</div><div><strong>${formatDuration(state.focusSeconds)}</strong><small>Waktu Fokus</small></div></div>
      <div class="stat-card"><div class="stat-icon">🏆</div><div><strong>${quizPct}</strong><small>Nilai Kuis</small></div></div>
      <div class="stat-card"><div class="stat-icon">🔥</div><div><strong>${state.streak}</strong><small>Hari Beruntun</small></div></div>
    </div>

    <div class="content-grid">
      <section class="panel">
        <div class="panel-head"><h3>Langkah Berikutnya</h3></div>
        ${todoHtml}
      </section>

      <section class="panel">
        <div class="panel-head">
          <h3>Tugas (${unfinished} belum selesai)</h3>
          <button class="text-button" data-go="tasks">Lihat Semua →</button>
        </div>
        <div class="task-list">
          ${state.tasks.slice(0, 4).map(taskLine).join("") || '<div class="empty">Belum ada tugas. Tambahkan tugas pertamamu!</div>'}
        </div>
      </section>

      <section class="panel achievement-panel">
        <div class="trophy">🔥</div>
        <h3>${state.streak > 0 ? "Rentetanmu terus berjalan!" : "Mulai rentetanmu hari ini"}</h3>
        <p>${state.streak > 0 ? `Sudah ${state.streak} hari beruntun.` : "Satu aktivitas belajar hari ini sudah cukup untuk memulai."}</p>
        <button class="primary-btn" data-go="achievements">Lihat Pencapaian →</button>
      </section>
    </div>
  `;
}

function taskLine(task) {
  return `
    <label class="task-row ${task.done ? "done" : ""}">
      <input type="checkbox" data-check="${task.id}" ${task.done ? "checked" : ""}>
      <span>
        <span class="task-name">${esc(task.title)}</span>
        <small class="task-meta">${esc(task.subject)}</small>
      </span>
      <span class="priority ${task.priority.toLowerCase()}">${esc(priorityLabel(task.priority))}</span>
    </label>`;
}

// =====================================================
// TUGAS
// =====================================================

function tasksPage(filtered = null) {
  const list = filtered || state.tasks;

  const cards = list.map((task) => `
      <div class="task-card ${task.done ? "done" : ""}">
        <input type="checkbox" data-check="${task.id}" ${task.done ? "checked" : ""}>
        <div class="task-text">
          <b>${esc(task.title)}</b>
          <small>${esc(task.subject)} · ${esc(priorityLabel(task.priority))}</small>
        </div>
        <button class="delete-btn" data-delete="${task.id}">Hapus</button>
      </div>`).join("");

  return `
    ${header("Daftar Tugas", "Centang tugas yang sudah selesai untuk mendapat +25 XP dan menambah rentetan harianmu.")}

    <div class="toolbar">
      <input id="newTask" class="input-dark" placeholder="Apa yang ingin kamu kerjakan?" style="flex:1;min-width:180px">
      <input id="newSubject" class="input-dark" placeholder="Mata pelajaran" style="width:150px">
      <select id="newPriority" class="input-dark">
        <option value="Medium">Sedang</option>
        <option value="High">Tinggi</option>
        <option value="Today">Hari Ini</option>
        <option value="Low">Rendah</option>
      </select>
      <button id="addTask" class="primary-btn">＋ Tambah Tugas</button>
    </div>

    <div class="task-manager">
      ${cards || `<div class="panel empty">${filtered ? "Tugas yang dicari tidak ditemukan." : "Belum ada tugas. Tambahkan tugas pertamamu!"}</div>`}
    </div>`;
}

// =====================================================
// MODE FOKUS
// =====================================================

function timerLabel() {
  if (timer) return "Ⅱ Jeda";
  if (sessionActive) return "▶ Lanjutkan Fokus";
  return "▶ Mulai Fokus";
}

function focusPage() {
  return `
    ${header("Mode Fokus", "Kerjakan satu hal dalam satu waktu. Sesi yang selesai sampai timer habis menambah XP dan rentetanmu.")}

    <section class="panel focus-wrap">
      <div class="timer-mode">SESI FOKUS</div>
      <div class="timer" id="timerDisplay">${formatTime(remaining)}</div>
      <p class="muted">Tetap fokus dan manfaatkan waktumu sebaik mungkin.</p>

      <div class="timer-actions">
        <button class="primary-btn" id="timerStart">${timerLabel()}</button>
        <button class="input-dark" id="timerReset">↺ Atur Ulang</button>
      </div>

      <div class="toolbar" style="justify-content:center;margin-top:25px">
        <button class="input-dark" data-minutes="25">25 menit</button>
        <button class="input-dark" data-minutes="15">15 menit</button>
        <button class="input-dark" data-minutes="5">5 menit</button>
      </div>
    </section>`;
}

function updateTimer() {
  const display = $("#timerDisplay");
  if (display) display.textContent = formatTime(remaining);
  const button = $("#timerStart");
  if (button) button.textContent = timerLabel();
}

function toggleTimer() {
  if (timer) {
    stopTimer();
    updateTimer();
    return;
  }

  if (remaining <= 0) remaining = FOCUS_MINUTES * 60;

  if (!sessionActive) {
    sessionActive = true;
    sessionLength = remaining;
  }

  timer = setInterval(() => {
    remaining--;
    updateTimer();

    if (remaining <= 0) {
      stopTimer();
      const finishedLength = sessionLength;
      sessionActive = false;
      sessionLength = 0;
      sounds.complete();
      toast("Sesi fokus selesai! Kamu mendapatkan 50 XP.");
      mutate("focus_complete", { seconds: finishedLength });
    }
  }, 1000);

  updateTimer();
}

function stopTimer() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function setTimerMinutes(minutes) {
  stopTimer();
  sessionActive = false;
  sessionLength = 0;
  remaining = minutes * 60;
  updateTimer();
}

// =====================================================
// KUIS (10 SOAL)
// =====================================================

function newQuizOrder() {
  const indices = state.questions.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  quizOrder = indices.slice(0, QUIZ_TOTAL);
  quizIndex = 0;
  quizScore = 0;
  selectedAnswer = -1;
  quizAnswered = false;
  lastAnswerCorrect = false;
  quizFinished = false;
  quizCorrectIds = [];
}

function resetQuizState() {
  quizStarted = false;
  quizPlayerName = "";
  quizOrder = [];
  quizIndex = 0;
  quizScore = 0;
  selectedAnswer = -1;
  quizAnswered = false;
  quizFinished = false;
  quizCorrectIds = [];
}

function quizStartPage() {
  if (!state.questions.length) {
    return `${header("Kuis Dasar Pemrograman", "Belum ada soal kuis.")}
      <section class="panel quiz-card"><p class="muted">Silakan hubungi admin untuk menambahkan soal.</p></section>`;
  }

  return `
    ${header("Kuis Dasar Pemrograman", "Masukkan namamu terlebih dahulu. Nama dan nilai kuis akan tersimpan di database.")}

    <section class="panel quiz-card">
      <label class="field" style="margin-top:6px">
        <span aria-hidden="true">👤</span>
        <input id="quizName" value="${esc(state.name)}" maxlength="100" placeholder="Nama pemain" aria-label="Nama pemain">
      </label>
      <p class="muted" style="margin-top:12px">Kuis berisi 10 soal pilihan ganda tentang dasar-dasar pemrograman.</p>
      <button id="quizBegin" class="primary-btn" style="margin-top:16px">Mulai Kuis →</button>
    </section>
`;
}

function quizHistory() {
  if (!state.quizResults.length) return "";

  return `
    <section class="panel info-card">
      <h3>Riwayat Kuis Semua Pemain</h3>
      ${state.quizResults.map((r) => `
        <div class="info-row">
          <span>${esc(r.playerName)}</span>
          <span>${r.score}/${r.total} · ⏱ ${formatTime(r.duration)} · ${esc(r.date)}</span>
        </div>`).join("")}
    </section>`;
}

function leaderboardHtml() {
  if (!state.leaderboard.length) return "";

  const medals = ["🥇", "🥈", "🥉"];
  return `
    <section class="panel info-card">
      <h3>Papan Peringkat</h3>
      <p class="muted">Diurutkan dari nilai tertinggi, lalu waktu pengerjaan tercepat.</p>
      ${state.leaderboard.map((r, i) => `
        <div class="info-row">
          <span>${medals[i] || `#${i + 1}`} &nbsp;${esc(r.playerName)}</span>
          <span>${r.score}/${r.total} · ⏱ ${formatTime(r.duration)}</span>
        </div>`).join("")}
    </section>`;
}

function adminManageHtml() {
  const list = state.questions.map((q, i) => `
    <div class="info-row">
      <span>${i + 1}. ${esc(q.q)}</span>
      <button class="delete-btn" data-del-q="${q.id}">Hapus</button>
    </div>`).join("");

  return `
    <section class="panel info-card">
      <h3>Tambah Soal Baru</h3>
      <textarea id="qText" class="input-dark" rows="2" placeholder="Tulis pertanyaan" style="width:100%;margin-top:12px"></textarea>
      <div class="admin-opt-grid">
        <input id="qOpt1" class="input-dark" placeholder="Pilihan A">
        <input id="qOpt2" class="input-dark" placeholder="Pilihan B">
        <input id="qOpt3" class="input-dark" placeholder="Pilihan C">
        <input id="qOpt4" class="input-dark" placeholder="Pilihan D">
      </div>
      <div class="toolbar" style="margin-top:10px">
        <select id="qCorrect" class="input-dark">
          <option value="0">Jawaban benar: A</option>
          <option value="1">Jawaban benar: B</option>
          <option value="2">Jawaban benar: C</option>
          <option value="3">Jawaban benar: D</option>
        </select>
        <input id="qExplain" class="input-dark" placeholder="Penjelasan singkat (opsional)" style="flex:1;min-width:200px">
      </div>
      <button id="addQuestion" class="primary-btn" style="margin-top:12px">Simpan Soal</button>
    </section>

    <section class="panel info-card">
      <h3>Daftar Soal (${state.questions.length})</h3>
      ${list || '<p class="muted">Belum ada soal.</p>'}
    </section>`;
}

function adminQuizPage() {
  return `
    ${header("Papan Peringkat Kuis", "Pantau nilai dan waktu pengerjaan semua pemain. Akun admin tidak mengerjakan kuis.")}

    ${leaderboardHtml() || '<section class="panel info-card"><p class="muted">Belum ada hasil kuis.</p></section>'}

    <div class="toolbar" style="margin-top:18px">
      <button id="toggleHistory" class="primary-btn">${adminHistoryOpen ? "Sembunyikan Riwayat" : "Lihat Riwayat Kuis Semua Pemain"}</button>
      <button id="toggleManage" class="input-dark">${adminManageOpen ? "Tutup Kelola Soal" : "Kelola Soal"}</button>
      <button id="resetLeaderboard" class="delete-btn">Reset Papan Peringkat</button>
    </div>

    ${adminHistoryOpen ? (quizHistory() || '<section class="panel info-card"><p class="muted">Belum ada riwayat kuis.</p></section>') : ""}
    ${adminManageOpen ? adminManageHtml() : ""}`;
}

function quizPage() {
  if (state.isAdmin) return adminQuizPage();
  if (!quizStarted) return quizStartPage();
  if (quizFinished) return quizResult();

  const question = state.questions[quizOrder[quizIndex]];
  const isLast = quizIndex === QUIZ_TOTAL - 1;
  const progress = (quizIndex / QUIZ_TOTAL) * 100;

  const feedback = quizAnswered
    ? `<p class="quiz-feedback ${lastAnswerCorrect ? "ok" : "no"}">${lastAnswerCorrect ? "✔ Benar!" : "✘ Belum tepat."} ${esc(question.explain)}</p>`
    : "";

  const options = question.a.map((answer, index) => {
    let cls = index === selectedAnswer ? "selected" : "";
    if (quizAnswered) {
      if (index === question.correct) cls = "correct";
      else if (index === selectedAnswer) cls = "wrong";
    }
    return `
      <button class="answer-option ${cls}" data-answer="${index}" ${quizAnswered ? "disabled" : ""}>
        ${String.fromCharCode(65 + index)}. &nbsp; ${esc(answer)}
      </button>`;
  }).join("");

  const buttonLabel = quizAnswered
    ? (isLast ? "Lihat Hasil →" : "Pertanyaan Berikutnya →")
    : "Periksa Jawaban →";

  return `
    ${header("Kuis Dasar Pemrograman", "Jawab 10 soal. Setiap jawaban benar menambah 50 XP.")}

    <section class="panel quiz-card">
      <div class="panel-head">
        <span class="muted">PERTANYAAN ${quizIndex + 1} / ${QUIZ_TOTAL}</span>
        <span class="priority">Skor: ${quizScore}</span>
      </div>

      <div class="progress-track quiz-progress"><i style="width:${progress}%"></i></div>

      <h2 style="font:600 23px 'Playfair Display';margin-top:18px">${esc(question.q)}</h2>

      <div class="answer-list">${options}</div>

      ${feedback}

      <button id="quizSubmit" class="primary-btn" style="margin-top:16px">${buttonLabel}</button>
    </section>`;
}

function quizResult() {
  const pct = Math.round((quizScore / QUIZ_TOTAL) * 100);
  const message = pct === 100
    ? "Sempurna! Kamu menguasai dasar pemrograman dengan baik."
    : pct >= 70
      ? "Hebat! Sedikit lagi menuju skor sempurna."
      : pct >= 40
        ? "Cukup baik. Ulangi kuis untuk memperkuat pemahamanmu."
        : "Jangan menyerah! Pelajari lagi konsepnya lalu coba lagi.";

  return `
    ${header("Hasil Kuis", `Kuis selesai, ${esc(quizPlayerName)}. Hasilmu sudah tersimpan.`)}

    <section class="panel quiz-card quiz-result">
      <div class="result-score">${quizScore}<small>/${QUIZ_TOTAL}</small></div>
      <h2>${pct}% benar</h2>
      <p class="muted">${message}</p>
      <p class="muted">Waktu pengerjaan: ⏱ ${formatTime(quizLastDuration)}</p>
      <p><span class="priority">+${quizScore * QUIZ_XP} XP didapat (hanya soal baru)</span></p>

      <div class="timer-actions">
        <button id="quizRestart" class="primary-btn">Ulangi Kuis ↻</button>
        <button class="input-dark" data-go="dashboard">Ke Beranda</button>
      </div>
    </section>`;
}

function submitQuiz() {
  if (selectedAnswer < 0) return toast("Pilih salah satu jawaban terlebih dahulu.");

  const question = state.questions[quizOrder[quizIndex]];
  lastAnswerCorrect = selectedAnswer === question.correct;
  quizAnswered = true;

  if (lastAnswerCorrect) {
    quizScore++;
    quizCorrectIds.push(question.id);
    sounds.correct();
  } else {
    sounds.wrong();
  }

  render("quiz");
}

function nextQuiz() {
  if (quizIndex + 1 >= QUIZ_TOTAL) {
    finishQuiz();
    return;
  }

  quizIndex++;
  selectedAnswer = -1;
  quizAnswered = false;
  render("quiz");
}

function finishQuiz() {
  quizFinished = true;
  quizLastDuration = Math.round((Date.now() - quizStartedAt) / 1000);
  sounds.complete();
  render("quiz");
  mutate("quiz_finish", {
    player_name: quizPlayerName,
    score: quizScore,
    total: QUIZ_TOTAL,
    correct_ids: quizCorrectIds,
    duration: quizLastDuration,
  });
}

// =====================================================
// PENCAPAIAN
// =====================================================

function achievementsPage() {
  const cards = achievementDefs.map((a, i) => {
    const value = a.value(state);
    const got = value >= a.target;
    const shown = Math.min(value, a.target).toLocaleString("id-ID");
    return `
      <button class="panel achievement-panel achv ${got ? "unlocked" : ""}" data-achv="${i}">
        <div class="trophy">${a.icon}</div>
        <h3>${a.name}</h3>
        <p>${a.desc}</p>
        <span class="priority">${got ? "✔ Terbuka" : `${shown}/${a.target.toLocaleString("id-ID")} ${a.unit}`}</span>
        <div class="progress-track"><i style="width:${Math.min(100, (value / a.target) * 100)}%"></i></div>
      </button>`;
  }).join("");

  return `
    ${header("Pencapaian", "Setiap pencapaian punya target. Klik kartu untuk melihat cara mendapatkannya.")}
    <div class="achv-grid">${cards}</div>`;
}

// =====================================================
// STATISTIK
// =====================================================

function statsPage() {
  const quizPct = state.quizTotal ? Math.round((state.quizCorrect / state.quizTotal) * 100) + "%" : "—";

  const items = [
    ["✅", doneCount(), "Tugas Selesai", "Jumlah tugas yang sudah kamu centang selesai."],
    ["⏱️", state.sessions, "Sesi Fokus", "Jumlah sesi Mode Fokus yang berjalan sampai timer habis."],
    ["◷", formatDuration(state.focusSeconds), "Total Waktu Fokus", "Akumulasi waktu dari semua sesi fokus yang selesai."],
    ["🧠", state.quizzesDone, "Kuis Selesai", "Jumlah kuis (10 soal) yang sudah kamu selesaikan."],
    ["🎯", quizPct, "Ketepatan Kuis", "Persentase jawaban benar dari semua soal kuis yang pernah kamu kerjakan."],
    ["⚡", state.xp.toLocaleString("id-ID"), "Total XP", "XP dari sesi fokus, tugas selesai, dan jawaban kuis yang benar."],
    ["🔥", `${state.streak} hari`, "Rentetan Saat Ini", "Hari berturut-turut kamu belajar. Dihitung ulang setiap hari."],
    ["🏅", `${state.longestStreak} hari`, "Rentetan Terpanjang", "Rentetan terpanjang yang pernah kamu capai."],
  ];

  return `
    ${header("Statistik", "Ringkasan semua progres belajarmu. Arahkan atau baca keterangan di setiap kartu.")}

    <div class="stats-grid">
      ${items.map(([icon, value, label, desc]) => `
        <div class="stat-card">
          <div class="stat-icon">${icon}</div>
          <div>
            <strong>${value}</strong>
            <small>${label}</small>
            <p class="stat-desc">${desc}</p>
          </div>
        </div>`).join("")}
    </div>

    <section class="panel info-card">
      <h3>Apa itu XP dan level?</h3>
      <p class="muted">XP (Experience Points) adalah poin pengalamanmu. Setiap 1.000 XP naik satu level. Nama rank mengikuti level: Pemula (level 1–2), Pelajar (level 3–4), Cendekiawan (level 5–7), dan Master (level 8 ke atas).</p>
    </section>`;
}

// =====================================================
// PROFIL
// =====================================================

function profilePage() {
  const level = levelOf(state.xp);

  return `
    ${header("Profil Saya", "Atur foto dan nama tampilanmu.")}

    <div class="profile-grid">
      <section class="panel profile-card">
        <label class="avatar-upload" title="Ganti foto profil">
          <div class="profile-big">${avatarInner()}</div>
          <input type="file" id="avatarInput" accept="image/*" hidden>
        </label>
        <h2>${esc(state.name)}</h2>
        <span class="priority">${rankOf(level)} · Level ${level}</span>
      </section>

      <section class="panel">
        <h3>Informasi Profil</h3>

        <label class="field" style="margin-top:14px">
          <span aria-hidden="true">👤</span>
          <input id="profileName" value="${esc(state.name)}" placeholder="Nama tampilan" aria-label="Nama tampilan">
        </label>

        <div class="field disabled" style="margin-top:14px" title="Alamat email tidak dapat diubah">
          <span aria-hidden="true">✉</span>
          <input value="${esc(state.email)}" disabled aria-label="Alamat email">
        </div>

        <button id="saveProfile" class="primary-btn" style="margin-top:18px">Simpan Perubahan</button>
      </section>
    </div>`;
}

// =====================================================
// PENGATURAN
// =====================================================

function settingRow(title, description, control) {
  return `
    <div class="setting-row">
      <div>
        <b>${title}</b>
        <div class="muted">${description}</div>
      </div>
      ${control}
    </div>`;
}

function settingsPage() {
  const s = state.settings;

  return `
    ${header("Pengaturan", "Atur StudyVerse agar terasa nyaman untukmu. Perubahan tersimpan otomatis.")}

    <section class="panel">
      ${settingRow("Tampilan", "Mode terang (lavender) atau gelap.",
        `<input type="checkbox" class="switch" data-setting="theme" ${s.theme === "light" ? "checked" : ""} aria-label="Mode terang">`)}
      ${settingRow("Pengingat Belajar", "Tampilkan pengingat saat kamu belum belajar hari ini.",
        `<input type="checkbox" class="switch" data-setting="reminder" ${s.reminder ? "checked" : ""} aria-label="Pengingat belajar">`)}
      ${settingRow("Efek Suara", "Suara saat klik, jawaban kuis benar atau salah, dan sesi fokus selesai.",
        `<input type="checkbox" class="switch" data-setting="sound" ${s.sound ? "checked" : ""} aria-label="Efek suara">`)}

      <button id="resetData" class="delete-btn" style="margin-top:18px">Atur Ulang Semua Progres</button>
    </section>`;
}

// =====================================================
// EVENT DELEGATION
// =====================================================

$("#pageContent").addEventListener("click", async (event) => {
  const t = event.target;

  const go = t.closest("[data-go]");
  if (go) return navigate(go.dataset.go);

  const del = t.closest("[data-delete]");
  if (del) {
    const res = await mutate("delete_task", { id: Number(del.dataset.delete) });
    if (res) toast("Tugas berhasil dihapus.");
    return;
  }

  if (t.closest("#addTask")) {
    const title = $("#newTask").value.trim();
    if (!title) return toast("Tuliskan tugas yang ingin kamu kerjakan.");

    const res = await mutate("add_task", {
      title,
      subject: $("#newSubject").value.trim() || "Pribadi",
      priority: $("#newPriority").value,
    });
    if (res) toast("Tugas berhasil ditambahkan!");
    return;
  }

  const minutes = t.closest("[data-minutes]");
  if (minutes) return setTimerMinutes(Number(minutes.dataset.minutes));

  if (t.closest("#timerStart")) return toggleTimer();

  if (t.closest("#timerReset")) {
    stopTimer();
    sessionActive = false;
    sessionLength = 0;
    remaining = FOCUS_MINUTES * 60;
    return updateTimer();
  }

  const answer = t.closest("[data-answer]");
  if (answer && !quizAnswered) {
    selectedAnswer = Number(answer.dataset.answer);
    return render("quiz");
  }

  if (t.closest("#quizSubmit")) {
    return quizAnswered ? nextQuiz() : submitQuiz();
  }

  if (t.closest("#resetLeaderboard")) {
    return modal(
      "Reset papan peringkat?",
      "Semua nilai di papan peringkat akan dihapus. Riwayat kuis semua pemain tidak ikut terhapus.",
      async () => {
        const res = await mutate("reset_leaderboard");
        if (res) toast("Papan peringkat berhasil direset.");
      }
    );
  }

  if (t.closest("#toggleManage")) {
    adminManageOpen = !adminManageOpen;
    return render("quiz");
  }

  const delQ = t.closest("[data-del-q]");
  if (delQ) {
    const res = await mutate("delete_question", { id: Number(delQ.dataset.delQ) });
    if (res) toast("Soal berhasil dihapus.");
    return;
  }

  if (t.closest("#addQuestion")) {
    const payload = {
      question: $("#qText").value.trim(),
      options: [1, 2, 3, 4].map((n) => $(`#qOpt${n}`).value.trim()),
      correct: Number($("#qCorrect").value),
      explanation: $("#qExplain").value.trim(),
    };

    if (!payload.question || payload.options.some((o) => !o)) {
      return toast("Isi pertanyaan dan keempat pilihan jawaban.");
    }

    const res = await mutate("add_question", payload);
    if (res) toast("Soal berhasil ditambahkan!");
    return;
  }

  if (t.closest("#toggleHistory")) {
    adminHistoryOpen = !adminHistoryOpen;
    return render("quiz");
  }

  if (t.closest("#quizBegin")) {
    const name = $("#quizName").value.trim();
    if (!name) return toast("Masukkan nama pemain terlebih dahulu.");

    quizPlayerName = name;
    quizStartedAt = Date.now();
    newQuizOrder();
    quizStarted = true;
    return render("quiz");
  }

  if (t.closest("#quizRestart")) {
    resetQuizState();
    return render("quiz");
  }

  const achv = t.closest("[data-achv]");
  if (achv) {
    const a = achievementDefs[Number(achv.dataset.achv)];
    const value = a.value(state);
    const got = value >= a.target;
    infoModal(a.name, `
      <p>${a.desc}</p>
      <p><b>Cara mendapatkan:</b> ${a.how}</p>
      <p>Progres: ${Math.min(value, a.target).toLocaleString("id-ID")} / ${a.target.toLocaleString("id-ID")} ${a.unit}
      ${got ? " — sudah terbuka 🎉" : ""}</p>`);
    return;
  }

  if (t.closest("#saveProfile")) {
    const name = $("#profileName").value.trim();
    if (!name) return toast("Nama tampilan tidak boleh kosong.");

    const res = await mutate("update_profile", { name });
    if (res) toast("Nama tampilan berhasil diperbarui.");
    return;
  }

  if (t.closest("#resetData")) {
    return modal(
      "Atur ulang semua progres?",
      "Tugas, XP, rentetan, sesi fokus, dan hasil kuis akan dihapus dari akunmu. Tindakan ini tidak bisa dibatalkan.",
      async () => {
        const res = await mutate("reset");
        if (res) {
          resetQuizState();
          toast("Progres berhasil diatur ulang.");
        }
      }
    );
  }
});

$("#pageContent").addEventListener("change", async (event) => {
  const t = event.target;

  if (t.matches("[data-check]")) {
    const id = Number(t.dataset.check);
    const before = state.xp;
    const res = await mutate("toggle_task", { id, done: t.checked });
    if (res && t.checked && state.xp > before) {
      toast(`Tugas selesai! +${state.xp - before} XP`);
    }
    return;
  }

  if (t.matches("[data-setting]")) {
    const key = t.dataset.setting;
    const value = key === "theme" ? (t.checked ? "light" : "dark") : t.checked;
    const res = await mutate("settings", { settings: { [key]: value } });
    if (res && key === "sound" && value) sounds.click();
    return;
  }

  if (t.matches("#avatarInput")) {
    const file = t.files[0];
    if (!file) return;

    if (file.size > 1024 * 1024) return toast("Ukuran foto maksimal 1 MB.");

    const reader = new FileReader();
    reader.onload = async () => {
      const res = await mutate("avatar", { image: reader.result });
      if (res) toast("Foto profil berhasil diperbarui.");
    };
    reader.readAsDataURL(file);
  }
});

// Suara klik global untuk tombol dan elemen interaktif
document.addEventListener("click", (event) => {
  if (event.target.closest("button:not([disabled]), .nav-item, .answer-option:not([disabled])")) {
    sounds.click();
  }
}, true);

// =====================================================
// PARTIKEL HALAMAN AWAL
// =====================================================

function makeParticles() {
  const box = $(".particles");
  if (!box) return;

  for (let i = 0; i < 24; i++) {
    const p = document.createElement("span");
    p.className = "particle";
    const size = 3 + Math.random() * 6;
    p.style.left = `${Math.random() * 100}%`;
    p.style.top = `${40 + Math.random() * 60}%`;
    p.style.width = p.style.height = `${size}px`;
    p.style.animationDuration = `${7 + Math.random() * 7}s`;
    p.style.animationDelay = `${-Math.random() * 10}s`;
    box.appendChild(p);
  }
}

// =====================================================
// EFEK CAHAYA MENGIKUTI KURSOR
// =====================================================

document.addEventListener("pointermove", (event) => {
  const card = event.target.closest(".stat-card,.panel,.task-card,.rank-card");
  if (!card) return;

  const rect = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  card.style.setProperty("--my", `${event.clientY - rect.top}px`);
});

// =====================================================
// MENJALANKAN APLIKASI
// =====================================================

prefillRememberedEmail();
makeParticles();
applyTheme();
checkSession();
