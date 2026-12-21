"""Database holds ONLY account + usage counters. Never any box content."""

import datetime as dt
from sqlalchemy import create_engine, String, Integer, DateTime
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from sqlalchemy.pool import NullPool
from . import config

_kwargs = (
    {"poolclass": NullPool}
    if config.DATABASE_URL.startswith("postgresql")
    else {"connect_args": {"check_same_thread": False}}
)
engine = create_engine(config.DATABASE_URL, **_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def now():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    google_sub: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    last_login_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    login_count: Mapped[int] = mapped_column(Integer, default=0)
    boxes_created: Mapped[int] = mapped_column(Integer, default=0)
    share_count: Mapped[int] = mapped_column(Integer, default=0)
    terms_accepted_at: Mapped[dt.datetime | None] = mapped_column(DateTime, nullable=True)


_ready = False


def init_db():
    global _ready
    if not _ready:
        Base.metadata.create_all(engine)
        _ready = True
