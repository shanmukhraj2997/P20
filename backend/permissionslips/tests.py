import io
from datetime import timedelta
from django.test import TestCase
from django.utils import timezone
from django.urls import reverse
from django.core.files.uploadedfile import SimpleUploadedFile
from psycopg2.extras import DateTimeTZRange
from rest_framework.test import APIClient
from rest_framework import status

from accounts.models import User, Notification
from resources.models import Resource, ResourceType, Consumable
from bookings.models import Booking, BookingSlot, BookingConsumable
from permissionslips.models import PermissionSlip, PermissionSlipAuditLog

class PermissionSlipTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Users across roles
        self.admin = User.objects.create_superuser(
            username="admin_user", password="Password123!", email="admin@campus.edu", role=User.ROLE_ADMIN
        )
        self.facility_mgr = User.objects.create_user(
            username="facility_mgr", password="Password123!", email="fm@campus.edu", role=User.ROLE_FACILITY_MGR
        )
        self.dept_head_cs = User.objects.create_user(
            username="hod_cs", password="Password123!", email="hod_cs@campus.edu", role=User.ROLE_DEPT_HEAD, department="Computer Science"
        )
        self.dept_head_ee = User.objects.create_user(
            username="hod_ee", password="Password123!", email="hod_ee@campus.edu", role=User.ROLE_DEPT_HEAD, department="Electrical Engineering"
        )
        self.faculty_cs = User.objects.create_user(
            username="prof_smith", password="Password123!", email="smith@campus.edu", role=User.ROLE_FACILITY_MGR if False else User.ROLE_FACULTY, department="Computer Science"
        )
        self.student = User.objects.create_user(
            username="student_alice", password="Password123!", email="alice@campus.edu", role=User.ROLE_STUDENT, department="Computer Science"
        )

        # Resource
        self.res_type = ResourceType.objects.create(name="Lecture Halls", icon="chalkboard")
        self.room = Resource.objects.create(
            name="Auditorium A101",
            location="Block 3, Floor 1",
            capacity=250,
            resource_type=self.res_type,
            department="Computer Science",
            status=Resource.STATUS_AVAILABLE
        )

        # Dummy document
        self.dummy_pdf = SimpleUploadedFile(
            "official_order.pdf",
            b"%PDF-1.4 dummy pdf binary stream for testing permissions",
            content_type="application/pdf"
        )

    def auth(self, user):
        self.client.force_authenticate(user=user)

    def test_submit_permission_slip_success(self):
        self.auth(self.faculty_cs)
        url = reverse('permission-slip-list-create')
        now = timezone.now()
        payload = {
            "reference_number": "UNIV/2026/CS/001",
            "resource": self.room.id,
            "department": "Computer Science",
            "purpose": "Annual University Tech Symposium",
            "start_datetime": (now + timedelta(days=5, hours=9)).isoformat(),
            "end_datetime": (now + timedelta(days=5, hours=17)).isoformat(),
            "issuing_authority_name": "Dr. Robert Dean",
            "issuing_authority_designation": "Dean of Academic Affairs",
            "issue_date": (now - timedelta(days=2)).date().isoformat(),
            "uploaded_document": self.dummy_pdf
        }

        resp = self.client.post(url, payload, format='multipart')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["reference_number"], "UNIV/2026/CS/001")
        self.assertEqual(resp.data["verification_status"], PermissionSlip.STATUS_SUBMITTED)

        slip = PermissionSlip.objects.get(reference_number="UNIV/2026/CS/001")
        self.assertEqual(slip.requester, self.faculty_cs)
        self.assertEqual(slip.audit_logs.count(), 1)
        self.assertEqual(slip.audit_logs.first().action, "submitted")

    def test_submit_permission_slip_invalid_file_extension_fails(self):
        self.auth(self.faculty_cs)
        url = reverse('permission-slip-list-create')
        now = timezone.now()
        bad_file = SimpleUploadedFile("malicious.exe", b"executable code", content_type="application/octet-stream")
        payload = {
            "reference_number": "UNIV/2026/CS/002",
            "resource": self.room.id,
            "department": "Computer Science",
            "purpose": "Symposium",
            "start_datetime": (now + timedelta(days=5, hours=9)).isoformat(),
            "end_datetime": (now + timedelta(days=5, hours=17)).isoformat(),
            "issuing_authority_name": "Dean",
            "issuing_authority_designation": "Dean",
            "issue_date": (now - timedelta(days=1)).date().isoformat(),
            "uploaded_document": bad_file
        }
        resp = self.client.post(url, payload, format='multipart')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_permission_slip_role_visibility_scoping(self):
        now = timezone.now()
        # Slip 1: CS Dept
        s1 = PermissionSlip.objects.create(
            reference_number="CS-001",
            requester=self.faculty_cs,
            resource=self.room,
            department="Computer Science",
            purpose="CS Hackathon",
            start_datetime=now + timedelta(days=2, hours=9),
            end_datetime=now + timedelta(days=2, hours=13),
            uploaded_document=self.dummy_pdf,
            issuing_authority_name="Registrar",
            issuing_authority_designation="Registrar",
            issue_date=(now - timedelta(days=1)).date()
        )
        # Slip 2: EE Dept
        s2 = PermissionSlip.objects.create(
            reference_number="EE-001",
            requester=self.student,
            resource=self.room,
            department="Electrical Engineering",
            purpose="Robotics Workshop",
            start_datetime=now + timedelta(days=3, hours=9),
            end_datetime=now + timedelta(days=3, hours=13),
            uploaded_document=self.dummy_pdf,
            issuing_authority_name="Dean EE",
            issuing_authority_designation="Dean",
            issue_date=(now - timedelta(days=1)).date()
        )

        url = reverse('permission-slip-list-create')

        # 1. Faculty CS only sees their own slip
        self.auth(self.faculty_cs)
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ref_numbers = [item["reference_number"] for item in resp.data]
        self.assertIn("CS-001", ref_numbers)
        self.assertNotIn("EE-001", ref_numbers)

        # 2. Dept Head EE sees EE-001
        self.auth(self.dept_head_ee)
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ref_numbers = [item["reference_number"] for item in resp.data]
        self.assertIn("EE-001", ref_numbers)

        # 3. Admin sees both
        self.auth(self.admin)
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        ref_numbers = [item["reference_number"] for item in resp.data]
        self.assertIn("CS-001", ref_numbers)
        self.assertIn("EE-001", ref_numbers)

    def test_verification_workflow(self):
        now = timezone.now()
        slip = PermissionSlip.objects.create(
            reference_number="VERIFY-001",
            requester=self.faculty_cs,
            resource=self.room,
            department="Computer Science",
            purpose="Guest Lecture Series",
            start_datetime=now + timedelta(days=4, hours=10),
            end_datetime=now + timedelta(days=4, hours=12),
            uploaded_document=self.dummy_pdf,
            issuing_authority_name="Dean",
            issuing_authority_designation="Dean",
            issue_date=(now - timedelta(days=1)).date()
        )

        # Unauthorized user (student) cannot verify -> 403
        self.auth(self.student)
        url_verify = reverse('permission-slip-verify', kwargs={'pk': slip.pk})
        resp = self.client.post(url_verify, {"verification_notes": "All looks good"})
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

        # Authorized user (Dept Head CS) verifies -> 200
        self.auth(self.dept_head_cs)
        resp = self.client.post(url_verify, {"verification_notes": "Official signature verified with Registrar."})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["verification_status"], PermissionSlip.STATUS_VERIFIED)

        slip.refresh_from_db()
        self.assertEqual(slip.verification_status, PermissionSlip.STATUS_VERIFIED)
        self.assertEqual(slip.verified_by, self.dept_head_cs)
        self.assertIsNotNone(slip.verified_at)
        self.assertEqual(slip.audit_logs.filter(action="verified").count(), 1)

    def test_rejection_workflow(self):
        now = timezone.now()
        slip = PermissionSlip.objects.create(
            reference_number="REJECT-001",
            requester=self.faculty_cs,
            resource=self.room,
            department="Computer Science",
            purpose="Unapproved Event",
            start_datetime=now + timedelta(days=4, hours=10),
            end_datetime=now + timedelta(days=4, hours=12),
            uploaded_document=self.dummy_pdf,
            issuing_authority_name="Unknown",
            issuing_authority_designation="Unknown",
            issue_date=(now - timedelta(days=1)).date()
        )

        self.auth(self.dept_head_cs)
        url_reject = reverse('permission-slip-reject', kwargs={'pk': slip.pk})

        # Missing reason -> 400
        resp = self.client.post(url_reject, {})
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

        # With reason -> 200
        resp = self.client.post(url_reject, {"rejection_reason": "Authority signature could not be verified by Registrar office."})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["verification_status"], PermissionSlip.STATUS_REJECTED)

        slip.refresh_from_db()
        self.assertEqual(slip.verification_status, PermissionSlip.STATUS_REJECTED)

    def test_conflict_detection_and_override_allocation(self):
        now = timezone.now()
        start_time = now + timedelta(days=6, hours=10)
        end_time = now + timedelta(days=6, hours=14)

        # 1. Create conflicting website booking by student
        web_booking = Booking.objects.create(
            requester=self.student,
            resource=self.room,
            purpose="Student Study Group",
            status=Booking.STATUS_CONFIRMED,
            source=Booking.SOURCE_WEBSITE
        )
        slot = BookingSlot.objects.create(
            booking=web_booking,
            resource=self.room,
            period=DateTimeTZRange(start_time, end_time),
            is_active=True
        )

        # Add consumable to booking to test restoration
        consumable = Consumable.objects.create(
            name="Projector Mic",
            unit="piece",
            resource=self.room,
            stock=5,
            reorder_level=1
        )
        BookingConsumable.objects.create(
            booking=web_booking,
            consumable=consumable,
            quantity=2
        )
        consumable.stock -= 2
        consumable.save()

        # 2. Create verified permission slip for the same time window
        slip = PermissionSlip.objects.create(
            reference_number="ALLOC-001",
            requester=self.faculty_cs,
            resource=self.room,
            department="Computer Science",
            purpose="National Conference Keynote",
            start_datetime=start_time,
            end_datetime=end_time,
            uploaded_document=self.dummy_pdf,
            issuing_authority_name="Registrar",
            issuing_authority_designation="Registrar",
            issue_date=(now - timedelta(days=1)).date(),
            verification_status=PermissionSlip.STATUS_VERIFIED,
            verified_by=self.dept_head_cs,
            verified_at=now
        )

        # 3. Check conflicts endpoint
        self.auth(self.facility_mgr)
        url_conflicts = reverse('permission-slip-conflicts', kwargs={'pk': slip.pk})
        resp_conflicts = self.client.get(url_conflicts)
        self.assertEqual(resp_conflicts.status_code, status.HTTP_200_OK)
        self.assertTrue(resp_conflicts.data["has_conflicts"])
        self.assertTrue(resp_conflicts.data["can_override"])
        self.assertEqual(len(resp_conflicts.data["website_conflicts"]), 1)
        self.assertEqual(resp_conflicts.data["website_conflicts"][0]["booking_id"], web_booking.id)

        # 4. Attempt allocation without override -> 400 Bad Request
        url_allocate = reverse('permission-slip-allocate', kwargs={'pk': slip.pk})
        resp_no_override = self.client.post(url_allocate, {"override": False})
        self.assertEqual(resp_no_override.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp_no_override.data["error"], "conflict_detected")

        # 5. Non-admin attempting override -> 403 Forbidden
        self.auth(self.dept_head_cs)
        resp_unauth_override = self.client.post(url_allocate, {
            "override": True,
            "override_reason": "High priority conference"
        })
        self.assertEqual(resp_unauth_override.status_code, status.HTTP_403_FORBIDDEN)

        # 6. Facility Manager executes atomic override -> 201 Created
        self.auth(self.facility_mgr)
        resp_override = self.client.post(url_allocate, {
            "override": True,
            "override_reason": "Priority University Event: National Conference Keynote sanctioned by Registrar"
        })
        self.assertEqual(resp_override.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp_override.data["displaced_bookings_count"], 1)

        # Verify old booking state
        web_booking.refresh_from_db()
        self.assertEqual(web_booking.status, Booking.STATUS_CANCELLED)
        self.assertIn("Displaced by Official University Permission Slip", web_booking.decision_note)
        slot.refresh_from_db()
        self.assertFalse(slot.is_active)  # Slot freed!

        # Verify consumables restored
        consumable.refresh_from_db()
        self.assertEqual(consumable.stock, 5)

        # Verify notification sent to displaced student
        notif = Notification.objects.filter(user=self.student, type=Notification.TYPE_CANCELLATION).first()
        self.assertIsNotNone(notif)
        self.assertIn("National Conference Keynote", notif.message)

        # Verify new official booking created
        slip.refresh_from_db()
        self.assertEqual(slip.verification_status, PermissionSlip.STATUS_ALLOCATED)
        self.assertIsNotNone(slip.linked_booking)
        new_booking = slip.linked_booking
        self.assertEqual(new_booking.source, Booking.SOURCE_OFFICIAL_PERMISSION)
        self.assertEqual(new_booking.status, Booking.STATUS_CONFIRMED)

        # Verify new active slot exists
        new_slot = new_booking.slots.filter(is_active=True).first()
        self.assertIsNotNone(new_slot)
        self.assertEqual(new_slot.period.lower, start_time)
        self.assertEqual(new_slot.period.upper, end_time)

    def test_partial_overlap_override_preserves_unoverlapped_hours_and_audit(self):
        # Teacher A has approved booking 10:00 AM - 12:00 PM
        base_day = (timezone.now() + timedelta(days=7)).replace(hour=10, minute=0, second=0, microsecond=0)
        b_a_start = base_day
        b_a_end = base_day + timedelta(hours=2)  # 12:00 PM

        teacher_a = User.objects.create_user(
            username="teacher_a", password="Password123!", email="ta@campus.edu", role=User.ROLE_FACULTY
        )
        teacher_a_booking = Booking.objects.create(
            requester=teacher_a,
            resource=self.room,
            purpose="Teacher A 2-Hour Lab",
            status=Booking.STATUS_APPROVED,
            source=Booking.SOURCE_WEBSITE,
        )
        orig_slot = BookingSlot.objects.create(
            booking=teacher_a_booking,
            resource=self.room,
            period=DateTimeTZRange(b_a_start, b_a_end),
            is_active=True,
        )

        # Teacher B submits camera-captured JPG permission slip for 11:00 AM - 12:00 PM
        p_start = base_day + timedelta(hours=1)
        p_end = base_day + timedelta(hours=2)
        camera_jpg = SimpleUploadedFile(
            "camera_capture.jpg",
            b"\xff\xd8\xff\xe0\x00\x10JFIFmockjpeg",
            content_type="image/jpeg",
        )
        self.auth(self.faculty_cs)
        resp_create = self.client.post(reverse('permission-slip-list-create'), {
            "reference_number": "PARTIAL-2026-001",
            "resource": self.room.id,
            "department": "Computer Science",
            "purpose": "Dean Inspection Session",
            "start_datetime": p_start.isoformat(),
            "end_datetime": p_end.isoformat(),
            "issuing_authority_name": "Dean Academic",
            "issuing_authority_designation": "Dean",
            "issue_date": timezone.now().date().isoformat(),
            "uploaded_document": camera_jpg,
        })
        self.assertEqual(resp_create.status_code, status.HTTP_201_CREATED)
        slip_id = resp_create.data["id"]

        # Unverified slip cannot allocate
        self.auth(self.admin)
        resp_unverified = self.client.post(
            reverse('permission-slip-allocate', kwargs={'pk': slip_id}),
            {"override": True, "override_reason": "Early try"},
        )
        self.assertEqual(resp_unverified.status_code, status.HTTP_400_BAD_REQUEST)

        # Ordinary teacher / student cannot verify or override
        self.auth(teacher_a)
        self.assertEqual(
            self.client.post(reverse('permission-slip-verify', kwargs={'pk': slip_id}), {}).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.auth(self.student)
        self.assertEqual(
            self.client.post(
                reverse('permission-slip-allocate', kwargs={'pk': slip_id}),
                {"override": True, "override_reason": "Blocked"},
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin verifies and approves partial override
        self.auth(self.admin)
        self.assertEqual(
            self.client.post(
                reverse('permission-slip-verify', kwargs={'pk': slip_id}),
                {"verification_notes": "Verified original seal"},
            ).status_code,
            status.HTTP_200_OK,
        )
        resp_alloc = self.client.post(
            reverse('permission-slip-allocate', kwargs={'pk': slip_id}),
            {"override": True, "override_reason": "Dean Academic inspection priority"},
        )
        self.assertEqual(resp_alloc.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp_alloc.data["displaced_bookings_count"], 0)
        self.assertEqual(resp_alloc.data["partially_reassigned_count"], 1)

        # Teacher A retains 10:00 AM - 11:00 AM active (NOT cancelled!)
        teacher_a_booking.refresh_from_db()
        orig_slot.refresh_from_db()
        self.assertEqual(teacher_a_booking.status, Booking.STATUS_APPROVED)
        self.assertFalse(orig_slot.is_active)  # Original 10-12 slot preserved inactive for audit
        retained_slot = teacher_a_booking.slots.filter(is_active=True).first()
        self.assertIsNotNone(retained_slot)
        self.assertEqual(retained_slot.period.lower, b_a_start)
        self.assertEqual(retained_slot.period.upper, p_start)

        # Teacher B holds 11:00 AM - 12:00 PM
        slip = PermissionSlip.objects.get(pk=slip_id)
        self.assertIsNotNone(slip.linked_booking)
        b_slot = slip.linked_booking.slots.filter(is_active=True).first()
        self.assertEqual(b_slot.period.lower, p_start)
        self.assertEqual(b_slot.period.upper, p_end)

        # Both teachers notified accurately
        ta_notif = Notification.objects.filter(user=teacher_a).order_by('-created_at').first()
        tb_notif = Notification.objects.filter(user=self.faculty_cs, type=Notification.TYPE_APPROVAL).order_by('-created_at').first()
        self.assertIsNotNone(ta_notif)
        self.assertIn("retain", ta_notif.message.lower())
        self.assertIsNotNone(tb_notif)

        # Audit log records conflict_override
        self.assertTrue(PermissionSlipAuditLog.objects.filter(slip=slip, action='conflict_override').exists())

    def test_interior_split_override_and_rejected_slip_safeguard(self):
        base_day = (timezone.now() + timedelta(days=8)).replace(hour=9, minute=0, second=0, microsecond=0)
        b_start = base_day                # 09:00
        b_end = base_day + timedelta(hours=4)  # 13:00
        teacher_a = User.objects.create_user(
            username="teacher_split", password="Password123!", role=User.ROLE_FACULTY
        )
        booking = Booking.objects.create(
            requester=teacher_a, resource=self.room, purpose="4-hour seminar", status=Booking.STATUS_APPROVED
        )
        BookingSlot.objects.create(booking=booking, resource=self.room, period=DateTimeTZRange(b_start, b_end), is_active=True)

        p_start = base_day + timedelta(hours=1)  # 10:00
        p_end = base_day + timedelta(hours=3)    # 12:00
        slip = PermissionSlip.objects.create(
            reference_number="SPLIT-2026-002",
            requester=self.faculty_cs,
            resource=self.room,
            department="Computer Science",
            purpose="VC Address",
            start_datetime=p_start,
            end_datetime=p_end,
            uploaded_document=self.dummy_pdf,
            issuing_authority_name="VC",
            issuing_authority_designation="Vice Chancellor",
            issue_date=timezone.now().date(),
            verification_status=PermissionSlip.STATUS_REJECTED,
        )

        # Rejected slip cannot allocate or modify booking
        self.auth(self.admin)
        self.assertEqual(
            self.client.post(
                reverse('permission-slip-allocate', kwargs={'pk': slip.pk}),
                {"override": True, "override_reason": "Try rejected"},
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Mark verified & allocate override -> Teacher A keeps [09:00, 10:00) and continuation [12:00, 13:00)
        slip.verification_status = PermissionSlip.STATUS_VERIFIED
        slip.save()
        resp = self.client.post(
            reverse('permission-slip-allocate', kwargs={'pk': slip.pk}),
            {"override": True, "override_reason": "Confirmed VC Address"},
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        active_teacher_slots = BookingSlot.objects.filter(
            booking__requester=teacher_a, resource=self.room, is_active=True
        ).order_by('period')
        self.assertEqual(active_teacher_slots.count(), 2)
        self.assertEqual((active_teacher_slots[0].period.lower, active_teacher_slots[0].period.upper), (b_start, p_start))
        self.assertEqual((active_teacher_slots[1].period.lower, active_teacher_slots[1].period.upper), (p_end, b_end))

    def test_empty_file_and_bad_mime_rejected_on_slip_upload(self):
        empty_file = SimpleUploadedFile("empty.jpg", b"", content_type="image/jpeg")
        bad_mime = SimpleUploadedFile("fake.jpg", b"#!/bin/sh", content_type="application/x-sh")
        now = timezone.now()
        self.auth(self.faculty_cs)
        base_payload = {
            "resource": self.room.id,
            "department": "Computer Science",
            "purpose": "Doc check",
            "start_datetime": (now + timedelta(days=9, hours=10)).isoformat(),
            "end_datetime": (now + timedelta(days=9, hours=11)).isoformat(),
            "issuing_authority_name": "Dean",
            "issuing_authority_designation": "Dean",
            "issue_date": now.date().isoformat(),
        }
        self.assertEqual(
            self.client.post(reverse('permission-slip-list-create'), {
                **base_payload, "reference_number": "BAD-EMPTY-1", "uploaded_document": empty_file
            }).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(reverse('permission-slip-list-create'), {
                **base_payload, "reference_number": "BAD-MIME-2", "uploaded_document": bad_mime
            }).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
