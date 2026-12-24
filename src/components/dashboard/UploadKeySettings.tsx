import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FiCheck, FiCopy, FiLoader, FiUploadCloud } from 'react-icons/fi';
import * as api from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import './mcp-settings.css';

function CopyButton({ label, value, onError }: { label: string; value: string; onError: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return <button type="button" className="mcp-copy" aria-label={`${t('mcp.copy')} ${label}`}
    onClick={() => void copyText(value).then(() => setCopied(true), onError)}>
    {copied ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />}
    <span aria-live="polite">{copied ? t('mcp.copied') : t('mcp.copy')}</span>
  </button>;
}

/** Create and revoke the keys a flight controller app uses to upload logs. */
export function UploadKeySettings({ profile }: { profile: string }) {
  const { t, i18n } = useTranslation();
  const [list, setList] = useState<api.UploadKeyList | null>(null);
  const [name, setName] = useState('');
  const [shown, setShown] = useState<{ id: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    api.listUploadKeys()
      .then(value => { if (mounted.current) setList(value); })
      .catch(() => { if (mounted.current) setError(t('uploadKeys.loadFailed')); });
    return () => { mounted.current = false; };
  }, [profile, t]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); }
    catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { if (mounted.current) setBusy(false); }
  };
  const create = () => run(async () => {
    const created = await api.createUploadKey(profile, name.trim());
    if (!mounted.current) return;
    setShown({ id: created.info.id, key: created.key }); setName('');
    setList(current => current && { ...current, keys: [...current.keys, { ...created.info, viewable: true }] });
  });
  const view = (id: string) => run(async () => {
    const key = await api.viewUploadKey(id);
    if (mounted.current) setShown({ id, key });
  });
  const revoke = (id: string) => run(async () => {
    const value = await api.revokeUploadKey(id);
    if (!mounted.current) return;
    setList(value);
    if (shown?.id === id) setShown(null);
  });

  const endpoint = api.uploadEndpoint();
  const full = !!list && list.keys.length >= list.max_keys;
  const copyFailed = () => setError(t('mcp.copyFailed'));
  return <section className="mcp-settings" aria-labelledby="upload-keys-heading" aria-busy={busy}>
    <div className="mcp-heading">
      <h3 id="upload-keys-heading"><FiUploadCloud aria-hidden="true" />{t('uploadKeys.title')}</h3>
      <span className="mcp-readonly">{t('uploadKeys.badge')}</span>
    </div>
    <p>{t('uploadKeys.description', { profile })}</p>
    {!list && !error && <p role="status" className="mcp-progress"><FiLoader className="animate-spin" aria-hidden="true" />{t('chat.loading')}</p>}
    {list && <>
      <div className="mcp-field">
        <label htmlFor="upload-endpoint">{t('uploadKeys.endpoint')}</label>
        <div className="mcp-copy-row">
          <input id="upload-endpoint" value={endpoint} readOnly onFocus={event => event.target.select()} />
          <CopyButton label={t('uploadKeys.endpoint')} value={endpoint} onError={copyFailed} />
        </div>
      </div>
      <form className="mcp-generate" onSubmit={event => { event.preventDefault(); void create(); }}>
        <label htmlFor="upload-key-name">{t('uploadKeys.name')}</label>
        <div className="mcp-copy-row">
          <input id="upload-key-name" value={name} maxLength={80} placeholder={t('uploadKeys.namePlaceholder')} onChange={event => setName(event.target.value)} disabled={busy} autoComplete="off" />
          <button type="submit" className="mcp-primary" disabled={busy || full || !name.trim()}>
            {busy && <FiLoader className="animate-spin" aria-hidden="true" />}{t('uploadKeys.generate')}
          </button>
        </div>
        {full && <p className="mcp-help">{t('uploadKeys.limit', { max: list.max_keys })}</p>}
      </form>
      <div className="mcp-connections">
        <h4>{t('uploadKeys.keys')}</h4>
        {list.keys.length === 0 ? <p>{t('uploadKeys.none')}</p> : <ul>{list.keys.map(key => {
          const open = shown?.id === key.id;
          return <li key={key.id} className="upload-key">
            <div className="upload-key-row">
              <div><strong>{key.name}</strong><span>{key.last_used_at
                ? t('uploadKeys.lastUsed', { date: new Date(key.last_used_at).toLocaleString(i18n.language) })
                : t('uploadKeys.neverUsed')}</span>
                {!key.viewable && <span>{t('uploadKeys.notViewable')}</span>}</div>
              <div className="upload-key-actions">
                {key.viewable && <button type="button" disabled={busy} aria-expanded={open} aria-label={`${t(open ? 'uploadKeys.hide' : 'uploadKeys.view')} ${key.name}`}
                  onClick={() => { if (open) setShown(null); else void view(key.id); }}>{t(open ? 'uploadKeys.hide' : 'uploadKeys.view')}</button>}
                <button type="button" className="mcp-revoke" disabled={busy} aria-label={`${t('mcp.revoke')} ${key.name}`} onClick={() => void revoke(key.id)}>{t('mcp.revoke')}</button>
              </div>
            </div>
            {open && <div className="mcp-copy-row upload-key-value">
              <textarea readOnly rows={2} value={shown.key} aria-label={`${t('uploadKeys.key')} ${key.name}`} spellCheck={false} autoComplete="off" onFocus={event => event.target.select()} />
              <CopyButton label={`${t('uploadKeys.key')} ${key.name}`} value={shown.key} onError={copyFailed} />
            </div>}
          </li>;
        })}</ul>}
      </div>
    </>}
    {error && <p className="mcp-error" role="alert">{error}</p>}
  </section>;
}
