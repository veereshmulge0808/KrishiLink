# Sample logins

For local development only. `./start_backend.sh` adds these invented people to the local SQLite database. The script refuses to run against any other database.

The password for every sample login is `123456`.

| Role | Phone | Opens |
|---|---|---|
| Buyer | `9876543201` | `/buyer` |
| Farmer | `9876543202` | `/farmer` |
| Driver | `9876543203` | `/driver` |
| Admin | `9876543204` | `/admin` |
| Hub staff | `9876543205` | `/admin/hubs` |

More sample farmers, buyers and one more driver are listed in `services/api/app/seed_local.py`.

**Real accounts:** never write them in this repository. Create the first administrator with `python -m app.create_admin` (see `README.md`), then add drivers and farmers from the admin screens.
