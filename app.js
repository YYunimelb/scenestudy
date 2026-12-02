const STORAGE_KEY = "sceneStudy.v1";
const CONTENT_VERSION = "high-frequency-5000-v1";
const VOICE_SETTINGS_KEY = "sceneStudy.voice.v6";
const GENERATED_AUDIO_KEY = "sceneStudy.generatedAudio.v1";
const DAY = 86_400_000;
const NEW_CARDS_PER_SESSION = 60;

const demoCards = [
  { phrase: "I'm on it.", meaning: "I will take care of it right away.", context: "A quick, confident response when someone asks for help.", example: "Can you call the client? — I'm on it.", note: "Use it to show that you have already started taking action." },
  { phrase: "You've got to be kidding me.", meaning: "I cannot believe this; this must be a joke.", context: "Said after hearing something surprising, annoying, or absurd.", example: "The train is cancelled again? You've got to be kidding me.", note: "The tone can express surprise, disbelief, or frustration." },
  { phrase: "It slipped my mind.", meaning: "I forgot about it unintentionally.", context: "A natural way to apologize for forgetting a task or plan.", example: "I'm sorry I didn't reply — it completely slipped my mind.", note: "Imagine the thought physically slipping out of your memory." },
  { phrase: "We're running out of time.", meaning: "There is very little time left to finish something.", context: "Often used in tense scenes when a deadline is close.", example: "Let's make a decision; we're running out of time.", note: "run out of + noun = use almost all of something." },
  { phrase: "I didn't see that coming.", meaning: "I did not expect that to happen.", context: "A reaction to an unexpected event or plot twist.", example: "They offered me the job. I really didn't see that coming.", note: "Useful for surprises, both good and bad." },
  { phrase: "Let's call it a day.", meaning: "Let's stop working for today.", context: "Someone suggests finishing work after enough has been done.", example: "We've made good progress. Let's call it a day.", note: "This does not mean naming the day; it means ending the work session." }
];

const { makeCard, reconcileCards, migrateRenamedCards, deduplicateCards } = window.SceneStudyCardStore;
const PHRASE_RENAMES = {
  "Sugarcoat it.": "Don't sugarcoat it.",
  "Stand by my decision.": "I stand by my decision."
};

function initialState() {
  const suitsCards = Array.isArray(window.SUITS_SEASON_3_CARDS) ? window.SUITS_SEASON_3_CARDS : demoCards;
  const personalCards = Array.isArray(window.PERSONAL_ENGLISH_CARDS) ? window.PERSONAL_ENGLISH_CARDS : [];
  const vocabulary = Array.isArray(window.HIGH_FREQUENCY_CARDS) ? window.HIGH_FREQUENCY_CARDS : [];
  const starterCards = [...vocabulary, ...personalCards, ...suitsCards];
  return { deckName: "高频词 5000 + 日常短语", contentVersion: CONTENT_VERSION, cards: deduplicateCards(starterCards), reviews: [], createdAt: Date.now() };
}

let state = loadState();
let fastReview = null;
let availableVoices = [];
let autoSpeakTimer = null;
const neuralAudio = new Audio();
neuralAudio.preload = "auto";

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.cards)) {
      const fresh = initialState();
      const originalDemoPhrases = new Set(demoCards.map(card => card.phrase));
      const isUntouchedDemo = !saved.contentVersion && saved.deckName === "Movie English" && saved.cards.length <= demoCards.length && saved.cards.every(card => originalDemoPhrases.has(card.phrase));
      if (isUntouchedDemo) return fresh;
      let cards = deduplicateCards(migrateRenamedCards(saved.cards.map(makeCard), PHRASE_RENAMES));
      if (saved.contentVersion !== CONTENT_VERSION) {
        cards = reconcileCards(cards, fresh.cards);
      }
      const oldDefaultName = ["Suits — Season 3", "Movie English", "Personal English + Suits — Season 3"].includes(saved.deckName);
      const loaded = { ...fresh, ...saved, deckName: oldDefaultName ? fresh.deckName : saved.deckName, contentVersion: CONTENT_VERSION, cards };
      if (saved.contentVersion !== CONTENT_VERSION) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(loaded)); }
        catch (_) { /* Keep loaded progress even if the enlarged deck exceeds storage. */ }
      }
      return loaded;
    }
  } catch (_) {}
  return initialState();
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
  catch (_) { showToast("设备存储不足，当前进度尚未保存。请先备份学习进度。"); return false; }
}
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function startOfDay(time = Date.now()) { const d = new Date(time); d.setHours(0, 0, 0, 0); return d.getTime(); }
function dueCards() {
  const due = state.cards.filter(card => !card.retired && !card.deleted && card.due <= Date.now());
  const reviews = due.filter(card => card.reps > 0).sort((a, b) => a.due - b.due);
  const newCards = due.filter(card => !card.reps).slice(0, NEW_CARDS_PER_SESSION);
  return [...reviews, ...newCards];
}
function reviewsToday() { return state.reviews.filter(r => r.time >= startOfDay()); }

function currentStreak() {
  const daysReviewed = new Set(state.reviews.map(r => startOfDay(r.time)));
  let day = startOfDay(), streak = 0;
  if (!daysReviewed.has(day)) day -= DAY;
  while (daysReviewed.has(day)) { streak += 1; day -= DAY; }
  return streak;
}

function memoryStrength() {
  const learned = state.cards.filter(c => c.reps > 0);
  if (!learned.length) return null;
  const avg = learned.reduce((sum, c) => {
    const elapsed = c.lastReview ? Math.max(0, (Date.now() - c.lastReview) / DAY) : 0;
    return sum + Math.pow(1 + elapsed / (9 * Math.max(.1, c.stability)), -1);
  }, 0) / learned.length;
  return Math.round(avg * 100);
}

function renderDashboard() {
  const due = dueCards().length;
  const today = reviewsToday().length;
  const streak = currentStreak();
  const learned = state.cards.filter(c => c.reps > 0).length;
  const strength = memoryStrength();
  $("#dueCount").textContent = due;
  $("#dueNavCount").textContent = due;
  $("#reviewedToday").textContent = today;
  $("#progressRing").style.setProperty("--progress", `${Math.min(100, today / Math.max(1, today + due) * 100)}%`);
  $("#streakStat").textContent = streak;
  $("#miniStreak").textContent = `${streak} day${streak === 1 ? "" : "s"} streak`;
  $("#learnedStat").textContent = learned;
  $("#retentionStat").textContent = strength === null ? "—" : `${strength}%`;
  $("#masteryCaption").textContent = state.cards.length ? `${Math.round(learned / state.cards.length * 100)}% of your collection started` : "Your collection is waiting";
  $("#sidebarDeckName").textContent = state.deckName;
  $("#sidebarDeckCount").textContent = `剩余 ${state.cards.filter(c => !c.retired && !c.deleted).length} · 已掌握 ${state.cards.filter(c => c.retired && !c.deleted).length}`;
  $("#remainingSummary").textContent = $("#sidebarDeckCount").textContent;
  $("#continueScreening").hidden = !due;
  $("#todayLabel").textContent = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase();
  $("#startReviewButton").textContent = due ? "开始复习" : "今天已完成";
}

function navigate(view) {
  $$(".view").forEach(el => el.classList.remove("active"));
  $$(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  $(`#${view}View`).classList.add("active");
  document.body.classList.toggle("studying", view === "study");
  $("#topbarTitle").textContent = ({home:"Today",study:"Study",library:"Library"})[view];
  $(".sidebar").classList.remove("open");
  if (view === "home") renderDashboard();
  if (view === "library") renderLibrary();
  if (view === "study") beginStudy();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function beginStudy() {
  fastReview.start();
}

function cardStatus(card) {
  if (card.retired) return "mastered";
  if (!card.reps) return "new";
  if (card.stability >= 21 && card.reps >= 3) return "mastered";
  return "learning";
}

function escapeHtml(value) { const d = document.createElement("div"); d.textContent = value; return d.innerHTML; }
let libraryLimit = 100;
function renderLibrary() {
  const query = $("#searchInput").value.trim().toLowerCase();
  const filter = $("#statusFilter").value;
  const cards = state.cards.filter(c => !c.deleted && (!query || `${c.phrase} ${c.meaning} ${c.meaningZh} ${c.context} ${c.original}`.toLowerCase().includes(query)) && (filter === "all" ? !c.retired : filter === "mastered" ? c.retired : !c.retired && cardStatus(c) === filter));
  if (!cards.length) { $("#phraseTable").innerHTML = `<div class="empty-library">No matching phrases found.</div>`; return; }
  $("#phraseTable").innerHTML = `<p class="library-meta">共 ${cards.length} 项 · 已显示 ${Math.min(libraryLimit, cards.length)} 项</p>` + cards.slice(0, libraryLimit).map(card => {
    const status = cardStatus(card);
    return `<div class="phrase-row"><div class="phrase-main"><strong>${escapeHtml(card.phrase)}</strong><small>${escapeHtml(card.context)}</small></div><div class="phrase-meaning"><b>${escapeHtml(card.meaningZh || "—")}</b><small>${escapeHtml(card.meaning)}</small></div><button class="status-badge ${status}" data-retire="${card.id}">${card.retired ? "恢复学习" : "已会，移出"}</button><button class="delete-button" data-delete="${card.id}" title="Delete phrase">×</button></div>`;
  }).join("") + (cards.length > libraryLimit ? '<button class="secondary-button" data-more="true">再显示 100 项</button>' : '');
}

function openImport() { $("#importModal").classList.add("open"); $("#importModal").setAttribute("aria-hidden", "false"); $("#deckNameInput").value = state.deckName; setTimeout(() => $("#importText").focus(), 100); }
function closeImport() { $("#importModal").classList.remove("open"); $("#importModal").setAttribute("aria-hidden", "true"); $("#importError").textContent = ""; }

function parseImport(raw) {
  const text = raw.trim();
  if (!text) throw new Error("Paste at least one phrase first.");
  if (text.startsWith("[") || text.startsWith("{")) {
    let data = JSON.parse(text);
    if (!Array.isArray(data)) data = data.cards || data.phrases;
    if (!Array.isArray(data)) throw new Error("The JSON needs to be an array of phrases.");
    return data.map(makeCard).filter(c => c.phrase && c.meaning);
  }
  return text.split(/\r?\n/).filter(Boolean).map((line, i) => {
    const parts = line.includes("\t") ? line.split("\t") : line.split("|");
    const hasChineseColumn = parts.length >= 6;
    return makeCard({
      phrase: parts[0], meaning: parts[1],
      meaningZh: hasChineseColumn ? parts[2] : "",
      context: parts[hasChineseColumn ? 3 : 2],
      example: parts[hasChineseColumn ? 4 : 3],
      note: parts[hasChineseColumn ? 5 : 4]
    }, i);
  }).filter(c => c.phrase && c.meaning);
}

async function importCards() {
  const button = $("#importButton");
  try {
    const cards = parseImport($("#importText").value);
    if (!cards.length) throw new Error("I couldn't find phrases with both a phrase and meaning.");
    button.disabled = true;
    button.textContent = "Creating natural voices…";
    let audioReady = true;
    try { await generateNaturalAudio(cards); }
    catch (_) { audioReady = false; }
    const known = new Set(state.cards.map(card => card.phrase.trim().toLowerCase()));
    state.cards.push(...cards.filter(card => !known.has(card.phrase.trim().toLowerCase()) && known.add(card.phrase.trim().toLowerCase())));
    state.deckName = $("#deckNameInput").value.trim() || state.deckName;
    saveState(); closeImport(); renderDashboard();
    $("#importText").value = "";
    showToast(audioReady
      ? `${cards.length} phrase${cards.length === 1 ? "" : "s"} added with natural voices`
      : `${cards.length} phrase${cards.length === 1 ? "" : "s"} added · use Start SceneStudy for natural voice`);
    navigate("library");
  } catch (error) { $("#importError").textContent = error instanceof SyntaxError ? "That JSON is not valid yet. Check commas and quotation marks." : error.message; }
  finally { button.disabled = false; button.textContent = "Import phrases"; }
}

function showToast(message) { const toast = $("#toast"); toast.textContent = message; toast.classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600); }
function loadVoiceSettings() {
  try { return { auto: true, voiceURI: "neural:andrew", ...JSON.parse(localStorage.getItem(VOICE_SETTINGS_KEY)) }; }
  catch (_) { return { auto: true, voiceURI: "neural:andrew" }; }
}

function saveVoiceSettings() {
  localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify({ auto: $("#autoSpeakToggle").checked, voiceURI: $("#voiceSelect").value }));
}

function loadGeneratedAudio() {
  try { return JSON.parse(localStorage.getItem(GENERATED_AUDIO_KEY)) || {}; }
  catch (_) { return {}; }
}

function saveGeneratedAudio(clips) {
  const current = loadGeneratedAudio();
  Object.entries(clips || {}).forEach(([voice, phrases]) => {
    current[voice] = { ...(current[voice] || {}), ...phrases };
  });
  localStorage.setItem(GENERATED_AUDIO_KEY, JSON.stringify(current));
}

async function generateNaturalAudio(cards) {
  const endpoint = location.protocol === "file:" ? "http://127.0.0.1:8765/api/generate" : "/api/generate";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cards: cards.map(card => ({ phrase: card.phrase, meaning: card.meaning, meaningZh: card.meaningZh })) })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Natural audio could not be generated.");
  saveGeneratedAudio(data.clips);
  cards.forEach(card => {
    if (!card.meaningZh && data.translations && data.translations[card.phrase]) {
      card.meaningZh = data.translations[card.phrase];
    }
  });
}

function voiceQualityScore(voice) {
  const name = voice.name.toLowerCase();
  let score = voice.default ? 15 : 0;
  if (!voice.localService) score += 35;
  if (/microsoft.*online|microsoft.*natural/.test(name)) score += 180;
  if (/google.*(us|uk|australian).*english/.test(name)) score += 155;
  if (/premium|enhanced|neural|natural|studio/.test(name)) score += 125;
  if (/eddy|flo|reed|sandy|shelley/.test(name)) score += 75;
  if (/ava|samantha|serena|daniel|jamie|allison|zoe|siri/.test(name)) score += 45;
  if (/compact|espeak|novelty/.test(name)) score -= 80;
  if (/en-us/i.test(voice.lang)) score += 12;
  else if (/en-gb|en-au|en-ie/i.test(voice.lang)) score += 8;
  return score;
}

function populateVoices() {
  const settings = loadVoiceSettings();
  availableVoices = ("speechSynthesis" in window ? speechSynthesis.getVoices() : [])
    .filter(voice => /^en[-_]/i.test(voice.lang))
    .sort((a, b) => voiceQualityScore(b) - voiceQualityScore(a));
  const select = $("#voiceSelect");
  const bestBrowserLabel = availableVoices[0] ? `System fallback · ${availableVoices[0].name}` : "System fallback voice";
  const voiceOrder = ["andrew", "emma", "ava"];
  const neuralOptions = voiceOrder.map((key, index) => {
    const data = window.SCENESTUDY_AUDIO_VOICES && window.SCENESTUDY_AUDIO_VOICES[key];
    if (!data) return "";
    return `<option value="neural:${escapeHtml(key)}">${index === 0 ? "★ Recommended · " : ""}${escapeHtml(data.label)}</option>`;
  }).join("");
  select.innerHTML = `${neuralOptions}<option value="browser-best">${escapeHtml(bestBrowserLabel)}</option>`;
  const validValues = [...select.options].map(option => option.value);
  select.value = validValues.includes(settings.voiceURI) ? settings.voiceURI : "neural:andrew";
  select.disabled = false;
  $("#autoSpeakToggle").checked = settings.auto;
}

function speakWithBrowserVoice(card) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(card.phrase);
  const selected = availableVoices[0];
  if (selected) { utterance.voice = selected; utterance.lang = selected.lang; }
  else utterance.lang = "en-US";
  utterance.rate = .97;
  utterance.pitch = 1;
  utterance.volume = 1;
  speechSynthesis.speak(utterance);
}

function speakCurrent() {
  const card = fastReview && fastReview.getCurrentCard();
  if (!card) return;
  clearTimeout(autoSpeakTimer);
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  neuralAudio.pause();
  const selectedMode = $("#voiceSelect").value;
  const neuralKey = selectedMode.startsWith("neural:") ? selectedMode.slice(7) : null;
  if (neuralKey) {
    const generatedClip = loadGeneratedAudio()[neuralKey]?.[card.phrase];
    const localClip = (window.SCENESTUDY_AUDIO_VOICES && window.SCENESTUDY_AUDIO_VOICES[neuralKey]?.clips[card.phrase]) || generatedClip || window.SCENESTUDY_AUDIO_VOICES?.andrew?.clips[card.phrase];
    if (!localClip) {
      showToast("Natural audio is not available for this imported phrase yet.");
      return;
    }
    neuralAudio.src = localClip;
    neuralAudio.currentTime = 0;
    neuralAudio.play().catch(() => showToast("Audio was blocked. Tap the speaker to try again."));
    return;
  }
  speakWithBrowserVoice(card);
}

function queueAutoSpeak() {
  clearTimeout(autoSpeakTimer);
  if (!$("#autoSpeakToggle").checked) return;
  autoSpeakTimer = setTimeout(speakCurrent, 180);
}

fastReview = window.SceneStudyFastReview.create({
  retire: card => { card.retired = true; if (saveState()) showToast("已掌握，今后不再复习"); },
  getDueCards: dueCards,
  getCards: () => state.cards,
  getDeckName: () => state.deckName,
  getChineseMeaning: card => card.meaningZh || (window.SCENESTUDY_CHINESE_MEANINGS && window.SCENESTUDY_CHINESE_MEANINGS[card.phrase]) || "",
  getCorrection: card => card.original ? { original: card.original, natural: card.phrase, note: card.correction || card.note } : null,
  getVocabulary: card => (window.SUITS_VOCABULARY && window.SUITS_VOCABULARY[card.phrase]) || [],
  renderCorrection: item => `<div class="correction-feedback"><div class="correction-side original"><span>你原来写</span><p>${escapeHtml(item.original)}</p></div><span class="correction-arrow" aria-hidden="true">→</span><div class="correction-side natural"><span>自然英语</span><p>${escapeHtml(item.natural)}</p></div>${item.note ? `<small>${escapeHtml(item.note)}</small>` : ""}</div>`,
  renderVocabulary: item => `<div class="vocab-chip"><b>${escapeHtml(item.term)}</b><span class="vocab-zh">${escapeHtml(item.zh)}</span><small>${escapeHtml(item.en)}</small></div>`,
  rateBySpeed: (card, elapsed) => window.SceneStudyScheduler.rateBySpeed(card, state.reviews, elapsed),
  schedule: (card, rating, elapsed) => {
    const interval = window.SceneStudyScheduler.schedule(card, rating, state.reviews, elapsed);
    saveState();
    return interval;
  },
  formatInterval: window.SceneStudyScheduler.formatInterval,
  speak: queueAutoSpeak,
  onReviewed: renderDashboard,
  onComplete: renderDashboard
});

$$('[data-view]').forEach(el => el.addEventListener("click", () => navigate(el.dataset.view)));
$("#startReviewButton").addEventListener("click", () => navigate("study"));
$("#continueScreening").addEventListener("click", () => fastReview.start());
$("#mobileMenu").addEventListener("click", () => $(".sidebar").classList.toggle("open"));
$("#fastNegative").addEventListener("click", () => fastReview.answer(false));
$("#fastPositive").addEventListener("click", () => fastReview.answer(true));
$("#speakButton").addEventListener("click", speakCurrent);
$("#autoSpeakToggle").addEventListener("change", () => { saveVoiceSettings(); if ($("#autoSpeakToggle").checked) speakCurrent(); });
$("#voiceSelect").addEventListener("change", () => { saveVoiceSettings(); speakCurrent(); });
[$("#openImportTop"), $("#openImportLibrary"), $("#emptyAddButton")].forEach(el => el.addEventListener("click", openImport));
$("#closeImport").addEventListener("click", closeImport);
$("#importModal").addEventListener("click", e => { if (e.target === $("#importModal")) closeImport(); });
$("#importButton").addEventListener("click", importCards);
$("#searchInput").addEventListener("input", () => { libraryLimit = 100; renderLibrary(); });
$("#statusFilter").addEventListener("change", () => { libraryLimit = 100; renderLibrary(); });
$("#phraseTable").addEventListener("click", e => {
  if (e.target.closest("[data-more]")) { libraryLimit += 100; renderLibrary(); return; }
  const button = e.target.closest("[data-delete], [data-retire]");
  if (!button) return;
  const card = state.cards.find(c => c.id === (button.dataset.delete || button.dataset.retire));
  if (!card) return;
  if (button.dataset.delete) card.deleted = true;
  else { card.retired = !card.retired; if (!card.retired) { card.due = Date.now(); card.successStreak = 0; } }
  saveState(); renderLibrary(); renderDashboard();
  showToast(card.deleted ? "已移除，更新词库也不会重新加入" : card.retired ? "已掌握，不再复习" : "已恢复学习");
});
$$('[data-import-tab]').forEach(button => button.addEventListener("click", () => { $$('[data-import-tab]').forEach(b => b.classList.toggle("active", b === button)); $("#pastePanel").classList.toggle("active", button.dataset.importTab === "paste"); $("#promptPanel").classList.toggle("active", button.dataset.importTab === "prompt"); }));
$("#copyPrompt").addEventListener("click", async () => { await navigator.clipboard.writeText($("#codexPrompt").textContent); showToast("Codex prompt copied"); });
document.addEventListener("keydown", e => {
  if ($("#importModal").classList.contains("open")) { if (e.key === "Escape") closeImport(); return; }
  if (!$("#studyView").classList.contains("active")) return;
  if (e.key.toLowerCase() === "r") { speakCurrent(); return; }
  if (["1", "ArrowLeft"].includes(e.key)) fastReview.answer(false);
  if (["2", "ArrowRight", "Enter", " "].includes(e.key)) { e.preventDefault(); fastReview.answer(true); }
});

renderDashboard();
renderLibrary();
const savedVoiceSettings = loadVoiceSettings();
$("#autoSpeakToggle").checked = savedVoiceSettings.auto;
populateVoices();
if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", populateVoices);
