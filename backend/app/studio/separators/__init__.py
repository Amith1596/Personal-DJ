"""One adapter per model family. Importing this package registers them all.

Order matters: the first installed one is the default.
"""

from ..separator import register
from .demucs import DemucsMlx, DemucsTorch

register(DemucsMlx.name, DemucsMlx)
register(DemucsTorch.name, DemucsTorch)
