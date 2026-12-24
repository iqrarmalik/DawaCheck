// Typo-tolerant matching for autocomplete (FR-01).
// Uses Damerau-Levenshtein distance (insert, delete, substitute, swap adjacent letters).

export const normalize = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

export function editDistance(a, b, limit = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
    if (rowMin > limit) return limit + 1;
  }
  return prev[b.length];
}

/**
 * Scores how well `query` matches `text` (higher is better, 0 = no match).
 * Exact/prefix/substring matches score highest; otherwise each word of the text
 * (and its prefix of the same length as the query) is compared by edit distance.
 */
export function matchScore(query, text) {
  const qn = normalize(query);
  const tn = normalize(text);
  if (!qn || !tn) return 0;
  if (tn === qn) return 100;
  if (tn.startsWith(qn)) return 90;
  if (tn.split(' ').some((w) => w.startsWith(qn))) return 80;
  if (tn.includes(qn)) return 70;
  const allowed = qn.length <= 4 ? 1 : qn.length <= 7 ? 2 : 3;
  let best = Infinity;
  for (const word of [tn, ...tn.split(' ')]) {
    best = Math.min(best, editDistance(qn, word, allowed));
    if (word.length > qn.length) best = Math.min(best, editDistance(qn, word.slice(0, qn.length), allowed));
  }
  return best <= allowed ? 60 - best * 10 : 0;
}
