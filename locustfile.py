
"""
P20 Campus Platform - Locust Performance Test

Workflows:
1. Authenticate each virtual user.
2. Browse the resource catalogue.
3. Check resource availability.
4. Attempt bookings for the same shared time slot.

HTTP 201 = booking created.
HTTP 409 = booking conflict (expected during contention testing).
"""

import os
import random
from urllib.parse import urlencode

from locust import HttpUser, task, between
from locust.exception import StopUser


# --------------------------------------------------
# Configuration
# --------------------------------------------------

RESOURCE_ID = int(os.getenv("P20_RESOURCE_ID", "1"))

USERNAME = os.getenv("P20_USERNAME")
PASSWORD = os.getenv("P20_PASSWORD")

# This is an already-booked slot in your deployed database.
# It is useful for the first test because we expect conflicts.
# For a true simultaneous-booking race test, configure a
# verified FREE time slot using the environment variables.
BOOKING_START = os.getenv(
    "P20_TEST_START",
    "2027-02-01T10:00:00Z"
)
BOOKING_END = os.getenv(
    "P20_TEST_END",
    "2027-02-01T12:00:00Z"
)


class P20CampusUser(HttpUser):

    wait_time = between(0.5, 1.5)

    def on_start(self):
        """Log in once when each virtual user starts."""

        if not USERNAME or not PASSWORD:
            raise StopUser(
                "Set P20_USERNAME and P20_PASSWORD before starting Locust."
            )

        with self.client.post(
            "/api/accounts/login/",
            json={
                "username": USERNAME,
                "password": PASSWORD
            },
            name="/api/accounts/login/ [Login]",
            catch_response=True
        ) as response:

            if response.status_code != 200:
                response.failure(
                    f"Login failed: HTTP {response.status_code} "
                    f"- {response.text[:200]}"
                )
                raise StopUser()

            try:
                token = response.json().get("token")
            except Exception:
                token = None

            if not token:
                response.failure("Login response did not contain a token.")
                raise StopUser()

            self.client.headers.update({
                "Authorization": f"Token {token}"
            })

            response.success()

    @task(3)
    def browse_catalogue(self):
        """Browse the campus resource catalogue."""

        params = random.choice([
            {},
            {"status": "available"},
            {"resource_type": 1},
            {"search": "lab"},
            {"min_capacity": 10}
        ])

        query_string = urlencode(params)
        path = "/api/resources/"

        if query_string:
            path += f"?{query_string}"

        with self.client.get(
            path,
            name="/api/resources/ [Catalogue]",
            catch_response=True
        ) as response:

            if response.status_code == 200:
                response.success()
            else:
                response.failure(
                    f"Catalogue failed: HTTP {response.status_code} "
                    f"- {response.text[:200]}"
                )

    @task(2)
    def check_availability(self):
        """Check availability for the selected resource."""

        params = {
            "start": BOOKING_START,
            "end": BOOKING_END
        }

        path = (
            f"/api/resources/{RESOURCE_ID}/availability/"
            f"?{urlencode(params)}"
        )

        with self.client.get(
            path,
            name="/api/resources/[id]/availability/ [Calendar]",
            catch_response=True
        ) as response:

            if response.status_code == 200:
                response.success()
            else:
                response.failure(
                    f"Availability failed: HTTP {response.status_code} "
                    f"- {response.text[:200]}"
                )

    @task(5)
    def attempt_booking(self):
        """Attempt to book the shared resource and time slot."""

        payload = {
            "resource": RESOURCE_ID,
            "start_time": BOOKING_START,
            "end_time": BOOKING_END,
            "purpose": "Locust P20 Performance Test"
        }

        with self.client.post(
            "/api/bookings/",
            json=payload,
            name="/api/bookings/ [Shared Slot Contention]",
            catch_response=True
        ) as response:

            if response.status_code == 201:
                response.success()

            elif response.status_code == 409:
                # Expected when another booking occupies the slot.
                response.success()

            else:
                response.failure(
                    f"Booking returned HTTP {response.status_code}: "
                    f"{response.text[:200]}"
                )
