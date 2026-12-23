"""Field types shared by the request schemas."""
from datetime import datetime, timezone
from typing import Annotated

from pydantic import AfterValidator


def to_utc(value: datetime) -> datetime:
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


# Use for every incoming time. SQLite stores no time zone, so a time kept in another zone would come back shifted.
UtcDatetime = Annotated[datetime, AfterValidator(to_utc)]
