from procrastinate import App, PsycopgConnector

from titlecrm.core.config import settings

app = App(connector=PsycopgConnector(conninfo=settings().database_url.get_secret_value()))
