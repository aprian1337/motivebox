const KEY = "motivebox_reloaded_at";

/**
 * After a deploy, a tab that was open still asks for the old build's files, which are gone. Loads the
 * new build instead of failing. At most once a minute, so a file that is really broken cannot loop.
 */
export function reloadWhenBuildIsStale(): void {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    event.preventDefault();
    window.location.reload();
  });
}
