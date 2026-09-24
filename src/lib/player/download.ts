// Cross-origin URLs (the CDN serving track audio) ignore the plain HTML
// `download` attribute — browsers only honor that for same-origin links, so
// clicking a direct <a href> to one just navigates to (or plays) the file
// instead of downloading it, regardless of any query-string hint the CDN
// might otherwise support. Fetching it into memory and downloading *that*
// blob works unconditionally: a blob: URL is always same-origin to the page
// that created it.
export async function downloadFile(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
