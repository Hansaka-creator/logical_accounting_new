import sanitizeHtml from 'sanitize-html';

const RICH_PREFIX = '<!--LA-RICH-1-->';

export const isRich = (t: unknown) => String(t ?? '').startsWith(RICH_PREFIX);

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const nl2br = (s: string) => s.replace(/\r\n|\r|\n/g, '<br>');

/** Same allow-list as the old site's la_clean_html. */
export function cleanHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'sup', 'sub', 'blockquote'],
    allowedAttributes: { td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'], div: ['data-la-line-spacing'], '*': ['style'] },
    allowedStyles: { '*': { 'text-align': [/^(left|center|right|justify)$/i] } },
    disallowedTagsMode: 'discard',
  });
}

export function plainText(text: unknown): string {
  const t = String(text ?? '');
  if (!isRich(t)) return t;
  let html = t.slice(RICH_PREFIX.length);
  html = html.replace(/<\/(?:p|div|li|tr|blockquote)>|<br\s*\/?>/gi, '\n').replace(/<\/(?:td|th)>/gi, '\t');
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .trim();
}

export function richHtml(text: unknown): string {
  return '<div class="la-rich-content">' + cleanHtml(String(text ?? '').slice(RICH_PREFIX.length)) + '</div>';
}

/** Options / plain display. */
export function displayText(text: unknown): string {
  return isRich(text) ? richHtml(text) : nl2br(esc(String(text ?? '')));
}

/** Question stems and explanations: formatted lists for plain text, cleaned HTML for rich text. */
export function formatQuestionHtml(input: unknown): string {
  if (isRich(input)) return richHtml(input);
  let text = String(input ?? '').replace(/\r\n|\r/g, '\n').trim();
  if (text === '') return '';
  text = text.replace(/([.）)])\s*-\s+/gu, '$1\n• ').replace(/(:)\s*-\s+/gu, '$1\n• ');
  text = text.replace(/\s*(?=(?:පියවර|පියවරේ|Step|STEP|step)\s*\d+\s*[:.\-–—])/gu, '\n• ');
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const intro: string[] = [];
  const items: string[] = [];
  let seen = false;
  for (const line of lines) {
    const m = line.match(/^[-*•]\s+(.+)$/u);
    if (m) { seen = true; items.push(m[1]); }
    else if (!seen) intro.push(line);
    else items.push(line);
  }
  if (!seen) return `<p class="q-intro">${nl2br(esc(lines.join('\n')))}</p>`;
  return (intro.length ? `<p class="q-intro">${nl2br(esc(intro.join('\n')))}</p>` : '') +
    `<ul class="q-bullets">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}
