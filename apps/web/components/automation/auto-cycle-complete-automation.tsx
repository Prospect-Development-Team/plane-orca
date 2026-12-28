/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { TickCircleOutline } from "@makeplane/propel/icons";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import type { IProject } from "@plane/types";
import { Switch } from "@makeplane/propel/components/switch";
// component
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";

type Props = {
  handleChange: (formData: Partial<IProject>) => Promise<void>;
};

export const AutoCycleCompleteAutomation = observer(function AutoCycleCompleteAutomation(props: Props) {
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

  const autoCompleteStatus = currentProjectDetails?.cycle_auto_complete ?? false;

  const handleToggle = async () => {
    await handleChange({ cycle_auto_complete: !autoCompleteStatus });
  };

  return (
    <SettingsBoxedControlItem
      icon={<TickCircleOutline className="size-4 text-success-primary" />}
      title="Auto-complete cycles"
      description="Automatically complete cycles after their end date passes. If disabled, cycles will remain active/current until manually closed or archived."
      control={
        <Switch
          size="md"
          checked={autoCompleteStatus}
          onCheckedChange={() => void handleToggle()}
          disabled={!isAdmin}
          aria-label="Auto-complete cycles"
        />
      }
    />
  );
});
