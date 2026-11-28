/**
 * Service for PokéLar ARCHIVE Module
 * Connects to Google Drive API to load the campaign folder ("Campagna PokeRole"),
 * discovers player subfolders (e.g. "Mogio Giogio", "Rallo Zefir", "Cyfia", "xxx"),
 * and fetches the player's personal PDF and PNG/image files according to the connected sheet name.
 */

export const DEFAULT_CAMPAIGN_FOLDER_ID = '1XULp8bvItZGekiVrvfTGLt1ajW3JTXRn';
export const DEFAULT_CAMPAIGN_FOLDER_URL = 'https://drive.google.com/drive/u/0/folders/1XULp8bvItZGekiVrvfTGLt1ajW3JTXRn';

const ARCHIVE_FOLDER_KEY = 'pokelar_archive_campaign_folder_id';

export interface DriveFolder {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export type ArchiveFileCategory = 'pdf' | 'image' | 'doc' | 'other';

export interface DriveArchiveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  sizeBytes?: number;
  modifiedTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
  category: ArchiveFileCategory;
}

/**
 * Extracts a Google Drive Folder ID from a full Drive URL or returns the clean ID
 */
export function extractFolderId(rawInput: string | null | undefined): string {
  if (!rawInput) return DEFAULT_CAMPAIGN_FOLDER_ID;
  const trimmed = rawInput.trim();

  // If it's a URL like https://drive.google.com/drive/folders/1XULp8bvItZGekiVrvfTGLt1ajW3JTXRn
  // or https://drive.google.com/drive/u/0/folders/1XULp8bvItZGekiVrvfTGLt1ajW3JTXRn
  const match = trimmed.match(/folders\/([a-zA-Z0-9_-]+)/i);
  if (match && match[1]) {
    return match[1];
  }

  // If it's an ID parameter like id=1XULp8bvItZGekiVrvfTGLt1ajW3JTXRn
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idParamMatch && idParamMatch[1]) {
    return idParamMatch[1];
  }

  return trimmed;
}

/**
 * Gets the configured Campaign Folder ID from localStorage or fallback to default
 */
export function getCampaignFolderId(): string {
  const saved = localStorage.getItem(ARCHIVE_FOLDER_KEY);
  if (saved && saved.trim()) {
    return extractFolderId(saved);
  }
  return DEFAULT_CAMPAIGN_FOLDER_ID;
}

/**
 * Saves a custom Campaign Folder ID / URL to localStorage
 */
export function setCampaignFolderId(folderInput: string): void {
  const cleanId = extractFolderId(folderInput);
  localStorage.setItem(ARCHIVE_FOLDER_KEY, cleanId);
}

/**
 * Resets the Campaign Folder ID to default
 */
export function resetCampaignFolderId(): void {
  localStorage.removeItem(ARCHIVE_FOLDER_KEY);
}

/**
 * Determines file category from MIME type and filename
 */
export function getFileCategory(mimeType: string, name: string): ArchiveFileCategory {
  const lowerName = name.toLowerCase();
  if (mimeType.includes('pdf') || lowerName.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mimeType.startsWith('image/') ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.webp') ||
    lowerName.endsWith('.gif') ||
    lowerName.endsWith('.svg')
  ) {
    return 'image';
  }
  if (
    mimeType.includes('document') ||
    mimeType.includes('word') ||
    mimeType.includes('text') ||
    lowerName.endsWith('.doc') ||
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md')
  ) {
    return 'doc';
  }
  return 'other';
}

/**
 * Formats byte size into human-readable text
 */
export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes === 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Normalizes a player/TRNR name or sheet title for flexible matching
 * Examples:
 * - "Mogio Giogio" -> "mogio giogio"
 * - "Cyfia Odhio" -> "cyfia odhio"
 * - "RALLO ZEFIR [PKMN]" -> "rallo zefir"
 * - "Scheda Cyfia Odhio - Pokelar" -> "cyfia odhio"
 */
export function normalizePlayerName(name: string): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\[.*?\]/g, '') // remove brackets like [PKMN]
    .replace(/\(.*?\)/g, '') // remove parentheses
    .replace(/\b(scheda|foglio|pokelar|allenatore|trainer|trnr|pg|personaggio|campagna|di)\b/gi, ' ')
    .replace(/[-_:./]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERIC_TRAINER_NAMES = new Set(['allenatore', 'trainer', 'giocatore', 'player', 'trnr', '']);

/**
 * Checks whether a folder name likely matches via exact raw or exact normalized comparison
 */
function findExactOrNormalizedFolderMatch(
  folders: DriveFolder[],
  candidateName: string
): DriveFolder | null {
  const rawClean = candidateName.trim().toLowerCase();
  const normalizedInput = normalizePlayerName(candidateName);
  if (!rawClean && !normalizedInput) return null;

  // 1. Exact raw match
  const exact = folders.find((f) => f.name.trim().toLowerCase() === rawClean);
  if (exact) return exact;

  // 2. Exact match after normalization (including accent-insensitive)
  if (normalizedInput) {
    const normalizedMatch = folders.find((f) => normalizePlayerName(f.name) === normalizedInput);
    if (normalizedMatch) return normalizedMatch;
  }

  return null;
}

/**
 * Finds the folder that matches the player / TRNR / spreadsheet name
 */
export function findMatchingPlayerFolder(
  folders: DriveFolder[],
  sheetTitleOrPlayerName: string
): DriveFolder | null {
  if (!sheetTitleOrPlayerName || folders.length === 0) return null;

  // 1 & 2. Exact raw or normalized match
  const exactOrNorm = findExactOrNormalizedFolderMatch(folders, sheetTitleOrPlayerName);
  if (exactOrNorm) return exactOrNorm;

  const normalizedInput = normalizePlayerName(sheetTitleOrPlayerName);

  // 3. Substring inclusion in either direction (pick closest/longest match)
  if (normalizedInput.length >= 3) {
    const substringMatches = folders
      .filter((f) => {
        const fNorm = normalizePlayerName(f.name);
        return (
          (fNorm.length >= 3 && normalizedInput.includes(fNorm)) ||
          (fNorm.length >= 3 && fNorm.includes(normalizedInput))
        );
      })
      .sort((a, b) => normalizePlayerName(b.name).length - normalizePlayerName(a.name).length);

    if (substringMatches.length > 0) return substringMatches[0];
  }

  // 4. Scored word-by-word token overlap (e.g. "Cyfia Odhio", "Everett Silvercrest")
  const inputWords = normalizedInput.split(' ').filter((w) => w.length >= 3);
  if (inputWords.length > 0) {
    let bestFolder: DriveFolder | null = null;
    let bestScore = 0;

    for (const f of folders) {
      const folderWords = normalizePlayerName(f.name).split(' ').filter((w) => w.length >= 3);
      const overlapCount = inputWords.filter((iw) => folderWords.includes(iw)).length;
      if (overlapCount > bestScore) {
        bestScore = overlapCount;
        bestFolder = f;
      }
    }

    if (bestFolder && bestScore > 0) {
      return bestFolder;
    }
  }

  return null;
}

/**
 * Finds the best matching subfolder across prioritized TRNR / Sheet identifiers
 * (e.g. [trainerStatus.name, spreadsheetTitle]).
 * Performs exact/normalized passes across all candidates before fuzzy/token passes.
 */
export function findMatchingFolderForTrainer(
  folders: DriveFolder[],
  candidates: Array<string | null | undefined>
): DriveFolder | null {
  if (folders.length === 0) return null;

  const cleanCandidates = candidates
    .map((c) => (c ? String(c).trim() : ''))
    .filter((c) => c.length > 0 && !GENERIC_TRAINER_NAMES.has(normalizePlayerName(c)));

  if (cleanCandidates.length === 0) return null;

  // Pass 1: Exact or normalized match across prioritized candidates
  for (const candidate of cleanCandidates) {
    const match = findExactOrNormalizedFolderMatch(folders, candidate);
    if (match) return match;
  }

  // Pass 2: Substring / scored token overlap match across prioritized candidates
  for (const candidate of cleanCandidates) {
    const match = findMatchingPlayerFolder(folders, candidate);
    if (match) return match;
  }

  return null;
}

/**
 * Fetches subfolders inside a Google Drive folder (defaults to Campaign root)
 */
export async function fetchCampaignSubfolders(
  accessToken: string,
  campaignFolderId?: string
): Promise<DriveFolder[]> {
  const targetFolderId = campaignFolderId ? extractFolderId(campaignFolderId) : getCampaignFolderId();
  if (!accessToken || !targetFolderId) return [];

  // Query: subfolders inside the target folder, not trashed
  const query = `'${targetFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&fields=files(id,name,modifiedTime,webViewLink)&orderBy=name&pageSize=100`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    const message = errorData?.error?.message || `Errore lettura cartella Campagna Drive (${res.status})`;
    console.warn('Google Drive fetchCampaignSubfolders error:', message);
    throw new Error(message);
  }

  const data = await res.json();
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime,
    webViewLink: f.webViewLink,
  }));
}

/**
 * Locates the "ARCHIVE" subfolder inside the Campaign Google Drive folder
 * ("Campagna Pokerole" -> "ARCHIVE"), or recognizes if the configured root itself is "ARCHIVE".
 */
export async function findArchiveRootFolder(
  accessToken: string,
  campaignFolderId?: string
): Promise<{ archiveFolder: DriveFolder | null; campaignSubfolders: DriveFolder[] }> {
  const rootId = campaignFolderId ? extractFolderId(campaignFolderId) : getCampaignFolderId();
  if (!accessToken || !rootId) {
    return { archiveFolder: null, campaignSubfolders: [] };
  }

  const rootSubfolders = await fetchCampaignSubfolders(accessToken, rootId);

  // 1. Exact case-insensitive match for "ARCHIVE" inside Campaign folder
  let archiveFolder =
    rootSubfolders.find((f) => f.name.trim().toUpperCase() === 'ARCHIVE') ||
    rootSubfolders.find((f) => {
      const n = f.name.trim().toLowerCase();
      return n === 'archivio' || n.includes('archive');
    }) ||
    null;

  // 2. If not found inside root, check if the configured folder itself is named ARCHIVE
  if (!archiveFolder) {
    try {
      const meta = await getFolderMetadata(accessToken, rootId);
      if (meta.name && meta.name.trim().toUpperCase() === 'ARCHIVE') {
        archiveFolder = meta;
      }
    } catch {
      // Ignore metadata lookup error
    }
  }

  return { archiveFolder, campaignSubfolders: rootSubfolders };
}

/**
 * Fetches player/TRNR subfolders from "Campagna Pokerole / ARCHIVE".
 * Falls back to campaign root subfolders (excluding Pokelar/Archive) if ARCHIVE folder doesn't exist.
 */
export async function fetchArchivePlayerFolders(
  accessToken: string,
  campaignFolderId?: string
): Promise<{
  archiveFolder: DriveFolder | null;
  folders: DriveFolder[];
  campaignRootFolders: DriveFolder[];
  source: 'archive_subfolder' | 'campaign_root';
}> {
  if (!accessToken) {
    return { archiveFolder: null, folders: [], campaignRootFolders: [], source: 'archive_subfolder' };
  }

  const { archiveFolder, campaignSubfolders } = await findArchiveRootFolder(
    accessToken,
    campaignFolderId
  );

  const nonSystemRootFolders = campaignSubfolders.filter((f) => {
    const n = f.name.trim().toLowerCase();
    return n !== 'pokelar' && n !== 'pokélar' && n !== 'archive';
  });

  if (archiveFolder) {
    const archiveChildren = await fetchCampaignSubfolders(accessToken, archiveFolder.id);
    return {
      archiveFolder,
      folders: archiveChildren,
      campaignRootFolders: nonSystemRootFolders,
      source: 'archive_subfolder',
    };
  }

  return {
    archiveFolder: null,
    folders: nonSystemRootFolders,
    campaignRootFolders: nonSystemRootFolders,
    source: 'campaign_root',
  };
}

/**
 * Fetches all files (PDF, PNG, etc.) inside a player's subfolder
 */
export async function fetchFolderFiles(
  accessToken: string,
  folderId: string
): Promise<DriveArchiveFile[]> {
  if (!accessToken || !folderId) return [];

  // Query: all non-folder files inside this folder, not trashed
  const query = `'${folderId}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`;
  const fields =
    'files(id,name,mimeType,size,modifiedTime,webViewLink,webContentLink,thumbnailLink,iconLink)';
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&fields=${encodeURIComponent(fields)}&orderBy=modifiedTime desc&pageSize=100`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    const message = errorData?.error?.message || `Errore lettura file archivio (${res.status})`;
    console.warn('Google Drive fetchFolderFiles error:', message);
    throw new Error(message);
  }

  const data = await res.json();
  return (data.files || []).map((f: any) => {
    const sizeBytes = f.size ? parseInt(f.size, 10) : undefined;
    const category = getFileCategory(f.mimeType || '', f.name || '');
    return {
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      sizeBytes,
      size: formatFileSize(sizeBytes),
      modifiedTime: f.modifiedTime,
      webViewLink: f.webViewLink,
      webContentLink: f.webContentLink,
      thumbnailLink: f.thumbnailLink,
      iconLink: f.iconLink,
      category,
    };
  });
}

/**
 * Fetches metadata of a specific Google Drive folder (e.g. its title)
 */
export async function getFolderMetadata(
  accessToken: string,
  folderId: string
): Promise<DriveFolder> {
  const cleanId = extractFolderId(folderId);
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?fields=id,name,modifiedTime,webViewLink`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData?.error?.message || `Impossibile leggere la cartella Drive ${folderId}`);
  }

  const data = await res.json();
  return {
    id: data.id,
    name: data.name,
    modifiedTime: data.modifiedTime,
    webViewLink: data.webViewLink,
  };
}

export interface PokelarMediaFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  sizeBytes?: number;
  modifiedTime?: string;
  webViewLink?: string;
  blobUrl?: string;
}

// In-memory cache for downloaded Drive media blob URLs
const driveBlobCache = new Map<string, string>();

/**
 * Downloads a Drive image using the Bearer token and returns a local Object URL.
 * Falls back to lh3.googleusercontent.com direct preview if download fails.
 */
export async function getDriveImageBlobUrl(accessToken: string, fileId: string): Promise<string> {
  if (driveBlobCache.has(fileId)) {
    return driveBlobCache.get(fileId)!;
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.ok) {
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      driveBlobCache.set(fileId, objectUrl);
      return objectUrl;
    }
  } catch (err) {
    console.warn(`Failed to fetch Drive blob for file ${fileId}:`, err);
  }

  // Fallback to Google usercontent URL
  const fallbackUrl = `https://lh3.googleusercontent.com/d/${fileId}=s1600`;
  return fallbackUrl;
}

/**
 * Finds the "Pokelar" folder inside the root Campaign Google Drive folder
 */
export async function findPokelarFolder(
  accessToken: string,
  campaignFolderId?: string
): Promise<DriveFolder | null> {
  const rootId = campaignFolderId ? extractFolderId(campaignFolderId) : getCampaignFolderId();
  if (!accessToken || !rootId) return null;

  try {
    const query = `'${rootId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&fields=files(id,name,modifiedTime,webViewLink)&pageSize=100`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      console.warn('Error querying root campaign folder for Pokelar:', res.status);
      return null;
    }

    const data = await res.json();
    const folders: DriveFolder[] = data.files || [];

    // Search for "Pokelar" or "pokélar" (case-insensitive)
    const match = folders.find((f) => {
      const n = f.name.trim().toLowerCase();
      return n === 'pokelar' || n === 'pokélar' || n.includes('pokelar') || n.includes('pokélar');
    });

    return match || null;
  } catch (err) {
    console.warn('findPokelarFolder exception:', err);
    return null;
  }
}

/**
 * Finds a subfolder inside "Pokelar" (e.g. "CAMERA" or "MAP")
 */
export async function findPokelarSubfolder(
  accessToken: string,
  subfolderName: 'CAMERA' | 'MAP',
  campaignFolderId?: string
): Promise<DriveFolder | null> {
  const pokelarFolder = await findPokelarFolder(accessToken, campaignFolderId);
  if (!pokelarFolder) return null;

  try {
    const query = `'${pokelarFolder.id}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&fields=files(id,name,modifiedTime,webViewLink)&pageSize=50`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) return null;

    const data = await res.json();
    const folders: DriveFolder[] = data.files || [];
    const target = folders.find(
      (f) => f.name.trim().toUpperCase() === subfolderName.toUpperCase()
    );

    return target || null;
  } catch (err) {
    console.warn(`findPokelarSubfolder(${subfolderName}) exception:`, err);
    return null;
  }
}

/**
 * Fetches all image files (PNG, JPG, JPEG, WEBP) inside Pokelar/CAMERA or Pokelar/MAP
 */
export async function fetchPokelarImages(
  accessToken: string,
  subfolderName: 'CAMERA' | 'MAP',
  campaignFolderId?: string
): Promise<{ folder: DriveFolder | null; pokelarFolder: DriveFolder | null; files: PokelarMediaFile[] }> {
  if (!accessToken) return { folder: null, pokelarFolder: null, files: [] };

  const pokelarFolder = await findPokelarFolder(accessToken, campaignFolderId);
  if (!pokelarFolder) {
    return { folder: null, pokelarFolder: null, files: [] };
  }

  const subfolder = await findPokelarSubfolder(accessToken, subfolderName, campaignFolderId);
  if (!subfolder) {
    return { folder: null, pokelarFolder, files: [] };
  }

  try {
    const query = `'${subfolder.id}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=100`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      return { folder: subfolder, pokelarFolder, files: [] };
    }

    const data = await res.json();
    const rawFiles: any[] = data.files || [];

    const imageFiles = rawFiles.filter((f) => {
      const mime = (f.mimeType || '').toLowerCase();
      const name = (f.name || '').toLowerCase();
      return (
        mime.startsWith('image/') ||
        name.endsWith('.png') ||
        name.endsWith('.jpg') ||
        name.endsWith('.jpeg') ||
        name.endsWith('.webp') ||
        name.endsWith('.bmp') ||
        name.endsWith('.gif')
      );
    });

    const mappedFiles: PokelarMediaFile[] = imageFiles.map((f) => {
      const sizeBytes = f.size ? parseInt(f.size, 10) : undefined;
      return {
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes,
        size: formatFileSize(sizeBytes),
        modifiedTime: f.modifiedTime,
        webViewLink: f.webViewLink,
      };
    });

    return { folder: subfolder, pokelarFolder, files: mappedFiles };
  } catch (err) {
    console.warn(`fetchPokelarImages(${subfolderName}) exception:`, err);
    return { folder: subfolder, pokelarFolder, files: [] };
  }
}

/**
 * Fetches the clean title of a Google Spreadsheet
 */
export async function fetchSpreadsheetTitle(
  accessToken: string,
  spreadsheetId: string
): Promise<string> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new Error(`Impossibile leggere il titolo del foglio (${res.status})`);
  }

  const data = await res.json();
  return data.properties?.title || 'Foglio Pokémon';
}

/**
 * Priority check for subfolders representing a computer/PC inside a player's Google Drive folder
 */
function isLikelyPcFolderName(folderName: string): boolean {
  const n = folderName.trim().toLowerCase();
  return (
    n === 'pc' ||
    n.startsWith('pc ') ||
    n.endsWith(' pc') ||
    n.includes('computer') ||
    n.includes('terminale') ||
    n.includes('workstation') ||
    n.includes('server')
  );
}

/**
 * Fetches subfolders inside a specific folder (e.g., PC subfolders inside "Mogio Giogio"),
 * prioritizing folders named "PC", "Computer", "Terminale", etc.
 */
export async function fetchSubfoldersInFolder(
  accessToken: string,
  parentFolderId: string
): Promise<DriveFolder[]> {
  if (!accessToken || !parentFolderId) return [];

  const cleanParentId = extractFolderId(parentFolderId);
  const query = `'${cleanParentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&fields=files(id,name,modifiedTime,webViewLink)&orderBy=name&pageSize=50`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    const message = errorData?.error?.message || `Errore lettura sottocartelle PC (${res.status})`;
    throw new Error(message);
  }

  const data = await res.json();
  const folders: DriveFolder[] = (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime,
    webViewLink: f.webViewLink,
  }));

  return folders.sort((a, b) => {
    const aPc = isLikelyPcFolderName(a.name) ? 0 : 1;
    const bPc = isLikelyPcFolderName(b.name) ? 0 : 1;
    if (aPc !== bPc) return aPc - bPc;
    return a.name.localeCompare(b.name, 'it');
  });
}

export interface DriveCopyError extends Error {
  status?: number;
  needsWriteScope?: boolean;
}

/**
 * Copies a file from a connected PC subfolder directly into the player's Google Drive folder
 * so it becomes permanently available in their personal PokéLar ARCHIVE.
 */
export async function copyDriveFileToFolder(
  accessToken: string,
  fileId: string,
  destinationFolderId: string,
  customName?: string
): Promise<DriveArchiveFile> {
  if (!accessToken) {
    throw new Error('Token Google Drive mancante. Effettua nuovamente il login.');
  }
  if (!fileId || !destinationFolderId) {
    throw new Error('ID file o cartella di destinazione non valido.');
  }

  const fields =
    'id,name,mimeType,size,modifiedTime,webViewLink,webContentLink,thumbnailLink,iconLink';
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileId
  )}/copy?supportsAllDrives=true&fields=${encodeURIComponent(fields)}`;

  const payload: Record<string, any> = {
    parents: [extractFolderId(destinationFolderId)],
  };
  if (customName && customName.trim()) {
    payload.name = customName.trim();
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    const rawMsg: string = errorData?.error?.message || '';
    const reason: string = errorData?.error?.errors?.[0]?.reason || '';
    const isScopeIssue =
      res.status === 401 ||
      (res.status === 403 &&
        (reason === 'insufficientPermissions' ||
          rawMsg.toLowerCase().includes('insufficient authentication scopes') ||
          rawMsg.toLowerCase().includes('insufficient permission')));

    const friendlyMessage = isScopeIssue
      ? 'Permesso di scrittura Google Drive richiesto per copiare i file dal PC. Premi "Autorizza Scrittura Drive" per aggiornare la sessione.'
      : res.status === 403
      ? 'Accesso in scrittura negato sulla cartella Drive del giocatore: verifica che la tua cartella personale su Google Drive abbia permesso di Modifica (Editor).'
      : rawMsg || `Errore copia file su Google Drive (${res.status})`;

    const err: DriveCopyError = new Error(friendlyMessage);
    err.status = res.status;
    err.needsWriteScope = isScopeIssue;
    throw err;
  }

  const f = await res.json();
  const sizeBytes = f.size ? parseInt(f.size, 10) : undefined;
  const category = getFileCategory(f.mimeType || '', f.name || '');

  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    sizeBytes,
    size: formatFileSize(sizeBytes),
    modifiedTime: f.modifiedTime,
    webViewLink: f.webViewLink,
    webContentLink: f.webContentLink,
    thumbnailLink: f.thumbnailLink,
    iconLink: f.iconLink,
    category,
  };
}

export interface TrnrSpreadsheetOption {
  id: string;
  name: string;
  parents?: string[];
  modifiedTime?: string;
}

export interface ArchiveTrnrTarget {
  folder: DriveFolder;
  isSelf: boolean;
  matchedSpreadsheet: TrnrSpreadsheetOption | null;
}

const TRNR_SHEET_MAP_KEY = 'pokelar_trnr_sheet_map';

export function getSavedTrnrSpreadsheetMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TRNR_SHEET_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveTrnrSpreadsheetMapping(folderId: string, spreadsheetId: string): void {
  if (!folderId || !spreadsheetId) return;
  try {
    const map = getSavedTrnrSpreadsheetMap();
    map[folderId] = spreadsheetId;
    localStorage.setItem(TRNR_SHEET_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function isNonPlayerSystemSheet(sheet: TrnrSpreadsheetOption): boolean {
  const savedMasterId =
    typeof localStorage !== 'undefined' ? localStorage.getItem('pokelar_master_spreadsheet_id') : null;
  if (
    sheet.id === '1yUmW8j0vMVstC5U0iWUMa2pxiKNUj7HHVfthT9lbCxw' ||
    (savedMasterId && sheet.id === savedMasterId)
  ) {
    return true;
  }
  const low = sheet.name.trim().toLowerCase();
  return (
    low.includes('master') ||
    low.includes('enciclopedia') ||
    low.includes('template') ||
    low.includes('modello') ||
    low.includes('magazzino silph')
  );
}

function findBestSpreadsheetForTrnrFolder(
  folder: DriveFolder,
  candidates: TrnrSpreadsheetOption[],
  savedMap: Record<string, string>
): TrnrSpreadsheetOption | null {
  if (!candidates || candidates.length === 0) return null;

  // 1. Saved manual association for this folder
  const savedSheetId = savedMap[folder.id];
  if (savedSheetId) {
    const savedMatch = candidates.find((s) => s.id === savedSheetId);
    if (savedMatch) return savedMatch;
  }

  // Filter out Master / Template sheets for auto-matching
  const playerSheets = candidates.filter((s) => !isNonPlayerSystemSheet(s));

  // 2. Spreadsheet located directly inside this ARCHIVE TRNR folder
  const insideFolder = playerSheets.find((s) => Array.isArray(s.parents) && s.parents.includes(folder.id));
  if (insideFolder) return insideFolder;

  // 3. Exact or normalized name match between folder name and spreadsheet title
  const rawFolder = folder.name.trim().toLowerCase();
  const normFolder = normalizePlayerName(folder.name);

  const exactMatch = playerSheets.find((s) => s.name.trim().toLowerCase() === rawFolder);
  if (exactMatch) return exactMatch;

  if (normFolder) {
    const normMatch = playerSheets.find((s) => normalizePlayerName(s.name) === normFolder);
    if (normMatch) return normMatch;
  }

  // 4. Substring or multi-token overlap match
  if (normFolder.length >= 3) {
    const subMatch = playerSheets.find((s) => {
      const sNorm = normalizePlayerName(s.name);
      return (
        (sNorm.length >= 3 && sNorm.includes(normFolder)) ||
        (sNorm.length >= 3 && normFolder.includes(sNorm))
      );
    });
    if (subMatch) return subMatch;

    const folderTokens = normFolder.split(' ').filter((w) => w.length >= 3);
    if (folderTokens.length > 0) {
      let bestSheet: TrnrSpreadsheetOption | null = null;
      let bestScore = 0;
      for (const s of playerSheets) {
        const sheetTokens = normalizePlayerName(s.name)
          .split(' ')
          .filter((w) => w.length >= 3);
        const overlap = folderTokens.filter((t) => sheetTokens.includes(t)).length;
        if (overlap > bestScore) {
          bestScore = overlap;
          bestSheet = s;
        }
      }
      if (bestSheet && bestScore > 0) return bestSheet;
    }
  }

  return null;
}

/**
 * Fetches TRNR targets from the Drive ARCHIVE folder and matches each TRNR
 * to their Google Spreadsheet so items can be transferred between players.
 */
export async function fetchArchiveTrnrTransferTargets(
  accessToken: string,
  currentSpreadsheetId?: string | null,
  currentTrainerName?: string | null,
  currentSpreadsheetTitle?: string | null,
  campaignFolderId?: string
): Promise<{
  targets: ArchiveTrnrTarget[];
  allSpreadsheets: TrnrSpreadsheetOption[];
  archiveSource: 'archive_subfolder' | 'campaign_root';
}> {
  if (!accessToken) {
    throw new Error('Autenticazione Google Drive richiesta.');
  }

  const query = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const sheetsUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&includeItemsFromAllDrives=true&supportsAllDrives=true&orderBy=modifiedTime desc&pageSize=200&fields=files(id,name,parents,modifiedTime)`;

  const [archiveRes, sheetsRes] = await Promise.all([
    fetchArchivePlayerFolders(accessToken, campaignFolderId),
    fetch(sheetsUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  let allSpreadsheets: TrnrSpreadsheetOption[] = [];
  if (sheetsRes.ok) {
    const sheetsJson = await sheetsRes.json().catch(() => ({}));
    allSpreadsheets = (sheetsJson.files || []).map((f: any) => ({
      id: f.id,
      name: f.name,
      parents: Array.isArray(f.parents) ? f.parents : [],
      modifiedTime: f.modifiedTime,
    }));
  }

  const savedMap = getSavedTrnrSpreadsheetMap();
  const selfFolder = findMatchingFolderForTrainer(archiveRes.folders, [
    currentTrainerName,
    currentSpreadsheetTitle,
  ]);

  const targets: ArchiveTrnrTarget[] = archiveRes.folders.map((folder) => {
    const matched = findBestSpreadsheetForTrnrFolder(folder, allSpreadsheets, savedMap);
    const isSelf =
      Boolean(currentSpreadsheetId && matched?.id === currentSpreadsheetId) ||
      Boolean(selfFolder && selfFolder.id === folder.id);
    return {
      folder,
      isSelf,
      matchedSpreadsheet: matched,
    };
  });

  return {
    targets,
    allSpreadsheets: allSpreadsheets.filter((s) => s.id !== currentSpreadsheetId),
    archiveSource: archiveRes.source,
  };
}

