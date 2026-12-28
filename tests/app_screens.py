"""Opens the app's main screens in a browser (the web build of the same code the phones run) and
fails if any of them crashes. The server is faked: a few answers are given, everything else answers
"not found", so each screen must also cope with a request failing.

    python3 tests/app_screens.py public/web
"""
import asyncio, functools, http.server, json, os, sys, threading

ROOT = sys.argv[1] if len(sys.argv) > 1 else 'public/web'
PORT = 8790

class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def send_head(self):
        p = self.translate_path(self.path.split('?')[0])
        if not os.path.exists(p) or (os.path.isdir(p) and not os.path.exists(os.path.join(p, 'index.html'))):
            self.path = '/index.html'
        return super().send_head()

AUTHOR = {"id": 5, "name": "LuKa", "username": "luka", "avatar": "", "verified": True, "following": False}
WAVE = {"id": 1, "kind": "video", "video": "https://media.test/v.mp4", "poster": "", "caption": "#test", "trackId": 1, "soundStart": 0,
        "soundVolume": 1, "videoVolume": 1, "duration": 10, "width": 720, "height": 1280, "views": 3, "likes": 1, "comments": 0, "saves": 0,
        "shares": 0, "allowComments": True, "at": "2026-12-09T10:00:00Z", "author": AUTHOR, "liked": False, "saved": False, "mine": False, "tags": ["test"]}
ANSWERS = {
    '/api/app/w/waves/1/insights': {"wave": WAVE, "views": 30, "reached": 12, "seconds": 90, "finished": 4, "followers": 3, "signed": 5, "days": [], "hold": [], "viewers": []},
    '/api/app/catalog': {"tracks": [{"id": 1, "kind": "frequency", "title": "Song", "media_url": "https://media.test/a.m4a", "artwork_url": "", "artist_id": 9, "published": 1}],
                         "artists": [{"id": 9, "name": "LuKa", "username": "luka", "verified": 1, "owner": 1}], "home": {}},
    '/api/app/me': {"listener": {"id": 5, "name": "LuKa", "username": "luka", "avatar": "", "email": "a@b.co"}},
    '/api/app/w/feed': {"waves": [WAVE]},
    '/api/app/w/profile/person/5': {"author": AUTHOR, "mine": True, "stats": {"following": 1, "followers": 2, "likes": 3}, "waves": [WAVE], "liked": []},
    '/api/app/w/waves/1': {"wave": WAVE},
    '/api/app/w/discover': {"tags": [], "top": []},
    '/api/app/w/activity': {"items": []},
    '/api/app/w/sounds': {"hot": [1], "saved": [], "recent": [], "counts": {}},
    '/api/app/s/inbox': {"threads": []},
    '/api/app/alerts': {"last": 0, "alerts": []},
}

SCREENS = ['/', '/search', '/library', '/waves', '/wave-profile?kind=person&id=5', '/wave-detail?id=1', '/wave-search',
           '/wave-activity', '/messages', '/settings', '/wave-settings', '/profile', '/support', '/account',
           '/person?id=5', '/artist?id=9', '/people-list?id=5&kind=followers', '/who', '/welcome', '/player', '/playlists', '/top',
           '/edit-profile', '/wave-edit-profile', '/following', '/uploads', '/insights', '/studio', '/panel', '/panel-ticket?id=1', '/panel-person?id=1', '/panel-page?page=artists', '/panel-page?page=verify', '/panel-page?page=reports', '/panel-page?page=activity', '/panel-page?page=site', '/story', '/story-create', '/wave-scheduled',
           '/wave-requests', '/wave-insights', '/wave-insights?id=1', '/wave-collection?id=1', '/find-people', '/listening', '/wave-qr?id=5&name=LuKa&username=luka', '/wave-post', '/wave?id=1&comment=2', '/wave-settings?page=content', '/wave-settings?page=feed-words']

async def main():
    from playwright.async_api import async_playwright
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Files, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    failed = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        # A few at a time: each one is mostly waiting, and every screen still gets its whole time.
        few = asyncio.Semaphore(5)
        async def look(screen):
          async with few:
            page = await browser.new_page(viewport={'width': 390, 'height': 844})
            crashes = []
            page.on('pageerror', lambda e: crashes.append(str(e)))
            async def answer(route):
                path = route.request.url.split('://', 1)[1].split('/', 1)[1].split('?')[0]
                path = '/' + path
                if path in ANSWERS: return await route.fulfill(json=ANSWERS[path])
                return await route.fulfill(status=404, json={"error": "Not found."})
            await page.route('**/api/**', answer)
            # A real (blank) film, so what plays by itself on a screen can play here too.
            film = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'blank.webm'), 'rb').read()
            await page.route('https://media.test/**', lambda r: r.fulfill(status=200, content_type='video/webm', body=film))
            await page.add_init_script("localStorage.setItem('luka.session','test-token')")
            await page.goto(f'http://127.0.0.1:{PORT}{screen}', wait_until='domcontentloaded')
            await page.wait_for_timeout(6000)
            # The error screen the app shows when a screen fails to draw.
            broke = await page.get_by_text('Something went wrong. Try again.').count()
            if crashes or broke:
                failed.append((screen, crashes[:3] or ['error screen shown']))
            print(('FAIL ' if crashes or broke else 'ok   ') + screen, flush=True)
            await page.close()
        await asyncio.gather(*(look(screen) for screen in SCREENS))
        await browser.close()
    server.shutdown()
    for screen, errs in failed:
        print(f'\n{screen}:\n  ' + '\n  '.join(errs))
    sys.exit(1 if failed else 0)

asyncio.run(main())
