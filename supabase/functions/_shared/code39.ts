// Code 39 barcode data, shared by the page and the email function: enough for pass numbers like "TT-7K3Q-92MX" (capitals, digits and hyphen).
// Each character is nine elements (bar, space, bar, …), three of them wide; 'n' = narrow, 'w' = wide.
export const CODE39: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '*': 'nwnnwnwnn',
};

/** The bar widths (in module units) of "*text*", alternating bar, space, bar… with a narrow gap between characters. */
export function code39Widths(text: string, wide = 3): number[] {
  const out: number[] = [];
  const chars = ('*' + text.toUpperCase() + '*').split('');
  chars.forEach((ch, ci) => {
    const pat = CODE39[ch];
    if (!pat) throw new Error('Code 39 cannot encode "' + ch + '"');
    [...pat].forEach((w) => out.push(w === 'w' ? wide : 1));
    if (ci < chars.length - 1) out.push(1); // inter-character gap (a space)
  });
  return out;
}

