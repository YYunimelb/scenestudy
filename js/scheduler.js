(function () {
  "use strict";

  const DAY = 86_400_000;
  const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
  const days = number => number * DAY;

  function intervalPreview(card, now = Date.now()) {
    if (!card.reps) return { 1: 1 / 1440, 2: 1, 3: 3, 4: 7 };
    const elapsed = card.lastReview ? Math.max(.01, (now - card.lastReview) / DAY) : 0;
    const retrievability = Math.pow(1 + elapsed / (9 * Math.max(.1, card.stability)), -1);
    const successGain = 1 + (1 - retrievability) * 2.2;
    return {
      1: 1 / 1440,
      2: Math.max(1, card.stability * 1.15),
      3: Math.max(1, card.stability * 1.9 * successGain),
      4: Math.max(2, card.stability * 3.1 * successGain)
    };
  }

  function rateBySpeed(card, reviews, elapsedMs) {
    const seconds = elapsedMs / 1000;
    const pastSpeeds = reviews
      .filter(review => review.cardId === card.id && review.rating > 1 && review.responseMs)
      .map(review => review.responseMs / 1000)
      .slice(-5);
    const personalPace = pastSpeeds.length
      ? pastSpeeds.reduce((sum, value) => sum + value, 0) / pastSpeeds.length
      : null;
    const easyLimit = personalPace ? clamp(personalPace * .78, 2.5, 7) : (card.reps >= 3 ? 3.5 : 5);
    const goodLimit = personalPace ? clamp(personalPace * 1.35, 6, 14) : (card.reps >= 3 ? 8 : 11);
    if (seconds <= easyLimit) return 4;
    if (seconds <= goodLimit) return 3;
    return 2;
  }

  function schedule(card, rating, reviews, responseMs = null, now = Date.now()) {
    const intervals = intervalPreview(card, now);
    card.difficulty = clamp(card.difficulty + ({ 1: .9, 2: .25, 3: -.15, 4: -.45 }[rating]), 1, 10);
    if (rating === 1) {
      card.successStreak = 0;
      card.stability = Math.max(.2, card.stability * .35 || .2);
      card.lapses += 1;
    } else if (!card.reps) {
      card.stability = ({ 2: 1, 3: 3, 4: 7 }[rating]);
    } else {
      card.stability = intervals[rating];
    }
    if (rating > 1) card.successStreak = (card.successStreak || 0) + 1;
    card.reps += 1;
    card.lastReview = now;
    card.lastRating = rating;
    card.due = rating === 1 ? now + 60_000 : now + days(intervals[rating]);
    // Three successful recalls and a long interval graduate a card permanently.
    if (card.successStreak >= 3 && card.stability >= 21) card.retired = true;
    reviews.push({ cardId: card.id, rating, time: now, responseMs });
    return intervals[rating];
  }

  function formatInterval(dayValue) {
    if (dayValue < 1 / 24) return `${Math.max(1, Math.round(dayValue * 1440))} min`;
    if (dayValue < 1) return `${Math.round(dayValue * 24)} hr`;
    if (dayValue < 30) return `${Math.round(dayValue)} day${Math.round(dayValue) === 1 ? "" : "s"}`;
    return `${Math.round(dayValue / 30)} mo`;
  }

  window.SceneStudyScheduler = { DAY, intervalPreview, rateBySpeed, schedule, formatInterval };
})();
