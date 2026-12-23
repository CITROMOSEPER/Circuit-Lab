# The parts

Written from the app (`python scripts/make.py --refs`). Each part: its type, its pins as `name@x,y` (where the pin is from the
part's middle, unturned, in grid steps; y grows downwards), its box (left top right bottom) and its values with their defaults.
Pins that depend on a value (inputs, bits, stages, wiring…) are shown for the defaults. Numbers take SI prefixes (`4.7k`, `100n`, `2M`).
