#!/bin/sh
# The full opening, both framings, into $1 (about 1.5 GB of EXR, outside the repository). Then: pack.py.
# Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -e
cd "$(dirname "$0")/.."
B=${BLENDER:-blender}
go() { "$B" -b --factory-startup -P model/scene.py -- "$@" 2>&1 | grep -E "DONE|Error|Traceback" || true; }
go "$1" --view wide --frames 0 --pass empty --scale 1.4 --samples 64
move=$(seq -s, 1 31 | sed 's/,$//')
go "$1" --view wide --frames 0,32 --scale 2 --lamps 1 --samples 96
go "$1" --view tall --frames 0,32 --scale 2.5 --lamps 1.5 --samples 96
go "$1" --view wide --frames "$move" --scale 0.7 --lamps 0.4 --samples 32
go "$1" --view tall --frames "$move" --scale 1.2 --lamps 0.7 --samples 32
