# Checks main.py's settings handling outside Decky: a fresh install, reloading, deleting every dock, repairing
# bad data, and converting settings files saved by older test builds (first dock at the top level with built-in
# buttons, docks 2-4 in "extraDocks") into the dock list. Run:  python3 dev/backend/settings_check.py
import asyncio, copy, importlib.util, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)  # the stand-in decky module
spec = importlib.util.spec_from_file_location("main", os.path.join(HERE, "..", "..", "main.py"))
main = importlib.util.module_from_spec(spec); spec.loader.exec_module(main)

async def start(saved):
    p = main.Plugin(); p._load = lambda: copy.deepcopy(saved); p._save = lambda: None
    async def nothing(): pass
    p._scan_loop = nothing; p._web_loop = nothing
    await p._main(); return p
def load(saved): return asyncio.run(start(saved)).settings
def buttons(d): return [b.get("action") or "+".join(b["keys"]) for b in d["customButtons"]]
fails = 0
def check(name, got, want):
    global fails
    ok = got == want; fails += not ok
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"\n     got  {got}\n     want {want}"))

fresh = load({})
d = fresh["docks"][0]
check("fresh install: one Main Dock", [x["dockName"] for x in fresh["docks"]], ["Main Dock"])
check("fresh install: bottom left 240, 1", (d["dockAnchor"], d["dockX"], d["dockY"]), ("bottomLeft", 240, 1))
check("fresh install: Home, Library, Quick Access, Keyboard", buttons(d), ["home", "library", "qam", "osk"])
check("reloading a saved file changes nothing", load(fresh), fresh)
check("every dock deleted stays deleted", load({**fresh, "docks": []})["docks"], [])
bad = [{"id": "x"}, {"id": "x", "dockName": "A very long dock name here", "dockX": "?"}, {}, {}, {}, "junk"]
fixed = load({**fresh, "docks": bad})["docks"]
check("repair: at most 4 docks, unique ids", [x["id"] for x in fixed], ["x", "dock1", "dock2", "dock3"])
check("repair: names cut to 17, bad values reset", (fixed[1]["dockName"], fixed[1]["dockX"]), ("A very long dock ", 390))

# old test-build files
old_all_on = {"dockEnabled": True, "qamButton": True, "dockOsk": True, "dockArrows": False, "arrowsMigrated": True,
              "customButtons": [{"id": "s1", "label": "", "keys": [], "action": "scroll-left"}, {"id": "s2", "label": "", "keys": [], "action": "scroll-right"}],
              "dockName": "", "dockAnchor": "bottomLeft", "dockX": 240, "dockY": 4, "docksAll": False, "extraDocks": []}
o = load(old_all_on)
check("old file: Main Dock keeps its look and buttons (built-ins first)", (o["docks"][0]["dockName"], buttons(o["docks"][0]), o["docks"][0]["dockY"]), ("Main Dock", ["qam", "osk", "scroll-left", "scroll-right"], 4))
check("old file: a lone dock stays shown (the old switch only counted with 2+ docks)", o["docksAll"], True)
check("old file: no old keys left", sorted(k for k in o if k not in main.DEFAULTS), [])
extra = {"id": "m", "dockName": "Media", "dockAnchor": "topRight", "dockX": 390, "dockY": 4, "qamButton": False, "dockOsk": False,
         "customButtons": [{"id": "p", "label": "", "keys": ["PLAYPAUSE"]}]}
o = load({**old_all_on, "qamButton": False, "dockName": "Mine", "extraDocks": [extra], "docksAll": False})
check("old file with docks 2-4: same docks, same order, switch kept", ([x["dockName"] for x in o["docks"]], buttons(o["docks"][0]), buttons(o["docks"][1]), o["docksAll"]), (["Mine", "Media"], ["osk", "scroll-left", "scroll-right"], ["PLAYPAUSE"], False))
o = load({"dockArrows": True, "customButtons": [{"id": "e", "label": "", "keys": ["ESC"]}]})
check("very old file: built-in scroll buttons become the first buttons", buttons(o["docks"][0]), ["qam", "osk", "scroll-left", "scroll-right", "ESC"])

# 20j: Button Opacity replaces "Button Shape Only on Hover" and "Button Tint Intensity"
pre20j = [dict(id="g", dockGhost=True, dockIntensity=80, dockShade="dark"),
          dict(id="d", dockGhost=False, dockIntensity=50, dockShade="dark"),
          dict(id="l", dockGhost=False, dockIntensity=50, dockShade="light")]
o = load({**fresh, "docks": pre20j})["docks"]
check("20j: shape only on hover -> opacity 0; dark 50 -> 40; light 50 -> 34; old keys gone",
      ([x["buttonOpacity"] for x in o], sorted({k for x in o for k in x if k in ("dockGhost", "dockIntensity")})), ([0, 40, 34], []))
check("20j/21a: fresh install's dock is see-through until hovered, no rollout button (light, 60 %)", (d["buttonOpacity"], d["tabShow"], d["rollClick"], d["tabShade"], d["tabOpacity"]), (0, False, False, "light", 60))
async def reset_check():
    p = await start({**fresh, "arrows": False, "docks": pre20j})
    return await p.reset_settings()
check("20j: Reset All Settings gives a fresh install's settings", asyncio.run(reset_check()), fresh)
<<<<<<< HEAD
# [features] Dock Scrolling's options and the longer button list
b = [{"id": f"b{i}", "label": "", "keys": [], "action": "home"} for i in range(60)]
o = load({**fresh, "docks": [dict(id="s", dockScroll=True, scrollLength=330, scrollLoop=True, scrollEdge="shelf", scrollArrows=False, scrollTrack="after", customButtons=b), dict(id="t", dockScroll="yes", scrollLength="x")]})["docks"]
keys = ("dockScroll", "scrollLength", "scrollLoop", "scrollEdge", "scrollArrows", "scrollTrack")
check("features: scrolling options kept, at most 50 buttons", ([o[0][k] for k in keys], len(o[0]["customButtons"])), ([True, 330, True, "shelf", False, "after"], 50))
check("features: missing or wrong ones get their defaults", [o[1][k] for k in keys], [False, 240, False, "fade", True, "before"])
import re
ts = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/features/scroll-config.ts")).read()
ts = re.search(r"SCROLL_DEFAULTS: ScrollCfg = \{(.*?)\};", ts, re.S).group(1)
ts = {k: json.loads(v) for k, v in re.findall(r"(\w+): ([^,\s]+)", ts)}
check("features: same defaults in main.py and scroll-config.ts", ts, main.FEATURE_DOCK_DEFAULTS)
=======
# 23f: Decky's update uninstalls the old version first, so _uninstall must keep the settings
import tempfile
tmp = tempfile.mkdtemp(); saved_dirs = {}
for key in ("SETTINGS", "RUNTIME", "LOG"):
    n = f"DECKY_PLUGIN_{key}_DIR"; saved_dirs[n] = getattr(main.decky, n, None); q = os.path.join(tmp, key); os.makedirs(q); open(os.path.join(q, "settings.json"), "w").write("{}"); setattr(main.decky, n, q)
asyncio.run(main.Plugin()._uninstall())
check("23f: uninstall / update keeps the settings, removes logs and runtime data", [os.path.exists(os.path.join(tmp, k, "settings.json")) for k in ("SETTINGS", "RUNTIME", "LOG")], [True, False, False])
for n, v in saved_dirs.items(): setattr(main.decky, n, v)
>>>>>>> audit
print("ALL PASSED" if not fails else f"{fails} FAILED"); sys.exit(1 if fails else 0)
