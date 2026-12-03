from django.conf import settings
from django.core.management.base import BaseCommand
from bookings.tasks import release_no_shows


class Command(BaseCommand):
    help = "Scan approved/confirmed bookings past grace period without check-in and release them as no-show."

    def add_arguments(self, parser):
        parser.add_argument(
            '--grace-minutes',
            type=int,
            default=None,
            help='Grace period in minutes after start time before marking no-show (defaults to CHECKIN_GRACE_PERIOD_MINUTES).'
        )

    def handle(self, *args, **options):
        grace_minutes = options['grace_minutes']
        effective_grace = (
            grace_minutes
            if grace_minutes is not None
            else getattr(settings, 'CHECKIN_GRACE_PERIOD_MINUTES', 15)
        )
        self.stdout.write(
            f"Scanning for unattended reservations past {effective_grace}-minute grace period..."
        )
        processed_count = release_no_shows(grace_minutes=grace_minutes)
        self.stdout.write(
            self.style.SUCCESS(f"Completed: {processed_count} booking(s) marked as no-show.")
        )

