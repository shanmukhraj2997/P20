from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework.authtoken.models import Token
from accounts.models import User
from accounts.permissions import (
    IsStudent, IsFaculty, IsCustodian, IsDepartmentHead, IsFacilityManager, IsAdminRole
)

class UserModelTests(TestCase):
    def test_user_creation_with_roles(self):
        roles = [
            (User.ROLE_STUDENT, 'is_student_role'),
            (User.ROLE_FACULTY, 'is_faculty_role'),
            (User.ROLE_CUSTODIAN, 'is_custodian_role'),
            (User.ROLE_DEPT_HEAD, 'is_dept_head_role'),
            (User.ROLE_FACILITY_MGR, 'is_facility_mgr_role'),
            (User.ROLE_ADMIN, 'is_admin_role'),
        ]
        for role_code, attr_name in roles:
            user = User.objects.create_user(
                username=f"user_{role_code}",
                password="Password123!",
                role=role_code
            )
            self.assertEqual(user.role, role_code)
            self.assertTrue(getattr(user, attr_name))

class AuthenticationAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.register_url = reverse('auth-register')
        self.login_url = reverse('auth-login')
        self.logout_url = reverse('auth-logout')
        self.me_url = reverse('auth-me')
        self.roles_url = reverse('auth-roles')

    def test_public_student_registration_succeeds_with_or_without_role(self):
        # 1. Public registration omitting role -> backend automatically assigns Student
        payload_omitted = {
            "full_name": "Aarav Sharma",
            "username": "new_student",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "email": "student@campus.edu",
            "department": "Computer Science"
        }
        response = self.client.post(self.register_url, payload_omitted, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("token", response.data)
        self.assertEqual(response.data["user"]["username"], "new_student")
        self.assertEqual(response.data["user"]["first_name"], "Aarav")
        self.assertEqual(response.data["user"]["last_name"], "Sharma")
        self.assertEqual(response.data["user"]["role"], User.ROLE_STUDENT)

        created = User.objects.get(username="new_student")
        self.assertEqual(created.role, User.ROLE_STUDENT)
        self.assertFalse(created.is_staff)
        self.assertFalse(created.is_superuser)

        # 2. Explicit student role -> succeeds as Student
        payload_explicit = {
            **payload_omitted,
            "username": "explicit_student",
            "email": "explicit@campus.edu",
            "role": "student",
        }
        resp_explicit = self.client.post(self.register_url, payload_explicit, format='json')
        self.assertEqual(resp_explicit.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp_explicit.data["user"]["role"], User.ROLE_STUDENT)

    def test_public_registration_rejects_teacher_and_all_privileged_roles(self):
        restricted_roles = [
            'faculty', 'teacher', 'admin', 'administrator',
            'dept_head', 'facility_mgr', 'custodian', 'staff', 'invalid_custom_role'
        ]
        for forbidden_role in restricted_roles:
            uname = f"blocked_{forbidden_role}"
            payload = {
                "username": uname,
                "password": "Password123!",
                "confirm_password": "Password123!",
                "email": f"{uname}@campus.edu",
                "role": forbidden_role,
                "department": "IT",
            }
            response = self.client.post(self.register_url, payload, format='json')
            self.assertEqual(
                response.status_code,
                status.HTTP_400_BAD_REQUEST,
                msg=f"Role '{forbidden_role}' should have been rejected on public registration",
            )
            self.assertFalse(User.objects.filter(username=uname).exists())

    def test_public_superuser_and_staff_flag_registration_rejected(self):
        # Superuser role string rejected
        res_su_role = self.client.post(self.register_url, {
            "username": "su_role_attempt",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "email": "su1@campus.edu",
            "role": "superuser",
        }, format='json')
        self.assertEqual(res_su_role.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="su_role_attempt").exists())

        # is_superuser=True rejected even when role='student'
        res_su_flag = self.client.post(self.register_url, {
            "username": "su_flag_attempt",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "email": "su2@campus.edu",
            "role": "student",
            "is_superuser": True,
        }, format='json')
        self.assertEqual(res_su_flag.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="su_flag_attempt").exists())

        # is_staff=True rejected even when role='student'
        res_staff_flag = self.client.post(self.register_url, {
            "username": "staff_flag_attempt",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "email": "su3@campus.edu",
            "role": "student",
            "is_staff": True,
        }, format='json')
        self.assertEqual(res_staff_flag.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="staff_flag_attempt").exists())

    def test_registration_password_mismatch_rejected(self):
        payload = {
            "username": "mismatch_user",
            "password": "Password123!",
            "confirm_password": "DifferentPassword!",
            "email": "mismatch@campus.edu",
        }
        response = self.client.post(self.register_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="mismatch_user").exists())

    def test_admin_can_update_user_role(self):
        admin = User.objects.create_user(username="admin_user", password="Password123!", role=User.ROLE_ADMIN)
        admin_token = Token.objects.create(user=admin)
        target = User.objects.create_user(username="target_user", password="Password123!", role=User.ROLE_STUDENT)

        url = reverse('user-role-update', kwargs={'pk': target.id})
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + admin_token.key)

        response = self.client.patch(url, {"role": User.ROLE_FACULTY}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        target.refresh_from_db()
        self.assertEqual(target.role, User.ROLE_FACULTY)

        resp_head = self.client.patch(url, {"role": User.ROLE_DEPT_HEAD}, format='json')
        self.assertEqual(resp_head.status_code, status.HTTP_200_OK)
        target.refresh_from_db()
        self.assertEqual(target.role, User.ROLE_DEPT_HEAD)

    def test_student_cannot_access_teacher_or_admin_apis(self):
        student = User.objects.create_user(username="perm_student", password="Password123!", role=User.ROLE_STUDENT)
        student_token = Token.objects.create(user=student)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + student_token.key)

        self.assertEqual(
            self.client.patch(reverse('user-role-update', kwargs={'pk': student.id}), {"role": "admin"}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse('config-analytics-dashboard')).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse('booking-manage-list')).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(reverse('resource-list'), {"name": "Blocked Lab"}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_non_admin_cannot_update_user_role(self):
        student = User.objects.create_user(username="regular_student", password="Password123!", role=User.ROLE_STUDENT)
        student_token = Token.objects.create(user=student)
        target = User.objects.create_user(username="another_user", password="Password123!", role=User.ROLE_STUDENT)

        url = reverse('user-role-update', kwargs={'pk': target.id})
        self_url = reverse('user-role-update', kwargs={'pk': student.id})

        # Anonymous request rejected with 401
        self.client.credentials()
        res_anon = self.client.patch(url, {"role": "admin"}, format='json')
        self.assertEqual(res_anon.status_code, status.HTTP_401_UNAUTHORIZED)

        # Student modifying another user's role rejected with 403
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + student_token.key)
        res_forbidden = self.client.patch(url, {"role": "admin"}, format='json')
        self.assertEqual(res_forbidden.status_code, status.HTTP_403_FORBIDDEN)
        target.refresh_from_db()
        self.assertEqual(target.role, User.ROLE_STUDENT)

        # Ordinary student cannot self-elevate own role
        res_self_escalate = self.client.patch(self_url, {"role": "admin"}, format='json')
        self.assertEqual(res_self_escalate.status_code, status.HTTP_403_FORBIDDEN)
        student.refresh_from_db()
        self.assertEqual(student.role, User.ROLE_STUDENT)

    def test_user_login_without_role_param_and_email_login(self):
        student = User.objects.create_user(
            username="login_student",
            email="login_student@campus.edu",
            password="Password123!",
            role=User.ROLE_STUDENT
        )
        faculty = User.objects.create_user(
            username="login_faculty",
            email="login_faculty@campus.edu",
            password="Password123!",
            role=User.ROLE_FACULTY
        )
        admin = User.objects.create_user(
            username="login_admin",
            email="login_admin@campus.edu",
            password="Password123!",
            role=User.ROLE_ADMIN
        )

        # Login via username without role
        res_stu = self.client.post(self.login_url, {"username": "login_student", "password": "Password123!"}, format='json')
        self.assertEqual(res_stu.status_code, status.HTTP_200_OK)
        self.assertEqual(res_stu.data["user"]["role"], User.ROLE_STUDENT)

        # Login via email without role
        res_fac = self.client.post(self.login_url, {"username": "login_faculty@campus.edu", "password": "Password123!"}, format='json')
        self.assertEqual(res_fac.status_code, status.HTTP_200_OK)
        self.assertEqual(res_fac.data["user"]["role"], User.ROLE_FACULTY)

        # Admin login returns actual admin role from DB
        res_adm = self.client.post(self.login_url, {"username": "login_admin", "password": "Password123!"}, format='json')
        self.assertEqual(res_adm.status_code, status.HTTP_200_OK)
        self.assertEqual(res_adm.data["user"]["role"], User.ROLE_ADMIN)

        # Invalid credentials rejected
        res_bad = self.client.post(self.login_url, {"username": "login_student", "password": "WrongPassword!"}, format='json')
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_ignores_spoofed_role_parameter_and_enforces_db_role(self):
        student = User.objects.create_user(
            username="spoof_student",
            password="Password123!",
            role=User.ROLE_STUDENT
        )
        res = self.client.post(
            self.login_url,
            {"username": "spoof_student", "password": "Password123!", "role": "admin"},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["user"]["role"], User.ROLE_STUDENT)

        # Token issued must still lack admin privileges
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + res.data["token"])
        escalate_url = reverse('user-role-update', kwargs={'pk': student.id})
        res_escalate = self.client.patch(escalate_url, {"role": "admin"}, format='json')
        self.assertEqual(res_escalate.status_code, status.HTTP_403_FORBIDDEN)
        student.refresh_from_db()
        self.assertEqual(student.role, User.ROLE_STUDENT)

    def test_protected_me_endpoint(self):
        user = User.objects.create_user(
            username="me_user",
            password="Password123!",
            role="custodian"
        )
        token = Token.objects.create(user=user)

        # Unauthenticated request fails
        response_unauth = self.client.get(self.me_url)
        self.assertEqual(response_unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        # Authenticated request succeeds
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)
        response_auth = self.client.get(self.me_url)
        self.assertEqual(response_auth.status_code, status.HTTP_200_OK)
        self.assertEqual(response_auth.data["username"], "me_user")
        self.assertEqual(response_auth.data["role"], "custodian")

    def test_logout(self):
        user = User.objects.create_user(
            username="logout_user",
            password="Password123!",
            role="dept_head"
        )
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        response = self.client.post(self.logout_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(Token.objects.filter(key=token.key).exists())

    def test_roles_endpoint(self):
        response = self.client.get(self.roles_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 6)

        public_resp = self.client.get(f"{self.roles_url}?public=true")
        self.assertEqual(public_resp.status_code, status.HTTP_200_OK)
        public_codes = [item["code"] for item in public_resp.data]
        self.assertEqual(public_codes, [User.ROLE_STUDENT])

    def test_dashboard_stats_endpoint(self):
        user = User.objects.create_user(username="stats_user", password="Password123!", role="student")
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        url = reverse('dashboard-stats')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("total_resources", response.data)
        self.assertIn("available_resources", response.data)
        self.assertIn("my_bookings", response.data)
        self.assertIn("upcoming_bookings", response.data)

class PermissionClassTests(TestCase):
    def test_role_permission_classes(self):
        perm_map = [
            (User.ROLE_STUDENT, IsStudent()),
            (User.ROLE_FACULTY, IsFaculty()),
            (User.ROLE_CUSTODIAN, IsCustodian()),
            (User.ROLE_DEPT_HEAD, IsDepartmentHead()),
            (User.ROLE_FACILITY_MGR, IsFacilityManager()),
            (User.ROLE_ADMIN, IsAdminRole()),
        ]

        class DummyRequest:
            def __init__(self, user):
                self.user = user

        for role_code, perm_obj in perm_map:
            user = User.objects.create_user(
                username=f"perm_user_{role_code}",
                password="Password123!",
                role=role_code
            )
            request = DummyRequest(user)
            self.assertTrue(perm_obj.has_permission(request, None))


class NotificationDeleteAndExpiryTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(username="notif_admin", password="Password123!", role=User.ROLE_ADMIN)
        self.student = User.objects.create_user(username="notif_student", password="Password123!", role=User.ROLE_STUDENT)

    def test_only_admin_can_delete_notifications(self):
        from accounts.models import Notification
        student_notif = Notification.objects.create(user=self.student, title="S", message="Student msg")
        admin_notif = Notification.objects.create(user=self.admin, title="A", message="Admin msg")

        self.client.force_authenticate(user=self.student)
        res_student = self.client.delete(f"/api/accounts/notifications/{student_notif.id}/")
        self.assertEqual(res_student.status_code, 403)
        self.assertTrue(Notification.objects.filter(id=student_notif.id).exists())

        self.client.force_authenticate(user=self.admin)
        res_admin = self.client.delete(f"/api/accounts/notifications/{admin_notif.id}/")
        self.assertEqual(res_admin.status_code, 200)
        self.assertFalse(Notification.objects.filter(id=admin_notif.id).exists())

    def test_non_admin_notifications_auto_expire_after_30_days(self):
        from datetime import timedelta
        from django.utils import timezone
        from accounts.models import Notification

        old_student = Notification.objects.create(user=self.student, title="Old S", message="Expired")
        fresh_student = Notification.objects.create(user=self.student, title="Fresh S", message="Active")
        old_admin = Notification.objects.create(user=self.admin, title="Old A", message="Preserved")

        old_time = timezone.now() - timedelta(days=31)
        Notification.objects.filter(id__in=[old_student.id, old_admin.id]).update(created_at=old_time)

        self.client.force_authenticate(user=self.student)
        res = self.client.get("/api/accounts/notifications/")
        self.assertEqual(res.status_code, 200)

        self.assertFalse(Notification.objects.filter(id=old_student.id).exists())
        self.assertTrue(Notification.objects.filter(id=fresh_student.id).exists())
        self.assertTrue(Notification.objects.filter(id=old_admin.id).exists())
