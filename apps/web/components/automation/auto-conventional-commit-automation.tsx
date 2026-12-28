/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { GitCommitOutline } from "@makeplane/propel/icons";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import type { IProject } from "@plane/types";
import { Icon } from "@makeplane/propel/components/icon";
import { Switch } from "@makeplane/propel/components/switch";
// component
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";

const CONVENTIONAL_COMMIT_TAGS = [
  { name: "feat", color: "#3B82F6" },
  { name: "fix", color: "#EF4444" },
  { name: "docs", color: "#8B5CF6" },
  { name: "style", color: "#EC4899" },
  { name: "refactor", color: "#F59E0B" },
  { name: "perf", color: "#10B981" },
  { name: "test", color: "#6366F1" },
  { name: "build", color: "#F97316" },
  { name: "ci", color: "#06B6D4" },
  { name: "chore", color: "#64748B" },
  { name: "revert", color: "#6B7280" },
];

type Props = {
  handleChange: (formData: Partial<IProject>) => Promise<void>;
};

export const AutoConventionalCommitAutomation = observer(function AutoConventionalCommitAutomation(props: Props) {
  const { handleChange } = props;
  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const { allowPermissions } = useUserPermissions();
  const { currentProjectDetails } = useProject();

  const isAdmin = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug?.toString(),
    currentProjectDetails?.id
  );

  const autoConventionalStatus = currentProjectDetails?.auto_conventional_commit_labels ?? false;

  const handleToggle = async () => {
    await handleChange({ auto_conventional_commit_labels: !autoConventionalStatus });
  };

  return (
    <SettingsBoxedControlItem
      icon={<Icon icon={GitCommitOutline} tint="secondary" />}
      title="Auto-label conventional commits"
      description="Automatically assign conventional commit labels to work items based on their title prefix. Activating this will scan and label existing unlabeled work items."
      control={
        <Switch
          size="md"
          checked={autoConventionalStatus}
          onCheckedChange={() => void handleToggle()}
          disabled={!isAdmin}
          aria-label="Auto-label conventional commits"
        />
      }
      footer={
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-caption-sm-medium text-secondary">Supported:</span>
          {CONVENTIONAL_COMMIT_TAGS.map((tag) => (
            <span
              key={tag.name}
              className="inline-flex items-center gap-1 rounded-sm bg-layer-1 px-1.5 py-0.5 text-caption-sm-medium text-primary"
            >
              <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
              <span>{tag.name}</span>
            </span>
          ))}
        </div>
      }
    />
  );
});
