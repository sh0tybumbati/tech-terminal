import { describe, expect, it } from 'vitest';
import { DEFAULT_QUICK, fillQuick, parseQuick } from '../src/quick';

const v = { name: 'Maria', phone: 'Apple iPhone 15 128 GB', price: '₱32,000', battery: '91%' };
describe('quick replies', () => {
  it('fills in the customer and phone', () => {
    expect(fillQuick('Hi {name}! The {phone} is {price}, battery {battery}.', v)).toBe('Hi Maria! The Apple iPhone 15 128 GB is ₱32,000, battery 91%.');
    expect(fillQuick('no placeholders', v)).toBe('no placeholders');
  });
  it('standard replies only use known placeholders', () => {
    for (const [, text] of DEFAULT_QUICK) expect(fillQuick(text, v)).not.toMatch(/[{}]/);
  });
  it('parses "Label | message" lines and drops bad ones', () => {
    const q = parseQuick('Hello | Hi {name}!\nno separator\n | missing label\nBye |\nLong | one | two');
    expect(q).toEqual([['Hello', 'Hi {name}!'], ['Long', 'one | two']]);
  });
  it('caps the list and the label length', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `L${i} | text ${i}`).join('\n');
    expect(parseQuick(lines)).toHaveLength(12);
    expect(parseQuick('x'.repeat(40) + ' | t')[0][0]).toHaveLength(24);
  });
});
