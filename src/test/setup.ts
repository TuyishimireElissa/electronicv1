import '@testing-library/jest-dom/vitest';

// jsdom does not implement these browser APIs. The application uses them only
// for optional conveniences, so small deterministic stubs keep UI tests real.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

class StorageMock {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
}

Object.defineProperty(window, 'localStorage', { value: new StorageMock() });
Object.defineProperty(window, 'URL', { value: { ...window.URL, createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined } });
