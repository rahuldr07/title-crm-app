from titlecrm.core.context import RequestContext
from titlecrm.modules.clients.models import Client
from titlecrm.modules.clients.schemas import ClientOut


def present(ctx: RequestContext, row: Client) -> ClientOut:
    shown = ClientOut.model_validate(row)
    if "pricing" in ctx.capabilities:
        return shown
    return shown.model_copy(update={"deal_value": None})
