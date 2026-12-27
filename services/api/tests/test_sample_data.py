"""The sample data covers every place the website names, and never adds places to a database that is in use."""
import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from app import seed_local
from app.config import settings
from app.database import Base
from app.models.enums import HubType
from app.models.hub import Hub
from app.models.listing import FarmerListing
from app.models.user import Farmer


@pytest.fixture
def sample(monkeypatch, tmp_path):
    url = f"sqlite+pysqlite:///{tmp_path}/sample.db"
    engine = create_engine(url)
    sessions = sessionmaker(bind=engine)
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    monkeypatch.setattr(seed_local, "engine", engine)
    monkeypatch.setattr(seed_local, "SessionLocal", sessions)
    Base.metadata.create_all(engine)
    with sessions() as db:
        yield db


def places(db, kind):
    return {name.split()[0] for name in db.scalars(select(Hub.name).where(Hub.type == kind))}


def test_a_new_database_has_every_place_on_the_website(sample):
    seed_local.seed()
    assert places(sample, HubType.VILLAGE) == {"Kolar", "Chikkaballapur", "Doddaballapur", "Hoskote"}
    assert places(sample, HubType.CITY) == {"Whitefield", "HSR", "Jayanagar", "Malleshwaram"}
    # Every place has a farmer, who brings to the hub of that place and has something to sell tomorrow
    farmers = sample.scalars(select(Farmer)).all()
    assert {f.taluk for f in farmers} == {"Kolar", "Chikkaballapur", "Doddaballapur", "Hoskote"}
    assert all(f.nearest_hub.name.startswith(f.taluk) for f in farmers)
    assert sample.scalar(select(func.count()).select_from(FarmerListing)) == len(farmers) == 8
    seed_local.seed()
    assert sample.scalar(select(func.count()).select_from(Hub)) == 9


def test_a_database_in_use_keeps_its_places(sample):
    older = seed_local.HUBS[:5]
    sample.add_all(Hub(name=name, type=kind, location={"lat": lat, "lng": lng}, address=address, capacity_kg=kg, active=True)
                   for name, kind, lat, lng, address, kg in older)
    sample.commit()
    seed_local.seed()
    assert set(sample.scalars(select(Hub.name))) == {name for name, *_ in older}
    assert {f.taluk for f in sample.scalars(select(Farmer))} == {"Kolar", "Chikkaballapur"}
