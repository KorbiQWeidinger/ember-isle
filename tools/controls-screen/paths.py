from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/out/controls-screen'  # rendered pieces, not committed
UI = ROOT / 'src/ui'  # what the game loads
OUT.mkdir(parents=True, exist_ok=True)
