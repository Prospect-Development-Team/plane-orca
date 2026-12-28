# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The fork's own features, through the app API, so an upstream merge cannot drop one unnoticed."""

import json
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone
from unittest import mock
from uuid import uuid4

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import (
    Cycle,
    CycleIssue,
    Issue,
    IssueAssignee,
    IssueLabel,
    IssueSubscriber,
    Label,
    Module,
    ModuleIssue,
    Project,
    ProjectCustomSettings,
    ProjectLabelProperty,
    ProjectMember,
    ProjectStateProperty,
    State,
    User,
    WorkspaceMember,
)


@pytest.fixture(autouse=True)
def _no_background_tasks(mock_celery):
    yield


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="Orca", identifier="ORC", workspace=workspace, cycle_view=True)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    ProjectCustomSettings.objects.create(project=project, workspace=workspace)
    for sequence, group in enumerate(["backlog", "unstarted", "started", "completed", "cancelled"]):
        State.objects.create(
            name=group.title(), group=group, sequence=sequence, project=project, default=group == "backlog"
        )
    return project


def base(project):
    return f"/api/workspaces/{project.workspace.slug}/projects/{project.id}"


def orca(project):
    return f"/api/orca/workspaces/{project.workspace.slug}"


def configure(project, **values):
    ProjectCustomSettings.objects.filter(project=project).update(**values)


def make_issue(project, group="backlog", **kwargs):
    state = State.objects.get(project=project, group=group)
    return Issue.objects.create(project=project, state=state, **{"name": "Work", **kwargs})


def make_user(workspace, project=None, role=15):
    """A workspace member, also a member of `project` when given."""
    name = uuid4().hex
    user = User.objects.create(email=f"{name}@plane.so", username=name)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    if project:
        ProjectMember.objects.create(project=project, member=user, workspace=workspace, role=role)
    return user


def make_cycle(project, user, **kwargs):
    return Cycle.objects.create(name="Sprint", project=project, owned_by=user, **kwargs)


@pytest.mark.contract
class TestCycles:
    def test_start_without_end_date_moves_open_work_to_in_progress(self, session_client, project, create_user):
        cycle = make_cycle(project, create_user)
        waiting, done = make_issue(project), make_issue(project, "completed")
        for issue in (waiting, done):
            CycleIssue.objects.create(cycle=cycle, issue=issue, project=project)

        response = session_client.patch(
            f"{base(project)}/cycles/{cycle.id}/",
            {"start_date": (timezone.now() - timedelta(days=1)).date().isoformat(), "set_in_progress": True},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK, response.data
        assert response.data["status"] == "CURRENT"
        waiting.refresh_from_db()
        done.refresh_from_db()
        assert (waiting.state.group, done.state.group) == ("started", "completed")

    def test_complete_by_hand_finishes_open_work(self, session_client, project, create_user):
        cycle = make_cycle(project, create_user, start_date=timezone.now() - timedelta(days=5))
        waiting, dropped = make_issue(project), make_issue(project, "cancelled")
        for issue in (waiting, dropped):
            CycleIssue.objects.create(cycle=cycle, issue=issue, project=project)

        response = session_client.patch(
            f"{base(project)}/cycles/{cycle.id}/",
            {"end_date": timezone.now().date().isoformat(), "manually_completed": True, "mark_completed": True},
            format="json",
        )

        assert response.status_code == status.HTTP_200_OK, response.data
        assert response.data["status"] == "COMPLETED"
        waiting.refresh_from_db()
        dropped.refresh_from_db()
        assert (waiting.state.group, dropped.state.group) == ("completed", "cancelled")

    @pytest.mark.parametrize("auto_complete", [True, False])
    def test_start_and_complete_use_the_day_of_the_project(self, session_client, project, create_user, auto_complete):
        """At 7:00 in Manila it is still the day before in UTC."""
        configure(project, cycle_auto_complete=auto_complete)
        Project.objects.filter(pk=project.pk).update(timezone="Asia/Manila")
        cycle = make_cycle(project, create_user)
        url = f"{base(project)}/cycles/{cycle.id}/"
        now = datetime(2026, 3, 9, 23, 0, tzinfo=dt_timezone.utc)

        with mock.patch("django.utils.timezone.now", return_value=now):
            started = session_client.patch(url, {"start_date": "2026-03-10"}, format="json")
        assert started.status_code == status.HTTP_200_OK, started.data
        assert started.data["status"] == "CURRENT"

        with mock.patch("django.utils.timezone.now", return_value=now + timedelta(hours=1)):
            session_client.patch(url, {"end_date": "2026-03-10", "manually_completed": True}, format="json")
        with mock.patch("django.utils.timezone.now", return_value=now + timedelta(hours=1, seconds=1)):
            cycles = session_client.get(f"{base(project)}/cycles/").data
        assert [c["status"] for c in cycles if str(c["id"]) == str(cycle.id)] == ["COMPLETED"]
        cycle.refresh_from_db()
        manila = dt_timezone(timedelta(hours=8))
        assert str(cycle.start_date.astimezone(manila).date()) == "2026-03-10"
        assert str(cycle.end_date.astimezone(manila).date()) == "2026-03-10"

    @pytest.mark.parametrize("auto_complete, expected", [(True, "COMPLETED"), (False, "CURRENT")])
    def test_overdue_cycle_completes_only_with_the_automation(
        self, session_client, project, create_user, auto_complete, expected
    ):
        configure(project, cycle_auto_complete=auto_complete)
        cycle = make_cycle(
            project,
            create_user,
            start_date=timezone.now() - timedelta(days=9),
            end_date=timezone.now() - timedelta(days=2),
        )
        cycles = session_client.get(f"{base(project)}/cycles/").data
        assert [c["status"] for c in cycles if str(c["id"]) == str(cycle.id)] == [expected]

    @pytest.mark.parametrize("parallel", [True, False])
    def test_overlapping_dates_need_parallel_cycles(self, session_client, project, create_user, parallel):
        configure(project, parallel_cycles=parallel)
        now = timezone.now()
        make_cycle(project, create_user, start_date=now - timedelta(days=2), end_date=now + timedelta(days=5))
        response = session_client.post(
            f"{base(project)}/cycles/date-check/",
            {
                "start_date": now.date().isoformat(),
                "end_date": (now + timedelta(days=3)).date().isoformat(),
            },
            format="json",
        )
        assert response.data["status"] is parallel

    def test_completed_cycle_is_editable_and_takes_work(self, session_client, project, create_user):
        cycle = make_cycle(
            project,
            create_user,
            start_date=timezone.now() - timedelta(days=9),
            end_date=timezone.now() - timedelta(days=2),
        )
        issue = make_issue(project)
        url = f"{base(project)}/cycles/{cycle.id}/"
        assert session_client.patch(url, {"name": "Renamed"}, format="json").status_code == status.HTTP_200_OK
        response = session_client.post(f"{url}cycle-issues/", {"issues": [str(issue.id)]}, format="json")
        assert response.status_code == status.HTTP_201_CREATED, response.data
        cycle.refresh_from_db()
        assert cycle.name == "Renamed"
        assert CycleIssue.objects.filter(cycle=cycle, issue=issue).exists()


@pytest.mark.contract
class TestWorkItems:
    def test_bulk_operations_update_every_property(self, session_client, project, create_user):
        issues = [make_issue(project), make_issue(project)]
        label = Label.objects.create(name="ops", project=project, workspace=project.workspace)
        cycle = make_cycle(project, create_user)
        done = State.objects.get(project=project, group="completed")
        response = session_client.post(
            f"{base(project)}/bulk-operation-issues/",
            {
                "issue_ids": [str(issue.id) for issue in issues],
                "properties": {
                    "priority": "high",
                    "state_id": str(done.id),
                    "label_ids": [str(label.id)],
                    "assignee_ids": [str(create_user.id)],
                    "cycle_id": str(cycle.id),
                    "start_date": "2026-01-05",
                    "target_date": "2026-01-09",
                    "is_subscribed": True,
                },
            },
            format="json",
        )
        assert response.status_code == status.HTTP_204_NO_CONTENT
        for issue in issues:
            issue.refresh_from_db()
            assert (issue.priority, issue.state_id) == ("high", done.id)
            assert (str(issue.start_date), str(issue.target_date)) == ("2026-01-05", "2026-01-09")
            assert IssueLabel.objects.filter(issue=issue, label=label).exists()
            assert IssueAssignee.objects.filter(issue=issue, assignee=create_user).exists()
            assert CycleIssue.objects.filter(issue=issue, cycle=cycle).exists()
            assert IssueSubscriber.objects.filter(issue=issue, subscriber=create_user).exists()

    def test_bulk_state_change_reaches_the_activity(self, session_client, project, mock_celery):
        issue = make_issue(project)
        before, after = issue.state_id, State.objects.get(project=project, group="started").id
        mock_celery.reset_mock()
        response = session_client.post(
            f"{base(project)}/bulk-operation-issues/",
            {"issue_ids": [str(issue.id)], "properties": {"state_id": str(after)}},
            format="json",
        )
        assert response.status_code == status.HTTP_204_NO_CONTENT
        activity = next(c.kwargs for c in mock_celery.call_args_list if c.kwargs.get("issue_id") == str(issue.id))
        assert json.loads(activity["requested_data"]) == {"state_id": str(after)}
        assert json.loads(activity["current_instance"]) == {"state_id": str(before)}

    def test_bulk_operations_stay_inside_the_project(self, session_client, project, create_user):
        workspace = project.workspace
        other = Project.objects.create(name="Other", identifier="OTH", workspace=workspace)
        foreign_state = State.objects.create(name="Foreign", group="started", project=other)
        foreign_cycle = make_cycle(other, create_user)
        foreign_module = Module.objects.create(name="Foreign", project=other)
        foreign_label = Label.objects.create(name="Foreign", project=other, workspace=workspace)
        own_label = Label.objects.create(name="Own", project=project, workspace=workspace)
        outsider = make_user(workspace)
        issue = make_issue(project)
        own_cycle = make_cycle(project, create_user)
        CycleIssue.objects.create(cycle=own_cycle, issue=issue, project=project)

        def send(**properties):
            return session_client.post(
                f"{base(project)}/bulk-operation-issues/",
                {"issue_ids": [str(issue.id)], "properties": properties},
                format="json",
            ).status_code

        assert send(state_id=str(foreign_state.id)) == status.HTTP_400_BAD_REQUEST
        assert send(cycle_id=str(foreign_cycle.id)) == status.HTTP_400_BAD_REQUEST
        assert (
            send(
                module_ids=[str(foreign_module.id)],
                label_ids=[str(foreign_label.id), str(own_label.id)],
                assignee_ids=[str(outsider.id), str(create_user.id)],
            )
            == status.HTTP_204_NO_CONTENT
        )
        issue.refresh_from_db()
        assert issue.state.group == "backlog"
        assert CycleIssue.objects.get(issue=issue).cycle_id == own_cycle.id
        assert not ModuleIssue.objects.filter(issue=issue).exists()
        assert [link.label_id for link in IssueLabel.objects.filter(issue=issue)] == [own_label.id]
        assert [link.assignee_id for link in IssueAssignee.objects.filter(issue=issue)] == [create_user.id]

    def test_default_assignee_is_used_when_there_is_nothing_to_repeat(self, session_client, project):
        assignee = make_user(project.workspace, project)
        Project.objects.filter(pk=project.pk).update(default_assignee=assignee)
        response = session_client.post(f"{base(project)}/issues/", {"name": "First"}, format="json")
        assert response.status_code == status.HTTP_201_CREATED, response.data
        assert [a.assignee_id for a in IssueAssignee.objects.filter(issue_id=response.data["id"])] == [assignee.id]

    def test_new_work_item_takes_the_last_assignees(self, session_client, project, create_user):
        url = f"{base(project)}/issues/"
        first = session_client.post(url, {"name": "One", "assignee_ids": [str(create_user.id)]}, format="json")
        assert first.status_code == status.HTTP_201_CREATED, first.data
        second = session_client.post(url, {"name": "Two"}, format="json")
        assert second.status_code == status.HTTP_201_CREATED, second.data
        assert IssueAssignee.objects.filter(issue_id=second.data["id"], assignee=create_user).exists()

    def test_conventional_commit_label_follows_the_title(self, session_client, project):
        def labels(issue_id):
            return sorted(IssueLabel.objects.filter(issue_id=issue_id).values_list("label__name", flat=True))

        old = make_issue(project, name="docs: write the guide")
        response = session_client.patch(f"{base(project)}/", {"auto_conventional_commit_labels": True}, format="json")
        assert response.status_code == status.HTTP_200_OK, response.data
        assert response.data["auto_conventional_commit_labels"] is True
        assert labels(old.id) == ["docs"]

        url = f"{base(project)}/issues/"
        created = session_client.post(url, {"name": "feat(cycles): start by hand"}, format="json")
        assert labels(created.data["id"]) == ["feat"]
        session_client.patch(f"{url}{created.data['id']}/", {"name": "fix: start by hand"}, format="json")
        assert labels(created.data["id"]) == ["fix"]


@pytest.mark.contract
class TestWorkspaceStatesAndLabels:
    def test_project_follows_the_workspace_states(self, session_client, project):
        settings_url = f"{orca(project)}/project-states/settings/"
        assert session_client.get(settings_url).status_code == status.HTTP_200_OK
        assert session_client.patch(settings_url, {"is_enabled": True}, format="json").data["is_enabled"] is True
        property_url = f"{orca(project)}/projects/{project.id}/project-state/"
        assert session_client.patch(property_url, {"is_enabled": True}, format="json").status_code == 200

        states_url = f"{orca(project)}/project-states/"
        names = {state["name"] for state in session_client.get(states_url).data}
        assert names and set(State.objects.filter(project=project).values_list("name", flat=True)) == names

        payload = {"name": "In Review", "color": "#123456", "group": "started"}
        assert session_client.post(states_url, payload, format="json").status_code == status.HTTP_201_CREATED
        assert State.objects.filter(project=project, name="In Review").exists()

    def test_project_follows_the_workspace_labels(self, session_client, project):
        session_client.patch(f"{orca(project)}/project-labels/settings/", {"is_enabled": True}, format="json")
        label = session_client.post(
            f"{orca(project)}/project-labels/", {"name": "Client", "color": "#123456"}, format="json"
        )
        assert label.status_code == status.HTTP_201_CREATED, label.data
        session_client.patch(
            f"{orca(project)}/projects/{project.id}/project-label/", {"is_enabled": True}, format="json"
        )
        assert Label.objects.filter(project=project, name="Client").exists()

        assign_url = f"{orca(project)}/projects/{project.id}/project-labels/"
        response = session_client.post(assign_url, {"label_ids": [label.data["id"]]}, format="json")
        assert response.status_code == status.HTTP_200_OK
        assert [mapping["label_detail"]["name"] for mapping in session_client.get(assign_url).data] == ["Client"]

    @pytest.mark.parametrize("kind", ["states", "labels"])
    def test_members_read_the_settings_and_admins_change_them(self, session_client, project, kind):
        url = f"{orca(project)}/project-{kind}/settings/"
        session_client.patch(url, {"is_enabled": True}, format="json")
        member = APIClient()
        member.force_authenticate(user=make_user(project.workspace))
        response = member.get(url)
        assert response.status_code == status.HTTP_200_OK
        assert response.data["is_enabled"] is True
        assert member.patch(url, {"is_enabled": False}, format="json").status_code == status.HTTP_403_FORBIDDEN
        payload = {"name": "Mine", "color": "#123456", "group": "started"}
        response = member.post(f"{orca(project)}/project-{kind}/", payload, format="json")
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_new_project_inherits_both(self, session_client, project):
        for kind in ("states", "labels"):
            session_client.get(f"{orca(project)}/project-{kind}/settings/")
            session_client.patch(f"{orca(project)}/project-{kind}/settings/", {"is_enabled": True}, format="json")
        response = session_client.post(
            f"/api/workspaces/{project.workspace.slug}/projects/", {"name": "Next", "identifier": "NXT"}, format="json"
        )
        assert response.status_code == status.HTTP_201_CREATED, response.data
        created = response.data["id"]
        assert ProjectStateProperty.objects.get(project_id=created).is_enabled
        assert ProjectLabelProperty.objects.get(project_id=created).is_enabled
        assert ProjectCustomSettings.objects.filter(project_id=created).exists()
