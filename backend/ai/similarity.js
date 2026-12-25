const Complaint = require("../models/complaint");

const STOPWORDS = new Set(
  ("a an and are as at be been but by can could did do does for from get got had has have he her him his how i if in is it its " +
    "just me my no not of on or our out she so some that the their them then there they this to up us was we were what when which " +
    "who will with would you your please very still been also am im ive dont").split(" ")
);

const MAX_CANDIDATES = 40;
const MIN_SCORE = 0.35;

const stem = (word) => word.replace(/(?:ing|ed|es|s|ly)$/, "");

const keywords = (text) =>
  (text.toLowerCase().replace(/['’]/g, "").match(/[a-z0-9]{2,}/g) || []).filter(
    (word) => !STOPWORDS.has(word)
  );

const tokenize = (text) => keywords(text).map((word) => (word.length > 4 ? stem(word) : word));

function termCounts(text) {
  const counts = new Map();
  for (const token of tokenize(text)) counts.set(token, (counts.get(token) || 0) + 1);
  return counts;
}

// Cosine similarity, where words that appear in few of the candidates weigh more.
function scoreAll(text, documents) {
  const target = termCounts(text);
  const vectors = documents.map(termCounts);
  const all = [target, ...vectors];
  const frequency = new Map();
  for (const vector of all) {
    for (const term of vector.keys()) frequency.set(term, (frequency.get(term) || 0) + 1);
  }
  const weigh = (vector) => {
    const weighted = new Map();
    let sum = 0;
    for (const [term, n] of vector) {
      const value = (1 + Math.log(n)) * Math.log(1 + all.length / frequency.get(term));
      weighted.set(term, value);
      sum += value * value;
    }
    return { weighted, norm: Math.sqrt(sum) || 1 };
  };
  const a = weigh(target);
  return vectors.map((vector) => {
    const b = weigh(vector);
    let dot = 0;
    for (const [term, value] of a.weighted) dot += value * (b.weighted.get(term) || 0);
    return dot / (a.norm * b.norm);
  });
}

async function findSimilar({ subject, text, excludeId = null }) {
  const terms = [...new Set(keywords(`${subject} ${text}`))].slice(0, 30).join(" ");
  if (!terms) return [];

  const candidates = await Complaint.find(
    { $text: { $search: terms }, ...(excludeId && { _id: { $ne: excludeId } }) },
    { reference: 1, subject: 1, text: 1, score: { $meta: "textScore" } }
  )
    .sort({ score: { $meta: "textScore" } })
    .limit(MAX_CANDIDATES)
    .lean();

  const scores = scoreAll(
    `${subject} ${text}`,
    candidates.map((item) => `${item.subject} ${item.text}`)
  );

  return candidates
    .map((item, index) => ({
      complaint: item._id,
      reference: item.reference,
      subject: item.subject,
      score: Math.round(scores[index] * 100) / 100,
    }))
    .filter((item) => item.score >= MIN_SCORE)
    .sort((x, y) => y.score - x.score)
    .slice(0, 5);
}

module.exports = { findSimilar, scoreAll };
