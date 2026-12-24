#!/usr/bin/env python3
"""Opens the built Studio in WebKit, Safari's engine, at iPhone size and scrolls every page to the end.

Fails when a page uses more memory than its budget. An iPhone closes a page that takes about 1.5 GB,
which looks like a crash. Chromium does not show the problem, so this cannot be a Playwright test.

  apt-get install python3-gi gir1.2-webkit-6.0 gstreamer1.0-libav gstreamer1.0-plugins-good xvfb
  pnpm --filter @motivebox/studio exec vite preview --port 4173 &
  xvfb-run -s "-screen 0 1300x2400x24" python3 scripts/dev/check-memory.py http://localhost:4173
"""
import os
import sys

# Before GTK starts: three device pixels per CSS pixel, as on an iPhone.
os.environ.update(GDK_SCALE="3", GDK_BACKEND="x11", LIBGL_ALWAYS_SOFTWARE="1")
# Containers and CI machines do not allow the namespaces of WebKit's sandbox. Only our own pages open.
os.environ.update(WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS="1")

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("WebKit", "6.0")
from gi.repository import GLib, Gtk, WebKit  # noqa: E402

# Megabytes. Pages measured 760 and 390 when this was written; the crash measured 1510 and 1370.
PAGES = [("/", 1000), ("/studio", 700), ("/developers", 700)]
SCROLL = """
scrollBy({ top: 240, behavior: "instant" });
scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
"""


def web_process_mb() -> int:
    total = 0
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            with open(f"/proc/{pid}/comm") as comm:
                if not comm.read().startswith("WebKitWebProces"):
                    continue
            with open(f"/proc/{pid}/smaps_rollup") as smaps:
                total += next(int(line.split()[1]) for line in smaps if line.startswith("Pss:"))
        except (OSError, StopIteration):
            continue  # It ended, or belongs to someone else.
    return total // 1024


def measure(url: str) -> int:
    """Returns the most memory the page used, or raises when the page died."""
    loop = GLib.MainLoop()
    result = {"peak": 0, "steps": 0, "error": None}

    window = Gtk.Window(default_width=393, default_height=740)
    view = WebKit.WebView()
    view.get_settings().set_media_playback_requires_user_gesture(False)
    window.set_child(view)
    window.present()

    def fail(reason: str) -> None:
        result["error"] = reason
        loop.quit()

    def sample() -> None:
        result["peak"] = max(result["peak"], web_process_mb())

    def scrolled(_view, task) -> None:
        try:
            at_end = view.evaluate_javascript_finish(task).to_boolean()
        except GLib.Error as error:
            return fail(error.message)
        sample()
        result["steps"] += 1
        if result["steps"] > 200:
            return fail("the page has no end")
        if at_end:
            GLib.timeout_add(1500, lambda: (sample(), loop.quit())[1])
        else:
            GLib.timeout_add(250, step)
        return None

    def step() -> bool:
        view.evaluate_javascript(SCROLL, -1, None, None, None, scrolled)
        return False

    view.connect("web-process-terminated", lambda _view, reason: fail(f"the page died: {reason}"))
    view.connect("load-failed", lambda _view, _event, _uri, error: fail(error.message))
    GLib.timeout_add(4000, step)
    GLib.timeout_add_seconds(90, lambda: fail("took longer than 90 seconds"))
    view.load_uri(url)
    loop.run()
    window.destroy()
    if result["error"]:
        raise RuntimeError(result["error"])
    if result["peak"] == 0:
        raise RuntimeError("could not read the memory of the page")
    return result["peak"]


def main() -> int:
    base = sys.argv[1].rstrip("/")
    page, budget = PAGES[int(sys.argv[2])] if len(sys.argv) > 2 else (None, None)
    if page is None:
        # One process per page, so that nothing of the last page counts for the next.
        codes = [os.spawnv(os.P_WAIT, sys.executable, [sys.executable, __file__, base, str(i)]) for i in range(len(PAGES))]
        return 1 if any(codes) else 0
    try:
        peak = measure(base + page)
    except RuntimeError as error:
        print(f"FAIL {page}: {error}")
        return 1
    print(f"{'ok  ' if peak <= budget else 'FAIL'} {page}: {peak} MB of {budget} MB")
    return 0 if peak <= budget else 1


if __name__ == "__main__":
    if not Gtk.init_check():
        sys.exit("needs a display; run it with xvfb-run")
    sys.exit(main())
