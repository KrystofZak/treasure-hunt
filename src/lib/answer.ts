/**
 * Turns an answer into the form used as the unlock key.
 * Case, spaces, punctuation and accents are ignored, so "Kryštof's café!"
 * and "krystofs cafe" match.
 */
export function normalizeAnswer(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Splits an "also accept" field ("roses, red rose") into separate answers. */
export function splitAlternatives(input: string): string[] {
  return input
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/** The main answer plus alternatives, normalized and without duplicates. */
export function acceptedAnswers(answer: string, alsoAccept: string): string[] {
  const all = [answer, ...splitAlternatives(alsoAccept)].map(normalizeAnswer);
  return [...new Set(all.filter((a) => a.length > 0))];
}
