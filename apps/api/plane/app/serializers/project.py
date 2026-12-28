# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third party imports
from rest_framework import serializers

# Python imports
import re

# Module imports
from .base import BaseSerializer, DynamicBaseSerializer
from django.db.models import Max
from plane.app.serializers.workspace import WorkspaceLiteSerializer
from plane.app.serializers.user import UserLiteSerializer, UserAdminLiteSerializer
from plane.db.models import (
    FileAsset,
    Project,
    ProjectMember,
    ProjectMemberInvite,
    ProjectIdentifier,
    DeployBoard,
    ProjectPublicMember,
    IssueSequence,
    WorkspaceMember,
)
from plane.utils.content_validator import (
    validate_html_content,
)


def add_custom_settings(serializer, instance, data):
    """
    Custom override:
    Add the project's `ProjectCustomSettings` values to its representation. Honours the serializer's
    field selection, so a caller that asked for other fields gets neither the values nor the query.
    """
    defaults = {
        "parallel_cycles": instance.cycle_view,
        "cycle_auto_complete": False,
        "auto_conventional_commit_labels": False,
    }
    # `DynamicBaseSerializer` keeps every field in `fields` and lists the requested ones separately.
    requested = getattr(serializer, "_output_fields", None)
    names = [
        name for name in defaults if name in serializer.fields and (requested is None or name in requested)
    ]
    if names:
        custom_settings = getattr(instance, "custom_settings", None)
        for name in names:
            data[name] = defaults[name] if custom_settings is None else getattr(custom_settings, name)
    return data


class ProjectSerializer(BaseSerializer):
    workspace_detail = WorkspaceLiteSerializer(source="workspace", read_only=True)
    inbox_view = serializers.BooleanField(read_only=True, source="intake_view")
    # Custom override: fields for managing custom project configuration
    parallel_cycles = serializers.BooleanField(required=False)
    cycle_auto_complete = serializers.BooleanField(required=False)
    auto_conventional_commit_labels = serializers.BooleanField(required=False)

    class Meta:
        model = Project
        fields = "__all__"
        # Audit fields are set server-side by BaseModel.save().
        read_only_fields = ["workspace", "deleted_at", "created_by", "updated_by"]

    def validate_estimate(self, value):
        # Only this project's own estimate (or null) can be linked
        if value is not None and (self.instance is None or value.project_id != self.instance.id):
            raise serializers.ValidationError("Invalid estimate.")
        return value

    def to_representation(self, instance):
        """
        Custom override:
        Include the custom project settings.
        """
        data = super().to_representation(instance)
        return add_custom_settings(self, instance, data)

    def validate_name(self, name):
        project_id = self.instance.id if self.instance else None
        workspace_id = self.context["workspace_id"]

        if re.match(Project.FORBIDDEN_IDENTIFIER_CHARS_PATTERN, name):
            raise serializers.ValidationError(detail="PROJECT_NAME_CANNOT_CONTAIN_SPECIAL_CHARACTERS")

        project = Project.objects.filter(name=name, workspace_id=workspace_id)

        if project_id:
            project = project.exclude(id=project_id)

        if project.exists():
            raise serializers.ValidationError(
                detail="PROJECT_NAME_ALREADY_EXIST",
            )

        return name

    def validate_cover_image_asset(self, value):
        # Only this project's own cover asset (or null) can be linked
        if value is not None and (
            self.instance is None
            or value.project_id != self.instance.id
            or value.entity_type != FileAsset.EntityTypeContext.PROJECT_COVER
        ):
            raise serializers.ValidationError("Invalid asset.")
        return value

    def validate_identifier(self, identifier):
        project_id = self.instance.id if self.instance else None
        workspace_id = self.context["workspace_id"]

        if re.match(Project.FORBIDDEN_IDENTIFIER_CHARS_PATTERN, identifier):
            raise serializers.ValidationError(detail="PROJECT_IDENTIFIER_CANNOT_CONTAIN_SPECIAL_CHARACTERS")

        project = Project.objects.filter(identifier=identifier, workspace_id=workspace_id)

        if project_id:
            project = project.exclude(id=project_id)

        if project.exists():
            raise serializers.ValidationError(
                detail="PROJECT_IDENTIFIER_ALREADY_EXIST",
            )

        return identifier

    def validate(self, data):
        # project_lead / default_assignee must be active members of the workspace
        for field in ("project_lead", "default_assignee"):
            user = data.get(field)
            # an unchanged assignment may be resent after the user left the workspace
            if user is not None and self.instance and getattr(self.instance, f"{field}_id") == user.pk:
                continue
            if user is not None and not WorkspaceMember.objects.filter(
                workspace_id=self.context["workspace_id"], member=user, is_active=True
            ).exists():
                raise serializers.ValidationError({field: "The provided user is not a member of this workspace."})

        # Validate description content for security
        if "description_html" in data and data["description_html"]:
            is_valid, error_msg, sanitized_html = validate_html_content(str(data["description_html"]))
            # Update the data with sanitized HTML if available
            if sanitized_html is not None:
                data["description_html"] = sanitized_html

            if not is_valid:
                raise serializers.ValidationError({"error": "html content is not valid"})

        return data

    def create(self, validated_data):
        """
        Custom override:
        Create the project, pop custom fields from validated data and initialize the project's
        `ProjectCustomSettings` settings accordingly.
        """
        parallel_cycles = validated_data.pop("parallel_cycles", True)
        cycle_auto_complete = validated_data.pop("cycle_auto_complete", False)
        auto_conventional_commit_labels = validated_data.pop("auto_conventional_commit_labels", False)
        workspace_id = self.context["workspace_id"]

        project = Project.objects.create(**validated_data, workspace_id=workspace_id)

        ProjectIdentifier.objects.create(name=project.identifier, project=project, workspace_id=workspace_id)

        from plane.db.models import ProjectCustomSettings
        ProjectCustomSettings.objects.create(
            project=project,
            workspace=project.workspace,
            parallel_cycles=parallel_cycles,
            cycle_auto_complete=cycle_auto_complete,
            auto_conventional_commit_labels=auto_conventional_commit_labels,
        )

        return project

    def update(self, instance, validated_data):
        """
        Custom override:
        Update project details, extract custom settings and apply the changes to
        `ProjectCustomSettings` for the project.
        """
        parallel_cycles = validated_data.pop("parallel_cycles", None)
        cycle_auto_complete = validated_data.pop("cycle_auto_complete", None)
        auto_conventional_commit_labels = validated_data.pop("auto_conventional_commit_labels", None)
        
        if parallel_cycles is not None or cycle_auto_complete is not None or auto_conventional_commit_labels is not None:
            from plane.db.models import ProjectCustomSettings
            custom_settings, _ = ProjectCustomSettings.objects.get_or_create(
                project=instance,
                defaults={"workspace": instance.workspace}
            )
            if parallel_cycles is not None:
                custom_settings.parallel_cycles = parallel_cycles
            if cycle_auto_complete is not None:
                custom_settings.cycle_auto_complete = cycle_auto_complete
            if auto_conventional_commit_labels is not None:
                was_enabled = custom_settings.auto_conventional_commit_labels
                custom_settings.auto_conventional_commit_labels = auto_conventional_commit_labels
                if not was_enabled and auto_conventional_commit_labels:
                    from plane.utils.conventional_commits import auto_label_conventional_commits_for_project
                    auto_label_conventional_commits_for_project(instance)
            custom_settings.save()
            
        return super().update(instance, validated_data)


class ProjectLiteSerializer(BaseSerializer):
    class Meta:
        model = Project
        fields = [
            "id",
            "identifier",
            "name",
            "cover_image",
            "cover_image_url",
            "logo_props",
            "description",
        ]
        read_only_fields = fields


class ProjectListSerializer(DynamicBaseSerializer):
    is_favorite = serializers.BooleanField(read_only=True)
    sort_order = serializers.FloatField(read_only=True)
    member_role = serializers.IntegerField(read_only=True)
    anchor = serializers.CharField(read_only=True)
    members = serializers.SerializerMethodField()
    cover_image_url = serializers.CharField(read_only=True)
    inbox_view = serializers.BooleanField(read_only=True, source="intake_view")
    next_work_item_sequence = serializers.SerializerMethodField()
    parallel_cycles = serializers.BooleanField(required=False)
    cycle_auto_complete = serializers.BooleanField(required=False)
    auto_conventional_commit_labels = serializers.BooleanField(required=False)

    def get_members(self, obj):
        project_members = getattr(obj, "members_list", None)
        if project_members is not None:
            # Filter members by the project ID
            return [member.member_id for member in project_members if member.is_active and not member.member.is_bot]
        return []

    def get_next_work_item_sequence(self, obj):
        """Get the next sequence ID that will be assigned to a new issue"""
        max_sequence = IssueSequence.objects.filter(project_id=obj.id).aggregate(max_seq=Max("sequence"))["max_seq"]
        return (max_sequence + 1) if max_sequence else 1

    class Meta:
        model = Project
        fields = "__all__"

    def to_representation(self, instance):
        """
        Custom override:
        Include the custom project settings.
        """
        data = super().to_representation(instance)
        return add_custom_settings(self, instance, data)


class ProjectDetailSerializer(BaseSerializer):
    # workspace = WorkSpaceSerializer(read_only=True)
    default_assignee = UserLiteSerializer(read_only=True)
    project_lead = UserLiteSerializer(read_only=True)
    is_favorite = serializers.BooleanField(read_only=True)
    sort_order = serializers.FloatField(read_only=True)
    member_role = serializers.IntegerField(read_only=True)
    anchor = serializers.CharField(read_only=True)
    # Custom override: fields for managing custom project configuration
    parallel_cycles = serializers.BooleanField(required=False)
    cycle_auto_complete = serializers.BooleanField(required=False)
    auto_conventional_commit_labels = serializers.BooleanField(required=False)

    class Meta:
        model = Project
        fields = "__all__"

    def to_representation(self, instance):
        """
        Custom override:
        Include the custom project settings.
        """
        data = super().to_representation(instance)
        return add_custom_settings(self, instance, data)

    def update(self, instance, validated_data):
        """
        Custom override:
        Update project detail details, applying custom settings changes to `ProjectCustomSettings`.
        """
        parallel_cycles = validated_data.pop("parallel_cycles", None)
        cycle_auto_complete = validated_data.pop("cycle_auto_complete", None)
        auto_conventional_commit_labels = validated_data.pop("auto_conventional_commit_labels", None)
        
        if parallel_cycles is not None or cycle_auto_complete is not None or auto_conventional_commit_labels is not None:
            from plane.db.models import ProjectCustomSettings
            custom_settings, _ = ProjectCustomSettings.objects.get_or_create(
                project=instance,
                defaults={"workspace": instance.workspace}
            )
            if parallel_cycles is not None:
                custom_settings.parallel_cycles = parallel_cycles
            if cycle_auto_complete is not None:
                custom_settings.cycle_auto_complete = cycle_auto_complete
            if auto_conventional_commit_labels is not None:
                was_enabled = custom_settings.auto_conventional_commit_labels
                custom_settings.auto_conventional_commit_labels = auto_conventional_commit_labels
                if not was_enabled and auto_conventional_commit_labels:
                    from plane.utils.conventional_commits import auto_label_conventional_commits_for_project
                    auto_label_conventional_commits_for_project(instance)
            custom_settings.save()
            
        return super().update(instance, validated_data)


class ProjectMemberSerializer(BaseSerializer):
    workspace = WorkspaceLiteSerializer(read_only=True)
    project = ProjectLiteSerializer(read_only=True)
    member = UserLiteSerializer(read_only=True)

    class Meta:
        model = ProjectMember
        fields = "__all__"
        read_only_fields = ["deleted_at", "created_by", "updated_by"]


class ProjectMemberPreferenceSerializer(BaseSerializer):
    class Meta:
        model = ProjectMember
        fields = ["preferences", "project_id", "member_id", "workspace_id"]

    def validate_preferences(self, value):
        preferences = self.instance.preferences

        preferences.update(value)
        return preferences


class ProjectMemberAdminSerializer(BaseSerializer):
    workspace = WorkspaceLiteSerializer(read_only=True)
    project = ProjectLiteSerializer(read_only=True)
    member = UserAdminLiteSerializer(read_only=True)

    class Meta:
        model = ProjectMember
        fields = "__all__"


class ProjectMemberRoleSerializer(DynamicBaseSerializer):
    original_role = serializers.IntegerField(source="role", read_only=True)

    class Meta:
        model = ProjectMember
        fields = ("id", "role", "member", "project", "original_role", "created_at")
        read_only_fields = ["original_role", "created_at"]


class ProjectMemberInviteSerializer(BaseSerializer):
    project = ProjectLiteSerializer(read_only=True)
    workspace = WorkspaceLiteSerializer(read_only=True)

    class Meta:
        model = ProjectMemberInvite
        fields = "__all__"


class ProjectMemberInvitePublicSerializer(BaseSerializer):
    """Safe read-only serializer for the public project invite GET endpoint.

    Intentionally excludes ``email`` and ``token`` so that an unauthenticated
    caller cannot retrieve the invitee's email address or the acceptance token
    (GHSA-2r58-hgv7-635q).
    """

    project = ProjectLiteSerializer(read_only=True)
    workspace = WorkspaceLiteSerializer(read_only=True)

    class Meta:
        model = ProjectMemberInvite
        fields = [
            "id",
            "project",
            "workspace",
            "role",
            "message",
            "accepted",
            "responded_at",
        ]
        read_only_fields = fields


class ProjectIdentifierSerializer(BaseSerializer):
    class Meta:
        model = ProjectIdentifier
        fields = "__all__"


class ProjectMemberLiteSerializer(BaseSerializer):
    member = UserLiteSerializer(read_only=True)
    is_subscribed = serializers.BooleanField(read_only=True)

    class Meta:
        model = ProjectMember
        fields = ["member", "id", "is_subscribed"]
        read_only_fields = fields


class DeployBoardSerializer(BaseSerializer):
    project_details = ProjectLiteSerializer(read_only=True, source="project")
    workspace_detail = WorkspaceLiteSerializer(read_only=True, source="workspace")

    class Meta:
        model = DeployBoard
        fields = "__all__"
        # The published entity is fixed when the board is created from the URL project.
        read_only_fields = ["workspace", "project", "anchor", "entity_identifier", "entity_name"]

    def validate_intake(self, intake):
        # A board can only publish an intake from its own project.
        if intake and intake.project_id != getattr(self.instance, "project_id", None):
            raise serializers.ValidationError("Intake is not valid please pass a valid intake")
        return intake


class ProjectPublicMemberSerializer(BaseSerializer):
    class Meta:
        model = ProjectPublicMember
        fields = "__all__"
        read_only_fields = ["workspace", "project", "member"]
