/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { setPromiseToast } from "@plane/blocks/toast";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { IProject } from "@plane/types";
import { Switch } from "@makeplane/propel/components/switch";
import {
  CyclesOutline,
  IntakeOutline,
  LabelsOutline,
  ModuleOutline,
  PagesOutline,
  StateOutline,
  ViewsOutline,
} from "@makeplane/propel/icons";
// components
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
import { SettingsHeading } from "@/components/settings/heading";
// hooks
import { useCustomProjectLabel } from "@/hooks/store/use-custom-project-label";
import { useCustomProjectState } from "@/hooks/store/use-custom-project-state";
import { useProject } from "@/hooks/store/use-project";
// plane web imports
import { UpgradeBadge } from "@/components/workspace/upgrade-badge";
// local imports
import { ProjectFeatureToggle } from "./helper";

type Props = {
  workspaceSlug: string;
  projectId: string;
  isAdmin: boolean;
};

const PROJECT_FEATURES_LIST = {
  cycles: {
    key: "cycles",
    property: "cycle_view",
    title: "Cycles",
    description: "Timebox work as you see fit per project and change frequency from one period to the next.",
    icon: <CyclesOutline className="h-5 w-5 flex-shrink-0 rotate-180 text-tertiary" />,
    isPro: false,
    isEnabled: true,
  },
  modules: {
    key: "modules",
    property: "module_view",
    title: "Modules",
    description: "Group work into sub-project-like set-ups with their own leads and assignees.",
    icon: <ModuleOutline width={20} height={20} className="flex-shrink-0 text-tertiary" />,
    isPro: false,
    isEnabled: true,
  },
  views: {
    key: "views",
    property: "issue_views_view",
    title: "Views",
    description: "Save sorts, filters, and display options for later or share them.",
    icon: <ViewsOutline className="h-5 w-5 flex-shrink-0 text-tertiary" />,
    isPro: false,
    isEnabled: true,
  },
  pages: {
    key: "pages",
    property: "page_view",
    title: "Pages",
    description: "Write anything like you write anything.",
    icon: <PagesOutline className="h-5 w-5 flex-shrink-0 text-tertiary" />,
    isPro: false,
    isEnabled: true,
  },
  inbox: {
    key: "intake",
    property: "inbox_view",
    title: "Intake",
    description: "Consider and discuss work items before you add them to your project.",
    icon: <IntakeOutline className="h-5 w-5 flex-shrink-0 text-tertiary" />,
    isPro: false,
    isEnabled: true,
  },
};

export const ProjectFeaturesList = observer(function ProjectFeaturesList(props: Props) {
  const { workspaceSlug, projectId, isAdmin } = props;
  // store hooks
  const { t } = useTranslation();
  const { getProjectById, updateProject } = useProject();
  // derived values
  const currentProjectDetails = getProjectById(projectId);

  // Orca Custom: workspace-level project states and labels
  const customStore = useCustomProjectState();
  const labelStore = useCustomProjectLabel();

  useEffect(() => {
    if (workspaceSlug && projectId) {
      customStore.fetchSettings(workspaceSlug);
      customStore.fetchProjectProperty(workspaceSlug, projectId);
      labelStore.fetchSettings(workspaceSlug);
      labelStore.fetchProjectProperty(workspaceSlug, projectId);
    }
  }, [workspaceSlug, projectId, customStore, labelStore]);

  const projectProperty = customStore.projectProperties[projectId];
  const isProjectStateEnabled = projectProperty ? projectProperty.is_enabled : false;

  const projectLabelProperty = labelStore.projectProperties[projectId];
  const isProjectLabelEnabled = projectLabelProperty ? projectLabelProperty.is_enabled : false;

  const handleSubmit = async (featureKey: string, property: string, value: boolean) => {
    if (!workspaceSlug || !projectId) return;

    const promise = updateProject(workspaceSlug, projectId, {
      [property]: value,
    });

    const featureName = t(`project_settings.features.${featureKey}.title`);

    setPromiseToast(promise, {
      loading: t("project_settings.features.toast.loading", { feature: featureName }),
      success: {
        title: t("project_settings.features.toast.success_title"),
        message: () => t("project_settings.features.toast.success", { feature: featureName }),
      },
      error: {
        title: t("project_settings.features.toast.error_title"),
        message: () => t("project_settings.features.toast.error", { feature: featureName }),
      },
    });
  };

  return (
    <section className="flex flex-col gap-y-4">
      <SettingsHeading
        title={t("projects_and_issues")}
        description={t("projects_and_issues_description")}
        variant="h5"
      />
      {Object.entries(PROJECT_FEATURES_LIST).map(([featureItemKey, featureItem]) => (
        <SettingsBoxedControlItem
          key={featureItemKey}
          title={
            <span>
              {t("common.actions.enable")} <span className="lowercase">{t(featureItem.key)}</span>
            </span>
          }
          titleAccessory={
            featureItem.isPro ? (
              <Tooltip label="Pro feature">
                <UpgradeBadge className="rounded-sm" />
              </Tooltip>
            ) : undefined
          }
          description={t(`${featureItem.key}_description`)}
          control={
            <ProjectFeatureToggle
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              featureItem={featureItem}
              value={Boolean(currentProjectDetails?.[featureItem.property as keyof IProject])}
              handleSubmit={handleSubmit}
              disabled={!isAdmin}
            />
          }
        />
      ))}
      {customStore.settings?.is_enabled && (
        <SettingsBoxedControlItem
          icon={<StateOutline className="size-5 shrink-0 text-tertiary" />}
          title="Project States"
          description="Classify and track this project's progress using workspace-level states."
          control={
            <Switch
              size="sm"
              checked={isProjectStateEnabled}
              onCheckedChange={(checked) =>
                void customStore.updateProjectProperty(workspaceSlug, projectId, { is_enabled: checked })
              }
              disabled={!isAdmin}
              aria-label="Project States"
            />
          }
        />
      )}
      {labelStore.settings?.is_enabled && (
        <SettingsBoxedControlItem
          icon={<LabelsOutline className="size-5 shrink-0 text-tertiary" />}
          title="Project Labels"
          description="Categorize and group this project using workspace-level labels."
          control={
            <Switch
              size="sm"
              checked={isProjectLabelEnabled}
              onCheckedChange={(checked) =>
                void labelStore.updateProjectLabelProperty(workspaceSlug, projectId, { is_enabled: checked })
              }
              disabled={!isAdmin}
              aria-label="Project Labels"
            />
          }
        />
      )}
    </section>
  );
});
