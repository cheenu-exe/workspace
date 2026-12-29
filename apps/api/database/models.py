import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

JOB_STATES = (
    "queued",
    "validating",
    "running",
    "processing",
    "completed",
    "failed",
    "cancelled",
    "timed_out",
)


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {datetime: DateTime(timezone=True), dict: JSONB, str: Text}


def pk() -> Mapped[uuid.UUID]:
    return mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))


def now() -> Mapped[datetime]:
    return mapped_column(server_default=func.now())


def fk(target: str, ondelete: str = "CASCADE", **kwargs) -> Mapped:
    return mapped_column(ForeignKey(target, ondelete=ondelete), **kwargs)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("singleton", name="singleton"),)

    id: Mapped[uuid.UUID] = pk()
    # Unique + always true: the database itself refuses a second account.
    singleton: Mapped[bool] = mapped_column(Boolean, unique=True, server_default=text("true"))
    display_name: Mapped[str]
    created_at: Mapped[datetime] = now()


class PasskeyCredential(Base):
    __tablename__ = "passkey_credentials"

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    credential_id: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    public_key: Mapped[bytes] = mapped_column(LargeBinary)
    sign_count: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    transports: Mapped[list | None] = mapped_column(JSONB)
    label: Mapped[str]
    created_at: Mapped[datetime] = now()
    last_used_at: Mapped[datetime | None]


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    created_at: Mapped[datetime] = now()
    expires_at: Mapped[datetime] = mapped_column(index=True)
    revoked_at: Mapped[datetime | None]


class RecoveryCode(Base):
    __tablename__ = "recovery_codes"

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    code_hash: Mapped[str] = mapped_column(unique=True)
    created_at: Mapped[datetime] = now()
    used_at: Mapped[datetime | None]


class Tool(Base):
    __tablename__ = "tools"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str]
    category: Mapped[str] = mapped_column(index=True)
    available: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    created_at: Mapped[datetime] = now()


class ToolVersion(Base):
    __tablename__ = "tool_versions"
    __table_args__ = (
        UniqueConstraint("tool_id", "version"),
        CheckConstraint("interface_level BETWEEN 1 AND 3", name="interface_level"),
    )

    id: Mapped[uuid.UUID] = pk()
    tool_id: Mapped[str] = fk("tools.id")
    version: Mapped[str] = mapped_column(String(32))
    interface_level: Mapped[int] = mapped_column(Integer)
    manifest: Mapped[dict]
    created_at: Mapped[datetime] = now()


class UserPreference(Base):
    __tablename__ = "user_preferences"

    user_id: Mapped[uuid.UUID] = fk("users.id", primary_key=True)
    data: Mapped[dict] = mapped_column(server_default=text("'{}'::jsonb"))
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class Favorite(Base):
    __tablename__ = "favorites"

    user_id: Mapped[uuid.UUID] = fk("users.id", primary_key=True)
    tool_id: Mapped[str] = fk("tools.id", primary_key=True)
    created_at: Mapped[datetime] = now()


class WorkspaceTab(Base):
    __tablename__ = "workspace_tabs"

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    tool_id: Mapped[str] = fk("tools.id")
    position: Mapped[int]
    state: Mapped[dict] = mapped_column(server_default=text("'{}'::jsonb"))


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(f"status IN {JOB_STATES}", name="status"),
        CheckConstraint("progress BETWEEN 0 AND 100", name="progress"),
        Index("ix_jobs_status_created_at", "status", "created_at"),
    )

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    tool_version_id: Mapped[uuid.UUID] = fk("tool_versions.id", "RESTRICT", index=True)
    status: Mapped[str] = mapped_column(String(16), server_default="queued")
    progress: Mapped[int] = mapped_column(server_default=text("0"))
    input: Mapped[dict]
    result: Mapped[dict | None]
    error: Mapped[str | None]
    created_at: Mapped[datetime] = now()
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]
    heartbeat_at: Mapped[datetime | None]  # used to detect interrupted jobs


class JobEvent(Base):
    __tablename__ = "job_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    job_id: Mapped[uuid.UUID] = fk("jobs.id", index=True)
    status: Mapped[str] = mapped_column(String(16))
    message: Mapped[str | None]
    created_at: Mapped[datetime] = now()


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    job_id: Mapped[uuid.UUID | None] = fk("jobs.id", "SET NULL", index=True)
    tool_id: Mapped[str] = fk("tools.id", "RESTRICT", index=True)
    title: Mapped[str]
    content: Mapped[dict]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class Artifact(Base):
    """Metadata only. The bytes live in a private Supabase Storage bucket."""

    __tablename__ = "artifacts"

    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users.id", index=True)
    # SET NULL, so a row survives until its storage object has been cleaned up.
    job_id: Mapped[uuid.UUID | None] = fk("jobs.id", "SET NULL", index=True)
    report_id: Mapped[uuid.UUID | None] = fk("reports.id", "SET NULL", index=True)
    storage_key: Mapped[str] = mapped_column(unique=True)
    filename: Mapped[str]
    content_type: Mapped[str]
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = now()
    expires_at: Mapped[datetime | None] = mapped_column(index=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    event: Mapped[str] = mapped_column(String(64))
    ip: Mapped[str | None]
    detail: Mapped[dict] = mapped_column(server_default=text("'{}'::jsonb"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class Deployment(Base):
    __tablename__ = "deployments"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    version: Mapped[str]
    commit_sha: Mapped[str | None] = mapped_column(String(40))
    deployed_at: Mapped[datetime] = now()
