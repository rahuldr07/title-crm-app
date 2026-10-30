from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any, ClassVar, Literal, override
from uuid import UUID, uuid7

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Dialect,
    ForeignKey,
    MetaData,
    Numeric,
    Select,
    Text,
    TypeDecorator,
    UniqueConstraint,
    func,
    literal,
    tuple_,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, QueryableAttribute, mapped_column
from sqlalchemy.schema import SchemaItem
from sqlalchemy.sql.elements import SQLCoreOperations

type Access = Literal["crud", "append", "read"]

APP_ROLE = "titlecrm_app"

NAMING = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Choice[E: StrEnum](TypeDecorator[E]):
    impl = Text
    cache_ok = True

    def __init__(self, enum: type[E]) -> None:
        super().__init__()
        self.enum = enum

    @override
    def process_bind_param(self, value: E | None, dialect: Dialect) -> str | None:
        return None if value is None else self.enum(value).value

    @override
    def process_result_value(self, value: str | None, dialect: Dialect) -> E | None:
        return None if value is None else self.enum(value)


def one_of(column: str, enum: type[StrEnum]) -> CheckConstraint:
    values = ", ".join(f"'{member.value}'" for member in enum)
    return CheckConstraint(f"{column} IN ({values})", name=column)


def newest_first[T: tuple[Any, ...]](
    query: Select[T],
    keys: tuple[QueryableAttribute[Any], QueryableAttribute[UUID]],
    before: tuple[object, UUID | None],
    limit: int,
) -> Select[T]:
    key, ident = keys
    if before[0] is not None and before[1] is not None:
        query = query.where(tuple_(key, ident) < tuple_(literal(before[0]), literal(before[1])))
    return query.order_by(key.desc(), ident.desc()).limit(limit)


def table_args(
    *items: SchemaItem, access: Access = "crud", audited: bool = True, **options: str
) -> tuple[Any, ...]:
    return (*items, {"info": {"access": access, "audited": audited}, **options})


def company_table_args(
    *items: SchemaItem, access: Access = "crud", audited: bool = True
) -> tuple[Any, ...]:
    return table_args(UniqueConstraint("tenant_id", "id"), *items, access=access, audited=audited)


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING)
    type_annotation_map: ClassVar[dict[Any, Any]] = {
        str: Text(),
        int: BigInteger(),
        datetime: DateTime(timezone=True),
        Decimal: Numeric(14, 2),
        dict[str, Any]: JSONB,
    }


class Record(Base):
    __abstract__ = True

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid7, sort_order=-2)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), sort_order=2)
    updated_at: Mapped[datetime] = mapped_column(
        server_default=func.now(), onupdate=func.now(), sort_order=2
    )


class CompanyRecord(Record):
    __abstract__ = True

    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"), sort_order=-1)


def paged[T: tuple[Any, ...]](
    query: Select[T],
    at: SQLCoreOperations[Any],
    key: SQLCoreOperations[Any],
    cursor: tuple[object, object] | None,
    limit: int,
) -> Select[T]:
    if cursor is not None:
        query = query.where(tuple_(at, key) < tuple_(*(literal(x) for x in cursor)))
    return query.order_by(at.desc(), key.desc()).limit(limit)
