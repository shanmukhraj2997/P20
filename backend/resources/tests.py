from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework.authtoken.models import Token
from accounts.models import User
from resources.models import ResourceType, Resource

class ResourceModelTests(TestCase):
    def setUp(self):
        self.res_type = ResourceType.objects.create(name="Computer Lab", icon="monitor")
        self.custodian = User.objects.create_user(username="custodian1", password="Password123!", role=User.ROLE_CUSTODIAN)

    def test_resource_type_creation(self):
        self.assertEqual(str(self.res_type), "Computer Lab")

    def test_resource_creation(self):
        res = Resource.objects.create(
            name="Lab 101",
            resource_type=self.res_type,
            description="Testing Lab",
            capacity=30,
            location="Building A, Room 101",
            custodian=self.custodian,
            features=["Wi-Fi", "Projector"],
            status=Resource.STATUS_AVAILABLE
        )
        self.assertEqual(res.name, "Lab 101")
        self.assertEqual(res.capacity, 30)
        self.assertEqual(res.custodian, self.custodian)

class ResourceAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.res_type_1 = ResourceType.objects.create(name="Computer Lab", icon="monitor")
        self.res_type_2 = ResourceType.objects.create(name="Classroom", icon="book-open")

        self.student = User.objects.create_user(username="student1", password="Password123!", role=User.ROLE_STUDENT)
        self.custodian = User.objects.create_user(username="custodian1", password="Password123!", role=User.ROLE_CUSTODIAN)
        self.facility_mgr = User.objects.create_user(username="facmgr1", password="Password123!", role=User.ROLE_FACILITY_MGR)
        self.admin = User.objects.create_user(username="admin1", password="Password123!", role=User.ROLE_ADMIN)

        self.res1 = Resource.objects.create(
            name="Turing AI Lab",
            resource_type=self.res_type_1,
            description="Advanced GPU workstations",
            capacity=60,
            location="Turing Block 301",
            custodian=self.custodian,
            status=Resource.STATUS_AVAILABLE
        )

        self.res2 = Resource.objects.create(
            name="Raman Lecture Hall",
            resource_type=self.res_type_2,
            description="Physics lectures",
            capacity=120,
            location="Raman Wing 101",
            custodian=self.custodian,
            status=Resource.STATUS_MAINTENANCE
        )

    def test_get_resource_types(self):
        url = reverse('resource-type-list')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

    def test_list_all_resources(self):
        url = reverse('resource-list')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

    def test_search_resources(self):
        url = reverse('resource-list') + '?search=Turing'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name"], "Turing AI Lab")

    def test_filter_by_type(self):
        url = reverse('resource-list') + f'?resource_type={self.res_type_2.id}'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name"], "Raman Lecture Hall")

    def test_filter_by_status(self):
        url = reverse('resource-list') + '?status=maintenance'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name"], "Raman Lecture Hall")

    def test_filter_by_min_capacity(self):
        url = reverse('resource-list') + '?min_capacity=100'
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["name"], "Raman Lecture Hall")

    def test_get_resource_detail(self):
        url = reverse('resource-detail', kwargs={'pk': self.res1.pk})
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Turing AI Lab")
        self.assertEqual(response.data["custodian_name"], "custodian1")

    def test_unauthorized_update_prevention(self):
        url = reverse('resource-detail', kwargs={'pk': self.res1.pk})
        token = Token.objects.create(user=self.student)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        response = self.client.put(url, {'name': 'Hacked Name'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_custodian_authorized_update(self):
        url = reverse('resource-detail', kwargs={'pk': self.res1.pk})
        token = Token.objects.create(user=self.custodian)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        payload = {
            'name': 'Updated Turing AI Lab',
            'resource_type': self.res_type_1.id,
            'description': 'Updated description',
            'capacity': 65,
            'location': 'Turing Block 301',
            'status': 'available'
        }
        response = self.client.put(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Updated Turing AI Lab")
        self.assertEqual(response.data["capacity"], 65)

    def test_admin_authorized_update(self):
        url = reverse('resource-detail', kwargs={'pk': self.res2.pk})
        token = Token.objects.create(user=self.admin)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        payload = {
            'name': 'Admin Updated Hall',
            'resource_type': self.res_type_2.id,
            'description': 'Admin edit',
            'capacity': 150,
            'location': 'Raman Wing 101',
            'status': 'available'
        }
        response = self.client.put(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Admin Updated Hall")

    def test_student_cannot_create_resource(self):
        url = reverse('resource-list')
        token = Token.objects.get_or_create(user=self.student)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        payload = {
            'name': 'Unauthorized Lab',
            'resource_type': self.res_type_1.id,
            'description': 'Created by student',
            'capacity': 25,
            'location': 'Secret Room',
            'status': 'available'
        }
        response = self.client.post(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_custodian_cannot_create_resource(self):
        url = reverse('resource-list')
        token = Token.objects.get_or_create(user=self.custodian)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        payload = {
            'name': 'Custodian Attempted Lab',
            'resource_type': self.res_type_1.id,
            'description': 'Created by custodian',
            'capacity': 40,
            'location': 'Block 5 Room 12',
            'status': 'available'
        }
        response = self.client.post(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_create_resource(self):
        url = reverse('resource-list')
        token = Token.objects.get_or_create(user=self.admin)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        payload = {
            'name': 'Admin Authorized Lab',
            'resource_type': self.res_type_1.id,
            'description': 'Created by admin',
            'capacity': 40,
            'location': 'Block 5 Room 12',
            'status': 'available'
        }
        response = self.client.post(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "Admin Authorized Lab")

    def test_facility_mgr_can_create_resource(self):
        url = reverse('resource-list')
        token = Token.objects.get_or_create(user=self.facility_mgr)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token.key)

        payload = {
            'name': 'Facility Mgr Lab',
            'resource_type': self.res_type_1.id,
            'description': 'Created by facility manager',
            'capacity': 45,
            'location': 'Block 6 Room 10',
            'status': 'available'
        }
        response = self.client.post(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_anonymous_cannot_create_resource(self):
        url = reverse('resource-list')
        self.client.credentials()
        payload = {
            'name': 'Anon Lab',
            'resource_type': self.res_type_1.id,
            'description': 'Anon create',
            'capacity': 20,
            'location': 'Anon Location',
            'status': 'available'
        }
        response = self.client.post(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_resource_type_creation_permissions(self):
        url = reverse('resource-type-list')
        payload = {'name': 'Robotics Lab', 'icon': 'bot', 'description': 'Robotics'}

        # Anonymous cannot create resource type
        self.client.credentials()
        resp_anon = self.client.post(url, payload, format='json')
        self.assertEqual(resp_anon.status_code, status.HTTP_401_UNAUTHORIZED)

        # Student cannot create resource type
        token_student = Token.objects.get_or_create(user=self.student)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token_student.key)
        resp_student = self.client.post(url, payload, format='json')
        self.assertEqual(resp_student.status_code, status.HTTP_403_FORBIDDEN)

        # Custodian cannot create resource type
        token_custodian = Token.objects.get_or_create(user=self.custodian)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token_custodian.key)
        resp_custodian = self.client.post(url, payload, format='json')
        self.assertEqual(resp_custodian.status_code, status.HTTP_403_FORBIDDEN)

        # Facility manager can create resource type
        token_mgr = Token.objects.get_or_create(user=self.facility_mgr)[0]
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token_mgr.key)
        resp_mgr = self.client.post(url, payload, format='json')
        self.assertEqual(resp_mgr.status_code, status.HTTP_201_CREATED)


class ResourceAdminFeaturesFormTests(TestCase):
    def setUp(self):
        self.res_type = ResourceType.objects.create(name="Maker Lab", icon="cpu")
        self.resource = Resource.objects.create(
            name="Prototyping Workshop",
            resource_type=self.res_type,
            description="Hardware lab",
            capacity=25,
            location="Block 10",
            features=["Industrial 3D Printers", "CNC PCB Router"],
        )
        self.superuser = User.objects.create_superuser(
            username="admin_tester",
            email="admin_tester@campus.edu",
            password="Password123!",
        )
        self.client.force_login(self.superuser)

    def test_admin_change_page_renders_plain_text_features_without_json(self):
        url = reverse('admin:resources_resource_change', args=[self.resource.id])
        resp = self.client.get(url)
        self.assertEqual(resp.status_code, 200)
        content = resp.content.decode('utf-8')
        self.assertIn("Industrial 3D Printers\nCNC PCB Router", content)
        self.assertNotIn('["Industrial 3D Printers"', content)

    def test_admin_saves_plain_lines_and_comma_separated_features_as_list(self):
        from resources.admin import ResourceAdminForm

        form_lines = ResourceAdminForm(
            data={
                'name': self.resource.name,
                'resource_type': self.res_type.id,
                'description': self.resource.description,
                'capacity': 25,
                'location': self.resource.location,
                'features': 'Projector\nWhiteboard\nFume Extractors',
                'status': Resource.STATUS_AVAILABLE,
                'max_duration_hours': 4,
            },
            instance=self.resource,
        )
        self.assertTrue(form_lines.is_valid(), form_lines.errors)
        updated = form_lines.save()
        self.assertEqual(updated.features, ['Projector', 'Whiteboard', 'Fume Extractors'])

        form_commas = ResourceAdminForm(
            data={
                'name': self.resource.name,
                'resource_type': self.res_type.id,
                'description': self.resource.description,
                'capacity': 25,
                'location': self.resource.location,
                'features': 'Oscilloscope, Soldering Station, AC',
                'status': Resource.STATUS_AVAILABLE,
                'max_duration_hours': 4,
            },
            instance=self.resource,
        )
        self.assertTrue(form_commas.is_valid(), form_commas.errors)
        updated = form_commas.save()
        self.assertEqual(updated.features, ['Oscilloscope', 'Soldering Station', 'AC'])

