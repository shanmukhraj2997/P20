from datetime import datetime, time, timedelta, timezone as dt_timezone
from psycopg2.extras import DateTimeTZRange
from psycopg2.errors import ExclusionViolation
from django.db import models, transaction, IntegrityError, DatabaseError
from django.db.models import Q
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from django.http import HttpResponse
from bookings.models import (
    Booking, BookingSlot, BookingSeries, TimetableEntry, BookingConsumable, restore_booking_consumables
)
from bookings.serializers import (
    BookingSerializer, BookingCreateSerializer, BookingSlotSerializer,
    BookingCheckInSerializer, BookingSeriesSerializer, TimetableEntrySerializer,
    TimetableEntryUpdateSerializer, BookingConsumableSerializer
)
from icalendar import Calendar, Event
from resources.models import Resource, Consumable
from availability.models import AvailabilityRule, Blackout
from accounts.models import Notification, User
from accounts.notifications import send_notification

class ResourceAvailabilityView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk, *args, **kwargs):
        try:
            resource = Resource.objects.get(pk=pk)
        except Resource.DoesNotExist:
            return Response({"detail": "Resource not found."}, status=status.HTTP_404_NOT_FOUND)

        start_str = request.query_params.get('start')
        end_str = request.query_params.get('end')

        now = timezone.now()
        if start_str:
            try:
                start_dt = datetime.fromisoformat(start_str.replace('Z', '+00:00'))
                if timezone.is_naive(start_dt):
                    start_dt = timezone.make_aware(start_dt)
            except Exception:
                start_dt = now - timedelta(days=7)
        else:
            start_dt = now - timedelta(days=7)

        if end_str:
            try:
                end_dt = datetime.fromisoformat(end_str.replace('Z', '+00:00'))
                if timezone.is_naive(end_dt):
                    end_dt = timezone.make_aware(end_dt)
            except Exception:
                end_dt = now + timedelta(days=30)
        else:
            end_dt = now + timedelta(days=30)

        events = []

        # 1. Existing Active Booking Slots
        active_slots = BookingSlot.objects.filter(
            resource=resource,
            is_active=True,
            booking__status__in=[
                Booking.STATUS_PENDING,
                Booking.STATUS_APPROVED,
                Booking.STATUS_CONFIRMED,
                Booking.STATUS_CHECKED_IN,
            ]
        ).select_related('booking', 'booking__requester')

        for slot in active_slots:
            if slot.period and slot.period.lower and slot.period.upper:
                s_lower = slot.period.lower
                s_upper = slot.period.upper
                if s_upper > start_dt and s_lower < end_dt:
                    is_own = request.user and request.user.is_authenticated and slot.booking.requester_id == request.user.id
                    is_timetable = slot.booking.kind == Booking.KIND_TIMETABLE
                    is_official = slot.booking.source == Booking.SOURCE_OFFICIAL_PERMISSION
                    course_label = slot.booking.purpose.replace('Timetable Hold: ', '').replace('Timetable: ', '')
                    
                    if is_official:
                        event_title = f"OFFICIAL: {slot.booking.purpose[:30]}"
                        event_color = "#7c3aed"  # Official Purple
                    elif is_timetable:
                        event_title = f"Class: {course_label}"
                        event_color = "#0284c7"
                    elif is_own:
                        event_title = "My Booking"
                        event_color = "#F58220"
                    else:
                        event_title = "Reserved"
                        event_color = "#444444"

                    events.append({
                        "id": f"booking-{slot.booking_id}",
                        "title": event_title,
                        "start": s_lower.isoformat(),
                        "end": s_upper.isoformat(),
                        "type": "official" if is_official else ("timetable" if is_timetable else "booking"),
                        "color": event_color,
                        "status": slot.booking.status,
                        "kind": slot.booking.kind,
                        "source": slot.booking.source,
                        "is_official": is_official,
                        "badge": "OFFICIAL UNIVERSITY ALLOCATION" if is_official else None,
                    })

        # 2. Blackout / Maintenance Periods (Resource-specific & Campus-wide)
        blackouts = Blackout.objects.filter(
            models.Q(resource=resource) | models.Q(resource__isnull=True),
            start_datetime__lt=end_dt,
            end_datetime__gt=start_dt
        )
        for b in blackouts:
            kind_title = b.get_kind_display() if hasattr(b, 'get_kind_display') else "Maintenance"
            events.append({
                "id": f"blackout-{b.id}",
                "title": f"{kind_title}: {b.reason}",
                "start": b.start_datetime.isoformat(),
                "end": b.end_datetime.isoformat(),
                "type": "blackout",
                "kind": getattr(b, 'kind', 'maintenance'),
                "color": "#b91c1c",
                "display": "background",
            })

        # 3. Non-available Resource Status
        if resource.status != Resource.STATUS_AVAILABLE:
            events.append({
                "id": f"status-{resource.id}",
                "title": f"Resource {resource.get_status_display()}",
                "start": start_dt.isoformat(),
                "end": end_dt.isoformat(),
                "type": "status_block",
                "color": "#b91c1c",
                "display": "background",
            })

        return Response({
            "resource_id": resource.id,
            "resource_name": resource.name,
            "status": resource.status,
            "events": events
        }, status=status.HTTP_200_OK)

def reserve_booking_consumables(booking, consumables_data, resource):
    """
    Validates, locks (select_for_update), deducts stock, and creates BookingConsumables.
    Must be called inside an active transaction.atomic().
    Returns (True, None) on success or (False, error_dict) on validation/stock failure.
    """
    if not consumables_data:
        return True, None

    needed = {}
    for item in consumables_data:
        cid = item.get('consumable_id')
        qty = item.get('quantity', 1)
        try:
            cid = int(cid)
            qty = int(qty)
            if qty < 1:
                return False, {"error": "invalid_quantity", "message": "Quantity must be at least 1."}
        except (ValueError, TypeError):
            return False, {"error": "invalid_quantity", "message": "Invalid consumable ID or quantity."}
        needed[cid] = needed.get(cid, 0) + qty

    sorted_cids = sorted(needed.keys())
    locked_consumables = {
        c.id: c for c in Consumable.objects.select_for_update().filter(id__in=sorted_cids)
    }

    for cid in sorted_cids:
        if cid not in locked_consumables:
            return False, {
                "error": "consumable_not_found",
                "message": f"Consumable with ID {cid} was not found."
            }
        c = locked_consumables[cid]
        if c.resource_id and c.resource_id != resource.id:
            return False, {
                "error": "invalid_consumable_resource",
                "message": f"Consumable '{c.name}' is only available for resource '{c.resource.name}'."
            }
        qty = needed[cid]
        if c.stock < qty:
            return False, {
                "error": "insufficient_stock",
                "message": f"Insufficient stock for consumable '{c.name}'. Available: {c.stock}, requested: {qty}."
            }

    for cid in sorted_cids:
        qty = needed[cid]
        c = locked_consumables[cid]
        c.stock -= qty
        c.save(update_fields=['stock'])
        BookingConsumable.objects.create(
            booking=booking,
            consumable=c,
            quantity=qty
        )

    return True, None

class BookingListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        from bookings.tasks import release_due_no_shows_if_needed
        release_due_no_shows_if_needed()

        bookings = Booking.objects.filter(requester=request.user).prefetch_related('slots', 'resource', 'requester')
        search = (request.query_params.get('search') or '').strip()
        if search:
            q_filter = (
                models.Q(requester__username__icontains=search)
                | models.Q(requester__first_name__icontains=search)
                | models.Q(requester__last_name__icontains=search)
                | models.Q(requester__email__icontains=search)
                | models.Q(resource__name__icontains=search)
                | models.Q(purpose__icontains=search)
            )
            cleaned_id = search.lstrip('#')
            if cleaned_id.isdigit():
                q_filter |= models.Q(id=int(cleaned_id))
            bookings = bookings.filter(q_filter)
        serializer = BookingSerializer(bookings, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        from bookings.tasks import release_due_no_shows_if_needed
        release_due_no_shows_if_needed()

        serializer = BookingCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)

        resource = serializer.validated_data['resource']
        start_time = serializer.validated_data['start_time']
        end_time = serializer.validated_data['end_time']
        purpose = serializer.validated_data['purpose']
        recurrence = serializer.validated_data.get('recurrence')
        skip_conflicts = (
            serializer.validated_data.get('skip_conflicts', False) or
            request.data.get('skip_conflicts') in [True, 'true', 1, '1']
        )
        consumables_data = serializer.validated_data.get('consumables', [])

        initial_status = Booking.STATUS_PENDING if getattr(resource, 'requires_approval', False) else Booking.STATUS_APPROVED

        # --- A) Single Booking Flow ---
        if not recurrence:
            try:
                with transaction.atomic():
                    booking = Booking.objects.create(
                        requester=request.user,
                        resource=resource,
                        purpose=purpose,
                        status=initial_status
                    )
                    period_range = DateTimeTZRange(start_time, end_time)
                    BookingSlot.objects.create(
                        booking=booking,
                        resource=resource,
                        period=period_range,
                        is_active=True
                    )

                    if consumables_data:
                        success, err = reserve_booking_consumables(booking, consumables_data, resource)
                        if not success:
                            transaction.set_rollback(True)
                            return Response(err, status=status.HTTP_400_BAD_REQUEST)

                output_serializer = BookingSerializer(booking)
                return Response(output_serializer.data, status=status.HTTP_201_CREATED)

            except IntegrityError as exc:
                cause = getattr(exc, '__cause__', None)
                if isinstance(cause, ExclusionViolation) or (cause and getattr(cause, 'pgcode', None) == '23P01'):
                    return Response({
                        "error": "booking_conflict",
                        "message": "The selected time slot is no longer available. Please choose another slot."
                    }, status=status.HTTP_409_CONFLICT)
                raise

        # --- B) Recurring Booking Flow (Atomic) ---
        occurrences = recurrence.get('occurrences', [])

        def check_occ_conflict(occ_s, occ_e):
            # 1. Blackouts
            if Blackout.objects.filter(
                models.Q(resource=resource) | models.Q(resource__isnull=True),
                start_datetime__lt=occ_e,
                end_datetime__gt=occ_s
            ).exists():
                return "Maintenance or downtime window conflict"
            # 2. Operating hours
            rules = AvailabilityRule.objects.filter(resource=resource, active=True)
            if not rules.exists():
                rules = AvailabilityRule.objects.filter(resource__isnull=True, active=True)
            if rules.exists():
                occ_s_local = timezone.localtime(occ_s)
                occ_e_local = timezone.localtime(occ_e)
                day_rules = rules.filter(day_of_week=occ_s_local.weekday())
                if not day_rules.exists():
                    return f"Resource '{resource.name}' is closed on this day"
                within = (
                    occ_s_local.date() == occ_e_local.date()
                    and any(r.start_time <= occ_s_local.time() and occ_e_local.time() <= r.end_time for r in day_rules)
                )
                if not within:
                    return "Outside resource operating hours"
            # 3. Existing active booking slot overlap
            if BookingSlot.objects.filter(
                resource=resource,
                is_active=True,
                period__overlap=DateTimeTZRange(occ_s, occ_e)
            ).exists():
                return "Slot already booked"
            return None

        # Mode 1: Strict atomic transaction (skip_conflicts = False)
        if not skip_conflicts:
            conflicting_dates = []
            for occ_s, occ_e in occurrences:
                conflict_reason = check_occ_conflict(occ_s, occ_e)
                if conflict_reason:
                    conflicting_dates.append(occ_s.isoformat())

            if conflicting_dates:
                return Response({
                    "error": "conflict",
                    "message": "One or more recurring dates conflict with existing bookings or maintenance windows.",
                    "conflicting_dates": conflicting_dates
                }, status=status.HTTP_409_CONFLICT)

            # All clear: execute in ONE atomic transaction
            try:
                with transaction.atomic():
                    series = BookingSeries.objects.create(
                        requester=request.user,
                        resource=resource,
                        frequency=recurrence.get('frequency', 'weekly'),
                        interval=recurrence.get('interval', 1),
                        until=recurrence.get('until'),
                        count=recurrence.get('count') or len(occurrences)
                    )
                    created_bookings = []
                    for occ_s, occ_e in occurrences:
                        b = Booking.objects.create(
                            series=series,
                            requester=request.user,
                            resource=resource,
                            purpose=purpose,
                            status=initial_status
                        )
                        BookingSlot.objects.create(
                            booking=b,
                            resource=resource,
                            period=DateTimeTZRange(occ_s, occ_e),
                            is_active=True
                        )
                        created_bookings.append(b)

                return Response({
                    "message": f"Successfully created recurring series with {len(created_bookings)} bookings.",
                    "series_id": series.id,
                    "total_requested": len(occurrences),
                    "created_count": len(created_bookings),
                    "skipped_dates": [],
                    "bookings": BookingSerializer(created_bookings, many=True).data
                }, status=status.HTTP_201_CREATED)

            except IntegrityError as exc:
                cause = getattr(exc, '__cause__', None)
                if isinstance(cause, ExclusionViolation) or (cause and getattr(cause, 'pgcode', None) == '23P01'):
                    return Response({
                        "error": "conflict",
                        "message": "One or more recurring dates conflict with existing bookings.",
                        "conflicting_dates": [occ_s.isoformat() for occ_s, _ in occurrences]
                    }, status=status.HTTP_409_CONFLICT)
                raise

        # Mode 2: Permissive atomic transaction with skip_conflicts = True
        try:
            with transaction.atomic():
                series = BookingSeries.objects.create(
                    requester=request.user,
                    resource=resource,
                    frequency=recurrence.get('frequency', 'weekly'),
                    interval=recurrence.get('interval', 1),
                    until=recurrence.get('until'),
                    count=recurrence.get('count') or len(occurrences)
                )
                created_bookings = []
                skipped_dates = []

                for occ_s, occ_e in occurrences:
                    conflict_reason = check_occ_conflict(occ_s, occ_e)
                    if conflict_reason:
                        skipped_dates.append(occ_s.isoformat())
                        continue

                    # Insert with savepoint to catch any race-condition exclusion violation
                    try:
                        with transaction.atomic():
                            b = Booking.objects.create(
                                series=series,
                                requester=request.user,
                                resource=resource,
                                purpose=purpose,
                                status=initial_status
                            )
                            BookingSlot.objects.create(
                                booking=b,
                                resource=resource,
                                period=DateTimeTZRange(occ_s, occ_e),
                                is_active=True
                            )
                            created_bookings.append(b)
                    except IntegrityError as exc:
                        cause = getattr(exc, '__cause__', None)
                        if isinstance(cause, ExclusionViolation) or (cause and getattr(cause, 'pgcode', None) == '23P01'):
                            skipped_dates.append(occ_s.isoformat())
                        else:
                            raise

                if not created_bookings:
                    # Everything conflicted
                    transaction.set_rollback(True)
                    return Response({
                        "error": "conflict",
                        "message": "All requested recurring dates conflict with existing reservations or maintenance.",
                        "conflicting_dates": skipped_dates,
                        "skipped_dates": skipped_dates
                    }, status=status.HTTP_409_CONFLICT)

            return Response({
                "message": f"Created {len(created_bookings)} recurring bookings ({len(skipped_dates)} skipped due to conflict).",
                "series_id": series.id,
                "total_requested": len(occurrences),
                "created_count": len(created_bookings),
                "skipped_dates": skipped_dates,
                "bookings": BookingSerializer(created_bookings, many=True).data
            }, status=status.HTTP_201_CREATED)

        except IntegrityError:
            raise

class BookingDetailView(generics.RetrieveAPIView):
    queryset = Booking.objects.all().prefetch_related('slots', 'resource', 'requester')
    serializer_class = BookingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.is_admin_role or user.is_facility_mgr_role or user.is_superuser:
            return Booking.objects.all()
        if user.is_custodian_role:
            return Booking.objects.filter(
                models.Q(requester=user) | models.Q(resource__custodian=user)
            )
        if user.is_dept_head_role:
            return Booking.objects.filter(
                models.Q(requester=user) | models.Q(resource__custodian__department=user.department)
            )
        return Booking.objects.filter(requester=user)

class BookingCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, *args, **kwargs):
        try:
            booking = Booking.objects.get(pk=pk)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        # Check permissions: requester, resource custodian, or admin
        user = request.user
        is_owner = booking.requester == user
        is_custodian = booking.resource.custodian == user
        is_admin = user.is_admin_role or user.is_facility_mgr_role

        if not (is_owner or is_custodian or is_admin):
            return Response({"detail": "Permission denied to cancel this booking."}, status=status.HTTP_403_FORBIDDEN)

        cancel_series = (
            request.data.get('cancel_series') in [True, 'true', 1, '1'] or
            request.query_params.get('cancel_series') in ['true', '1']
        )
        if cancel_series and booking.series_id:
            series = booking.series
            with transaction.atomic():
                active_bookings = list(series.bookings.filter(
                    status__in=[Booking.STATUS_PENDING, Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED]
                ).select_related('requester', 'resource'))
                cancelled_count = len(active_bookings)
                for ab in active_bookings:
                    ab.status = Booking.STATUS_CANCELLED
                    ab.save(update_fields=['status'])
                    ab.slots.update(is_active=False)
                    restore_booking_consumables(ab)

                BookingSlot.objects.filter(booking__in=series.bookings.all()).update(is_active=False)

                send_notification(
                    user=booking.requester,
                    notification_type=Notification.TYPE_CANCELLATION,
                    title="Booking Series Cancelled",
                    message=f"All {cancelled_count} active bookings in series #{series.id} for {series.resource.name} have been cancelled."
                )

            return Response({
                "message": f"Successfully cancelled all {cancelled_count} active bookings in series #{series.id}.",
                "cancelled_count": cancelled_count,
                "series_id": series.id,
                "target": "series"
            }, status=status.HTTP_200_OK)

        if booking.status in [Booking.STATUS_CHECKED_IN, Booking.STATUS_COMPLETED, Booking.STATUS_NO_SHOW, Booking.STATUS_REJECTED]:
            return Response(
                {"error": "cannot_cancel", "detail": f"Cannot cancel a booking with status '{booking.get_status_display()}'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if booking.status == Booking.STATUS_CANCELLED:
            return Response({"message": "Booking is already cancelled."}, status=status.HTTP_200_OK)

        with transaction.atomic():
            booking.status = Booking.STATUS_CANCELLED
            booking.save()

            # Set slots inactive to immediately release PostgreSQL range exclusion constraint
            booking.slots.update(is_active=False)

            # Restore reserved consumables
            restore_booking_consumables(booking)

            send_notification(
                user=booking.requester,
                notification_type=Notification.TYPE_CANCELLATION,
                title="Booking Cancelled",
                message=f"Your booking #{booking.id} for {booking.resource.name} has been cancelled."
            )

        return Response({
            "message": "Booking successfully cancelled. Time slot has been released.",
            "booking": BookingSerializer(booking).data
        }, status=status.HTTP_200_OK)

class BookingManageListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        from bookings.tasks import release_due_no_shows_if_needed
        release_due_no_shows_if_needed()

        user = request.user
        if user.is_admin_role or user.is_facility_mgr_role or user.is_superuser:
            qs = Booking.objects.all()
        elif user.is_custodian_role:
            qs = Booking.objects.filter(resource__custodian=user)
        elif user.is_dept_head_role and user.department:
            qs = Booking.objects.filter(
                models.Q(resource__department__iexact=user.department) |
                models.Q(resource__custodian__department__iexact=user.department)
            )
        else:
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        status_param = request.query_params.get('status')
        if status_param:
            qs = qs.filter(status=status_param.strip().lower())

        search = (request.query_params.get('search') or '').strip()
        if search:
            q_filter = (
                models.Q(requester__username__icontains=search)
                | models.Q(requester__first_name__icontains=search)
                | models.Q(requester__last_name__icontains=search)
                | models.Q(requester__email__icontains=search)
                | models.Q(resource__name__icontains=search)
                | models.Q(purpose__icontains=search)
            )
            cleaned_id = search.lstrip('#')
            if cleaned_id.isdigit():
                q_filter |= models.Q(id=int(cleaned_id))
            qs = qs.filter(q_filter)

        qs = qs.prefetch_related('slots', 'resource', 'requester').order_by('-created_at')
        serializer = BookingSerializer(qs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

def can_review_booking(user, booking):
    """
    Check if a user is authorized to approve or reject a booking.
    Allowed:
    - Administrator, Facility Manager, Superuser (global scope)
    - Resource Custodian (assigned resource)
    - Department Head (resource within their academic/admin department)
    """
    if not user or not user.is_authenticated:
        return False
    if user.is_admin_role or user.is_facility_mgr_role or user.is_superuser:
        return True
    if user.is_custodian_role and booking.resource.custodian == user:
        return True
    if user.is_dept_head_role and user.department:
        res_dept = booking.resource.department or (booking.resource.custodian.department if booking.resource.custodian else None)
        if res_dept and res_dept.strip().lower() == user.department.strip().lower():
            return True
    return False

class BookingApproveView(APIView):
    """
    POST /api/bookings/<id>/approve/
    Approves a pending booking.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, *args, **kwargs):
        try:
            booking = Booking.objects.select_related('resource', 'resource__custodian', 'requester').get(pk=pk)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_review_booking(request.user, booking):
            return Response(
                {"detail": "Permission denied to review this booking."},
                status=status.HTTP_403_FORBIDDEN
            )

        if booking.status != Booking.STATUS_PENDING:
            return Response(
                {
                    "error": "invalid_status",
                    "detail": f"Only pending bookings can be approved. Current status is '{booking.get_status_display()}'."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        note = request.data.get('decision_note') or request.data.get('note') or ''
        with transaction.atomic():
            booking.status = Booking.STATUS_APPROVED
            booking.reviewed_by = request.user
            booking.reviewed_at = timezone.now()
            booking.decision_note = note.strip()
            booking.save()

            send_notification(
                user=booking.requester,
                notification_type=Notification.TYPE_APPROVAL,
                title="Booking Approved",
                message=f"Your booking #{booking.id} for {booking.resource.name} has been approved."
            )

        return Response({
            "message": "Booking has been approved successfully.",
            "booking": BookingSerializer(booking).data
        }, status=status.HTTP_200_OK)

class BookingRejectView(APIView):
    """
    POST /api/bookings/<id>/reject/
    Rejects a pending booking. Requires a mandatory decision note/reason.
    Sets status=rejected and releases the slot (is_active=False).
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, *args, **kwargs):
        try:
            booking = Booking.objects.select_related('resource', 'resource__custodian', 'requester').get(pk=pk)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_review_booking(request.user, booking):
            return Response(
                {"detail": "Permission denied to review this booking."},
                status=status.HTTP_403_FORBIDDEN
            )

        if booking.status != Booking.STATUS_PENDING:
            return Response(
                {
                    "error": "invalid_status",
                    "detail": f"Only pending bookings can be rejected. Current status is '{booking.get_status_display()}'."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        note = request.data.get('decision_note') or request.data.get('note') or ''
        if not note or not str(note).strip():
            return Response(
                {
                    "error": "note_required",
                    "detail": "A decision note/reason is required when rejecting a booking."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        with transaction.atomic():
            booking.status = Booking.STATUS_REJECTED
            booking.reviewed_by = request.user
            booking.reviewed_at = timezone.now()
            booking.decision_note = str(note).strip()
            booking.save()

            # Rejection releases the slot so other students can book it
            booking.slots.update(is_active=False)

            # Restore reserved consumables
            restore_booking_consumables(booking)

            send_notification(
                user=booking.requester,
                notification_type=Notification.TYPE_REJECTION,
                title="Booking Rejected",
                message=f"Your booking #{booking.id} for {booking.resource.name} was rejected. Reason: {note.strip()}"
            )

        return Response({
            "message": "Booking has been rejected and the time slot released.",
            "booking": BookingSerializer(booking).data
        }, status=status.HTTP_200_OK)

def execute_booking_checkin(booking, user, resource_id=None, force=False):
    """
    Validates check-in eligibility and executes state transition to STATUS_CHECKED_IN.
    Allowed for:
    - Resource custodian of that resource
    - Facility manager
    - Admin / Superuser
    - Department head for resources in their department
    - The booking owner (requester) via their own session
    """
    is_owner = (booking.requester_id == user.id)
    is_custodian = (booking.resource.custodian_id == user.id)
    is_dept_head = bool(
        getattr(user, 'is_dept_head_role', False)
        and user.department
        and (
            (booking.resource.custodian and booking.resource.custodian.department == user.department)
            or (getattr(booking.resource, 'department', None) == user.department)
        )
    )
    is_staff = (
        getattr(user, 'is_admin_role', False)
        or getattr(user, 'is_facility_mgr_role', False)
        or user.is_superuser
        or getattr(user, 'role', None) in ['admin', 'facility_mgr']
    )

    if not (is_owner or is_custodian or is_dept_head or is_staff):
        return Response({
            "error": "unauthorized_checkin",
            "detail": "You do not have permission to check in this booking.",
            "message": "You do not have permission to check in this booking."
        }, status=status.HTTP_403_FORBIDDEN)

    # 1. Prevent duplicate check-in
    if booking.status == Booking.STATUS_CHECKED_IN:
        checkin_time_str = timezone.localtime(booking.checked_in_at).strftime('%I:%M %p') if booking.checked_in_at else "previously"
        return Response({
            "error": "already_checked_in",
            "detail": f"This booking has already been checked in at {checkin_time_str}.",
            "message": f"This booking has already been checked in at {checkin_time_str}."
        }, status=status.HTTP_400_BAD_REQUEST)

    # 2. Check active lifecycle status
    if booking.status == Booking.STATUS_CANCELLED:
        return Response({
            "error": "booking_cancelled",
            "detail": "Cannot check in: This booking has been cancelled.",
            "message": "Cannot check in: This booking has been cancelled."
        }, status=status.HTTP_400_BAD_REQUEST)

    if booking.status == Booking.STATUS_REJECTED:
        return Response({
            "error": "booking_rejected",
            "detail": "Cannot check in: This booking was rejected.",
            "message": "Cannot check in: This booking was rejected."
        }, status=status.HTTP_400_BAD_REQUEST)

    if booking.status == Booking.STATUS_NO_SHOW:
        return Response({
            "error": "booking_no_show",
            "detail": "Cannot check in: This booking was marked as a no-show.",
            "message": "Cannot check in: This booking was marked as a no-show."
        }, status=status.HTTP_400_BAD_REQUEST)

    if booking.status not in [Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED]:
        return Response({
            "error": "invalid_status",
            "detail": f"Booking status '{booking.get_status_display()}' cannot be checked in.",
            "message": f"Booking status '{booking.get_status_display()}' cannot be checked in."
        }, status=status.HTTP_400_BAD_REQUEST)

    # 3. Resource matching verification
    if resource_id is not None and str(resource_id).strip() != "":
        try:
            res_id = int(resource_id)
            if res_id != booking.resource_id:
                return Response({
                    "error": "resource_mismatch",
                    "detail": f"Resource mismatch: Booking #{booking.id} is for '{booking.resource.name}' (#{booking.resource_id}), but scanned room is #{res_id}.",
                    "message": f"Resource mismatch: Booking #{booking.id} is for '{booking.resource.name}' (#{booking.resource_id}), but scanned room is #{res_id}."
                }, status=status.HTTP_400_BAD_REQUEST)
        except (ValueError, TypeError):
            return Response({
                "error": "invalid_resource_id",
                "detail": "Invalid resource ID provided.",
                "message": "Invalid resource ID provided."
            }, status=status.HTTP_400_BAD_REQUEST)

    # 4. Check-in window validation
    slot = booking.get_primary_slot()
    if not slot or not slot.period or not slot.period.lower:
        return Response({
            "error": "no_active_slot",
            "detail": "No active reservation slot found for this booking.",
            "message": "No active reservation slot found for this booking."
        }, status=status.HTTP_400_BAD_REQUEST)

    now = timezone.now()
    window_start, window_end, slot_start, slot_end = booking.get_checkin_window()

    bypass_window = force and (is_custodian or is_dept_head or is_staff)
    if not bypass_window:
        if now < window_start:
            local_window_start = timezone.localtime(window_start)
            return Response({
                "error": "checkin_too_early",
                "detail": f"Check-in is not yet open. Window opens 15 minutes prior to start time (at {local_window_start.strftime('%I:%M %p')}).",
                "message": f"Check-in is not yet open. Window opens 15 minutes prior to start time (at {local_window_start.strftime('%I:%M %p')})."
            }, status=status.HTTP_400_BAD_REQUEST)

        if now > slot_end:
            return Response({
                "error": "checkin_expired",
                "detail": "Cannot check in: This booking reservation period has already expired.",
                "message": "Cannot check in: This booking reservation period has already expired."
            }, status=status.HTTP_400_BAD_REQUEST)

        if now > window_end:
            from django.conf import settings
            grace = getattr(settings, 'CHECKIN_GRACE_PERIOD_MINUTES', 15)
            return Response({
                "error": "checkin_window_closed",
                "detail": f"Check-in window has expired. Check-in must be completed within {grace} minutes of start time.",
                "message": f"Check-in window has expired. Check-in must be completed within {grace} minutes of start time."
            }, status=status.HTTP_400_BAD_REQUEST)

    # 5. Atomic state update with row-level locking
    with transaction.atomic():
        locked = Booking.objects.select_for_update().select_related('resource', 'requester').get(pk=booking.pk)
        if locked.status == Booking.STATUS_CHECKED_IN:
            checkin_time_str = timezone.localtime(locked.checked_in_at).strftime('%I:%M %p') if locked.checked_in_at else "previously"
            return Response({
                "error": "already_checked_in",
                "detail": f"This booking has already been checked in at {checkin_time_str}.",
                "message": f"This booking has already been checked in at {checkin_time_str}."
            }, status=status.HTTP_400_BAD_REQUEST)

        if locked.status not in [Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED]:
            return Response({
                "error": "invalid_status",
                "detail": f"Booking status '{locked.get_status_display()}' cannot be checked in.",
                "message": f"Booking status '{locked.get_status_display()}' cannot be checked in."
            }, status=status.HTTP_400_BAD_REQUEST)

        locked.status = Booking.STATUS_CHECKED_IN
        locked.checked_in_at = now
        locked.checked_in_by = user
        locked.save()
        booking = locked

    return Response({
        "message": f"Check-in successful! Welcome to {booking.resource.name}.",
        "detail": f"Check-in successful! Welcome to {booking.resource.name}.",
        "booking": BookingSerializer(booking).data
    }, status=status.HTTP_200_OK)


class BookingCheckInView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, *args, **kwargs):
        try:
            booking = Booking.objects.select_related('resource', 'requester').get(pk=pk)
        except Booking.DoesNotExist:
            return Response({"error": "not_found", "detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        resource_id = request.data.get('resource_id')
        force = bool(request.data.get('force', False))
        return execute_booking_checkin(booking, request.user, resource_id=resource_id, force=force)


class BookingCheckOutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, *args, **kwargs):
        try:
            booking = Booking.objects.select_related('resource', 'resource__custodian', 'requester').get(pk=pk)
        except Booking.DoesNotExist:
            return Response({"error": "not_found", "detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        user = request.user
        is_owner = (booking.requester_id == user.id)
        is_custodian = (booking.resource.custodian_id == user.id)
        is_dept_head = bool(
            getattr(user, 'is_dept_head_role', False)
            and user.department
            and (
                (booking.resource.custodian and booking.resource.custodian.department == user.department)
                or (getattr(booking.resource, 'department', None) == user.department)
            )
        )
        is_staff = (
            getattr(user, 'is_admin_role', False)
            or getattr(user, 'is_facility_mgr_role', False)
            or user.is_superuser
            or getattr(user, 'role', None) in ['admin', 'facility_mgr']
        )

        if not (is_owner or is_custodian or is_dept_head or is_staff):
            return Response({
                "error": "unauthorized_checkout",
                "detail": "You do not have permission to check out this booking.",
                "message": "You do not have permission to check out this booking."
            }, status=status.HTTP_403_FORBIDDEN)

        with transaction.atomic():
            locked = Booking.objects.select_for_update().select_related('resource', 'requester').get(pk=booking.pk)
            if locked.status == Booking.STATUS_COMPLETED:
                checkout_time_str = timezone.localtime(locked.checked_out_at).strftime('%I:%M %p') if locked.checked_out_at else "previously"
                return Response({
                    "error": "already_checked_out",
                    "detail": f"This booking has already been checked out at {checkout_time_str}.",
                    "message": f"This booking has already been checked out at {checkout_time_str}."
                }, status=status.HTTP_400_BAD_REQUEST)

            if locked.status != Booking.STATUS_CHECKED_IN:
                return Response({
                    "error": "invalid_status",
                    "detail": f"Cannot check out: Booking must be currently checked in (current status: '{locked.get_status_display()}').",
                    "message": f"Cannot check out: Booking must be currently checked in (current status: '{locked.get_status_display()}')."
                }, status=status.HTTP_400_BAD_REQUEST)

            now = timezone.now()
            locked.status = Booking.STATUS_COMPLETED
            locked.checked_out_at = now
            locked.checked_out_by = user
            locked.save(update_fields=['status', 'checked_out_at', 'checked_out_by', 'updated_at'])
            locked.slots.update(is_active=False)
            booking = locked

        return Response({
            "message": f"Check-out successful for {booking.resource.name}.",
            "detail": f"Check-out successful for {booking.resource.name}.",
            "booking": BookingSerializer(booking).data
        }, status=status.HTTP_200_OK)


class CheckInDashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        from bookings.tasks import release_due_no_shows_if_needed
        release_due_no_shows_if_needed()

        user = request.user
        role = getattr(user, 'role', '')
        is_admin_or_fm = (
            user.is_superuser
            or getattr(user, 'is_admin_role', False)
            or getattr(user, 'is_facility_mgr_role', False)
            or role in ['admin', 'facility_mgr']
        )
        is_custodian = (role == 'custodian' or getattr(user, 'is_custodian_role', False))
        is_dept_head = (role == 'dept_head' or getattr(user, 'is_dept_head_role', False))

        if not (is_admin_or_fm or is_custodian or is_dept_head):
            return Response({"detail": "Access restricted to custodians, facility managers, and staff."}, status=status.HTTP_403_FORBIDDEN)

        queryset = Booking.objects.exclude(
            kind=Booking.KIND_TIMETABLE
        ).select_related(
            'resource', 'resource__resource_type', 'resource__custodian', 'requester'
        ).prefetch_related('slots', 'consumables', 'consumables__consumable')

        if is_admin_or_fm:
            pass
        elif is_custodian:
            queryset = queryset.filter(resource__custodian=user)
        elif is_dept_head and user.department:
            queryset = queryset.filter(
                Q(resource__department__iexact=user.department)
                | Q(resource__custodian__department__iexact=user.department)
            )

        # Filters
        date_param = request.query_params.get('date')
        if date_param:
            try:
                target_date = timezone.datetime.strptime(date_param, '%Y-%m-%d').date()
                queryset = queryset.filter(slots__period__overlap=DateTimeTZRange(
                    timezone.make_aware(timezone.datetime.combine(target_date, timezone.datetime.min.time())),
                    timezone.make_aware(timezone.datetime.combine(target_date, timezone.datetime.max.time()))
                ))
            except Exception:
                pass

        status_param = request.query_params.get('status')
        if status_param:
            if status_param == 'eligible':
                queryset = queryset.filter(status__in=[Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED, Booking.STATUS_CHECKED_IN])
            else:
                queryset = queryset.filter(status=status_param)

        resource_param = request.query_params.get('resource_id')
        if resource_param:
            queryset = queryset.filter(resource_id=resource_param)

        search = request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(id__icontains=search)
                | Q(resource__name__icontains=search)
                | Q(requester__username__icontains=search)
                | Q(requester__first_name__icontains=search)
                | Q(requester__last_name__icontains=search)
                | Q(purpose__icontains=search)
            )

        queryset = queryset.distinct().order_by('-created_at')[:100]
        serializer = BookingSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class ReleaseNoShowsView(APIView):
    """
    On-demand endpoint to release overdue bookings that missed the 15-minute
    check-in grace period and free their slots for rebooking.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        from bookings.tasks import release_no_shows
        released_count = release_no_shows()
        message = (
            f"Released {released_count} overdue no-show booking(s). Slot(s) are now available."
            if released_count > 0
            else "No overdue bookings past the 15-minute grace period were found."
        )
        return Response(
            {"released_count": released_count, "message": message},
            status=status.HTTP_200_OK,
        )


def generate_ics_calendar(bookings, calendar_name="Campus Bookings"):
    cal = Calendar()
    cal.add('prodid', '-//P20 Unified Campus Booking Platform//campus.edu//EN')
    cal.add('version', '2.0')
    cal.add('calscale', 'GREGORIAN')
    cal.add('x-wr-calname', calendar_name)

    for b in bookings:
        slot = b.get_primary_slot()
        if not slot or not slot.period or not slot.period.lower or not slot.period.upper:
            continue
        event = Event()
        uid = f"p20-booking-{b.id}@campus.edu"
        event.add('uid', uid)
        event.add('summary', f"{b.resource.name} - {b.purpose[:60]}")
        event.add('location', b.resource.location or 'Campus Facility')
        event.add('dtstart', slot.period.lower.astimezone(dt_timezone.utc))
        event.add('dtend', slot.period.upper.astimezone(dt_timezone.utc))
        event.add('dtstamp', b.created_at.astimezone(dt_timezone.utc))
        event.add('description', f"Resource: {b.resource.name}\nStatus: {b.get_status_display()}\nRequester: {b.requester.get_full_name() or b.requester.username}\nPurpose: {b.purpose}")
        cal.add_component(event)

    return cal.to_ical()

class UserBookingsIcsExportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        bookings = Booking.objects.filter(
            requester=request.user,
            status__in=[Booking.STATUS_PENDING, Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED, Booking.STATUS_CHECKED_IN]
        ).select_related('resource', 'requester').prefetch_related('slots')

        ics_bytes = generate_ics_calendar(bookings, calendar_name=f"{request.user.username}'s Campus Bookings")
        response = HttpResponse(ics_bytes, content_type='text/calendar; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="campus_bookings_{request.user.username}.ics"'
        return response

class BookingIcsExportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk, *args, **kwargs):
        try:
            booking = Booking.objects.select_related('resource', 'requester').prefetch_related('slots').get(pk=pk)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=status.HTTP_404_NOT_FOUND)

        user = request.user
        is_owner = booking.requester == user
        is_custodian = booking.resource.custodian == user
        is_admin = user.is_admin_role or user.is_facility_mgr_role or user.is_superuser
        is_dept_head = user.is_dept_head_role and user.department and (
            (booking.resource.department and booking.resource.department.lower() == user.department.lower()) or
            (booking.resource.custodian and booking.resource.custodian.department and booking.resource.custodian.department.lower() == user.department.lower())
        )

        if not (is_owner or is_custodian or is_admin or is_dept_head):
            return Response({"detail": "Permission denied to export this booking."}, status=status.HTTP_403_FORBIDDEN)

        ics_bytes = generate_ics_calendar([booking], calendar_name=f"Booking #{booking.id}")
        response = HttpResponse(ics_bytes, content_type='text/calendar; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="booking_{booking.id}.ics"'
        return response

def is_timetable_manager(user):
    """
    Only platform Administrators, Facility Managers, and Superusers may import,
    edit, cancel, or delete timetable schedules.
    """
    return bool(
        user
        and user.is_authenticated
        and (
            getattr(user, 'is_admin_role', False)
            or getattr(user, 'is_facility_mgr_role', False)
            or user.is_superuser
        )
    )


def can_view_timetable(user):
    """
    Students, Faculty, Department Heads, Facility Managers, and Administrators
    may view and download published timetables; Resource Custodians are excluded.
    """
    return bool(
        user
        and user.is_authenticated
        and getattr(user, 'role', '') != User.ROLE_CUSTODIAN
    )


def _soft_cancel_timetable_entry(entry, actor, reason=''):
    """
    Atomically soft-cancels a TimetableEntry and deactivates its active booking holds
    so historical audit records remain intact while freeing rooms under GiST constraints.
    """
    now = timezone.now()
    clean_reason = (reason or '').strip() or 'Cancelled by administrator'
    with transaction.atomic():
        locked_entry = TimetableEntry.objects.select_for_update().get(pk=entry.pk)
        if not locked_entry.is_active:
            return locked_entry, 0, False

        locked_entry.is_active = False
        locked_entry.cancelled_at = now
        locked_entry.cancelled_by = actor
        locked_entry.cancellation_reason = clean_reason
        locked_entry.save(
            update_fields=[
                'is_active', 'cancelled_at', 'cancelled_by',
                'cancellation_reason', 'updated_at'
            ]
        )

        active_holds = list(
            Booking.objects.select_for_update().filter(
                timetable_entry=locked_entry,
                status__in=[
                    Booking.STATUS_PENDING,
                    Booking.STATUS_APPROVED,
                    Booking.STATUS_CONFIRMED,
                ],
            )
        )
        released_slots_count = 0
        for hb in active_holds:
            hb.status = Booking.STATUS_CANCELLED
            hb.reviewed_by = actor
            hb.reviewed_at = now
            hb.decision_note = f"Timetable entry cancelled: {clean_reason}"
            hb.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'decision_note', 'updated_at'])
            released_slots_count += hb.slots.filter(is_active=True).update(is_active=False)

        return locked_entry, released_slots_count, True


def _generate_holds_for_timetable_entry(entry, actor, row_idx=0):
    """
    Generates non-overlapping active Booking + BookingSlot holds across an entry's
    semester window. Skips dates already held by the same TimetableEntry cleanly.
    """
    generated_count = 0
    clashes = []
    curr_date = entry.semester_start
    while curr_date <= entry.semester_end:
        if curr_date.weekday() == entry.weekday:
            slot_start = timezone.make_aware(datetime.combine(curr_date, entry.start_time))
            slot_end = timezone.make_aware(datetime.combine(curr_date, entry.end_time))
            period_range = DateTimeTZRange(slot_start, slot_end)

            # Deduplicate: if this TimetableEntry already holds this exact active slot, skip cleanly
            if BookingSlot.objects.filter(
                booking__timetable_entry=entry,
                booking__status__in=[Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED],
                is_active=True,
                period=period_range,
            ).exists():
                curr_date += timezone.timedelta(days=1)
                continue

            blackouts = Blackout.objects.filter(
                models.Q(resource=entry.resource) | models.Q(resource__isnull=True),
                start_datetime__lt=slot_end,
                end_datetime__gt=slot_start
            )
            if blackouts.exists():
                b_first = blackouts.first()
                clashes.append({
                    "row": row_idx,
                    "course_code": entry.course_code,
                    "resource": entry.resource.name,
                    "date": curr_date.isoformat(),
                    "time": f"{entry.start_time.strftime('%H:%M')}-{entry.end_time.strftime('%H:%M')}",
                    "clashing_with": f"Blackout: {b_first.reason}",
                    "reason": "Overlaps with campus/resource downtime"
                })
                curr_date += timezone.timedelta(days=1)
                continue

            try:
                with transaction.atomic():
                    b = Booking.objects.create(
                        requester=actor,
                        resource=entry.resource,
                        purpose=f"Timetable Hold: {entry.course_code}",
                        status=Booking.STATUS_APPROVED,
                        kind=Booking.KIND_TIMETABLE,
                        timetable_entry=entry
                    )
                    BookingSlot.objects.create(
                        booking=b,
                        resource=entry.resource,
                        period=period_range,
                        is_active=True
                    )
                    generated_count += 1
            except IntegrityError as exc:
                cause = getattr(exc, '__cause__', None)
                if isinstance(cause, ExclusionViolation) or (cause and getattr(cause, 'pgcode', None) == '23P01'):
                    clashing_slot = BookingSlot.objects.filter(
                        resource=entry.resource,
                        is_active=True,
                        period__overlap=period_range
                    ).select_related('booking').first()
                    clashing_info = f"Booking #{clashing_slot.booking_id} ({clashing_slot.booking.purpose})" if clashing_slot else "Existing reservation"
                    clashes.append({
                        "row": row_idx,
                        "course_code": entry.course_code,
                        "resource": entry.resource.name,
                        "date": curr_date.isoformat(),
                        "time": f"{entry.start_time.strftime('%H:%M')}-{entry.end_time.strftime('%H:%M')}",
                        "clashing_with": clashing_info,
                        "reason": "Overlaps with active booking slot"
                    })
                else:
                    raise

        curr_date += timezone.timedelta(days=1)
    return generated_count, clashes


class TimetableImportView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        import csv
        import io

        if not is_timetable_manager(request.user):
            return Response(
                {"detail": "Only administrators and facility managers can import timetable schedules."},
                status=status.HTTP_403_FORBIDDEN,
            )

        csv_file = request.FILES.get('file')
        if csv_file:
            try:
                csv_text = csv_file.read().decode('utf-8-sig')
            except UnicodeDecodeError:
                return Response({"error": "invalid_encoding", "detail": "CSV file must be UTF-8 encoded."}, status=status.HTTP_400_BAD_REQUEST)
        else:
            csv_text = request.data.get('csv_data') or request.data.get('csv_content')

        if not csv_text or not csv_text.strip():
            return Response({"error": "missing_csv", "detail": "Please provide a valid CSV file or csv_data string."}, status=status.HTTP_400_BAD_REQUEST)

        f = io.StringIO(csv_text.strip())
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            return Response({"error": "empty_csv", "detail": "CSV header is empty or invalid."}, status=status.HTTP_400_BAD_REQUEST)

        field_map = {fn.strip().lower(): fn for fn in reader.fieldnames if fn}
        res_col = None
        for cand in ['resource_id', 'resource', 'resource_name', 'resource_code']:
            if cand in field_map:
                res_col = field_map[cand]
                break
        if not res_col:
            return Response({
                "error": "missing_column",
                "detail": "CSV must contain a 'resource_id' or 'resource_name' column."
            }, status=status.HTTP_400_BAD_REQUEST)

        required_headers = ['course_code', 'weekday', 'start_time', 'end_time', 'semester_start', 'semester_end']
        missing_headers = [h for h in required_headers if h not in field_map]
        if missing_headers:
            return Response({
                "error": "missing_column",
                "detail": f"CSV is missing required column(s): {', '.join(missing_headers)}."
            }, status=status.HTTP_400_BAD_REQUEST)

        weekday_names = {
            'monday': 0, 'mon': 0, '0': 0,
            'tuesday': 1, 'tue': 1, '1': 1,
            'wednesday': 2, 'wed': 2, '2': 2,
            'thursday': 3, 'thu': 3, '3': 3,
            'friday': 4, 'fri': 4, '4': 4,
            'saturday': 5, 'sat': 5, '5': 5,
            'sunday': 6, 'sun': 6, '6': 6,
        }

        row_errors = []
        clashes = []
        created_entries_count = 0
        duplicates_skipped = 0
        generated_bookings_count = 0
        total_rows = 0

        for row_idx, row in enumerate(reader, start=2):
            c_code = (row.get(field_map['course_code']) or '').strip()
            r_val = (row.get(res_col) or '').strip()
            w_val = (row.get(field_map['weekday']) or '').strip().lower()
            s_time_val = (row.get(field_map['start_time']) or '').strip()
            e_time_val = (row.get(field_map['end_time']) or '').strip()
            sem_start_val = (row.get(field_map['semester_start']) or '').strip()
            sem_end_val = (row.get(field_map['semester_end']) or '').strip()

            if not any([c_code, r_val, w_val, s_time_val, e_time_val, sem_start_val, sem_end_val]):
                continue
            total_rows += 1

            if not c_code:
                row_errors.append({"row": row_idx, "course_code": "", "error": "course_code is required."})
                continue

            resource_obj = None
            if r_val.isdigit():
                resource_obj = Resource.objects.filter(pk=int(r_val)).first()
            if not resource_obj:
                resource_obj = Resource.objects.filter(name__iexact=r_val).first()
            if not resource_obj:
                row_errors.append({"row": row_idx, "course_code": c_code, "error": f"Resource '{r_val}' not found."})
                continue

            if w_val not in weekday_names:
                row_errors.append({"row": row_idx, "course_code": c_code, "error": f"Invalid weekday '{w_val}'. Expected Monday-Sunday or 0-6."})
                continue
            weekday_int = weekday_names[w_val]

            start_t = None
            end_t = None
            for fmt in ['%H:%M:%S', '%H:%M']:
                try:
                    start_t = datetime.strptime(s_time_val, fmt).time()
                    break
                except ValueError:
                    pass
            for fmt in ['%H:%M:%S', '%H:%M']:
                try:
                    end_t = datetime.strptime(e_time_val, fmt).time()
                    break
                except ValueError:
                    pass

            if not start_t or not end_t:
                row_errors.append({"row": row_idx, "course_code": c_code, "error": "Invalid time format. Expected HH:MM."})
                continue
            if start_t >= end_t:
                row_errors.append({"row": row_idx, "course_code": c_code, "error": f"start_time ({s_time_val}) must be strictly before end_time ({e_time_val})."})
                continue

            sem_start_d = None
            sem_end_d = None
            for fmt in ['%Y-%m-%d', '%d-%m-%Y', '%Y/%m/%d']:
                try:
                    sem_start_d = datetime.strptime(sem_start_val, fmt).date()
                    break
                except ValueError:
                    pass
            for fmt in ['%Y-%m-%d', '%d-%m-%Y', '%Y/%m/%d']:
                try:
                    sem_end_d = datetime.strptime(sem_end_val, fmt).date()
                    break
                except ValueError:
                    pass

            if not sem_start_d or not sem_end_d:
                row_errors.append({"row": row_idx, "course_code": c_code, "error": "Invalid date format for semester. Expected YYYY-MM-DD."})
                continue
            if sem_start_d > sem_end_d:
                row_errors.append({"row": row_idx, "course_code": c_code, "error": f"semester_start ({sem_start_val}) must be on or before semester_end ({sem_end_val})."})
                continue

            # Deduplicate without destroying existing active or cancelled audit records
            existing_entry = TimetableEntry.objects.filter(
                resource=resource_obj,
                course_code__iexact=c_code,
                weekday=weekday_int,
                start_time=start_t,
                end_time=end_t,
                semester_start=sem_start_d,
                semester_end=sem_end_d,
            ).first()

            if existing_entry:
                duplicates_skipped += 1
                if not existing_entry.is_active:
                    # Preserve cancellation history: never re-activate or re-hold a cancelled entry
                    continue
                entry = existing_entry
            else:
                entry = TimetableEntry.objects.create(
                    resource=resource_obj,
                    course_code=c_code,
                    weekday=weekday_int,
                    start_time=start_t,
                    end_time=end_t,
                    semester_start=sem_start_d,
                    semester_end=sem_end_d,
                    is_active=True,
                )
                created_entries_count += 1

            gen_count, row_clashes = _generate_holds_for_timetable_entry(entry, request.user, row_idx=row_idx)
            generated_bookings_count += gen_count
            clashes.extend(row_clashes)

        return Response({
            "success": True,
            "total_rows": total_rows,
            "entries_created": created_entries_count,
            "duplicates_skipped": duplicates_skipped,
            "bookings_generated": generated_bookings_count,
            "clashes_count": len(clashes),
            "clashes": clashes,
            "errors_count": len(row_errors),
            "errors": row_errors,
        }, status=status.HTTP_201_CREATED if generated_bookings_count > 0 or created_entries_count > 0 or not row_errors else status.HTTP_200_OK)


class TimetableListView(generics.ListAPIView):
    queryset = TimetableEntry.objects.all().select_related('resource', 'cancelled_by').order_by('-is_active', 'semester_start', 'weekday', 'start_time')
    serializer_class = TimetableEntrySerializer
    permission_classes = [IsAuthenticated]

    def list(self, request, *args, **kwargs):
        if not can_view_timetable(request.user):
            return Response(
                {"detail": "You do not have permission to view timetable schedules."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        qs = super().get_queryset()
        res_id = self.request.query_params.get('resource')
        course = self.request.query_params.get('course_code')
        include_cancelled = self.request.query_params.get('include_cancelled') in ['true', '1']

        if is_timetable_manager(self.request.user):
            if self.request.query_params.get('include_cancelled') in ['false', '0']:
                qs = qs.filter(is_active=True)
        else:
            # Students and non-manager roles only see active timetable entries
            qs = qs.filter(is_active=True)

        if res_id:
            qs = qs.filter(resource_id=res_id)
        if course:
            qs = qs.filter(course_code__icontains=course)
        return qs


class TimetableDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk, *args, **kwargs):
        if not can_view_timetable(request.user):
            return Response(
                {"detail": "You do not have permission to view timetable schedules."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            entry = TimetableEntry.objects.select_related('resource', 'cancelled_by').get(pk=pk)
        except TimetableEntry.DoesNotExist:
            return Response({"detail": "Timetable entry not found."}, status=status.HTTP_404_NOT_FOUND)

        if not is_timetable_manager(request.user) and not entry.is_active:
            return Response({"detail": "Timetable entry not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(TimetableEntrySerializer(entry).data, status=status.HTTP_200_OK)

    def patch(self, request, pk, *args, **kwargs):
        if not is_timetable_manager(request.user):
            return Response(
                {"detail": "Only administrators and facility managers can edit timetable entries."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            entry = TimetableEntry.objects.select_related('resource', 'cancelled_by').get(pk=pk)
        except TimetableEntry.DoesNotExist:
            return Response({"detail": "Timetable entry not found."}, status=status.HTTP_404_NOT_FOUND)

        if not entry.is_active:
            return Response(
                {"detail": "Cannot edit a cancelled timetable entry."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = TimetableEntryUpdateSerializer(entry, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            locked_entry = TimetableEntry.objects.select_for_update().get(pk=entry.pk)
            updated_entry = serializer.save()

            # Replace existing active holds for this entry and regenerate atomically
            existing_holds = Booking.objects.select_for_update().filter(
                timetable_entry=locked_entry,
                status__in=[Booking.STATUS_APPROVED, Booking.STATUS_CONFIRMED],
            )
            for hb in existing_holds:
                hb.status = Booking.STATUS_CANCELLED
                hb.decision_note = "Updated via timetable schedule edit"
                hb.save(update_fields=['status', 'decision_note', 'updated_at'])
                hb.slots.filter(is_active=True).update(is_active=False)

            gen_count, clashes = _generate_holds_for_timetable_entry(updated_entry, request.user)
            if clashes:
                transaction.set_rollback(True)
                return Response({
                    "error": "timetable_conflict",
                    "detail": "Updated schedule overlaps with existing active bookings or blackouts.",
                    "clashes": clashes,
                }, status=status.HTTP_409_CONFLICT)

        return Response({
            **TimetableEntrySerializer(updated_entry).data,
            "bookings_generated": gen_count,
        }, status=status.HTTP_200_OK)

    def put(self, request, pk, *args, **kwargs):
        return self.patch(request, pk, *args, **kwargs)

    def delete(self, request, pk, *args, **kwargs):
        if not is_timetable_manager(request.user):
            return Response(
                {"detail": "Only administrators and facility managers can delete or cancel timetable entries."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            entry = TimetableEntry.objects.get(pk=pk)
        except TimetableEntry.DoesNotExist:
            return Response({"detail": "Timetable entry not found."}, status=status.HTTP_404_NOT_FOUND)

        updated_entry, released_slots, changed = _soft_cancel_timetable_entry(
            entry, request.user, reason=request.data.get('reason', 'Removed by administrator')
        )
        if not changed:
            return Response(
                {"detail": "Timetable entry is already cancelled and preserved for audit."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({
            "message": f"Timetable entry {updated_entry.course_code} soft-cancelled (audit record preserved) and {released_slots} room slot(s) released.",
            "released_slots_count": released_slots,
            "entry": TimetableEntrySerializer(updated_entry).data,
        }, status=status.HTTP_200_OK)


class TimetableCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk, *args, **kwargs):
        if not is_timetable_manager(request.user):
            return Response(
                {"detail": "Only administrators and facility managers can cancel timetable entries."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            entry = TimetableEntry.objects.select_related('resource').get(pk=pk)
        except TimetableEntry.DoesNotExist:
            return Response({"detail": "Timetable entry not found."}, status=status.HTTP_404_NOT_FOUND)

        reason = request.data.get('reason', '')
        updated_entry, released_slots, changed = _soft_cancel_timetable_entry(entry, request.user, reason=reason)
        if not changed:
            return Response(
                {"detail": "Timetable entry is already cancelled."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response({
            "message": f"Timetable entry {updated_entry.course_code} cancelled and {released_slots} slot(s) released.",
            "released_slots_count": released_slots,
            "entry": TimetableEntrySerializer(updated_entry).data,
        }, status=status.HTTP_200_OK)


class TimetableCsvExportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        import csv
        import io

        if not can_view_timetable(request.user):
            return Response(
                {"detail": "You do not have permission to download timetable schedules."},
                status=status.HTTP_403_FORBIDDEN,
            )

        qs = TimetableEntry.objects.select_related('resource').order_by('semester_start', 'weekday', 'start_time')
        include_cancelled = request.query_params.get('include_cancelled') in ['true', '1'] and is_timetable_manager(request.user)
        if not include_cancelled:
            qs = qs.filter(is_active=True)

        res_id = request.query_params.get('resource')
        course = request.query_params.get('course_code')
        if res_id:
            qs = qs.filter(resource_id=res_id)
        if course:
            qs = qs.filter(course_code__icontains=course)

        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow([
            'course_code', 'resource_id', 'resource_name', 'weekday',
            'start_time', 'end_time', 'semester_start', 'semester_end', 'status'
        ])
        for entry in qs:
            writer.writerow([
                entry.course_code,
                entry.resource_id,
                entry.resource.name,
                entry.get_weekday_display(),
                entry.start_time.strftime('%H:%M'),
                entry.end_time.strftime('%H:%M'),
                entry.semester_start.isoformat(),
                entry.semester_end.isoformat(),
                'Active' if entry.is_active else 'Cancelled',
            ])

        response = HttpResponse(buffer.getvalue(), content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="campus_timetable.csv"'
        return response

