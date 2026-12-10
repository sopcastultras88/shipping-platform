import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";

// Адаптер хранилища: локальная реализация, позже заменяется на S3 без изменения модуля.
export interface StorageAdapter {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
}

export class LocalStorage implements StorageAdapter {
  constructor(private readonly root: string) {}
  private full(key: string): string {
    const safe = key.replace(/\.\./g, "").replace(/^\/+/, "");
    return path.join(this.root, safe);
  }
  async put(key: string, data: Buffer): Promise<void> {
    const file = this.full(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }
  async get(key: string): Promise<Buffer> {
    return readFile(this.full(key));
  }
  async exists(key: string): Promise<boolean> {
    try { await stat(this.full(key)); return true; } catch { return false; }
  }
}

export function storageFromEnv(): StorageAdapter {
  const root = process.env.STORAGE_DIR ?? path.resolve(process.cwd(), "data", "storage");
  return new LocalStorage(root);
}