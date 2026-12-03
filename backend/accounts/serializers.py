from rest_framework import serializers
from django.contrib.auth import authenticate
from accounts.models import User, Notification

class UserSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'role', 'role_display', 'department', 'phone_number',
            'is_active', 'is_staff', 'is_superuser', 'date_joined'
        ]
        read_only_fields = ['id', 'role', 'is_active', 'is_staff', 'is_superuser', 'date_joined']

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    confirm_password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    full_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    role = serializers.CharField(required=False, allow_blank=True, default=User.ROLE_STUDENT)

    class Meta:
        model = User
        fields = [
            'username', 'email', 'password', 'confirm_password',
            'full_name', 'first_name', 'last_name', 'department', 'phone_number', 'role'
        ]

    def validate_role(self, value):
        normalized = (value or '').strip().lower()
        if not normalized or normalized == User.ROLE_STUDENT:
            return User.ROLE_STUDENT
        raise serializers.ValidationError(
            "Public registration is restricted strictly to Student accounts. "
            "Faculty, Department Head, and Administrator accounts must be assigned by an Administrator."
        )

    def validate(self, attrs):
        raw_is_superuser = self.initial_data.get('is_superuser')
        raw_is_staff = self.initial_data.get('is_staff')
        if str(raw_is_superuser).lower() in ('true', '1', 'yes') or raw_is_superuser is True:
            raise serializers.ValidationError(
                {"is_superuser": "Public superuser registration is strictly prohibited."}
            )
        if str(raw_is_staff).lower() in ('true', '1', 'yes') or raw_is_staff is True:
            raise serializers.ValidationError(
                {"is_staff": "Public staff privilege assignment is strictly prohibited."}
            )
        if 'confirm_password' in attrs:
            confirm = attrs.get('confirm_password') or ''
            if attrs.get('password') != confirm:
                raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        validated_data.pop('confirm_password', None)
        validated_data.pop('role', None)
        full_name = (validated_data.pop('full_name', '') or '').strip()

        if full_name and not validated_data.get('first_name'):
            name_parts = full_name.split(None, 1)
            validated_data['first_name'] = name_parts[0][:150]
            if len(name_parts) > 1 and not validated_data.get('last_name'):
                validated_data['last_name'] = name_parts[1][:150]

        user = User(
            **validated_data,
            role=User.ROLE_STUDENT,
            is_staff=False,
            is_superuser=False,
            is_active=True,
        )
        user.set_password(password)
        user.save()
        return user

class UserRoleUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['role']

    def validate_role(self, value):
        valid_roles = [choice[0] for choice in User.ROLE_CHOICES]
        if value not in valid_roles:
            raise serializers.ValidationError(f"Invalid role '{value}'. Must be one of: {valid_roles}")
        return value

class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, data):
        identifier = (data.get('username') or '').strip()
        password = data.get('password')

        if identifier and password:
            user = authenticate(username=identifier, password=password)
            if not user:
                email_matches = User.objects.filter(email__iexact=identifier)
                for candidate in email_matches:
                    matched_user = authenticate(username=candidate.username, password=password)
                    if matched_user:
                        user = matched_user
                        break
            if not user and not identifier.startswith('demo_'):
                user = authenticate(username=f'demo_{identifier}', password=password)
            if not user:
                raise serializers.ValidationError({"detail": "Invalid credentials provided."})
            if not user.is_active:
                raise serializers.ValidationError({"detail": "User account is disabled."})
            data['user'] = user
        else:
            raise serializers.ValidationError({"detail": "Must include both username/email and password."})

        return data

class NotificationSerializer(serializers.ModelSerializer):
    type_display = serializers.CharField(source='get_type_display', read_only=True)

    class Meta:
        model = Notification
        fields = [
            'id', 'user', 'type', 'type_display', 'title', 'message', 'read', 'created_at'
        ]
        read_only_fields = ['id', 'user', 'type', 'type_display', 'created_at']

