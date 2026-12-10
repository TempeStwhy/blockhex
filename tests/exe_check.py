#!/usr/bin/env python3
"""Runs dist/BlockHex.exe and looks inside it through the DevTools protocol of its WebView2 control.

usage (Windows Python, standard library only):
  python tests/exe_check.py                      embedded page: runs the example scripts 01 and 04 (their exports are not saved)
  python tests/exe_check.py auto=ops [auto=...]  test page build/app_test.html with these scenarios (see tests/auto.js)
  add shot=<file.png> to save a screenshot of the window contents of the last run
The program window appears on the desktop while this runs and is closed at the end.
"""
import base64, json, os, socket, struct, subprocess, sys, time, urllib.request

D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXE = os.path.join(D, 'dist', 'BlockHex.exe')
PORT = 9351
fails = 0


def check(name, cond, info=''):
    global fails
    fails += 0 if cond else 1
    sys.stdout.buffer.write((('PASS ' if cond else 'FAIL ') + name + ('  [' + str(info) + ']' if info != '' else '') + '\n').encode('utf-8'))
    sys.stdout.flush()


class CDP:
    def __init__(self, ws_url):
        host, path = ws_url[5:].split('/', 1)
        h, p = host.split(':')
        self.s = socket.create_connection((h, int(p)), timeout=300)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (path, host, key)).encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            buf += self.s.recv(4096)
        assert b' 101 ' in buf.split(b'\r\n')[0], buf[:100]
        self.buf = buf.split(b'\r\n\r\n', 1)[1]
        self.id = 0

    def _read(self, n):
        while len(self.buf) < n:
            d = self.s.recv(1 << 16)
            if not d:
                raise IOError('socket closed')
            self.buf += d
        r, self.buf = self.buf[:n], self.buf[n:]
        return r

    def _recv(self):
        msg = b''
        while True:
            b0, b1 = self._read(2)
            n = b1 & 127
            if n == 126:
                n = struct.unpack('>H', self._read(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self._read(8))[0]
            data = self._read(n)
            if b0 & 15 in (0, 1, 2):
                msg += data
                if b0 & 128:
                    return json.loads(msg.decode('utf-8'))

    def call(self, method, **params):
        self.id += 1
        d = json.dumps({'id': self.id, 'method': method, 'params': params}).encode('utf-8')
        mask = os.urandom(4)
        head = b'\x81' + (bytes([128 | len(d)]) if len(d) < 126 else b'\xfe' + struct.pack('>H', len(d)) if len(d) < 65536 else b'\xff' + struct.pack('>Q', len(d)))
        self.s.sendall(head + mask + bytes(c ^ mask[i & 3] for i, c in enumerate(d)))
        while True:
            m = self._recv()
            if m.get('id') == self.id:
                if 'error' in m:
                    raise RuntimeError(m['error'])
                return m['result']

    def js(self, expr):
        r = self.call('Runtime.evaluate', expression=expr, awaitPromise=True, returnByValue=True)
        if 'exceptionDetails' in r:
            raise RuntimeError(r['exceptionDetails'].get('exception', {}).get('description', str(r['exceptionDetails'])))
        return r['result'].get('value')


def launch(args):
    env = dict(os.environ, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=%d' % PORT)
    p = subprocess.Popen([EXE] + args, env=env)
    for _ in range(120):
        time.sleep(0.5)
        try:
            tabs = json.loads(urllib.request.urlopen('http://127.0.0.1:%d/json' % PORT, timeout=2).read().decode('utf-8'))
            page = [t for t in tabs if t.get('type') == 'page' and t.get('url', '').startswith('https://blockhex.app/')]
            if page:
                return p, CDP(page[0]['webSocketDebuggerUrl'])
        except Exception:
            pass
    p.kill()
    raise RuntimeError('the WebView2 control of BlockHex.exe did not appear')


def wait(c, expr, seconds):
    for _ in range(int(seconds * 2)):
        if c.js(expr):
            return True
        time.sleep(0.5)
    return False


def save_dialog(p, c):
    """an export of the page must open the "save as" dialog of the host and write the file where the dialog says"""
    import ctypes, tempfile
    from ctypes import wintypes
    u = ctypes.windll.user32
    dst = os.path.join(tempfile.gettempdir(), 'bh_exe_check_%d.vtk' % os.getpid())
    if os.path.exists(dst):
        os.remove(dst)
    c.js('(() => { const a = BHApp.api; a.reset(); a.block([0, 0, 0], [1, 1, 1]); a.setDefaultN(2); a.mesh(); a.exportVTK("box.vtk"); })()')
    found = []

    def each(h, _):
        pid = wintypes.DWORD()
        u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        cls = ctypes.create_unicode_buffer(64)
        u.GetClassNameW(h, cls, 64)
        if pid.value == p.pid and cls.value == '#32770' and u.IsWindowVisible(h):
            found.append(h)
        return True
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)(each)
    for _ in range(40):
        u.EnumWindows(proc, 0)
        if found:
            break
        time.sleep(0.25)
    check('exe: export opens the save dialog', bool(found))
    if not found:
        return
    time.sleep(0.7)
    u.FindWindowExW.restype = wintypes.HWND
    u.FindWindowExW.argtypes = [wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR]
    u.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPCWSTR]
    edits = []

    def child(h, _):
        cls = ctypes.create_unicode_buffer(64)
        u.GetClassNameW(h, cls, 64)
        if cls.value == 'Edit':
            edits.append(h)
        return True
    cproc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)(child)
    u.EnumChildWindows(found[0], cproc, 0)
    name = ctypes.create_unicode_buffer(260)
    edit = None
    for h in edits:                                     # the file name box is the edit that holds the proposed name
        u.SendMessageW(h, 0x000D, 260, name)            # WM_GETTEXT (GetWindowText does not cross processes)
        if name.value:
            edit = h
            break
    check('exe: the save dialog has a file name box', edit is not None, str(len(edits)) + ' edit controls')
    if edit is None:
        u.PostMessageW(found[0], 0x0010, 0, 0)          # WM_CLOSE
        return
    u.SendMessageW(edit, 0x000C, 0, dst)                # WM_SETTEXT
    u.PostMessageW(found[0], 0x0111, 1, 0)              # WM_COMMAND IDOK
    for _ in range(40):
        if os.path.exists(dst) and os.path.getsize(dst) > 0:
            break
        time.sleep(0.25)
    text = open(dst, encoding='utf-8').read() if os.path.exists(dst) else ''
    check('exe: the dialog proposes the file name and the file is written', name.value == 'box.vtk' and 'CELL_TYPES 8' in text, name.value + ', ' + str(len(text)) + ' bytes')
    if os.path.exists(dst):
        os.remove(dst)


def shot(c, path):
    open(path, 'wb').write(base64.b64decode(c.call('Page.captureScreenshot', format='png')['data']))
    print('screenshot', path)


args = sys.argv[1:]
png = next((a[5:] for a in args if a.startswith('shot=')), None)
scen = [a for a in args if not a.startswith('shot=')]
if not os.path.exists(EXE):
    sys.exit('no ' + EXE + ' (run desktop/build.sh)')
if not scen:
    p, c = launch([])
    try:
        check('exe: embedded page loaded', wait(c, 'document.readyState === "complete" && !!window.BHApp', 60), c.js('location.href'))
        check('exe: WebGL context', c.js('!!document.getElementById("cv").getContext("webgl2") || !!document.getElementById("cv").getContext("webgl")'))
        check('exe: ribbon and model manager', c.js('document.querySelectorAll("#ribbon .rb").length') > 25 and c.js('!!document.getElementById("tree")'), c.js('document.querySelectorAll("#ribbon .rb").length'))
        check('exe: no test code in the embedded page', c.js('!document.getElementById("out")'))
        save_dialog(p, c)
        c.js('HTMLAnchorElement.prototype.click = function () {}')   # the exports of the scripts must not open the save dialog
        for name, want in (('01_带孔方块.js', [2640, 2000]), ('04_pipetee.js', [12110, 10846])):
            r = c.js('(async () => { const A = BHApp, code = BH_SCRIPTS[%s]; const ok = await A.runScript(code);'
                     ' return [ok, A.model.mesh ? A.model.mesh.nn : 0, A.model.mesh ? A.model.mesh.ne : 0, A.model.mesh ? A.model.mesh.nneg : -1, document.getElementById("status").textContent]; })()' % json.dumps(name))
            check('exe: script ' + name, r[0] is True and r[1:3] == want and r[3] == 0, r)
        c.js('document.querySelector("[data-tab=mesh]").click()')
        time.sleep(1)
        if png:
            shot(c, png)
    finally:
        p.terminate()
for s in scen:
    p, c = launch(['--page', os.path.join(D, 'build', 'app_test.html'), '--hash', s])
    try:
        done = wait(c, 'document.title === "DONE"', 400)
        out = (c.js('(document.getElementById("out") || {}).textContent || ""') or '').split('\n')
        n = sum(l.startswith('PASS') for l in out)
        bad = [l for l in out if l.startswith('FAIL') or 'EXCEPTION' in l]
        check('exe: ' + s, done and not bad and 'END' in out, '%d PASS, %d FAIL / EXCEPTION%s' % (n, len(bad), ''.join(' | ' + b[:200] for b in bad[:3])))
        nums = [l for l in out if '个六面体' in l or l.startswith('SCRIPT ') or 'REPLAY' in l]
        for l in nums[:4]:
            sys.stdout.buffer.write(('     ' + l[:200] + '\n').encode('utf-8'))
        if png:
            shot(c, png)
    finally:
        p.terminate()
    time.sleep(1.5)
print('RESULT: ' + ('%d FAILED' % fails if fails else 'ALL PASS'))
