import type { CatSkinConfig } from './catSkins';
import type { DeskLook } from './customDeskSkins';

/** 投稿类型：宠物皮肤 / 配饰 / 键鼠。配饰和键鼠各自独立审核、独立上架。 */
export type SubmissionKind = 'skin' | 'accessory' | 'desk';

/**
 * 「我的投稿」本地投稿库。
 *
 * 工坊没有后端（也不接 Supabase），投稿先落在本机 IndexedDB：一条记录 = 一份 `.kspet` 文本 + 卡片元信息。
 * 这样刷新、重开都不丢，广场页可以应用 / 下载 / 删除；以后接线上仓库时把这一层换掉即可。
 */

const DB_NAME = 'keyshiba-workshop';
const DB_VERSION = 2;
const STORE = 'submissions';
const ACC_STORE = 'accessories';

export interface SubmissionRecord {
  id: string;
  title: string;
  author: string;
  tags: string[];
  createdAt: string;
  /** 序列化后的 .kspet 文本（与「保存宠物」下载的内容一致）。 */
  kspet: string;
  /** 卡片缩略图用，避免为每条投稿存一张 PNG。 */
  skin: CatSkinConfig;
  accessoryCount: number;
  /** 投稿到 GitHub 后的 Issue 链接；用户贴回来后可在「我的投稿」直接跳转看审核进度。 */
  issueUrl?: string;
  /** 一句话简介，投稿包与 Issue 表单共用。 */
  description?: string;
  /** 投稿类型；老记录没有该字段，按宠物皮肤处理。 */
  kind?: SubmissionKind;
  /** 配饰投稿：不带前缀的 base64 PNG，用于「我的投稿」缩略图与再次试戴。 */
  accessoryPng?: string;
  /** 配饰投稿：挂载位置。 */
  accessoryAnchor?: string;
  /** 键鼠投稿：配色方案，用于「我的投稿」缩略图与再次换上。 */
  deskLook?: DeskLook;
  /** 只贴了 Issue 链接做状态追踪，本机没有作品数据；卡片上不显示「换上/下载」。 */
  trackingOnly?: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('这个浏览器不支持本地投稿库'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(ACC_STORE)) {
        db.createObjectStore(ACC_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('打不开本地投稿库'));
  });
  return dbPromise;
}

function runRequest<T>(store: IDBObjectStore, request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('本地投稿库读写失败'));
  });
}

export async function listSubmissions(): Promise<SubmissionRecord[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const rows = await runRequest<SubmissionRecord[]>(store, store.getAll());
    return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch {
    return [];
  }
}

export async function addSubmission(record: SubmissionRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  await runRequest(tx.objectStore(STORE), tx.objectStore(STORE).put(record));
}

export async function deleteSubmission(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  await runRequest(tx.objectStore(STORE), tx.objectStore(STORE).delete(id));
}

export interface CustomAccessoryRecord {
  id: string;
  title: string;
  /** 不带前缀的 base64 PNG。 */
  png: string;
  anchor: string;
}

/** 自制饰品图库：上传过的 PNG 留一份，刷新后还能继续戴。 */
export async function listCustomAccessories(): Promise<CustomAccessoryRecord[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(ACC_STORE, 'readonly');
    const store = tx.objectStore(ACC_STORE);
    const rows = await runRequest<CustomAccessoryRecord[]>(store, store.getAll());
    return rows.sort((a, b) => (a.id < b.id ? 1 : -1));
  } catch {
    return [];
  }
}

export async function saveCustomAccessory(record: CustomAccessoryRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(ACC_STORE, 'readwrite');
  await runRequest(tx.objectStore(ACC_STORE), tx.objectStore(ACC_STORE).put(record));
}

export async function deleteCustomAccessory(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(ACC_STORE, 'readwrite');
  await runRequest(tx.objectStore(ACC_STORE), tx.objectStore(ACC_STORE).delete(id));
}
