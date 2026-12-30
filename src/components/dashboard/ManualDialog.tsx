/** The user manual of the installed version, with contents and search. */

import { memo, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { FiExternalLink, FiList, FiX } from 'react-icons/fi';
import { Dialog } from '@/components/ui/Dialog';
import { MANUAL_URL } from '@/lib/links';
import { manualHeadings, manualImage, manualLink, manualText } from '@/lib/manual';
import './manual.css';

const domId = (heading: string) => `manual-${heading}`;
const goTo = (heading: string) => document.getElementById(domId(heading))?.scrollIntoView({ block: 'start' });

const headingAt = new Map(manualHeadings.map((heading) => [heading.line, heading.id]));

const heading = (Tag: 'h1' | 'h2' | 'h3' | 'h4'): Components['h1'] =>
  function Heading({ node, children }) {
    const id = headingAt.get(node?.position?.start.line ?? 0);
    return <Tag id={id && domId(id)}>{children}</Tag>;
  };

const components: Components = {
  h1: heading('h1'), h2: heading('h2'), h3: heading('h3'), h4: heading('h4'),
  a: ({ href = '', children }) => {
    const link = manualLink(href);
    return 'heading' in link
      ? <button type="button" className="manual-link" onClick={() => goTo(link.heading)}>{children}</button>
      : <a href={link.url} target="_blank" rel="noopener noreferrer">{children}</a>;
  },
  img: ({ src, alt }) => {
    const url = typeof src === 'string' ? manualImage(src) : undefined;
    return url ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={alt} loading="lazy" /></a> : null;
  },
};

/** Long, so it is only rendered once. */
const ManualText = memo(function ManualText() {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={components}>{manualText}</ReactMarkdown>;
});

export function ManualDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  // Only matters on narrow screens, where the contents cover the text.
  const [showContents, setShowContents] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const words = query.trim().toLowerCase();
  const listed = useMemo(
    () => manualHeadings.filter(({ level, text }) => level > 1 && (words ? text.includes(words) : level < 4)),
    [words],
  );
  const open = (id: string) => {
    setShowContents(false);
    goTo(id);
    page.current?.focus({ preventScroll: true });
  };
  return (
    <Dialog title={`${t('userManual.title')} ${__APP_VERSION__}`} onClose={onClose} width="max-w-6xl">
      <div className="manual-bar">
        <button type="button" className="manual-contents-button" aria-expanded={showContents} onClick={() => setShowContents(!showContents)}>
          <FiList aria-hidden="true" />{t('userManual.contents')}
        </button>
        <input
          type="search"
          autoFocus
          value={query}
          placeholder={t('userManual.search')}
          aria-label={t('userManual.search')}
          onChange={(e) => { setQuery(e.target.value); setShowContents(e.target.value !== ''); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && listed[0]) open(listed[0].id); }}
        />
        <a href={MANUAL_URL} target="_blank" rel="noopener noreferrer">{t('userManual.newest')}<FiExternalLink aria-hidden="true" /></a>
        <button type="button" className="manual-close" onClick={onClose} aria-label={t('dashboard.messagesClose')}><FiX aria-hidden="true" /></button>
      </div>
      {!i18n.language.startsWith('en') && <p className="text-xs text-gray-400">{t('userManual.englishOnly')}</p>}
      <div className="manual-body">
        <nav className={showContents ? 'manual-contents manual-contents-open' : 'manual-contents'} aria-label={t('userManual.contents')}>
          {listed.map(({ id, title, level }) => (
            <button key={id} type="button" className={`manual-level-${words ? 2 : level}`} onClick={() => open(id)}>{title}</button>
          ))}
          {listed.length === 0 && <p role="status">{t('userManual.noResults')}</p>}
        </nav>
        <div ref={page} className="manual-page" tabIndex={0} lang="en"><ManualText /></div>
      </div>
    </Dialog>
  );
}
