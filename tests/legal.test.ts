import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const page = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');

describe('public legal pages', () => {
  for (const name of ['privacy.html', 'data-deletion.html']) {
    it(`${name} has a real contact address (no leftover placeholder)`, () => {
      const html = page(name);
      expect(html).not.toContain('CONTACT_EMAIL_HERE');
      expect(html).toMatch(/mailto:[^"@\s]+@[^"\s]+\.[a-z]{2,}/i);
    });
  }
  it('the privacy policy covers the things Meta and Google check for', () => {
    const html = page('privacy.html');
    for (const s of ['What we collect', 'Who else handles your data', 'How long we keep it', 'Supabase', 'Facebook', 'Google', 'Delete my profile']) expect(html).toContain(s);
  });
  it('the data-deletion page gives instructions for Facebook and Google sign-ins', () => {
    const html = page('data-deletion.html');
    expect(html).toContain('Delete my profile');
    expect(html).toContain('Apps and websites');
    expect(html).toContain('myaccount.google.com');
  });
  it('the pages link to each other', () => {
    expect(page('privacy.html')).toContain('data-deletion.html');
    expect(page('data-deletion.html')).toContain('privacy.html');
  });
});
