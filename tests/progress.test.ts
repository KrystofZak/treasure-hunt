import { describe, expect, it } from 'vitest';
import { clearProgress, loadProgress, newProgress, saveProgress } from '../src/lib/progress.ts';

class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

const place = { name: 'Café', note: '', lat: 50, lng: 14, nextRiddle: 'r2', nextHint: 'drink' };

describe('progress', () => {
  it('starts empty', () => {
    expect(loadProgress('hunt-1', new MemoryStorage())).toEqual(newProgress('hunt-1'));
  });

  it('survives a save and load', () => {
    const storage = new MemoryStorage();
    saveProgress({ huntId: 'hunt-1', unlocked: [place], finished: true }, storage);
    expect(loadProgress('hunt-1', storage)).toEqual({ huntId: 'hunt-1', unlocked: [place], finished: true });
  });

  it('keeps hunts apart', () => {
    const storage = new MemoryStorage();
    saveProgress({ huntId: 'hunt-1', unlocked: [place], finished: false }, storage);
    expect(loadProgress('hunt-2', storage).unlocked).toEqual([]);
  });

  it('starts over when the stored data is broken', () => {
    const storage = new MemoryStorage();
    storage.setItem('treasure-hunt:progress:hunt-1', '{not json');
    expect(loadProgress('hunt-1', storage)).toEqual(newProgress('hunt-1'));
    storage.setItem('treasure-hunt:progress:hunt-1', JSON.stringify({ huntId: 'hunt-1', unlocked: [{ name: 1 }] }));
    expect(loadProgress('hunt-1', storage)).toEqual(newProgress('hunt-1'));
  });

  it('can be cleared', () => {
    const storage = new MemoryStorage();
    saveProgress({ huntId: 'hunt-1', unlocked: [place], finished: false }, storage);
    clearProgress('hunt-1', storage);
    expect(loadProgress('hunt-1', storage).unlocked).toEqual([]);
  });
});
