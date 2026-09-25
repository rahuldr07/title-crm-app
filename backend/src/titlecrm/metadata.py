import importlib.util
import pkgutil

from sqlalchemy import MetaData

import titlecrm.core.models
import titlecrm.modules
from titlecrm.core.orm import Base


def metadata() -> MetaData:
    for module in pkgutil.iter_modules(titlecrm.modules.__path__):
        if importlib.util.find_spec(f"titlecrm.modules.{module.name}.models"):
            importlib.import_module(f"titlecrm.modules.{module.name}.models")
    return Base.metadata
