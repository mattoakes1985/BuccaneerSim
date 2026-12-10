#!/usr/bin/env python3
"""Compatibility entry point for the Glens build. See build-imagery.py."""
from pathlib import Path
import runpy
import sys

sys.argv[1:1] = ["--region", "glens"]
runpy.run_path(str(Path(__file__).with_name("build-imagery.py")), run_name="__main__")
