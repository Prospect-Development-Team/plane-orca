/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { KeyboardEvent, MouseEvent } from "react";
import { useEffect } from "react";
import { observer } from "mobx-react";
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
// hooks
import { useCustomProjectLabel } from "@/hooks/store/use-custom-project-label";
import { useCustomProjectState } from "@/hooks/store/use-custom-project-state";

type Props = {
  workspaceSlug: string;
  projectId: string;
  /** Members can change the state and labels; everyone else only reads them. */
  isEditable: boolean;
  isArchived: boolean;
};

/** The card is a link: clicks in here (and in the menus, through the React tree) must not open the project. */
const stopCardNavigation = {
  onClick: (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  },
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  },
};

/** Round colour marker used beside state and label names. */
function ColorDot({ color }: { color: string }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
}

/**
 * @description Orca Custom: the workspace-level project state and project labels on a project card.
 * Renders nothing when neither feature is enabled for the workspace and the project.
 */
export const ProjectCardWorkspaceProperties = observer(function ProjectCardWorkspaceProperties(props: Props) {
  const { workspaceSlug, projectId, isEditable, isArchived } = props;
  // store hooks
  const stateStore = useCustomProjectState();
  const labelStore = useCustomProjectLabel();

  useEffect(() => {
    // Best effort: without the data the card simply leaves the state and labels out.
    void Promise.allSettled([
      stateStore.fetchSettings(workspaceSlug),
      stateStore.fetchStates(workspaceSlug),
      stateStore.fetchProjectProperty(workspaceSlug, projectId),
      labelStore.fetchSettings(workspaceSlug),
      labelStore.fetchProjectProperty(workspaceSlug, projectId),
      labelStore.fetchLabels(workspaceSlug),
      labelStore.fetchProjectLabelAssignments(workspaceSlug, projectId),
    ]);
  }, [workspaceSlug, projectId, stateStore, labelStore]);

  // derived values
  const stateProperty = stateStore.projectProperties[projectId];
  const stateDetail = stateProperty?.state_detail;
  const isStateEnabled = !!stateStore.settings?.is_enabled && !!stateProperty?.is_enabled;
  const isLabelEnabled = !!labelStore.settings?.is_enabled && !!labelStore.projectProperties[projectId]?.is_enabled;
  const assignedLabels = (labelStore.projectLabelAssignments[projectId] ?? [])
    .map((assignment) => assignment.label_detail)
    .filter(Boolean);
  const assignedLabelIds: string[] = assignedLabels.map((label) => label.id);

  if (!isStateEnabled && !isLabelEnabled) return null;

  const handleLabelToggle = (labelId: string, checked: boolean) => {
    const nextIds = checked ? [...assignedLabelIds, labelId] : assignedLabelIds.filter((id) => id !== labelId);
    void labelStore.updateProjectLabelAssignments(workspaceSlug, projectId, nextIds);
  };

  return (
    <div
      role="presentation"
      data-prevent-progress
      className="flex flex-wrap items-center gap-1.5"
      {...stopCardNavigation}
    >
      {isStateEnabled && (
        <Menu>
          <MenuTrigger
            disabled={!isEditable}
            render={
              stateDetail ? (
                <button
                  type="button"
                  className="flex items-center gap-1.5 rounded-full border border-subtle bg-surface-1 px-2 py-0.5 text-caption-sm-medium text-secondary transition-colors hover:bg-layer-1"
                >
                  <ColorDot color={stateDetail.color} />
                  {stateDetail.name}
                </button>
              ) : (
                <button
                  type="button"
                  className="text-caption-sm-regular text-placeholder transition-colors hover:text-secondary"
                >
                  Set State
                </button>
              )
            }
          />
          <MenuContent side="bottom" align="start">
            {stateStore.states?.map((state) => (
              <MenuItem
                key={state.id}
                icon={<ColorDot color={state.color} />}
                label={state.name}
                onClick={() =>
                  void stateStore.updateProjectProperty(workspaceSlug, projectId, {
                    state: state.id,
                  })
                }
              />
            ))}
          </MenuContent>
        </Menu>
      )}
      {isLabelEnabled &&
        assignedLabels.map((label) => (
          <span
            key={label.id}
            className="inline-flex items-center rounded-full px-2 py-0.5 text-caption-sm-medium"
            style={{
              backgroundColor: `${label.color}20`,
              color: label.color,
              border: `1px solid ${label.color}40`,
            }}
          >
            {label.name}
          </span>
        ))}
      {isLabelEnabled && !isArchived && (
        <Menu>
          <MenuTrigger
            disabled={!isEditable}
            render={
              <button
                type="button"
                className="px-1 text-caption-sm-regular text-placeholder transition-colors hover:text-secondary"
              >
                + Label
              </button>
            }
          />
          <MenuContent side="bottom" align="start">
            {labelStore.labels?.map((label) => (
              <MenuCheckboxItem
                key={label.id}
                icon={<ColorDot color={label.color} />}
                label={label.name}
                checked={assignedLabelIds.includes(label.id)}
                onCheckedChange={(checked) => handleLabelToggle(label.id, checked)}
              />
            ))}
          </MenuContent>
        </Menu>
      )}
    </div>
  );
});
