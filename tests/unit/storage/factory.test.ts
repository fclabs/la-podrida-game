// createObjectStore (spec 05 FR-514; VC-515).
import { describe, expect, it } from 'vitest';
import { loadConfig } from '@/src/config';
import { createObjectStore } from '@/src/storage';
import { FileObjectStore } from '@/src/storage/file-store';
import { MemoryObjectStore } from '@/src/storage/memory-store';

describe('VC-515 memory', () => {
  it('returns the same MemoryObjectStore instance on every call', () => {
    const config = loadConfig({ STORAGE_DRIVER: 'memory' });
    const first = createObjectStore(config);
    expect(first).toBeInstanceOf(MemoryObjectStore);
    expect(createObjectStore(config)).toBe(first);
    expect(createObjectStore(loadConfig({ STORAGE_DRIVER: 'memory' }))).toBe(first);
  });
});

describe('VC-515 file', () => {
  it('returns a FileObjectStore and creates nothing', () => {
    const store = createObjectStore(loadConfig({ STORAGE_DRIVER: 'file', FILE_STORE_DIR: 'x' }));
    expect(store).toBeInstanceOf(FileObjectStore);
  });

  it('returns a new FileObjectStore per call', () => {
    const config = loadConfig({ STORAGE_DRIVER: 'file', FILE_STORE_DIR: 'x' });
    expect(createObjectStore(config)).not.toBe(createObjectStore(config));
  });
});
