import { useTranslation } from 'react-i18next';
import { useUpdate } from '@/hooks/useUpdate';
import { RELEASE_NOTES_URL, SOURCE_CODE_URL } from '@/lib/links';

const linkClass = 'hover:text-white underline underline-offset-2 transition-colors';

/** Shown on every screen: the running version, a newer one if there is, and the offer of its source code. */
export function PageFooter({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const update = useUpdate();
  return (
    <footer className={`flex-shrink-0 flex flex-wrap items-center justify-center gap-x-3 px-3 py-1 border-t border-gray-700 bg-drone-secondary text-[11px] text-gray-400 print:hidden ${className}`}>
      <span>
        TAK UAS Log{' '}
        <a href={RELEASE_NOTES_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
          v{__APP_VERSION__}
        </a>
      </span>
      {/* Only information: an administrator updates the server. */}
      {update && <span className="text-amber-400">{t('dashboard.updateAvailable', { version: update })}</span>}
      {/* The AGPL asks for an offer of this version's source, not only the original's. */}
      <a href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {t('dashboard.sourceCode')}
      </a>
    </footer>
  );
}
