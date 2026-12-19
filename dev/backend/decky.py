# Stand-in for Decky's decky module, so main.py can be loaded outside Decky (settings checks only).
import logging, tempfile
logger = logging.getLogger("decky")
DECKY_PLUGIN_SETTINGS_DIR = tempfile.mkdtemp()
DECKY_PLUGIN_RUNTIME_DIR = tempfile.mkdtemp()
DECKY_PLUGIN_LOG_DIR = tempfile.mkdtemp()
DECKY_PLUGIN_DIR = tempfile.mkdtemp()
DECKY_USER_HOME = "/tmp"
DECKY_USER = "deck"
async def emit(*a, **k): pass
