"""Where each part sits on the needle sheet: x0, y0, x1, y1 in pixels of 1024 from the top left.
Every part grows from the bottom edge of its cell upwards."""
SIZE = 1024
CELLS = {
    "bough_a": (0, 0, 400, 1024),
    "bough_b": (400, 0, 800, 1024),
    "spray_a": (800, 0, 1024, 400),
    "spray_b": (800, 400, 1024, 800),
    "cone": (840, 804, 984, 1024),
}
