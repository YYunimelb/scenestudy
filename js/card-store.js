(function (root) {
  "use strict";

  const LEARNING_FIELDS = ["due", "stability", "difficulty", "reps", "lapses", "lastReview", "lastRating", "retired", "deleted", "successStreak"];

  function makeCard(card, index = 0, chineseMeanings = root.SCENESTUDY_CHINESE_MEANINGS || {}) {
    return {
      id: card.id || `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      phrase: String(card.phrase || card.word || "").trim(),
      meaning: String(card.meaning || card.definition || "").trim(),
      meaningZh: String(card.meaningZh || card.chinese || chineseMeanings[card.phrase] || "").trim(),
      context: String(card.context || "Movie phrase").trim(),
      example: String(card.example || "").trim(),
      note: String(card.note || card.hint || "").trim(),
      original: String(card.original || card.originalWording || "").trim(),
      correction: String(card.correction || card.correctionNote || "").trim(),
      due: card.due || Date.now(),
      stability: Number(card.stability) || 0,
      difficulty: Number(card.difficulty) || 5,
      reps: Number(card.reps) || 0,
      lapses: Number(card.lapses) || 0,
      lastReview: card.lastReview || null,
      lastRating: card.lastRating || null,
      retired: Boolean(card.retired),
      deleted: Boolean(card.deleted),
      successStreak: Number(card.successStreak) || 0
    };
  }

  function reconcileCards(savedCards, freshCards) {
    const freshById = new Map(freshCards.map(card => [card.id, card]));
    const freshByPhrase = new Map(freshCards.map(card => [card.phrase.toLowerCase(), card]));
    const usedFreshIds = new Set();
    const reconciled = savedCards.map(saved => {
      const phraseKey = String(saved.phrase || "").trim().toLowerCase();
      const fresh = freshById.get(saved.id) || freshByPhrase.get(phraseKey);
      if (!fresh) return makeCard(saved);
      usedFreshIds.add(fresh.id);
      const learning = {};
      LEARNING_FIELDS.forEach(field => { if (field in saved) learning[field] = saved[field]; });
      return makeCard({ ...fresh, ...learning, id: saved.id });
    });
    const additions = freshCards.filter(card => !usedFreshIds.has(card.id));
    return [...additions, ...reconciled];
  }

  function deduplicateCards(cards) {
    const unique = new Map();
    for (const raw of cards) {
      const card = makeCard(raw);
      const key = card.phrase.trim().toLowerCase();
      const previous = unique.get(key);
      if (!previous) { unique.set(key, card); continue; }
      const best = previous.reps > card.reps || Number(previous.lastReview) > Number(card.lastReview) ? previous : card;
      unique.set(key, { ...best, retired: previous.retired || card.retired, deleted: previous.deleted || card.deleted });
    }
    return [...unique.values()];
  }

  function migrateRenamedCards(savedCards, phraseRenames = {}) {
    const aliases = new Map(Object.entries(phraseRenames).map(([from, to]) => [from.trim().toLowerCase(), String(to).trim()]));
    const renamedTargets = new Set([...aliases.values()].map(phrase => phrase.toLowerCase()));
    const positions = new Map();
    const migrated = [];

    function reviewTime(value) {
      if (value == null || value === "") return 0;
      const numeric = Number(value);
      if (Number.isFinite(numeric)) return numeric;
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : 0;
    }

    function isMoreStudied(candidate, current) {
      const candidateScore = [candidate.reps, reviewTime(candidate.lastReview), candidate.stability];
      const currentScore = [current.reps, reviewTime(current.lastReview), current.stability];
      for (let i = 0; i < candidateScore.length; i += 1) {
        if (candidateScore[i] !== currentScore[i]) return candidateScore[i] > currentScore[i];
      }
      return false;
    }

    savedCards.forEach(rawCard => {
      const card = makeCard(rawCard);
      const originalKey = card.phrase.toLowerCase();
      const targetPhrase = aliases.get(originalKey) || card.phrase;
      const targetKey = targetPhrase.toLowerCase();
      const belongsToRename = aliases.has(originalKey) || renamedTargets.has(targetKey);
      if (!belongsToRename) {
        migrated.push(card);
        return;
      }

      const candidate = { ...card, phrase: targetPhrase };
      const existingPosition = positions.get(targetKey);
      if (existingPosition == null) {
        positions.set(targetKey, migrated.length);
        migrated.push(candidate);
      } else if (isMoreStudied(candidate, migrated[existingPosition])) {
        migrated[existingPosition] = candidate;
      }
    });

    return migrated;
  }

  root.SceneStudyCardStore = { makeCard, reconcileCards, migrateRenamedCards, deduplicateCards, LEARNING_FIELDS };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SceneStudyCardStore;
})(typeof window !== "undefined" ? window : globalThis);
