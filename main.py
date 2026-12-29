"""
Mighty Mouse - backend.

Jobs (each is a section below, marked "# ---- name ----"; see ARCHITECTURE.md for the feature map):
  - settings      : stores the frontend's settings (DEFAULTS here must match DEFAULTS in src/core/settings.ts)
  - mouse chords  : watches mouse button events (read-only, nothing is grabbed or logged) and runs the
                    action chosen for a chord (open the Steam menu, press Esc, press custom keys)
  - virtual keys  : presses keys for custom dock buttons and the chords' custom keys (uinput)
  - web keyboard  : watches Steam's built-in web browser for clicks on text fields
  - audio output  : switches to the next audio output (pactl, as the desktop user)
  - Game Mode     : tells the frontend whether Steam runs in Game Mode (screen reader button)
Uses raw /dev/input reads, so no extra Python packages are needed.
Needs the "root" flag in plugin.json to read /dev/input.

Everything it creates lives in Decky's own settings / runtime / log folders for this plugin
(removed again by _uninstall) or is a virtual keyboard that exists only while it is loaded.
"""
import asyncio
import base64
import fcntl
import glob
import json
import os
import pwd
import shutil
import subprocess
import struct
import time
import urllib.request
from urllib.parse import urlparse

import decky

# struct input_event on 64-bit Linux: timeval (2 longs), type, code, value
EVENT_FMT = "llHHi"
EVENT_SIZE = struct.calcsize(EVENT_FMT)
EV_KEY = 1
BTN_LEFT, BTN_RIGHT, BTN_MIDDLE, BTN_SIDE, BTN_EXTRA = 272, 273, 274, 275, 276
MOUSE_BUTTONS = {BTN_LEFT, BTN_RIGHT, BTN_MIDDLE, BTN_SIDE, BTN_EXTRA}

# name -> buttons; the setting holding the action is "chord<name>Action", keys in "chord<name>Keys"
CHORDS = {
    "Lmr": {BTN_LEFT, BTN_RIGHT, BTN_MIDDLE},  # left + right + wheel click
    "Side": {BTN_SIDE, BTN_EXTRA},             # back + forward side buttons
}

# --- virtual keyboard (uinput) for custom dock buttons ---
UI_SET_EVBIT = 0x40045564
UI_SET_KEYBIT = 0x40045565
UI_DEV_CREATE = 0x5501
UI_DEV_DESTROY = 0x5502
EV_SYN = 0


def _build_keymap():
    """Key name -> Linux key code table, built from the names the frontend uses (see KEY_LABEL/CODE_TO_KEY in src/core/keys.ts)."""
    m = {
        "ESC": 1, "MINUS": 12, "EQUAL": 13, "BACKSPACE": 14, "TAB": 15,
        "LEFTBRACE": 26, "RIGHTBRACE": 27, "ENTER": 28, "LEFTCTRL": 29,
        "SEMICOLON": 39, "APOSTROPHE": 40, "GRAVE": 41, "LEFTSHIFT": 42,
        "BACKSLASH": 43, "COMMA": 51, "DOT": 52, "SLASH": 53, "RIGHTSHIFT": 54,
        "LEFTALT": 56, "SPACE": 57, "CAPSLOCK": 58, "F11": 87, "F12": 88,
        "RIGHTCTRL": 97, "SYSRQ": 99, "RIGHTALT": 100, "HOME": 102, "UP": 103,
        "PAGEUP": 104, "LEFT": 105, "RIGHT": 106, "END": 107, "DOWN": 108,
        "PAGEDOWN": 109, "INSERT": 110, "DELETE": 111, "MUTE": 113,
        "VOLUMEDOWN": 114, "VOLUMEUP": 115, "LEFTMETA": 125, "NEXTSONG": 163,
        "PLAYPAUSE": 164, "PREVIOUSSONG": 165, "BRIGHTNESSDOWN": 224,
        "BRIGHTNESSUP": 225,
    }
    for i, ch in enumerate("1234567890"):
        m[ch] = 2 + i
    for i, ch in enumerate("QWERTYUIOP"):
        m[ch] = 16 + i
    for i, ch in enumerate("ASDFGHJKL"):
        m[ch] = 30 + i
    for i, ch in enumerate("ZXCVBNM"):
        m[ch] = 44 + i
    for i in range(10):
        m[f"F{i + 1}"] = 59 + i
    return m


KEYMAP = _build_keymap()

# Build label (keep equal to BUILD in src/core/build.ts); logged at start-up.
BUILD = "2026-12-28-x9"

# Options every dock has, their defaults for a new dock (and for any option a saved dock lacks), and the dock
# a fresh install starts with. Mirrored in src/core/settings.ts (DockCfg, DOCK_DEFAULTS, MAIN_DOCK). Every dock is
# the same kind of thing; the first one is no different and can be removed like the others.
DOCK_DEFAULTS = {
    "dockEnabled": True,       # "Show this Dock"
    "customButtons": [],       # the dock's buttons, in order
    "dockShade": "light",      # dark | light
    "buttonOpacity": 0,        # % opacity of the button shapes (0 = see-through until hovered, 100 = solid)
    "dockMode": "always",      # always | hover
    "dockAnchor": "topRight",  # topRight | topLeft | bottomRight | bottomLeft
    "dockX": 390,
    "dockY": 5,                # top corners: 5 from the top; bottom corners: 1 from the bottom
    "rollDir": "down",         # down | up | left | right
    "rollDelay": 1000,
    "zoneW": 120,
    "zoneH": 40,
    "showZone": False,
    "dockName": "",            # "" = "Dock N" (its place in the list)
    "dockVertical": False,     # buttons in a column
    "dockAlign": "start",      # column alignment: start | center | end
    "dockScale": 100,          # size of the dock's buttons in % (100 = normal)
    "dockGap": 0,              # extra space between the dock's buttons in px (0 = normal)
    "dockBackdrop": False,     # capsule behind the buttons (rolled out or always visible)
    "backdropShade": "dark",   # dark | light
    "backdropTransparency": 8, # % (0 = solid)
    "dockUniform": False,      # vertical column: all buttons as wide as the widest
    "dockStroke": False,       # outline round each button, in the icons' colour
    "tabShow": False,          # roll-out: "Visible Rollout Button" ("tab") on the hover spot
    "tabIcon": "arrow",        # what the tab shows: arrow (the roll-out direction) | dock (its name) | none | name (custom text)
    "tabName": "",             # the tab's custom text (tabIcon "name")
    "tabShade": "light",       # the tab's own tint: dark | light
    "tabOpacity": 60,          # the tab's own opacity in %
    "rollClick": False,        # roll-out with a visible tab: only a click on the tab rolls the dock out
}
# [features] Options of the features in src/features/experimental/ (mirrored from src/core/scroll-config.ts).
FEATURE_DOCK_DEFAULTS = {
    "dockScroll": False,       # "Scrolling Dock": a set length, its buttons scroll inside it
    "scrollLength": 240,       # px along the dock at 100 % size
    "scrollLoop": False,       # comes back around instead of a start and an end
    "scrollEdge": "fade",      # fade | shelf
    "scrollArrows": True,      # arrows at the ends
    "scrollTrack": "before",   # none | before (above / left) | after (below / right)
}
DOCK_DEFAULTS.update(FEATURE_DOCK_DEFAULTS)
MAX_BUTTONS = 50               # per dock (the panel offers 20, or 50 on a scrolling dock)
DOCK_KEYS = tuple(DOCK_DEFAULTS)
MAX_DOCKS = 4
MAIN_DOCK = {
    **DOCK_DEFAULTS, "id": "main", "dockName": "Main Dock", "dockShade": "light", "buttonOpacity": 0,
    "dockAnchor": "bottomLeft", "dockX": 240, "dockY": 1,
    "customButtons": [{"id": a, "label": "", "keys": [], "action": a} for a in ("home", "library", "qam", "osk")],
}

DEFAULTS = {
    "arrows": True,
    "arrowsAll": False,        # arrows on every scrollable row on screen, not only the hovered one
    "docksAll": True,          # the Dock section's switch: off hides every dock and its settings
    "docks": [MAIN_DOCK],      # every dock (at most MAX_DOCKS), in the panel's order
    "middleDrag": True,
    "navAll": True,
    "clockHover": True,        # the clock shortcut lights up when hovered            # Mouse Navigation's section switch: off turns off its arrows and middle-drag
    "autoOskWeb": True,
    "arrowShade": "dark",      # dark | light
    "arrowIntensity": 60,
    "arrowFlush": True,
    "arrowFixed": False,
    "gameArrowOffset": 0,
    "gameArrowHeight": 100,
    "clockButton": True,
    "chordEnabled": True,
    "chordLmrAction": "menu",  # menu | esc | custom | empty
    "chordLmrKeys": [],
    "chordSideAction": "empty",
    "chordSideKeys": [],
    "accessEntry": True,
    "autoOsk": True,
    "holdMs": 600,
}


# ---------------------------------------------------------------------------------------
# Web-page text fields. Steam's built-in browser shows pages in separate views the plugin's UI
# code cannot reach, so the backend attaches to them through Steam's local debugging port (the
# same one Decky itself uses), listens for "a text box was clicked" and tells the frontend.
# It only ever reports that a click happened: no page content, URL or text leaves the page.
# The listener lives in the debugging session, so it disappears when the plugin unloads.
# ---------------------------------------------------------------------------------------
CEF_PORT = 8080
CDP_BINDING = "mightyMouseOsk"
WEB_JS = """
(() => {
  if (window.__mightyMouseOsk) return;
  window.__mightyMouseOsk = true;
  const BAD = /^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/i;
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || e.pointerType === 'touch' || !window.mightyMouseOsk) return;
    const t = e.target;
    const f = t && t.closest ? t.closest('input,textarea,[contenteditable=""],[contenteditable="true"]') : null;
    if (!f) return;
    if (f.tagName === 'INPUT' && BAD.test(f.type)) return;
    try { window.mightyMouseOsk('open'); } catch (_) {}
  }, true);
})();
"""


class _WS:
    """Minimal WebSocket client (RFC 6455), enough for the DevTools protocol."""

    def __init__(self, reader, writer):
        self.reader, self.writer = reader, writer

    @classmethod
    async def connect(cls, url):
        """Opens the TCP connection and performs the WebSocket handshake with Steam's CEF debug port."""
        u = urlparse(url)
        host, port = u.hostname, u.port or 80
        reader, writer = await asyncio.open_connection(host, port)
        key = base64.b64encode(os.urandom(16)).decode()
        path = u.path + (f"?{u.query}" if u.query else "")
        writer.write(
            (f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
             f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode()
        )
        await writer.drain()
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 5)
        if b" 101 " not in head.split(b"\r\n", 1)[0]:
            writer.close()
            raise ConnectionError("websocket upgrade refused")
        return cls(reader, writer)

    def _frame(self, opcode, data: bytes):
        """Builds one masked client-to-server WebSocket frame (clients must mask)."""
        n = len(data)
        head = bytearray([0x80 | opcode])
        if n < 126:
            head.append(0x80 | n)
        elif n < 65536:
            head.append(0x80 | 126)
            head += struct.pack(">H", n)
        else:
            head.append(0x80 | 127)
            head += struct.pack(">Q", n)
        mask = os.urandom(4)
        head += mask
        return bytes(head) + bytes(b ^ mask[i % 4] for i, b in enumerate(data))

    async def send(self, text: str):
        """Sends a text message (a DevTools JSON command)."""
        self.writer.write(self._frame(0x1, text.encode()))
        await self.writer.drain()

    async def recv(self):
        """Next text message, or None when the other side closed."""
        buf = b""
        while True:
            b1, b2 = await self.reader.readexactly(2)
            op, ln = b1 & 0x0F, b2 & 0x7F
            if ln == 126:
                ln = struct.unpack(">H", await self.reader.readexactly(2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", await self.reader.readexactly(8))[0]
            payload = await self.reader.readexactly(ln)
            if op == 0x8:
                return None
            if op == 0x9:  # ping -> pong
                self.writer.write(self._frame(0xA, payload))
                await self.writer.drain()
                continue
            if op in (0x1, 0x0):
                buf += payload
                if b1 & 0x80:
                    return buf.decode("utf-8", "replace")

    def close(self):
        """Closes the connection, ignoring errors."""
        try:
            self.writer.close()
        except Exception:
            pass


class Plugin:
    """Decky calls into this class: public methods are callable from the frontend; _main/_unload/_uninstall are lifecycle hooks."""
    async def _main(self):
        """Plugin start-up: load settings, then start the mouse-device scanner and the web-page text-field watcher. The virtual keyboard is NOT created here (lazily, see press_keys)."""
        self.loop = asyncio.get_event_loop()
        self.settings = dict(DEFAULTS)
        saved = self._load()
        self._upgrade_old_settings(saved)
        self.settings.update({k: v for k, v in saved.items() if k in DEFAULTS})
        # every dock checked, and any option a dock lacks filled in with its default
        self.settings["docks"] = self._clean_docks(self.settings.get("docks", []))
        self._save()  # keeps the one-time changes
        self.fds = {}        # path -> fd
        self.held = set()    # (path, code)
        self.fired = {}      # chord name -> already fired during this hold
        self.chord_tasks = {}
        # The virtual keyboard is created lazily by press_keys() the first time a key press is
        # needed, so a user who never uses custom keys never gets an extra input device.
        self.ufd = None
        self.not_mice = {}   # path -> time it was last found not to be a mouse
        self.scan_task = self.loop.create_task(self._scan_loop())
        self.web_task = self.loop.create_task(self._web_loop())
        decky.logger.info(f"Mighty Mouse started (backend build {BUILD})")

    # ---- one-time upgrades of settings saved by TEST builds (before the first public release) ----
    # Only installs that ran a development build can have these old values. They are kept so the developer's
    # own test device upgrades cleanly; each step is a no-op on a settings file this build has saved. Once no
    # such installs remain, _upgrade_old_settings and _docks_from_old (and the "saved before the Dock Backdrop
    # option" lines in _clean_docks) can be deleted.
    def _upgrade_old_settings(self, saved):
        """Before merging: rewrites old values in the saved file in place."""
        if "chord" in saved and "chordLmrAction" not in saved:
            # older versions had one chord to choose; map it onto the two chords
            if saved.get("chord") == "side":
                saved["chordSideAction"], saved["chordLmrAction"] = "menu", "empty"
            if saved.get("chord") == "off":
                saved["chordEnabled"] = False
        if saved and "docks" not in saved:
            # saved before every dock was alike: the first dock's options were top-level settings (with three
            # built-in buttons), docks 2-4 were "extraDocks". Each becomes an entry in "docks", looking the same.
            saved["docks"] = self._docks_from_old(saved)
            if not saved.get("extraDocks"):
                saved["docksAll"] = True  # the old master switch only counted with more than one dock

    @staticmethod
    def _docks_from_old(saved):
        """The dock list for a settings file saved before every dock was alike (see _upgrade_old_settings)."""
        def button(action, bid):
            return {"id": bid, "label": "", "keys": [], "action": action}

        first = {k: saved.get(k, MAIN_DOCK[k]) for k in DOCK_KEYS}
        first["id"] = "main"
        first["dockName"] = str(saved.get("dockName") or "") or "Main Dock"  # its old unnamed label
        customs = list(saved.get("customButtons") or [])
        # the old Main Dock, saved before the Dock Backdrop option: a roll-out dock always had its capsule
        if "dockBackdrop" not in saved and saved.get("dockMode") == "hover":
            first["dockBackdrop"] = True
            first["backdropShade"] = saved.get("dockShade", "dark")
        arrows = saved.get("dockArrows", True)
        if not saved.get("arrowsMigrated") and arrows:
            # the old built-in scroll buttons became its first two custom buttons
            customs = [button("scroll-left", "scrl-l"), button("scroll-right", "scrl-r")] + customs
            arrows = False
        # the built-in buttons (drawn in this order, before the custom ones) become ordinary buttons
        built = []
        if arrows:
            built.append(button("scroll-left", "scrl-l"))
        if saved.get("qamButton", True):
            built.append(button("qam", "qam-btn"))
        if arrows:
            built.append(button("scroll-right", "scrl-r"))
        if saved.get("dockOsk", True):
            built.append(button("osk", "osk-btn"))
        first["customButtons"] = (built + customs)[:20]
        docks = [first]
        for d in saved.get("extraDocks") or []:
            if not isinstance(d, dict):
                continue
            d = dict(d)
            built = []
            if d.pop("qamButton", False):
                built.append(button("qam", "qam-btn"))
            if d.pop("dockOsk", False):
                built.append(button("osk", "osk-btn"))
            d.pop("dockArrows", None)
            d["customButtons"] = (built + list(d.get("customButtons") or []))[:20]
            docks.append(d)
        # the old roll-back default (2.5 s) became 1 s
        if not saved.get("rollDelayMigrated"):
            for d in docks:
                if d.get("rollDelay") == 2500:
                    d["rollDelay"] = 1000
        return docks[:MAX_DOCKS]

    async def _unload(self):
        """Plugin stop/reload: cancel background tasks, close the mouse devices, destroy the virtual keyboard."""
        if self.scan_task:
            self.scan_task.cancel()
        if getattr(self, "web_task", None):
            self.web_task.cancel()
        for t in list(self.chord_tasks.values()):
            t.cancel()
        self.chord_tasks.clear()
        for path in list(self.fds):
            self._close(path)
        if getattr(self, "ufd", None) is not None:
            try:
                fcntl.ioctl(self.ufd, UI_DEV_DESTROY)
                os.close(self.ufd)
            except OSError:
                pass
            self.ufd = None
        decky.logger.info("Mighty Mouse unloaded")

    async def _uninstall(self):
        """Runs when the plugin is uninstalled, and also on every update: Decky (and so DeckyHub) updates a plugin by
        uninstalling the old version first, with nothing to tell the two apart. So the settings stay (removing them
        here would wipe everyone's docks with each update) and only runtime data and logs go. The plugin never edits
        Steam or system config, so there is nothing else to undo."""
        for name in ("DECKY_PLUGIN_RUNTIME_DIR", "DECKY_PLUGIN_LOG_DIR"):
            d = getattr(decky, name, None)
            if d:
                shutil.rmtree(d, ignore_errors=True)

    # ---- Game Mode (called from the dock's screen reader button) ----
    _gm = (0.0, False)

    async def is_game_mode(self):
        """True when Steam runs as SteamOS (Game Mode), where its screen reader exists. Told by the start
        options Game Mode gives Steam (-steamos3 / -steamdeck); checked at most every 10 seconds."""
        now = time.time()
        if now - self._gm[0] < 10:
            return self._gm[1]
        found = False
        for path in glob.glob("/proc/[0-9]*/cmdline"):
            try:
                with open(path, "rb") as f:
                    args = f.read().split(b"\0")
            except Exception:
                continue
            if b"-steamos3" in args or b"-steamdeck" in args:
                found = True
                break
        self._gm = (now, found)
        return found

    # ---- audio output (called from a dock button) ----
    def _as_user(self, args):
        """Runs a command as the desktop user (whose PipeWire/PulseAudio session owns the audio devices)."""
        name = getattr(decky, "DECKY_USER", None) or os.environ.get("SUDO_USER") or "deck"
        pw = pwd.getpwnam(name)
        env = {"XDG_RUNTIME_DIR": f"/run/user/{pw.pw_uid}", "HOME": pw.pw_dir, "PATH": "/usr/bin:/bin:/usr/local/bin",
               "LANG": "C"}
        return subprocess.run(args, user=pw.pw_uid, group=pw.pw_gid, env=env, capture_output=True, text=True,
                              timeout=5)

    async def cycle_audio_output(self):
        """Makes the next audio output (speakers, headphones, HDMI, Bluetooth...) the default, moves what is
        playing over to it, and returns its name. Uses pactl, which works with PipeWire and PulseAudio."""
        try:
            sinks = json.loads(self._as_user(["pactl", "-f", "json", "list", "sinks"]).stdout or "[]")
            sinks = [s for s in sinks if s.get("name") and s.get("name") != "auto_null"]
            if not sinks:
                return {"ok": False, "name": "", "error": "No audio outputs found"}
            current = self._as_user(["pactl", "get-default-sink"]).stdout.strip()
            names = [s["name"] for s in sinks]
            nxt = sinks[(names.index(current) + 1) % len(sinks)] if current in names else sinks[0]
            self._as_user(["pactl", "set-default-sink", nxt["name"]])
            moved = self._as_user(["pactl", "list", "short", "sink-inputs"]).stdout
            for line in moved.splitlines():
                sid = line.split("\t")[0].strip()
                if sid.isdigit():
                    self._as_user(["pactl", "move-sink-input", sid, nxt["name"]])
            label = nxt.get("description") or nxt["name"]
            decky.logger.info(f"audio output -> {label} ({len(sinks)} outputs)")
            return {"ok": True, "name": label, "error": ""}
        except FileNotFoundError:
            return {"ok": False, "name": "", "error": "pactl is not installed"}
        except Exception as e:
            decky.logger.error(f"cycle_audio_output failed: {e}")
            return {"ok": False, "name": "", "error": str(e)}

    # ---- settings (called from the frontend) ----
    async def get_settings(self):
        return self.settings

    async def reset_settings(self):
        """"Reset All Settings to Default" (Help): every setting back to its default, saved, and returned."""
        self.settings = json.loads(json.dumps(DEFAULTS))
        self.settings["docks"] = self._clean_docks(self.settings.get("docks", []))
        self._save()
        decky.logger.info("all settings reset to their defaults")
        return self.settings

    async def set_settings(self, settings: dict):
        """Called by the UI when a setting changes: keeps only known keys, sanitises custom buttons/key lists, saves to disk."""
        patch = {k: v for k, v in settings.items() if k in DEFAULTS}
        if "docks" in patch:
            patch["docks"] = self._clean_docks(patch["docks"])
        for k in ("chordLmrKeys", "chordSideKeys"):
            if k in patch:
                raw = patch[k] if isinstance(patch[k], list) else []
                patch[k] = [x for x in raw if isinstance(x, str) and x in KEYMAP][:5]
        self.settings.update(patch)
        self._save()
        return self.settings

    @staticmethod
    def _clean_docks(raw):
        """Validates the docks from the UI (or the settings file): at most MAX_DOCKS, each with a unique id and
        every dock option, of the right type (a missing or wrong one gets its default)."""
        out, seen = [], set()
        if not isinstance(raw, list):
            return out
        for d in raw[:MAX_DOCKS]:
            if not isinstance(d, dict):
                continue
            if "buttonOpacity" not in d and ("dockGhost" in d or "dockIntensity" in d):
                d = {**d, "buttonOpacity": Plugin._opacity_from_old(d)}
            if "dockBackdrop" not in d and d.get("dockMode") == "hover":
                # saved before the Dock Backdrop option: a roll-out dock always had its capsule,
                # tinted like its buttons
                d = {**d, "dockBackdrop": True, "backdropShade": d.get("dockShade", "dark")}
            did = str(d.get("id", ""))[:16]
            n = 1
            while not did or did in seen:
                did, n = f"dock{n}", n + 1
            seen.add(did)
            dock = {"id": did}
            for k in DOCK_KEYS:
                v, default = d.get(k), DOCK_DEFAULTS[k]
                if k == "customButtons":
                    dock[k] = Plugin._clean_buttons(v if v is not None else [])
                elif isinstance(default, bool):
                    dock[k] = v if isinstance(v, bool) else default
                elif isinstance(default, int):
                    dock[k] = int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else default
                else:
                    dock[k] = str(v)[:17 if k == "dockName" else 24] if isinstance(v, str) else default
            out.append(dock)
        return out

    @staticmethod
    def _opacity_from_old(d):
        """Button Opacity for a dock saved before 20j, from its "Button Shape Only on Hover" (dockGhost: see-through
        until hovered = 0) and "Button Tint Intensity" (dockIntensity), keeping about the same look: the old
        dark shape was black at 0.8 x intensity, the old light one white at 0.32 x intensity (now a grey that is
        solid at 100)."""
        if d.get("dockGhost", True) is not False:
            return 0
        k = d.get("dockIntensity", 50)
        k = k if isinstance(k, (int, float)) and not isinstance(k, bool) else 50
        return max(0, min(100, int(round(k * (0.8 if d.get("dockShade") == "dark" else 0.68)))))

    @staticmethod
    def _clean_buttons(raw):
        """Validates custom dock buttons from the UI: limits count and size, and keeps only key names that exist."""
        out = []
        if not isinstance(raw, list):
            return out
        for b in raw[:MAX_BUTTONS]:
            if not isinstance(b, dict):
                continue
            keys = [k for k in b.get("keys", []) if isinstance(k, str) and k in KEYMAP]
            action = b.get("action")
            action = action[:24] if isinstance(action, str) and action.replace("-", "").isalnum() else None
            if not keys and not action:
                continue
            item = {
                "id": str(b.get("id", ""))[:16],
                "label": str(b.get("label", ""))[:24],
                "keys": keys[:5],
            }
            if action:
                item["action"] = action  # a Steam UI shortcut, opened by the frontend
            elif b.get("custom") is True:
                item["custom"] = True  # keys chosen with "Custom Keys" (shown as such in the Action list)
            out.append(item)
        return out

    # ---- virtual keyboard ----
    def _create_uinput(self):
        try:
            fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
            fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
            for code in set(KEYMAP.values()):
                fcntl.ioctl(fd, UI_SET_KEYBIT, code)
            dev = struct.pack("80sHHHHi", b"Mighty Mouse virtual keyboard", 0x03, 0x1234, 0x5678, 1, 0)
            dev += b"\x00" * (4 * 64 * 4)  # absmax/absmin/absfuzz/absflat
            os.write(fd, dev)
            fcntl.ioctl(fd, UI_DEV_CREATE)
            return fd
        except OSError as e:
            decky.logger.error(f"uinput unavailable: {e}")
            return None

    def _send(self, etype, code, value):
        """Writes one input event to the virtual keyboard."""
        os.write(self.ufd, struct.pack(EVENT_FMT, 0, 0, etype, code, value))

    async def press_keys(self, keys: list):
        """Presses (and releases) a key combination through the virtual keyboard. Creates the keyboard on first use."""
        codes = [KEYMAP[k] for k in keys if isinstance(k, str) and k in KEYMAP]
        if not codes:
            return False
        if self.ufd is None:
            self.ufd = self._create_uinput()
            if self.ufd is None:
                return False
            await asyncio.sleep(0.4)  # let the system notice the new device
        try:
            for c in codes:
                self._send(EV_KEY, c, 1)
            self._send(EV_SYN, 0, 0)
            await asyncio.sleep(0.05)
            for c in reversed(codes):
                self._send(EV_KEY, c, 0)
            self._send(EV_SYN, 0, 0)
            return True
        except OSError as e:
            decky.logger.error(f"press_keys failed: {e}")
            return False

    async def get_plugin_name(self):
        """The plugin's name from plugin.json, so the UI follows a rename."""
        return getattr(decky, "DECKY_PLUGIN_NAME", "Mighty Mouse")

    async def log_debug(self, msg: str):
        """Lets the frontend write short diagnostic lines to the plugin log (see save_log)."""
        decky.logger.info(str(msg)[:2000])
        return True

    # ---- magnifier (dock button) ----
    # Steam's magnifier (hold L1 in Game Mode) works by putting STEAM_SCREEN_MAGNIFICATION on gamescope's X root
    # window while the button is held (seen in a log: 196605, the zoom 3.0 as a 16.16 number, i.e. the
    # steamos_magnifier_scale setting 300 / 100 * 65536) and removing it on release; gamescope then zooms the
    # screen. The dock button sets / removes the same property, so the zoom stays until it is pressed again.
    MAG_PROP = "STEAM_SCREEN_MAGNIFICATION"

    def _x_env(self):
        """DISPLAY and XAUTHORITY of Game Mode's Steam (from its process), so xprop can reach gamescope's X
        server; None when no such Steam runs."""
        for path in glob.glob("/proc/[0-9]*/cmdline"):
            try:
                with open(path, "rb") as f:
                    args = f.read().split(b"\0")
                if b"-steamos3" not in args and b"-steamdeck" not in args:
                    continue
                with open(path[:-len("cmdline")] + "environ", "rb") as f:
                    env = dict(x.split(b"=", 1) for x in f.read().split(b"\0") if b"=" in x)
                disp = env.get(b"DISPLAY", b"").decode()
                if disp:
                    return disp, env.get(b"XAUTHORITY", b"").decode()
            except Exception:
                continue
        return None

    def _xprop(self, *args):
        name = getattr(decky, "DECKY_USER", None) or os.environ.get("SUDO_USER") or "deck"
        pw = pwd.getpwnam(name)
        xe = self._x_env()
        if not xe:
            raise RuntimeError("Game Mode's Steam not found")
        env = {"HOME": pw.pw_dir, "PATH": "/usr/bin:/bin:/usr/local/bin", "LANG": "C", "DISPLAY": xe[0]}
        if xe[1]:
            env["XAUTHORITY"] = xe[1]
        return subprocess.run(["xprop", "-root", *args], user=pw.pw_uid, group=pw.pw_gid, env=env,
                              capture_output=True, text=True, timeout=5)

    async def magnifier_toggle(self, scale: int):
        """Dock button: zooms in (Steam's magnifier at `scale` percent) or, if it is on, zooms out.
        Returns a short line for the log."""
        try:
            r = self._xprop(self.MAG_PROP)
            on = r.returncode == 0 and "=" in r.stdout and "not found" not in r.stdout
            if on:
                r2 = self._xprop("-remove", self.MAG_PROP)
                return f"off (was {r.stdout.strip()}) rc={r2.returncode} {r2.stderr.strip()[:120]}"
            value = int(round(max(100, min(1000, int(scale))) / 100 * 65536))
            r2 = self._xprop("-f", self.MAG_PROP, "32c", "-set", self.MAG_PROP, str(value))
            return f"on at {scale}% ({value}) rc={r2.returncode} {r2.stderr.strip()[:120]}"
        except Exception as e:
            return f"failed: {e}"

    async def save_log(self):
        """'Save Diagnostic Log to Downloads' button: copies the last part of this plugin's log to
        ~/Downloads/mighty-mouse-log.txt, owned by the normal user so it can be attached to a bug
        report. The log only holds this plugin's own lines (no keystrokes, no page content)."""
        try:
            log_dir = getattr(decky, "DECKY_PLUGIN_LOG_DIR", "")
            src = getattr(decky, "DECKY_PLUGIN_LOG", "")
            if not src or not os.path.isfile(src):
                files = sorted(glob.glob(os.path.join(log_dir, "*.log")), key=os.path.getmtime)
                src = files[-1] if files else ""
            if not src:
                return "No log file found yet"
            with open(src, "r", errors="replace") as f:
                lines = f.readlines()[-4000:]
            home = getattr(decky, "DECKY_USER_HOME", "") or os.path.expanduser("~" + getattr(decky, "DECKY_USER", ""))
            dest_dir = os.path.join(home, "Downloads")
            os.makedirs(dest_dir, exist_ok=True)
            dest = os.path.join(dest_dir, "mighty-mouse-log.txt")
            with open(dest, "w") as f:
                f.writelines(lines)
            try:
                st = os.stat(home)  # give the file to the home folder's owner (not root)
                os.chown(dest, st.st_uid, st.st_gid)
            except OSError:
                pass
            return "Saved to Downloads/mighty-mouse-log.txt"
        except Exception as e:  # never let a diagnostics button crash anything
            decky.logger.error(f"save_log failed: {e}")
            return f"Could not save the log: {e}"

    def _path(self):
        """Path of the settings file inside Decky's settings folder."""
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")

    def _load(self):
        """Reads the saved settings (empty dict if missing or unreadable)."""
        try:
            with open(self._path()) as f:
                return json.load(f)
        except Exception:
            return {}

    def _save(self):
        """Writes the settings file; failures are logged, never raised."""
        try:
            os.makedirs(decky.DECKY_PLUGIN_SETTINGS_DIR, exist_ok=True)
            with open(self._path(), "w") as f:
                json.dump(self.settings, f)
        except Exception as e:
            decky.logger.error(f"save failed: {e}")

    # ---- text fields in Steam's web browser ----
    def _list_targets(self):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{CEF_PORT}/json", timeout=2) as r:
                items = json.loads(r.read().decode())
        except Exception:
            return []
        out = []
        for t in items:
            url = t.get("url", "")
            if (t.get("type") == "page" and url.startswith("http")
                    and "steamloopback.host" not in url and t.get("webSocketDebuggerUrl")):
                out.append(t)
        return out

    async def _web_loop(self):
        """Keeps a watcher attached to Steam's built-in web browser pages (found through the CEF debug port) so clicking a text field there can open the on-screen keyboard. Re-checks every few seconds; idle when the setting is off."""
        attached = {}  # target id -> task
        try:
            while True:
                try:
                    on = self.settings.get("autoOsk", True) and self.settings.get("autoOskWeb", True)
                    if on:
                        targets = await self.loop.run_in_executor(None, self._list_targets)
                        live = set()
                        for t in targets:
                            live.add(t["id"])
                            task = attached.get(t["id"])
                            if task is None or task.done():
                                attached[t["id"]] = self.loop.create_task(self._attach(t))
                        for tid in list(attached):
                            if tid not in live:
                                attached.pop(tid).cancel()
                    elif attached:
                        for task in attached.values():
                            task.cancel()
                        attached.clear()
                except Exception as e:
                    decky.logger.error(f"web loop: {e}")
                await asyncio.sleep(3)
        finally:
            for task in attached.values():
                task.cancel()

    async def _attach(self, target):
        """Connects to one browser page, injects the small script that reports trusted clicks on text fields, and forwards each report to the frontend as a 'web_text_click' event. Only the fact that a click happened is passed on, never page content."""
        ws = None
        try:
            ws = await _WS.connect(target["webSocketDebuggerUrl"])
            for i, (method, params) in enumerate([
                ("Runtime.enable", {}),
                ("Runtime.addBinding", {"name": CDP_BINDING}),
                ("Page.enable", {}),
                ("Page.addScriptToEvaluateOnNewDocument", {"source": WEB_JS}),
                ("Runtime.evaluate", {"expression": WEB_JS}),
            ], start=1):
                await ws.send(json.dumps({"id": i, "method": method, "params": params}))
            while True:
                msg = await ws.recv()
                if msg is None:
                    break
                data = json.loads(msg)
                if data.get("method") == "Runtime.bindingCalled" and data["params"].get("name") == CDP_BINDING:
                    if self.settings.get("autoOsk", True) and self.settings.get("autoOskWeb", True):
                        await decky.emit("web_text_click")
        except asyncio.CancelledError:
            raise
        except Exception as e:
            decky.logger.info(f"web attach ended: {e}")
        finally:
            if ws:
                ws.close()

    # ---- device handling ----
    async def _scan_loop(self):
        """Every 5 s: open any newly plugged-in mouse. Devices already found NOT to be mice
        (keyboards, gamepads, touchscreens...) are only re-checked once a minute, since reading
        their capabilities every 5 s would be wasted work."""
        while True:
            now = time.monotonic()
            paths = glob.glob("/dev/input/event*")
            self.not_mice = {p: t for p, t in self.not_mice.items() if p in paths}  # unplugged: forget
            for path in paths:
                if path in self.fds:
                    continue
                if now - self.not_mice.get(path, -1e9) < 60:
                    continue
                if not self._is_mouse(path):
                    self.not_mice[path] = now
                    continue
                self.not_mice.pop(path, None)
                try:
                    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
                except OSError:
                    continue
                self.fds[path] = fd
                self.loop.add_reader(fd, self._on_readable, path, fd)
            await asyncio.sleep(5)

    @staticmethod
    def _is_mouse(path):
        """Only listen to devices that have a mouse button (BTN_LEFT): keyboards, gamepads
        and touchscreens are never opened, so their (often very frequent) events cost nothing."""
        name = os.path.basename(path)
        try:
            with open(f"/sys/class/input/{name}/device/capabilities/key") as f:
                words = f.read().split()
        except OSError:
            return True  # can't tell: listen to be safe
        bits = struct.calcsize("L") * 8
        val = 0
        for w in words:  # most significant word first
            val = (val << bits) | int(w, 16)
        return bool((val >> BTN_LEFT) & 1)

    def _close(self, path):
        """Stops listening to a mouse device (unplugged) and clears its held buttons."""
        fd = self.fds.pop(path, None)
        if fd is None:
            return
        try:
            self.loop.remove_reader(fd)
            os.close(fd)
        except OSError:
            pass
        self.held = {h for h in self.held if h[0] != path}
        self._check_chord()

    def _on_readable(self, path, fd):
        """Reads pending events from one mouse device and tracks which buttons are held (read-only, nothing is blocked or altered), then checks for a chord."""
        try:
            data = os.read(fd, EVENT_SIZE * 64)
        except BlockingIOError:
            return
        except OSError:
            self._close(path)
            return
        for _, _, etype, code, value in struct.iter_unpack(EVENT_FMT, data[: len(data) - len(data) % EVENT_SIZE]):
            if etype != EV_KEY or code not in MOUSE_BUTTONS:
                continue  # only mouse buttons are ever looked at
            if value == 1:
                self.held.add((path, code))
            elif value == 0:
                self.held.discard((path, code))
            self._check_chord()

    # ---- chord detection ----
    def _check_chord(self):
        enabled = self.settings.get("chordEnabled", True)
        codes = {c for _, c in self.held}
        for name, chord in CHORDS.items():
            action = self.settings.get(f"chord{name}Action", "empty")
            active = enabled and action != "empty" and chord <= codes
            if active and not self.fired.get(name) and name not in self.chord_tasks:
                self.chord_tasks[name] = self.loop.create_task(self._chord_wait(name))
            elif not active:
                self.fired[name] = False
                task = self.chord_tasks.pop(name, None)
                if task:
                    task.cancel()

    async def _chord_wait(self, name):
        """After a chord's buttons are all held, waits the hold time; if still held, performs the chord's action once per hold."""
        try:
            await asyncio.sleep(self.settings.get("holdMs", 600) / 1000)
            self.fired[name] = True
            action = self.settings.get(f"chord{name}Action", "empty")
            if action == "menu":
                await decky.emit("steam_menu_chord")
            elif action == "qam":
                await decky.emit("qam_chord")
            elif action == "esc":
                await self.press_keys(["ESC"])
            elif action == "custom":
                await self.press_keys(self.settings.get(f"chord{name}Keys", []))
        except asyncio.CancelledError:
            pass
        finally:
            if self.chord_tasks.get(name) is asyncio.current_task():
                self.chord_tasks.pop(name, None)
