/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState, useMemo } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import React from "react";
import { Banner } from "@makeplane/propel/components/banner";

// components
import { EUserPermissions, EUserPermissionsLevel, SETTINGS_DOCS_URLS } from "@plane/constants";
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { PageHead } from "@/components/core/page-title";
import { ProjectSettingsLabelList } from "@/components/labels";
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { Switch } from "@makeplane/propel/components/switch";
import { setToast } from "@plane/blocks/toast";

// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useCustomProjectLabel } from "@/hooks/store/use-custom-project-label";
import { useTranslation } from "@plane/i18n";

// local imports
import { LabelsProjectSettingsHeader } from "./header";

function LabelsSettingsPage() {
  const { workspaceSlug, projectId } = useParams();

  // store hooks
  const { currentProjectDetails } = useProject();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const labelStore = useCustomProjectLabel();
  const { t } = useTranslation();

  const [loadingProperty, setLoadingProperty] = useState(true);

  useEffect(() => {
    if (workspaceSlug && projectId) {
      Promise.all([
        labelStore.fetchSettings(workspaceSlug.toString()),
        labelStore.fetchProjectProperty(workspaceSlug.toString(), projectId.toString()),
        labelStore.fetchLabels(workspaceSlug.toString()),
      ]).finally(() => {
        setLoadingProperty(false);
      });
    }
  }, [workspaceSlug, projectId, labelStore]);

  const pageTitle = currentProjectDetails?.name ? `${currentProjectDetails?.name} - Labels` : undefined;

  const scrollableContainerRef = useRef<HTMLDivElement | null>(null);

  // derived values
  const canPerformProjectMemberActions = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.PROJECT
  );

  // Enable Auto Scroll for Labels list
  useEffect(() => {
    const element = scrollableContainerRef.current;

    if (!element) return;

    return combine(
      autoScrollForElements({
        element,
      })
    );
  }, []);

  const dummyLabelOperationsCallbacks = useMemo(
    () => ({
      createLabel: async () => {
        throw new Error("Not allowed");
      },
      updateLabel: async () => {
        throw new Error("Not allowed");
      },
    }),
    []
  );

  if (workspaceUserInfo && !canPerformProjectMemberActions) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  const projectProperty = projectId ? labelStore.projectProperties[projectId] : undefined;
  const isWorkspaceLabelsEnabled = labelStore.settings?.is_enabled || false;
  const isProjectUsingWorkspaceLabels = projectProperty ? projectProperty.is_enabled : false;

  const isLocalEditDisabled = isWorkspaceLabelsEnabled && isProjectUsingWorkspaceLabels;

  const handleToggle = async () => {
    if (!workspaceSlug || !projectId) return;
    try {
      await labelStore.updateProjectLabelProperty(workspaceSlug.toString(), projectId.toString(), {
        is_enabled: !isProjectUsingWorkspaceLabels,
      });
      setToast({
        type: "success",
        title: "Success",
        message: `Workspace Project Labels ${!isProjectUsingWorkspaceLabels ? "enabled" : "disabled"} successfully for this project.`,
      });
    } catch (_e) {
      setToast({
        type: "error",
        title: "Error",
        message: "Failed to update project labels setting.",
      });
    }
  };

  return (
    <SettingsContentWrapper header={<LabelsProjectSettingsHeader />}>
      <PageHead title={pageTitle} />
      <div className="flex w-full flex-col gap-6">
        {isLocalEditDisabled && (
          <SettingsHeading
            title={t("project_settings.labels.heading") || "Labels"}
            description={
              t("project_settings.labels.description") || "Define and customize labels to categorize your work items."
            }
            docHref={SETTINGS_DOCS_URLS.labels}
          />
        )}

        {isWorkspaceLabelsEnabled && (
          <SettingsBoxedControlItem
            title="Use Workspace Project Labels"
            description="When enabled, workspace-level project labels will be assigned and shown on this project card."
            control={
              !loadingProperty && (
                <Switch
                  size="md"
                  checked={isProjectUsingWorkspaceLabels}
                  onCheckedChange={() => void handleToggle()}
                  disabled={!canPerformProjectMemberActions}
                  aria-label="Use Workspace Project Labels"
                />
              )
            }
          />
        )}

        <div className="flex flex-col gap-6">
          {isLocalEditDisabled && (
            <Banner
              placement="inline"
              variant="warning"
              title="Workspace Project Labels Active"
              description="This project is currently using workspace-level project labels. Editing is disabled. Turn off the toggle above to customize labels locally."
            />
          )}

          <div ref={scrollableContainerRef} className={isLocalEditDisabled ? "size-full opacity-60" : "size-full"}>
            <ProjectSettingsLabelList
              title={isLocalEditDisabled ? null : undefined}
              description={isLocalEditDisabled ? null : undefined}
              labels={isLocalEditDisabled ? labelStore.labels || [] : undefined}
              labelsTree={isLocalEditDisabled ? labelStore.labelsTree || [] : undefined}
              labelOperationsCallbacks={isLocalEditDisabled ? dummyLabelOperationsCallbacks : undefined}
              onDrop={isLocalEditDisabled ? () => {} : undefined}
              isEditable={!isLocalEditDisabled}
            />
          </div>
        </div>
      </div>
    </SettingsContentWrapper>
  );
}

export default observer(LabelsSettingsPage);
