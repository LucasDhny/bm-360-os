import * as pdfjsLib from 'pdfjs-dist';

export const MAX_PDF_FILE_BYTES = 15 * 1024 * 1024; // 15 Mo
export const MAX_PDF_PAGES = 80;
export const MAX_EXTRACTED_CHARS = 300_000;

let workerConfigured = false;

function resolveLocalPdfWorkerUrl(): string {
  if (typeof document !== 'undefined' && document.baseURI) {
    try {
      return new URL('wasm/pdf.worker.min.mjs', document.baseURI).href;
    } catch {
      // fallback ci-dessous
    }
  }
  return './wasm/pdf.worker.min.mjs';
}

function configureLocalPdfWorker(): void {
  if (workerConfigured) return;
  if (typeof window !== 'undefined') {
    // URL absolue ancrée sur document.baseURI pour supporter sous-chemins ET fallback fake-worker
    pdfjsLib.GlobalWorkerOptions.workerSrc = resolveLocalPdfWorkerUrl();
  }
  workerConfigured = true;
}

export interface ParsedPdfResult {
  fileName: string;
  pageCount: number;
  text: string;
  charCount: number;
  truncated?: boolean;
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 5) return false;
  // "%PDF-" peut apparaître dans les 1024 premiers octets selon la spec PDF
  const limit = Math.min(bytes.byteLength - 5, 1024);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Extrait le texte brut d'un PDF (CV ou CCTP) 100 % côté navigateur via pdfjs-dist.
 * Zéro upload serveur. Applique des plafonds mémoire/pages et nettoie chaque page.
 */
export async function extractTextFromPdfBytes(
  bytes: Uint8Array,
  fileName = 'document.pdf',
): Promise<ParsedPdfResult> {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Fichier PDF vide.');
  }
  if (bytes.byteLength > MAX_PDF_FILE_BYTES) {
    throw new Error('Fichier PDF trop volumineux (limite locale : 15 Mo).');
  }
  if (!hasPdfMagicHeader(bytes)) {
    throw new Error('Format non reconnu : le fichier sélectionné n’est pas un PDF valide.');
  }

  configureLocalPdfWorker();

  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true,
    disableFontFace: true,
  });

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  let totalPages = 0;
  let truncated = false;
  const pageTexts: string[] = [];
  let totalChars = 0;

  try {
    pdfDoc = await loadingTask.promise;
    totalPages = pdfDoc.numPages;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    if (totalPages > MAX_PDF_PAGES) {
      truncated = true;
    }

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      try {
        const content = await page.getTextContent();

        let currentLineY: number | null = null;
        const lines: string[] = [];
        let currentLineParts: string[] = [];

        for (const item of content.items) {
          if (!('str' in item)) continue;
          const text = item.str;
          const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;

          if (currentLineY !== null && y !== null && Math.abs(y - currentLineY) > 4) {
            if (currentLineParts.length > 0) {
              lines.push(currentLineParts.join(' ').replace(/\s+/g, ' ').trim());
              currentLineParts = [];
            }
          }
          if (text.trim().length > 0) {
            currentLineParts.push(text.trim());
          }
          if (y !== null) {
            currentLineY = y;
          }
        }

        if (currentLineParts.length > 0) {
          lines.push(currentLineParts.join(' ').replace(/\s+/g, ' ').trim());
        }

        const pageText = lines.filter(Boolean).join('\n');
        pageTexts.push(pageText);
        totalChars += pageText.length;
        if (totalChars >= MAX_EXTRACTED_CHARS) {
          truncated = true;
          break;
        }
      } finally {
        page.cleanup();
      }
    }
  } finally {
    if (pdfDoc) {
      await pdfDoc.cleanup();
    }
    await loadingTask.destroy();
  }

  let fullText = pageTexts.join('\n\n--- Page suivante ---\n\n').trim();
  if (fullText.length > MAX_EXTRACTED_CHARS) {
    fullText = fullText.slice(0, MAX_EXTRACTED_CHARS);
    truncated = true;
  }

  return {
    fileName,
    pageCount: totalPages,
    text: fullText,
    charCount: fullText.length,
    truncated,
  };
}

/**
 * Lit un objet File (PDF ou fichier texte/markdown) 100 % localement.
 */
export async function extractTextFromUploadedFile(file: File): Promise<ParsedPdfResult> {
  if (file.size === 0) {
    throw new Error('Le fichier sélectionné est vide.');
  }
  if (file.size > MAX_PDF_FILE_BYTES) {
    throw new Error('Fichier trop volumineux (limite locale : 15 Mo).');
  }

  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    const raw = (await file.text()).trim();
    const truncated = raw.length > MAX_EXTRACTED_CHARS;
    const text = truncated ? raw.slice(0, MAX_EXTRACTED_CHARS) : raw;
    return {
      fileName: file.name,
      pageCount: 1,
      text,
      charCount: text.length,
      truncated,
    };
  }

  const buffer = await file.arrayBuffer();
  return extractTextFromPdfBytes(new Uint8Array(buffer), file.name);
}
