# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.utils import timezone

# Third party imports
from rest_framework import serializers

# Module imports
from .base import BaseSerializer
from .issue import IssueStateSerializer
from plane.db.models import Cycle, CycleIssue, CycleUserProperties
from plane.utils.timezone_converter import convert_to_utc


class CycleWriteSerializer(BaseSerializer):
    manually_completed = serializers.BooleanField(required=False, write_only=True)

    def validate(self, data):
        if (
            data.get("start_date", None) is not None
            and data.get("end_date", None) is not None
            and data.get("start_date", None) > data.get("end_date", None)
        ):
            raise serializers.ValidationError("Start date cannot exceed end date")
        if data.get("start_date", None) is not None and data.get("end_date", None) is not None:
            project_id = (
                self.initial_data.get("project_id", None)
                or (self.instance and self.instance.project_id)
                or self.context.get("project_id", None)
            )
            data["start_date"] = convert_to_utc(
                date=str(data.get("start_date").date()),
                project_id=project_id,
                is_start_date=True,
            )
            data["end_date"] = convert_to_utc(
                date=str(data.get("end_date", None).date()),
                project_id=project_id,
            )
        # Custom Override: a date sent on its own (cycle started or completed by hand) is a day in the
        # project's timezone too.
        elif data.get("start_date") is not None or data.get("end_date") is not None:
            field = "start_date" if data.get("start_date") is not None else "end_date"
            data[field] = convert_to_utc(
                date=str(data[field].date()),
                project_id=(
                    self.initial_data.get("project_id", None)
                    or (self.instance and self.instance.project_id)
                    or self.context.get("project_id", None)
                ),
                is_start_date=field == "start_date",
            )

        # Custom Override: completing by hand ends the cycle now, not at the end of the day
        if data.get("end_date") is not None and self.initial_data.get("manually_completed") in [True, "true", "True"]:
            data["end_date"] = timezone.now()

        # Custom Override: If cycle_auto_complete is disabled, handle manual cycle completion
        if "end_date" in data:
            new_end_date = data.get("end_date")
            project_id = (
                self.initial_data.get("project_id", None)
                or (self.instance and self.instance.project_id)
                or self.context.get("project_id", None)
            )
            from plane.db.models import ProjectCustomSettings
            custom_settings = ProjectCustomSettings.objects.filter(project_id=project_id).first()
            cycle_auto_complete = custom_settings.cycle_auto_complete if custom_settings else False
            
            if not cycle_auto_complete:
                now = timezone.now()
                view_props = data.get("view_props") or (self.instance.view_props if self.instance else {}) or {}
                view_props = dict(view_props)
                
                # Only mark completed if manually_completed is passed
                manually_completed = self.initial_data.get("manually_completed") in [True, "true", "True"]
                
                if manually_completed:
                    view_props["completed"] = True
                elif new_end_date is not None and new_end_date > now:
                    # Reset if extended to future
                    view_props["completed"] = False
                elif new_end_date is None:
                    view_props["completed"] = False
                    
                data["view_props"] = view_props

        return data

    class Meta:
        model = Cycle
        fields = "__all__"
        # Audit fields are set server-side by BaseModel.save().
        read_only_fields = [
            "workspace",
            "project",
            "owned_by",
            "archived_at",
            "created_by",
            "updated_by",
            # Deleting a cycle is admin / creator only, and the snapshot is computed server-side
            "deleted_at",
            "progress_snapshot",
        ]


class CycleSerializer(BaseSerializer):
    # favorite
    is_favorite = serializers.BooleanField(read_only=True)
    total_issues = serializers.IntegerField(read_only=True)
    # state group wise distribution
    cancelled_issues = serializers.IntegerField(read_only=True)
    completed_issues = serializers.IntegerField(read_only=True)
    started_issues = serializers.IntegerField(read_only=True)
    unstarted_issues = serializers.IntegerField(read_only=True)
    backlog_issues = serializers.IntegerField(read_only=True)

    # active | draft | upcoming | completed
    status = serializers.CharField(read_only=True)

    class Meta:
        model = Cycle
        fields = [
            # necessary fields
            "id",
            "workspace_id",
            "project_id",
            # model fields
            "name",
            "description",
            "start_date",
            "end_date",
            "owned_by_id",
            "view_props",
            "sort_order",
            "external_source",
            "external_id",
            "progress_snapshot",
            "logo_props",
            # meta fields
            "is_favorite",
            "total_issues",
            "cancelled_issues",
            "completed_issues",
            "started_issues",
            "unstarted_issues",
            "backlog_issues",
            "status",
        ]
        read_only_fields = fields


class CycleIssueSerializer(BaseSerializer):
    issue_detail = IssueStateSerializer(read_only=True, source="issue")
    sub_issues_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = CycleIssue
        fields = "__all__"
        read_only_fields = ["workspace", "project", "cycle"]


class CycleUserPropertiesSerializer(BaseSerializer):
    class Meta:
        model = CycleUserProperties
        fields = "__all__"
        read_only_fields = ["workspace", "project", "cycle", "user"]
