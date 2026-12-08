import logging
from datetime import timedelta
from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone
from accounts.models import Notification, User

logger = logging.getLogger(__name__)

def send_notification(user, notification_type, message, title=None):
    """
    Creates an in-app Notification record and dispatches an email notification.
    Safe against email delivery failures.
    """
    if not title:
        title = dict(Notification.TYPE_CHOICES).get(notification_type, notification_type.replace('_', ' ').title())

    # 1. Create DB Notification record
    notification = Notification.objects.create(
        user=user,
        type=notification_type,
        title=title,
        message=message,
        read=False
    )

    # 2. Dispatch email (skip unconfigured SMTP in production so web requests never hang)
    email_backend = getattr(settings, 'EMAIL_BACKEND', '')
    smtp_unconfigured = (
        email_backend == 'django.core.mail.backends.smtp.EmailBackend'
        and not getattr(settings, 'EMAIL_HOST_USER', '')
    )
    if user.email and not smtp_unconfigured:
        try:
            subject = f"[P20 Campus Booking] {title}"
            email_body = f"Hello {user.get_full_name() or user.username},\n\n{message}\n\n--\nP20 Campus Resource Booking Platform"
            from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@campus.edu')
            send_mail(
                subject=subject,
                message=email_body,
                from_email=from_email,
                recipient_list=[user.email],
                fail_silently=True
            )
        except Exception as e:
            logger.warning("Failed to dispatch email notification to %s: %s", user.email, e)

    return notification


def cleanup_expired_notifications(days=30):
    """
    Auto-deletes notifications older than `days` days for non-admin users.
    Administrators manage and delete their notifications manually.
    """
    try:
        cutoff = timezone.now() - timedelta(days=days)
        deleted_count, _ = (
            Notification.objects.filter(created_at__lt=cutoff)
            .exclude(user__role=User.ROLE_ADMIN)
            .exclude(user__is_superuser=True)
            .delete()
        )
        return deleted_count
    except Exception as exc:
        logger.warning("Failed to cleanup expired notifications: %s", exc)
        return 0
