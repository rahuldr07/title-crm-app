import importlib.util
import pkgutil

from sqlalchemy import MetaData

import titlecrm.core.models
import titlecrm.modules
from titlecrm.core.orm import Base


def load(kind: str) -> None:
    for module in pkgutil.iter_modules(titlecrm.modules.__path__):
        if importlib.util.find_spec(f"titlecrm.modules.{module.name}.{kind}"):
            importlib.import_module(f"titlecrm.modules.{module.name}.{kind}")


def metadata() -> MetaData:
    load("models")
    return Base.metadata
