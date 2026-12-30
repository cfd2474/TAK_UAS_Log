/** The user manual as a list of chapters. The text is docs/manual.md of this version. */

import source from '../../docs/manual.md?raw';
import { sourceUrl } from '@/lib/links';

export interface ManualHeading {
  /** The anchor GitHub gives the same heading, so links in the text work in both places. */
  id: string;
  title: string;
  level: number;
  /** Line in `manualText`, counted from 1. */
  line: number;
  /** Everything up to the next heading, in lower case, for the search. */
  text: string;
}

const images = import.meta.glob<string>('../../docs/images/*', { eager: true, query: '?url', import: 'default' });

export const manualText = source
  .replace(/\r\n/g, '\n')
  // The app has its own list of contents.
  .replace(/^## Table of Contents\n[\s\S]*?\n---\n/m, '')
  // GitHub's boxes, "> [!NOTE]", as plain quotes.
  .replace(/^> \[!(\w)(\w+)\]\n> /gm, (_, first: string, rest: string) => `> **${first}${rest.toLowerCase()}:** `);

const plain = (markdown: string) => markdown.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim();

function readHeadings(): ManualHeading[] {
  const headings: ManualHeading[] = [];
  const used = new Map<string, number>();
  let inCode = false;
  manualText.split('\n').forEach((content, index) => {
    if (content.startsWith('```')) inCode = !inCode;
    const match = inCode ? null : content.match(/^(#{1,4}) (.+)$/);
    if (!match) {
      const current = headings[headings.length - 1];
      if (current) current.text += `${plain(content).toLowerCase()}\n`;
      return;
    }
    const title = plain(match[2]);
    const slug = title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const count = used.get(slug) ?? 0;
    used.set(slug, count + 1);
    headings.push({ id: count ? `${slug}-${count}` : slug, title, level: match[1].length, line: index + 1, text: `${title.toLowerCase()}\n` });
  });
  return headings;
}

export const manualHeadings = readHeadings();

/** Where a link in the manual leads: a heading here, or a page elsewhere. */
export function manualLink(href: string): { heading: string } | { url: string } {
  if (href.startsWith('#')) return { heading: href.slice(1) };
  // Other documents: those of this version, on GitHub.
  return { url: new URL(href, sourceUrl('docs/manual.md')).href };
}

export const manualImage = (src: string): string | undefined => images[`../../docs/${src}`];
