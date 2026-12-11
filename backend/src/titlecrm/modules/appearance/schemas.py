from datetime import datetime

from pydantic import BaseModel

from titlecrm.modules.appearance.rules import Layout


class AppearanceOut(BaseModel):
    layout: Layout
    chosen: bool
    updated_at: datetime | None


class AppearanceChange(BaseModel):
    layout: Layout
