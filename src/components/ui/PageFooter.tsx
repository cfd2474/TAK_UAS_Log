import { useTranslation } from 'react-i18next';
import { RELEASE_NOTES_URL, SOURCE_CODE_URL } from '@/lib/links';

const linkClass = 'hover:text-white underline underline-offset-2 transition-colors';

/** Shown on every screen: the running version and the offer of its source code. */
export function PageFooter({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <footer className={`flex-shrink-0 flex items-center justify-center gap-3 px-3 py-1 border-t border-gray-700 bg-drone-secondary text-[11px] text-gray-400 print:hidden ${className}`}>
      <span>
        TAK UAS Log{' '}
        <a href={RELEASE_NOTES_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
          v{__APP_VERSION__}
        </a>
      </span>
      {/* The AGPL asks for an offer of this version's source, not only the original's. */}
      <a href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {t('dashboard.sourceCode')}
      </a>
    </footer>
  );
}
