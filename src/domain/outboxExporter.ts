import type { OutboxQueueRow } from '../db/types';

/**
 * Garantie architecturale Layer 2 (Section 5) :
 * Ce module NE POSSÈDE AUCUNE capacité d'envoi réseau (ni fetch, ni SMTP, ni API email/LinkedIn).
 * Il génère exclusivement des artefacts locaux (.eml RFC-2822 téléchargeable ou texte presse-papiers + lien)
 * qui exigent systématiquement l'action humaine finale dans Outlook/Mail ou LinkedIn.
 */

export interface EmlDraft {
  toName: string;
  toEmail: string;
  subject: string;
  body: string;
  attachmentsNote?: string | null;
  date?: Date;
}

export interface LinkedInActionPayload {
  clipboardText: string;
  targetUrl: string;
  isValidLinkedInUrl: boolean;
}

const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F\u0085\u2028\u2029]+/g;
const RFC2822_SPECIALS_REGEX = /[()<>@,;:\\".[\]]/;

function sanitizeHeaderField(value: string): string {
  return value.replace(CONTROL_CHARS_REGEX, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeEmailAddress(raw: string): string {
  const cleaned = sanitizeHeaderField(raw)
    .replace(/[<>,;"\\]/g, '')
    .split(/\s+/)[0] ?? '';
  return cleaned;
}

/**
 * Encode un en-tête RFC 2047 UTF-8 Base64 (=?UTF-8?B?...?=) si nécessaire.
 */
export function encodeMimeHeaderUtf8(value: string): string {
  const sanitized = sanitizeHeaderField(value);
  // Si purement ASCII imprimable, inutile d'encoder
  if (/^[\x20-\x7E]*$/.test(sanitized)) {
    return sanitized;
  }
  const bytes = new TextEncoder().encode(sanitized);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return `=?UTF-8?B?${base64}?=`;
}

function formatRfc2822DisplayName(name: string): string {
  const sanitized = sanitizeHeaderField(name);
  if (!sanitized) return '';
  if (!/^[\x20-\x7E]*$/.test(sanitized)) {
    return encodeMimeHeaderUtf8(sanitized);
  }
  if (RFC2822_SPECIALS_REGEX.test(sanitized)) {
    return `"${sanitized.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return sanitized;
}

function formatRfc2822Date(date: Date): string {
  return date.toUTCString().replace('GMT', '+0000');
}

function normalizeCrlf(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
}

/**
 * Génère un fichier .eml conforme RFC-2822 (UTF-8, X-Unsent: 1 pour ouverture directe
 * en mode brouillon modifiable dans Outlook / Apple Mail / Thunderbird).
 */
export function buildRfc2822Eml(draft: EmlDraft): string {
  const toEmail = sanitizeEmailAddress(draft.toEmail);
  const formattedName = formatRfc2822DisplayName(draft.toName);
  const toHeader = formattedName
    ? `${formattedName} <${toEmail}>`
    : toEmail;

  const subjectHeader = encodeMimeHeaderUtf8(draft.subject || '(Sans objet)');
  const dateHeader = formatRfc2822Date(draft.date ?? new Date());

  let fullBody = draft.body.trimEnd();
  if (draft.attachmentsNote && draft.attachmentsNote.trim().length > 0) {
    fullBody += `\n\n----------------------------------------\n[RAPPEL PIÈCE JOINTE BM-360 OS — À GLISSER AVANT ENVOI]\n${draft.attachmentsNote.trim()}\n----------------------------------------`;
  }

  const headers = [
    `To: ${toHeader}`,
    `Subject: ${subjectHeader}`,
    `Date: ${dateHeader}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    'X-Unsent: 1',
    'X-Mailer: BM-360-OS-Layer2 (Human-Approved Draft)',
  ];

  return `${headers.join('\r\n')}\r\n\r\n${normalizeCrlf(fullBody)}\r\n`;
}

/**
 * Génère un nom de fichier .eml propre et portable (sans accents ni caractères spéciaux).
 */
export function buildEmlFilename(item: Pick<OutboxQueueRow, 'id' | 'recipient_name'>): string {
  const slug = item.recipient_name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `bm360-draft-${item.id}-${slug || 'contact'}.eml`;
}

function isSafeHttpsLinkedInProfileUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return false;
    return /^\/(?:in|pub|company)\/[^/]+/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Prépare le payload d'assistance LinkedIn : texte exact pour le presse-papiers
 * + URL profil HTTPS sécurisée (fallback recherche LinkedIn si l'URL n'est pas directe).
 */
export function buildLinkedInActionPayload(
  item: Pick<OutboxQueueRow, 'recipient_name' | 'recipient_address' | 'body'>,
): LinkedInActionPayload {
  const addr = item.recipient_address.trim();
  const isValidLinkedInUrl = isSafeHttpsLinkedInProfileUrl(addr);
  const targetUrl = isValidLinkedInUrl
    ? addr
    : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        item.recipient_name,
      )}`;

  return {
    clipboardText: item.body.trim(),
    targetUrl,
    isValidLinkedInUrl,
  };
}

/**
 * Déclenche le téléchargement local d'un fichier texte/binaire dans le navigateur (zéro serveur).
 */
export function triggerLocalDownload(content: string | Uint8Array, filename: string, mimeType: string): void {
  let blob: Blob;
  if (typeof content === 'string') {
    blob = new Blob([content], { type: mimeType });
  } else {
    const copy = new Uint8Array(content.byteLength);
    copy.set(content);
    blob = new Blob([copy.buffer], { type: mimeType });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exporte un brouillon approuvé en fichier .eml local ouvrable en 1 clic dans Outlook/Mail.
 */
export function downloadApprovedEml(item: OutboxQueueRow): string {
  const emlContent = buildRfc2822Eml({
    toName: item.recipient_name,
    toEmail: item.recipient_address,
    subject: item.subject ?? '',
    body: item.body,
    attachmentsNote: item.attachments_note,
  });
  const filename = buildEmlFilename(item);
  triggerLocalDownload(emlContent, filename, 'message/rfc822;charset=utf-8');
  return filename;
}

/**
 * Copie un message approuvé dans le presse-papiers et ouvre le profil LinkedIn dans un nouvel onglet.
 */
export async function copyAndOpenLinkedIn(item: OutboxQueueRow): Promise<LinkedInActionPayload> {
  const payload = buildLinkedInActionPayload(item);
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(payload.clipboardText);
  }
  if (typeof window !== 'undefined') {
    window.open(payload.targetUrl, '_blank', 'noopener,noreferrer');
  }
  return payload;
}

export const QUICK_REJECTION_REASONS = [
  'Ton trop commercial',
  'Mauvais contact',
  'Timing inadapté',
  'Message trop générique',
  'Autre',
] as const;
