// In-memory + sessionStorage audio store for the uploaded track.
// File objects can't be JSON-serialized, so we keep a Blob URL in memory
// and a data-URL fallback in sessionStorage so the track survives reloads
// (within reasonable size limits).

const MEM_KEY = "__unmute_audio__";
const SS_KEY = "unmute:audioDataUrl";
const SS_NAME = "unmute:audioName";
const SS_TYPE = "unmute:audioType";

type MemEntry = { url: string; name: string; type: string };

function getMem(): MemEntry | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as Record<string, MemEntry | null>)[MEM_KEY] ?? null;
}
function setMem(entry: MemEntry | null) {
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, MemEntry | null>)[MEM_KEY] = entry;
}

export async function saveAudioFile(file: File): Promise<void> {
  // Revoke any previous blob URL.
  const prev = getMem();
  if (prev?.url) URL.revokeObjectURL(prev.url);

  const url = URL.createObjectURL(file);
  setMem({ url, name: file.name, type: file.type });

  // Persist as data URL for reload survival — skip if file is too large.
  try {
    if (file.size <= 15 * 1024 * 1024) {
      const dataUrl = await fileToDataUrl(file);
      sessionStorage.setItem(SS_KEY, dataUrl);
      sessionStorage.setItem(SS_NAME, file.name);
      sessionStorage.setItem(SS_TYPE, file.type);
    } else {
      sessionStorage.removeItem(SS_KEY);
      sessionStorage.setItem(SS_NAME, file.name);
      sessionStorage.setItem(SS_TYPE, file.type);
    }
  } catch {
    /* quota or other error — in-memory copy still works for this session */
  }
}

export function getAudioUrl(): string | null {
  const mem = getMem();
  if (mem?.url) return mem.url;
  if (typeof window === "undefined") return null;
  const dataUrl = sessionStorage.getItem(SS_KEY);
  return dataUrl || null;
}

export function getAudioMeta(): { name: string; type: string } | null {
  const mem = getMem();
  if (mem) return { name: mem.name, type: mem.type };
  if (typeof window === "undefined") return null;
  const name = sessionStorage.getItem(SS_NAME);
  const type = sessionStorage.getItem(SS_TYPE);
  if (!name) return null;
  return { name, type: type || "audio/mpeg" };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}
