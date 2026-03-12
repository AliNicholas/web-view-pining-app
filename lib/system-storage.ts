import AsyncStorage from '@react-native-async-storage/async-storage';

import type { SystemItem } from '@/types/system';

const STORAGE_KEY = '@asm-digital-app/systems';
const SYSTEM_COLORS = ['#2563eb', '#0f766e', '#7c3aed', '#db2777', '#ea580c', '#0891b2'];

export async function getStoredSystems(): Promise<SystemItem[]> {
  try {
    const storedValue = await AsyncStorage.getItem(STORAGE_KEY);

    if (!storedValue) {
      return [];
    }

    const parsedValue: unknown = JSON.parse(storedValue);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue.filter(isSystemItem);
  } catch {
    return [];
  }
}

export async function saveStoredSystems(systems: SystemItem[]) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(systems));
}

export async function getStoredSystemById(id: string) {
  const systems = await getStoredSystems();
  return systems.find((system) => system.id === id) ?? null;
}

export function createSystemItem(name: string, url: string, iconDataUri?: string | null): SystemItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim(),
    url: normalizeSystemUrl(url),
    createdAt: new Date().toISOString(),
    iconDataUri: iconDataUri ?? null,
  };
}

export function normalizeSystemUrl(rawUrl: string) {
  const trimmedUrl = rawUrl.trim();

  if (!trimmedUrl) {
    throw new Error('URL wajib diisi.');
  }

  const normalizedUrl = hasProtocol(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(normalizedUrl);
  } catch {
    throw new Error('Masukkan URL yang valid, misalnya https://erp.perusahaan.com');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('URL hanya mendukung protokol http atau https.');
  }

  return parsedUrl.toString();
}

export function extractSystemUrlFromQrData(rawValue: string) {
  const trimmedValue = rawValue.trim();

  if (!trimmedValue) {
    throw new Error('QR tidak berisi URL.');
  }

  const mebkmMatch = trimmedValue.match(/URL:([^;]+)/i)?.[1];
  const urlSchemeMatch = trimmedValue.match(/https?:\/\/[^\s;]+/i)?.[0];
  const domainMatch = trimmedValue.match(/(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s;]*)?/i)?.[0];
  const qrUrlToMatch = trimmedValue.match(/^URLTO:(?:[^:]*:)?(.+)$/i)?.[1];

  const candidates = [
    trimmedValue,
    mebkmMatch,
    urlSchemeMatch,
    domainMatch,
    qrUrlToMatch,
    ...trimmedValue.split(/\s+/),
  ]
    .filter((candidate): candidate is string => Boolean(candidate))
    .map(cleanUrlCandidate)
    .filter(Boolean);

  for (const candidate of new Set(candidates)) {
    try {
      return normalizeSystemUrl(candidate);
    } catch {
      continue;
    }
  }

  throw new Error('QR tidak berisi URL yang valid.');
}

export function getSystemInitials(name: string) {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (words.length === 0) {
    return 'WS';
  }

  return words.map((word) => word[0]?.toUpperCase() ?? '').join('');
}

export function getSystemColor(seed: string) {
  const hash = seed.split('').reduce((total, character) => total + character.charCodeAt(0), 0);
  return SYSTEM_COLORS[hash % SYSTEM_COLORS.length];
}

function cleanUrlCandidate(candidate: string) {
  return candidate.trim().replace(/^URL:/i, '').replace(/[),.;]+$/, '');
}

function hasProtocol(url: string) {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
}

function isSystemItem(value: unknown): value is SystemItem {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const item = value as Partial<SystemItem>;

  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.url === 'string' &&
    typeof item.createdAt === 'string' &&
    (typeof item.iconDataUri === 'string' || item.iconDataUri == null)
  );
}
