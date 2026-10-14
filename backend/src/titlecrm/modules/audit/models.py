from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Index, Text, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Base, table_args


class AuditEntry(Base):
    __tablename__ = "audit_log"
    __table_args__ = table_args(
        Index("ix_audit_log_tenant_id_at_id", "tenant_id", "at", "id"),
        Index("ix_audit_log_tenant_id_table_name_row_id", "tenant_id", "table_name", "row_id"),
        access="append",
        audited=False,
        postgresql_partition_by="RANGE (at)",
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    at: Mapped[datetime] = mapped_column(primary_key=True, server_default=text("now()"))
    tenant_id: Mapped[UUID]
    table_name: Mapped[str]
    row_id: Mapped[UUID]
    operation: Mapped[str]
    old_values: Mapped[dict[str, Any] | None]
    new_values: Mapped[dict[str, Any] | None]
    redacted_changes: Mapped[list[str] | None] = mapped_column(ARRAY(Text))
    actor_id: Mapped[UUID | None]
    request_id: Mapped[str | None]
    command: Mapped[str | None]
    reason: Mapped[str | None]
    impersonator_id: Mapped[UUID | None]
