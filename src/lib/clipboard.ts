/** Copy text, including on plain HTTP pages where the Clipboard API is missing. */
export async function copyText(value: string) {
  try {
    if (navigator.clipboard) { await navigator.clipboard.writeText(value); return; }
  } catch { /* HTTP deployments may require the selection-based fallback. */ }
  const previous = document.activeElement;
  const input = document.createElement('textarea');
  input.value = value;
  input.style.position = 'fixed'; input.style.opacity = '0';
  document.body.appendChild(input); input.select();
  try { if (!document.execCommand('copy')) throw new Error('copy'); }
  finally { input.remove(); if (previous instanceof HTMLElement) previous.focus(); }
}
