(function () {
  "use strict";

  function create(options) {
    let queue = [];
    let index = 0;
    let phase = "recall";
    let knewIt = false;
    let startedAt = 0;

    const el = id => document.getElementById(id);

    function start() {
      queue = options.getDueCards();
      index = 0;
      render();
    }

    function render() {
      const card = queue[index];
      const empty = !card;
      el("studyStage").style.display = empty ? "none" : "block";
      el("emptyStudy").classList.toggle("show", empty);
      if (empty) {
        options.onComplete();
        return;
      }

      phase = "recall";
      knewIt = false;
      startedAt = performance.now();
      el("cardPhrase").textContent = card.phrase;
      el("cardContext").textContent = card.context || "English phrase";
      el("cardScene").textContent = options.getDeckName().toUpperCase();
      el("studyProgressText").textContent = `${index + 1} of ${queue.length}`;
      el("studyProgressBar").style.width = `${index / Math.max(1, queue.length) * 100}%`;
      el("fastPrompt").textContent = "Do you know its Chinese meaning?";
      el("fastNegative").textContent = "Not yet";
      el("fastPositive").textContent = "Yes, I know";
      el("fastReveal").classList.remove("show");
      el("fastResult").textContent = "";
      el("feedbackVocabulary").className = "phrase-breakdown";
      el("feedbackVocabulary").innerHTML = "";
      el("quizHint").textContent = "Answer from memory before revealing it";
      options.speak();
    }

    function reveal(knows) {
      const card = queue[index];
      knewIt = knows;
      phase = "confirm";
      el("chineseMeaning").textContent = options.getChineseMeaning(card) || "暂时没有中文释义";
      el("fastReveal").classList.add("show");
      el("fastPrompt").textContent = "Was your answer correct?";
      el("fastNegative").textContent = "No, I was wrong";
      el("fastPositive").textContent = "Yes, correct";
      el("quizHint").textContent = knewIt && !card.reps
        ? "确认已会后，这张卡片将移出待学词库，不再复习"
        : "Confirm honestly—the app will choose the next review time";
      const feedback = el("feedbackVocabulary");
      const blocks = [];
      const correction = options.getCorrection(card);
      if (correction) blocks.push(options.renderCorrection(correction));
      const vocabulary = options.getVocabulary(card);
      if (vocabulary.length) blocks.push(...vocabulary.map(options.renderVocabulary));
      if (blocks.length) {
        feedback.innerHTML = blocks.join("");
        feedback.classList.add("show");
      }
    }

    function finish(wasCorrect) {
      const card = queue[index];
      const elapsed = Math.round(performance.now() - startedAt);
      const successfulRecall = knewIt && wasCorrect;
      const alreadyKnown = successfulRecall && !card.reps;
      const rating = successfulRecall
        ? options.rateBySpeed(card, elapsed)
        : 1;
      const interval = options.schedule(card, rating, elapsed);
      if (alreadyKnown) {
        options.retire(card);
        queue = queue.filter((item, position) => position <= index || item.id !== card.id);
      }
      if (!successfulRecall) {
        const insertAt = Math.min(queue.length, index + 3);
        queue.splice(insertAt, 0, card);
      }
      el("fastResult").textContent = successfulRecall
        ? `Strong recall · next in ${options.formatInterval(interval)}`
        : "We’ll show this again soon";
      index += 1;
      options.onReviewed();
      render();
    }

    function answer(isPositive) {
      if (!queue[index]) return;
      if (phase === "recall") reveal(isPositive);
      else finish(isPositive);
    }

    return { start, answer, replay: options.speak, getCurrentCard: () => queue[index] || null };
  }

  window.SceneStudyFastReview = { create };
})();
