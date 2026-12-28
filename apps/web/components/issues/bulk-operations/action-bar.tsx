/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import {
  ArchiveOutline,
  CalendarOutline,
  DeleteOutline,
  SubscribeOutline,
  UnsubscribeOutline,
} from "@makeplane/propel/icons";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Checkbox } from "@makeplane/propel/components/checkbox";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { DateSelect } from "@plane/blocks/property-select";
import { setToast } from "@plane/blocks/toast";
import type { TBulkOperationsPayload, TIssue, TIssuePriorities } from "@plane/types";
import { cn, getDate, renderFormattedPayloadDate } from "@plane/utils";
// components
import { CycleSelect } from "@/components/dropdowns/cycle/cycle-select";
import { LabelSelect } from "@/components/dropdowns/label/label-select";
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { ModuleSelect } from "@/components/dropdowns/module/module-select";
import { PrioritySelect } from "@/components/dropdowns/priority/priority-select";
import { StateSelect } from "@/components/dropdowns/state/state-select";
// hooks
import { useIssuesStore } from "@/hooks/use-issue-layout-store";
import { useMultipleSelectStore } from "@/hooks/store/use-multiple-select-store";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserProfile } from "@/hooks/store/user";
// local
import { BulkDeleteConfirmModal } from "./delete-modal";
import { BulkArchiveConfirmModal } from "./archive-modal";

type TPendingProperties = Partial<TBulkOperationsPayload["properties"]>;

type Props = {
  className?: string;
  wrapperClassName?: string;
  onClearSelection: () => void;
};

export const BulkOperationsActionBar = observer(function BulkOperationsActionBar(props: Props) {
  const { className, wrapperClassName, onClearSelection } = props;
  const { workspaceSlug, projectId } = useParams();
  const { selectedEntityIds, clearSelection } = useMultipleSelectStore();
  const {
    issues: { bulkUpdateProperties },
    issueMap,
  } = useIssuesStore();
  const { getStateById } = useProjectState();
  const { data: userProfile } = useUserProfile();

  const [pending, setPending] = useState<TPendingProperties>({});
  const [isUpdating, setIsUpdating] = useState(false);

  const getCommonValue = <T,>(key: keyof TIssue): T | null => {
    if (selectedEntityIds.length === 0) return null;
    const firstIssue = issueMap[selectedEntityIds[0]];
    if (!firstIssue) return null;
    const firstVal = firstIssue[key];

    const isSame = selectedEntityIds.every((id) => {
      const issue = issueMap[id];
      return issue && issue[key] === firstVal;
    });

    return isSame ? (firstVal as T) : null;
  };

  const getCommonArrayValue = <T,>(key: keyof TIssue): T[] => {
    if (selectedEntityIds.length === 0) return [];
    const firstIssue = issueMap[selectedEntityIds[0]];
    if (!firstIssue) return [];
    const firstVal = (firstIssue[key] as T[]) || [];

    const isSame = selectedEntityIds.every((id) => {
      const issue = issueMap[id];
      if (!issue) return false;
      const val = (issue[key] as T[]) || [];
      if (val.length !== firstVal.length) return false;
      return val.every((v) => firstVal.includes(v));
    });

    return isSame ? firstVal : [];
  };

  const isMixedValue = (key: keyof TIssue): boolean => {
    if (selectedEntityIds.length <= 1) return false;
    const firstIssue = issueMap[selectedEntityIds[0]];
    if (!firstIssue) return false;
    const firstVal = firstIssue[key];

    if (Array.isArray(firstVal)) {
      const firstArray = firstVal as any[];
      return selectedEntityIds.some((id) => {
        const issue = issueMap[id];
        if (!issue) return true;
        const val = (issue[key] as any[]) || [];
        if (val.length !== firstArray.length) return true;
        return !val.every((v) => firstArray.includes(v));
      });
    }

    return selectedEntityIds.some((id) => {
      const issue = issueMap[id];
      return issue && issue[key] !== firstVal;
    });
  };

  const commonStateId = getCommonValue<string>("state_id");
  const commonPriority = getCommonValue<TIssuePriorities>("priority");
  const commonAssignees = getCommonArrayValue<string>("assignee_ids");
  const commonLabels = getCommonArrayValue<string>("label_ids");
  const commonCycle = getCommonValue<string>("cycle_id");
  const commonModules = getCommonArrayValue<string>("module_ids");
  const commonStartDate = getCommonValue<string>("start_date");
  const commonTargetDate = getCommonValue<string>("target_date");

  const isMixedState = isMixedValue("state_id");
  const isMixedPriority = isMixedValue("priority");
  const isMixedAssignees = isMixedValue("assignee_ids");
  const isMixedLabels = isMixedValue("label_ids");
  const isMixedCycle = isMixedValue("cycle_id");
  const isMixedModules = isMixedValue("module_ids");
  const isMixedStartDate = isMixedValue("start_date");
  const isMixedTargetDate = isMixedValue("target_date");

  const commonIsSubscribed = getCommonValue<boolean>("is_subscribed");
  const currentIsSubscribed =
    pending.is_subscribed !== undefined ? pending.is_subscribed : (commonIsSubscribed ?? false);
  const handleToggleSubscription = () => {
    updatePending({ is_subscribed: !currentIsSubscribed });
  };

  const subscriptionLabel = currentIsSubscribed
    ? "Mute notifications for selected"
    : "Subscribe to notifications for selected";

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);

  const selectedCount = selectedEntityIds.length;
  const projectIdStr = projectId?.toString() ?? undefined;
  const hasPendingChanges = Object.keys(pending).length > 0;

  const canArchive =
    selectedEntityIds.length > 0 &&
    selectedEntityIds.every((id) => {
      const issue = issueMap[id];
      if (!issue) return false;
      const state = getStateById(issue.state_id);
      return state?.group === "completed" || state?.group === "cancelled";
    });

  const archiveLabel = canArchive ? "Archive selected" : "Only completed or canceled work items can be archived";

  const updatePending = (patch: TPendingProperties) => setPending((prev) => ({ ...prev, ...patch }));

  const handleClear = () => {
    clearSelection();
    onClearSelection();
  };

  const handleUpdate = async () => {
    if (!workspaceSlug || !projectIdStr || !hasPendingChanges) return;
    setIsUpdating(true);
    try {
      await bulkUpdateProperties(workspaceSlug.toString(), projectIdStr, {
        issue_ids: selectedEntityIds,
        properties: pending,
      });
      setToast({
        type: "success",
        title: "Updated!",
        message: `${selectedCount} work item${selectedCount > 1 ? "s" : ""} updated successfully.`,
      });
      setPending({});
      clearSelection();
      onClearSelection();
    } catch {
      setToast({ type: "error", title: "Error", message: "Something went wrong. Please try again." });
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <>
      {/* ─── Floating Centered Wide Tray ─────────────────────────────────── */}
      <div
        className={cn(
          "absolute bottom-4 left-1/2 z-[30] w-[calc(100%-4rem)] max-w-full -translate-x-1/2",
          wrapperClassName
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-lg border border-accent-strong bg-surface-1 p-2 shadow-raised-200",
            className
          )}
        >
          {/* ── LEFT: Selection & Quick Actions ─────────────────────────── */}
          <div className="flex shrink-0 items-center gap-2">
            {/* The whole count is the hit area: clicking it clears the selection. */}
            <label className="flex cursor-pointer items-center gap-1.5 transition-opacity hover:opacity-80">
              <Checkbox checked={false} indeterminate onCheckedChange={handleClear} aria-label="Clear selection" />
              <span className="text-body-xs-semibold text-primary">{selectedCount} selected</span>
            </label>

            {/* Vertical Divider */}
            <div className="mx-1 h-5 border-r border-strong" />

            {/* Notification Toggle Action */}
            <Tooltip label={subscriptionLabel}>
              <IconButton
                variant="ghost"
                size="md"
                aria-label={subscriptionLabel}
                icon={<Icon icon={currentIsSubscribed ? UnsubscribeOutline : SubscribeOutline} />}
                onClick={handleToggleSubscription}
              />
            </Tooltip>

            {/* Archive Action */}
            <Tooltip label={archiveLabel}>
              {/* The span keeps the tooltip reachable while the button is disabled. */}
              <span className="inline-flex">
                <IconButton
                  variant="ghost"
                  size="md"
                  aria-label={archiveLabel}
                  icon={<Icon icon={ArchiveOutline} />}
                  disabled={!canArchive}
                  onClick={() => setIsArchiveOpen(true)}
                />
              </span>
            </Tooltip>

            {/* Delete Action */}
            <Tooltip label="Delete selected">
              <IconButton
                variant="ghost"
                size="md"
                aria-label="Delete selected"
                icon={<Icon icon={DeleteOutline} />}
                onClick={() => setIsDeleteOpen(true)}
              />
            </Tooltip>
          </div>

          {/* ── MIDDLE: Property Dropdowns ─────────────────────────────── */}
          <div className="scrollbar-none flex flex-1 items-center gap-2 overflow-x-auto px-1">
            {/* State */}
            {projectIdStr && (
              <StateSelect
                projectId={projectIdStr}
                value={pending.state_id !== undefined ? pending.state_id : (commonStateId ?? null)}
                onChange={(val) => updatePending({ state_id: val })}
                variant="pill-md"
                placeholder={isMixedState ? "State (Mixed)" : "State"}
              />
            )}

            {/* Priority */}
            <PrioritySelect
              value={pending.priority !== undefined ? pending.priority : (commonPriority ?? null)}
              onChange={(val) => updatePending({ priority: val })}
              variant="pill-md"
              placeholder={isMixedPriority ? "Priority (Mixed)" : "Priority"}
            />

            {/* Assignees */}
            {projectIdStr && (
              <MemberSelect
                projectId={projectIdStr}
                value={pending.assignee_ids !== undefined ? pending.assignee_ids : commonAssignees}
                onChange={(val) => updatePending({ assignee_ids: val })}
                multiple
                variant="pill-md"
                showLabel
                placeholder={isMixedAssignees ? "Assignees (Mixed)" : "Assignees"}
              />
            )}

            {/* Labels */}
            {projectIdStr && (
              <LabelSelect
                projectId={projectIdStr}
                value={pending.label_ids !== undefined ? pending.label_ids : commonLabels}
                onChange={(val) => updatePending({ label_ids: val })}
                variant="pill-md"
                placeholder={isMixedLabels ? "Labels (Mixed)" : "Labels"}
              />
            )}

            {/* Cycle */}
            {projectIdStr && (
              <CycleSelect
                projectId={projectIdStr}
                value={pending.cycle_id !== undefined ? pending.cycle_id : (commonCycle ?? null)}
                onChange={(val) => updatePending({ cycle_id: val ?? undefined })}
                variant="pill-md"
                placeholder={isMixedCycle ? "Cycle (Mixed)" : "Cycle"}
              />
            )}

            {/* Module */}
            {projectIdStr && (
              <ModuleSelect
                projectId={projectIdStr}
                value={pending.module_ids !== undefined ? (pending.module_ids ?? []) : commonModules}
                onChange={(val) => updatePending({ module_ids: val })}
                multiple
                variant="pill-md"
                placeholder={isMixedModules ? "Modules (Mixed)" : "Modules"}
              />
            )}

            {/* Start date */}
            <DateSelect
              value={getDate(pending.start_date !== undefined ? pending.start_date : commonStartDate) ?? null}
              onChange={(val) => updatePending({ start_date: val ? renderFormattedPayloadDate(val) : null })}
              variant="pill-md"
              icon={<CalendarOutline />}
              placeholder={isMixedStartDate ? "Start date (Mixed)" : "Start date"}
              weekStartsOn={userProfile?.start_of_the_week}
              clearable
            />

            {/* Due date */}
            <DateSelect
              value={getDate(pending.target_date !== undefined ? pending.target_date : commonTargetDate) ?? null}
              onChange={(val) => updatePending({ target_date: val ? renderFormattedPayloadDate(val) : null })}
              variant="pill-md"
              icon={<CalendarOutline />}
              placeholder={isMixedTargetDate ? "Due date (Mixed)" : "Due date"}
              weekStartsOn={userProfile?.start_of_the_week}
              clearable
            />
          </div>

          {/* ── RIGHT: Update button ───────────────────────────────────── */}
          <div className="flex shrink-0 items-center">
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label="Update"
              onClick={() => void handleUpdate()}
              disabled={!hasPendingChanges || isUpdating}
              loading={isUpdating}
            />
          </div>
        </div>
      </div>

      <BulkDeleteConfirmModal
        isOpen={isDeleteOpen}
        issueIds={selectedEntityIds}
        onClose={() => setIsDeleteOpen(false)}
        onSuccess={() => {
          clearSelection();
          onClearSelection();
        }}
      />

      <BulkArchiveConfirmModal
        isOpen={isArchiveOpen}
        issueIds={selectedEntityIds}
        onClose={() => setIsArchiveOpen(false)}
        onSuccess={() => {
          clearSelection();
          onClearSelection();
        }}
      />
    </>
  );
});
