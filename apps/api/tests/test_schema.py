import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from database.models import Base
from database.session import get_engine


def test_row_level_security_on_every_table():
    query = text(
        "SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace "
        "AND relkind = 'r' AND NOT relrowsecurity"
    )
    with get_engine().connect() as connection:
        assert connection.execute(query).scalars().all() == []


def test_all_models_migrated():
    query = text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
    with get_engine().connect() as connection:
        assert set(Base.metadata.tables) <= set(connection.execute(query).scalars())


def test_only_one_user_allowed():
    insert = text("INSERT INTO users (display_name) VALUES ('a')")
    with get_engine().connect() as connection:
        transaction = connection.begin()
        connection.execute(text("DELETE FROM users"))
        connection.execute(insert)
        with pytest.raises(IntegrityError):
            connection.execute(insert)
        transaction.rollback()
