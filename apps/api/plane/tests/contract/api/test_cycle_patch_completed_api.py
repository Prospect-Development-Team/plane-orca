# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A completed cycle stays editable through the public API in this fork; an archived one does not."""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status

from plane.db.models import Cycle, Project, ProjectMember


@pytest.fixture(autouse=True)
def _no_background_tasks(mock_celery):
    yield


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="Done", identifier="DN", workspace=workspace, cycle_view=True)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20, is_active=True)
    return project


@pytest.mark.contract
class TestCompletedCyclePatch:
    def _cycle(self, project, user):
        return Cycle.objects.create(
            name="Old",
            project=project,
            workspace=project.workspace,
            owned_by=user,
            start_date=timezone.now() - timedelta(days=14),
            end_date=timezone.now() - timedelta(days=7),
        )

    def _url(self, project, cycle):
        return f"/api/v1/workspaces/{project.workspace.slug}/projects/{project.id}/cycles/{cycle.id}/"

    def test_completed_cycle_is_editable(self, api_key_client, project, create_user):
        cycle = self._cycle(project, create_user)
        response = api_key_client.patch(self._url(project, cycle), {"sort_order": 5, "name": "Renamed"}, format="json")
        assert response.status_code == status.HTTP_200_OK
        cycle.refresh_from_db()
        assert cycle.name == "Renamed"
        assert cycle.sort_order == 5

    def test_archived_cycle_rejected(self, api_key_client, project, create_user):
        cycle = self._cycle(project, create_user)
        Cycle.objects.filter(pk=cycle.pk).update(archived_at=timezone.now())
        response = api_key_client.patch(self._url(project, cycle), {"name": "Renamed"}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        cycle.refresh_from_db()
        assert cycle.name == "Old"

    def test_out_of_range_sort_order_rejected(self, api_key_client, project, create_user):
        cycle = self._cycle(project, create_user)
        response = api_key_client.patch(self._url(project, cycle), {"sort_order": -1e30}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST
