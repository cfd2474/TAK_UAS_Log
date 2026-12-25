/**
 * Flight importer with drag-and-drop support
 * Handles file selection and uploads the chosen files to the server.
 * 
 * Features:
 * - Batch imports defer flight list refresh until all files complete
 * - Personal API keys bypass cooldown entirely
 * - Progressive UI updates show import progress without expensive refreshes
 * - Sync button for the folder configured on the server
 * - Deny-list helpers for deleted files (skipped by the server during sync)
 */

import { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDropzone } from 'react-dropzone';
import {
  pickFiles,
  getSyncConfig,
  getSyncFiles,
  syncSingleFile,
  getSyncBlacklist,
  addToSyncBlacklist,
  removeFromSyncBlacklist,
  clearSyncBlacklist,
  getAllowedLogExtensions,
  logSyncEvent,
} from '@/lib/api';
import { useFlightStore } from '@/stores/flightStore';
import { ManualEntryModal } from './ManualEntryModal';

const DEFAULT_ALLOWED_EXTENSIONS = ['txt', 'csv', 'log', 'tsv'];
const REFRESH_INTERVAL = 10;

function normalizeExtension(ext: string): string {
  return ext.trim().replace(/^\./, '').toLowerCase();
}

// Get blacklisted file hashes (used when deleting flights)
export async function getBlacklist(): Promise<Set<string>> {
  try {
    const hashes = await getSyncBlacklist();
    return new Set(hashes);
  } catch {
    return new Set();
  }
}

// Add hash to blacklist (called when deleting a flight)
export async function addToBlacklist(hash: string): Promise<void> {
  if (!hash) return;
  try {
    await addToSyncBlacklist(hash);
  } catch {
    // Best-effort: deletion still proceeds even if blacklist write fails.
  }
}

// Remove hash from blacklist (when manually importing)
export async function removeFromBlacklist(hash: string): Promise<void> {
  if (!hash) return;
  try {
    await removeFromSyncBlacklist(hash);
  } catch {
    // Best-effort: import still succeeds even if blacklist cleanup fails.
  }
}

// Clear entire blacklist (e.g., when user wants to reset)
export async function clearBlacklist(): Promise<void> {
  try {
    await clearSyncBlacklist();
  } catch {
    // Best-effort: caller controls UI messaging.
  }
}

export function FlightImporter() {
  const { t } = useTranslation();
  const { importLog, isImporting, apiKeyType, loadApiKeyType, isBatchProcessing, setIsBatchProcessing, activeProfile } = useFlightStore();
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [currentFileName, setCurrentFileName] = useState<string | null>(null);
  const [batchIndex, setBatchIndex] = useState(0);
  const [batchTotal, setBatchTotal] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isManualEntryOpen, setIsManualEntryOpen] = useState(false);
  const [allowedExtensions, setAllowedExtensions] = useState<string[]>(DEFAULT_ALLOWED_EXTENSIONS);
  const cancelRequestedRef = useRef(false);
  const allowedExtensionsWithDot = useMemo(
    () => allowedExtensions.map((ext) => `.${normalizeExtension(ext)}`),
    [allowedExtensions]
  );
  const browseAcceptString = useMemo(
    () => allowedExtensionsWithDot.join(','),
    [allowedExtensionsWithDot]
  );

  // Load API key type on mount to determine cooldown behavior
  useEffect(() => {
    loadApiKeyType();
  }, [loadApiKeyType]);

  // Load dynamic allowed extensions (built-in + parsers.json mappings)
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const ext = await getAllowedLogExtensions();
        if (cancelled || ext.length === 0) return;
        const normalized = Array.from(new Set(ext.map(normalizeExtension)));
        if (normalized.length > 0) {
          setAllowedExtensions(normalized);
        }
      } catch (error) {
        console.warn('Failed to load dynamic allowed log extensions, using defaults:', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const logImporterEvent = useCallback((message: string, meta?: Record<string, unknown>) => {
    void logSyncEvent('info', message, meta).catch(() => {
      // Best-effort logging only; never block sync/import actions.
    });
  }, []);

  const cancelCurrentImporterAction = useCallback(() => {
    const hadActiveQueue = isImporting || isBatchProcessing || isSyncing;
    if (hadActiveQueue) {
      logImporterEvent('Import queue cancellation requested by user.', {
        isImporting,
        isBatchProcessing,
        isSyncing,
      });
    }
    cancelRequestedRef.current = true;
    setIsSyncing(false);
    setIsBatchProcessing(false);
    setCurrentFileName(null);
    setBatchTotal(0);
    setBatchIndex(0);
  }, [isBatchProcessing, isImporting, isSyncing, logImporterEvent, setIsBatchProcessing]);

  useEffect(() => {
    const handleCancelRequest = () => {
      cancelCurrentImporterAction();
    };
    window.addEventListener('cancelImporterAction', handleCancelRequest as EventListener);
    return () => {
      window.removeEventListener('cancelImporterAction', handleCancelRequest as EventListener);
    };
  }, [cancelCurrentImporterAction]);

  useEffect(() => {
    const busy = isImporting || isBatchProcessing || isSyncing;
    window.dispatchEvent(
      new CustomEvent('importerBusyStateChanged', {
        detail: { busy },
      })
    );
  }, [isImporting, isBatchProcessing, isSyncing]);

  const runCooldown = async (seconds: number) => {
    setCooldownRemaining(seconds);
    for (let remaining = seconds; remaining > 0; remaining -= 1) {
      if (cancelRequestedRef.current) {
        setCooldownRemaining(0);
        return;
      }
      await sleep(1000);
      setCooldownRemaining(remaining - 1);
    }
  };

  /** 
   * Process a batch of files efficiently
   * - Personal API keys: no cooldown, optimized batch import
   * - Default API key: cooldown between files, sequential import
   * - Flight list refreshes periodically so user sees progress
   * - Imported files leave the blacklist, so a deleted flight can be imported again
   */
  const processBatch = async (items: File[]) => {
    if (items.length === 0) return;

    cancelRequestedRef.current = false;

    logImporterEvent('Batch processing started.', {
      queueSize: items.length,
      mode: 'manual-import',
    });

    setBatchMessage(null);
    setIsBatchProcessing(true);
    setBatchTotal(items.length);
    setBatchIndex(0);

    // Fetch fresh API key type right before processing to ensure it's up to date
    await loadApiKeyType();
    const currentApiKeyType = useFlightStore.getState().apiKeyType;
    const hasPersonalKey = currentApiKeyType === 'personal';

    // Helper to refresh flight list in background (non-blocking)
    const refreshFlightListBackground = () => {
      const { loadFlights, loadOverview, loadAllTags } = useFlightStore.getState();
      // Don't await - let it run in background
      Promise.allSettled([loadFlights(), loadOverview()]).then(() => loadAllTags());
    };

    const finalizeCancelledBatch = () => {
      setIsBatchProcessing(false);
      setCurrentFileName(null);
      setBatchTotal(0);
      setBatchIndex(0);
      setCooldownRemaining(0);
      setBatchMessage('Import canceled.');
      logImporterEvent('Batch processing canceled by user.', {
        mode: 'manual-import',
      });
    };

    if (hasPersonalKey) {
      // Optimized path: batch import without cooldown
      // Refresh flight list every 10 files to show progress
      let processed = 0;
      let skipped = 0;
      let duplicates = 0;
      let invalidFiles = 0;
      for (let index = 0; index < items.length; index += 1) {
        if (cancelRequestedRef.current) break;
        const item = items[index];
        setBatchIndex(index + 1);
        const name =
          item.name.length <= 50
            ? item.name
            : `${item.name.slice(0, 50)}…`;
        setCurrentFileName(name);

        // Import without refreshing flight list (skipRefresh = true)
        const result = await importLog(item, true);
        if (cancelRequestedRef.current) {
          finalizeCancelledBatch();
          return;
        }
        if (!result.success) {
          if (result.message.toLowerCase().includes('already been imported')) {
            skipped += 1;
          } else if (result.message.toLowerCase().includes('duplicate flight')) {
            duplicates += 1;
          } else {
            // Parse errors, corrupt files, incompatible formats, timeouts, etc.
            invalidFiles += 1;
          }
        } else {
          processed += 1;
          // Remove from blacklist (allows re-importing)
          if (result.fileHash) {
            await removeFromBlacklist(result.fileHash);
          }
          // Refresh flight list periodically so user sees progress
          if (processed % REFRESH_INTERVAL === 0) {
            refreshFlightListBackground();
          }
        }
      }

      if (cancelRequestedRef.current) {
        finalizeCancelledBatch();
        return;
      }

      // Final refresh at the end
      if (processed > 0) {
        setCurrentFileName(t('importer.refreshingList'));
        const { loadFlights, loadOverview, loadAllTags } = useFlightStore.getState();
        await Promise.all([loadFlights(), loadOverview()]);
        loadAllTags();
      }

      setIsBatchProcessing(false);
      setCurrentFileName(null);
      setBatchTotal(0);
      setBatchIndex(0);

      // Build completion message
      const parts: string[] = [];
      if (processed > 0) parts.push(t('importer.filesProcessed', { n: processed }));
      if (skipped > 0) parts.push(`${skipped} ${t('importer.skippedAlready')}`);
      if (duplicates > 0) parts.push(`${duplicates} ${t('importer.skippedDuplicate')}`);
      if (invalidFiles > 0) parts.push(`${invalidFiles} ${t('importer.skippedIncompatible')}`);
      setBatchMessage(`${t('importer.importFinished')} ${parts.join(', ')}.`);
    } else {
      // Standard path with cooldown (default API key)
      // Refresh flight list after each successful import (during cooldown)
      let skipped = 0;
      let processed = 0;
      let invalidFiles = 0;
      let duplicates = 0;

      for (let index = 0; index < items.length; index += 1) {
        if (cancelRequestedRef.current) break;
        const item = items[index];
        const isLast = index === items.length - 1;
        setBatchIndex(index + 1);
        const name =
          item.name.length <= 50
            ? item.name
            : `${item.name.slice(0, 50)}…`;
        setCurrentFileName(name);

        // Use skipRefresh=true to defer refresh until batch completes
        const result = await importLog(item, true);
        if (cancelRequestedRef.current) {
          finalizeCancelledBatch();
          return;
        }
        if (!result.success) {
          if (result.message.toLowerCase().includes('already been imported')) {
            skipped += 1;
          } else if (result.message.toLowerCase().includes('duplicate flight')) {
            duplicates += 1;
          } else {
            // Parse errors, corrupt files, incompatible formats, timeouts, etc.
            invalidFiles += 1;
            console.warn(`Failed to import: ${result.message}`);
          }
        } else {
          processed += 1;
          // Remove from blacklist (allows re-importing)
          if (result.fileHash) {
            await removeFromBlacklist(result.fileHash);
          }
          // Refresh flight list periodically during batch processing.
          // Keep cadence consistent across runtimes.
          if (processed % REFRESH_INTERVAL === 0) {
            refreshFlightListBackground();
          }

          // Only apply cooldown between successful imports (not on last)
          if (!isLast) {
            await runCooldown(5);
            if (cancelRequestedRef.current) {
              finalizeCancelledBatch();
              return;
            }
          }
        }
      }

      if (cancelRequestedRef.current) {
        finalizeCancelledBatch();
        return;
      }

      // Final refresh to ensure everything is up to date
      if (processed > 0) {
        setCurrentFileName(t('importer.refreshingList'));
        const { loadFlights, loadOverview, loadAllTags } = useFlightStore.getState();
        await Promise.all([loadFlights(), loadOverview()]);
        loadAllTags();
      }

      setIsBatchProcessing(false);
      setCurrentFileName(null);
      setBatchTotal(0);
      setBatchIndex(0);
      setCooldownRemaining(0);

      // Build completion message
      const parts: string[] = [];
      if (processed > 0) parts.push(t('importer.filesProcessed', { n: processed }));
      if (skipped > 0) parts.push(`${skipped} ${t('importer.skippedAlready')}`);
      if (duplicates > 0) parts.push(`${duplicates} ${t('importer.skippedDuplicate')}`);
      if (invalidFiles > 0) parts.push(`${invalidFiles} ${t('importer.skippedIncompatible')}`);
      setBatchMessage(`${t('importer.importFinished')} ${parts.join(', ')}.`);
    }
  };

  // Handle file selection via dialog
  const handleBrowse = async () => {
    const files = await pickFiles(browseAcceptString, true);
    await processBatch(files);
  };

  // Handle drag and drop
  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length > 0) {
        await processBatch(acceptedFiles);
      }
    },
    [importLog, apiKeyType]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/octet-stream': allowedExtensionsWithDot,
    },
    multiple: true,
    noClick: true,
  });

  // Sync folder configured on the server
  const [webSyncPath, setWebSyncPath] = useState<string | null>(null);

  useEffect(() => {
    getSyncConfig().then(config => {
      setWebSyncPath(config.syncPath);
    }).catch(() => {
      // Silently ignore
    });
  }, []);

  // Handle sync button click
  const handleSync = async () => {
    cancelRequestedRef.current = false;

    logImporterEvent('Sync started from importer action.', {
      mode: 'web',
    });

    // The server imports one file per request, so progress can be shown
    setIsSyncing(true);
    setBatchMessage(null);

    try {
      // Ensure API key type is fresh before deciding cooldown behavior.
      await loadApiKeyType();
      const currentApiKeyType = useFlightStore.getState().apiKeyType;
      const hasPersonalKey = currentApiKeyType === 'personal';

      // First get the list of files to sync
      const filesResponse = await getSyncFiles();

      if (!filesResponse.syncPath) {
        setIsSyncing(false);
        setBatchMessage('NO_SYNC_FOLDER');
        return;
      }

      if (filesResponse.files.length === 0) {
        setIsSyncing(false);
        setBatchMessage(t('importer.noNewFiles'));
        return;
      }

      // Switch to batch processing mode for progress tracking
      setIsSyncing(false);
      setIsBatchProcessing(true);
      setBatchTotal(filesResponse.files.length);
      setBatchIndex(0);

      logImporterEvent('Web manual sync prefilter summary.', {
        profile: activeProfile,
        candidatesFromServer: filesResponse.files.length,
      });

      let processed = 0;
      let skipped = 0;
      let errors = 0;
      for (let i = 0; i < filesResponse.files.length; i++) {
        if (cancelRequestedRef.current) break;
        const isLast = i === filesResponse.files.length - 1;
        const filename = filesResponse.files[i];
        setBatchIndex(i + 1);
        setCurrentFileName(filename.length > 50 ? `${filename.slice(0, 50)}…` : filename);

        try {
          const result = await syncSingleFile(filename);
          if (result.success) {
            processed++;
            // Refresh flight list every 10 files to show progress
            if (processed % REFRESH_INTERVAL === 0) {
              const { loadFlights, loadOverview, loadAllTags } = useFlightStore.getState();
              Promise.allSettled([loadFlights(), loadOverview()]).then(() => loadAllTags());
            }

            // Match browse import behavior: cooldown only for default/shared key.
            if (!hasPersonalKey && !isLast) {
              await runCooldown(5);
              if (cancelRequestedRef.current) break;
            }
          } else if (
            result.message.toLowerCase().includes('already') ||
            result.message.toLowerCase().includes('duplicate') ||
            result.message.toLowerCase().includes('blacklisted')
          ) {
            skipped++;
          } else {
            errors++;
          }
        } catch (e) {
          console.error(`Failed to sync ${filename}:`, e);
          errors++;
        }
      }

      if (cancelRequestedRef.current) {
        setIsBatchProcessing(false);
        setCurrentFileName(null);
        setBatchTotal(0);
        setBatchIndex(0);
        setBatchMessage('Sync canceled.');
        return;
      }

      setIsBatchProcessing(false);
      setCurrentFileName(null);
      setBatchTotal(0);
      setBatchIndex(0);

      // Final refresh
      if (processed > 0) {
        const { loadFlights, loadOverview, loadAllTags } = useFlightStore.getState();
        await Promise.all([loadFlights(), loadOverview()]);
        loadAllTags();
      }

      // Show result
      if (processed > 0 || skipped > 0 || errors > 0) {
        logImporterEvent('Web manual sync execution summary.', {
          profile: activeProfile,
          imported: processed,
          skipped,
          errors,
        });
        const parts: string[] = [];
        if (processed > 0) parts.push(`${processed} imported`);
        if (skipped > 0) parts.push(`${skipped} skipped`);
        if (errors > 0) parts.push(`${errors} errors`);
        setBatchMessage(t('importer.syncComplete', { parts: parts.join(', ') }));
      } else {
        setBatchMessage(t('importer.noFilesToSync'));
      }
    } catch (e) {
      console.error('Sync failed:', e);
      setBatchMessage(`Sync failed: ${e}`);
      setIsSyncing(false);
      setIsBatchProcessing(false);
    }
  };

  return (
    <div
      {...getRootProps()}
      className={`drop-zone p-4 text-center overflow-hidden ${isDragActive ? 'active' : ''}`}
    >
      <input {...getInputProps()} />

      {isImporting || isBatchProcessing || isSyncing ? (
        <div className="flex flex-col items-center gap-2">
          <div className="w-6 h-6 border-2 border-drone-primary border-t-transparent rounded-full spinner" />
          <span className="text-xs text-gray-400 break-all text-center w-full px-2">
            {cooldownRemaining > 0
              ? t('importer.coolingDown', { n: cooldownRemaining })
              : isSyncing
              ? t('importer.scanningSync')
              : currentFileName
              ? t('importer.importingName', { name: currentFileName })
              : t('importer.importingGeneric')}
          </span>
          {batchTotal > 0 && (
            <span className="text-xs text-drone-primary font-medium">
              {t('importer.filesProgress', { n: batchIndex, total: batchTotal })}
            </span>
          )}
        </div>
      ) : (
        <>
          <div className="mb-2">
            <svg
              className="w-8 h-8 mx-auto text-gray-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
              />
            </svg>
          </div>
          <p className="text-xs text-gray-400 mb-3">
            {isDragActive
              ? t('importer.dropFileHere')
              : t('importer.importFlightLog')}
          </p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={handleBrowse}
              className="btn-primary text-sm py-1.5 px-5 force-white"
              disabled={isImporting || isBatchProcessing || isSyncing}
            >
              {t('importer.browse')}
            </button>
            {webSyncPath && (
              <button
                onClick={handleSync}
                className="btn-primary text-sm py-1.5 px-5 force-white"
                disabled={isImporting || isBatchProcessing || isSyncing}
                title={`Sync from server: ${webSyncPath}`}
              >
                <div className="flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  {t('importer.sync')}
                </div>
              </button>
            )}
          </div>
          <div className="mt-2 flex gap-2 justify-center">
            <button
              onClick={() => setIsManualEntryOpen(true)}
              className="btn-primary text-sm py-1.5 px-3 force-white"
              disabled={isImporting || isBatchProcessing || isSyncing}
              title="Add a flight manually without a log file"
            >
              <div className="flex items-center gap-1">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                {t('importer.manualEntry')}
              </div>
            </button>
            <a
              href="https://github.com/arpanghosh8453/Drone-Cloud-Sync"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary text-sm py-1.5 px-3 force-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 18a4 4 0 01-.88-7.903A5 5 0 1115.9 8L16 8a5 5 0 011 9.9H7z" />
              </svg>
              DJI Cloud
            </a>
          </div>

          {/* Sync folder status */}

          {webSyncPath && (
            <p className="mt-2 text-[10px] text-gray-500 truncate max-w-full" title={webSyncPath}>
              Sync: {webSyncPath} (auto-sync on cron)
            </p>
          )}

          {batchMessage && (
            batchMessage === 'NO_SYNC_FOLDER' ? (
              <div className="mt-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30">
                <div className="flex items-center gap-2 text-amber-400">
                  <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                  </svg>
                  <span className="text-xs font-medium">{t('importer.syncNotConfigured')}</span>
                </div>
                <p className="mt-1 text-[10px] text-amber-300">
                  {t('importer.setSyncPath')}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-gray-400">{batchMessage}</p>
            )
          )}

        </>
      )}

      {/* Manual Entry Modal */}
      <ManualEntryModal
        isOpen={isManualEntryOpen}
        onClose={() => setIsManualEntryOpen(false)}
      />
    </div>
  );
}
