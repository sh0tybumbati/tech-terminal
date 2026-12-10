import { describe, it, expect } from 'vitest';
import { cropRect, fitWithin, moveItem, photoExt, photoLimits } from '../src/photo';

describe('photo maths', () => {
  it('shrinks to the longest side and never enlarges', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ w: 1280, h: 960 });
    expect(fitWithin(3000, 4000, 1280)).toEqual({ w: 960, h: 1280 });
    expect(fitWithin(500, 400, 1280)).toEqual({ w: 500, h: 400 });
    expect(fitWithin(1, 5000, 1280).w).toBeGreaterThanOrEqual(1);
  });
  it('keeps the whole picture when the shape is free and zoom is 1', () => {
    expect(cropRect(400, 300, null, 1, 0.5, 0.5)).toEqual({ x: 0, y: 0, w: 400, h: 300 });
  });
  it('cuts the largest square from a wide picture, centred by default', () => {
    expect(cropRect(400, 300, 1, 1, 0.5, 0.5)).toEqual({ x: 50, y: 0, w: 300, h: 300 });
    expect(cropRect(300, 400, 1, 1, 0.5, 0.5)).toEqual({ x: 0, y: 50, w: 300, h: 300 });
  });
  it('zooms in and pans, but never leaves the picture', () => {
    const r = cropRect(400, 300, null, 2, 0.5, 0.5);
    expect(r).toEqual({ x: 100, y: 75, w: 200, h: 150 });
    expect(cropRect(400, 300, null, 2, 0, 0)).toMatchObject({ x: 0, y: 0 });
    expect(cropRect(400, 300, null, 2, 1, 1)).toMatchObject({ x: 200, y: 150 });
    expect(cropRect(400, 300, null, 99, 5, -5).w).toBe(50); // zoom is capped at 8
  });
  it('survives odd input', () => {
    const r = cropRect(400, 300, 4 / 3, NaN, NaN, NaN);
    expect(r.w).toBeCloseTo(400); expect(r.h).toBeCloseTo(300);
  });
  it('moves a photo to a new place and ignores bad moves', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], -1, 0)).toEqual(['a', 'b']);
  });
  it('names stored files by type and gives the live store bigger limits', () => {
    expect(photoExt('image/webp')).toBe('webp'); expect(photoExt('image/jpeg')).toBe('jpg'); expect(photoExt('image/png')).toBe('png');
    expect(photoLimits(true).edge).toBeGreaterThan(photoLimits(false).edge);
  });
});
