from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any, ClassVar, Literal, cast, override
from uuid import UUID, uuid7

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Dialect,
    ForeignKey,
    Index,
    MetaData,
    Numeric,
    Select,
    Text,
    TypeDecorator,
    UniqueConstraint,
    column,
    func,
    literal,
    literal_column,
    tuple_,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql.base import ischema_names
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.schema import SchemaItem
from sqlalchemy.sql.elements import ColumnElement, SQLColumnExpression, SQLCoreOperations
from sqlalchemy.types import UserDefinedType

type Access = Literal["crud", "edit", "append", "read"]

APP_ROLE = "titlecrm_app"

NAMING = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Xid8(UserDefinedType[str]):
    cache_ok = True

    @override
    def get_col_spec(self, **kw: Any) -> str:
        return "xid8"


cast(dict[str, Any], ischema_names)["xid8"] = Xid8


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


def contains(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def constant(value: str) -> ColumnElement[str]:
    return literal_column("'" + value.replace("'", "''") + "'", Text())


def spaced(expr: SQLColumnExpression[Any]) -> ColumnElement[str]:
    unquoted = func.regexp_replace(
        func.lower(expr), constant("['\u2019]"), constant(""), constant("g")
    )
    return constant(" ") + func.regexp_replace(
        unquoted, constant("[^[:alnum:]]+"), constant(" "), constant("g"), type_=Text()
    )


def stripped(expr: SQLColumnExpression[Any]) -> ColumnElement[str]:
    return func.regexp_replace(
        func.lower(expr), constant("[^[:alnum:]]+"), constant(""), constant("g"), type_=Text()
    )


def word_start(expr: SQLColumnExpression[Any], word: str) -> ColumnElement[bool]:
    return spaced(expr).like("% " + contains(word).removeprefix("%"))


def holds_bare(expr: SQLColumnExpression[Any], text: str) -> ColumnElement[bool]:
    return stripped(expr).like(contains(text))


def close_to(expr: SQLColumnExpression[Any], word: str) -> ColumnElement[bool]:
    return literal(word).op("OPERATOR(extensions.<%)", is_comparison=True)(
        spaced(expr).self_group()
    )


def trigram(name: str, expr: ColumnElement[str]) -> Index:
    return Index(
        name,
        expr.label(name),
        postgresql_using="gin",
        postgresql_ops={name: "extensions.gin_trgm_ops"},
    )


def words_index(table: str, name: str) -> Index:
    return trigram(f"ix_{table}_{name}_words", spaced(column(name)))


def bare_index(table: str, name: str) -> Index:
    return trigram(f"ix_{table}_{name}_bare", stripped(column(name)))
