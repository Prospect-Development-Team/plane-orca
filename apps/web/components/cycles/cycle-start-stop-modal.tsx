/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Orca Custom: CycleStartStopModal
 * @description A single shared confirmation modal for both "Start Cycle" and "End Cycle" actions.
 * When ending a cycle that still has incomplete work items, an amber warning callout is shown
 * to notify the user that those items will not be auto-completed.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Banner } from "@makeplane/propel/components/banner";
import { Button } from "@makeplane/propel/components/button";
import { Checkbox } from "@makeplane/propel/components/checkbox";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { ICycle } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
// hooks
import { useCycle } from "@/hooks/store/use-cycle";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useTimeZoneConverter } from "@/hooks/use-timezone-converter";

type TMode = "start" | "end";

type Props = {
  /** Whether the modal is open */
  isOpen: boolean;
  /** "start" = Start Cycle; "end" = End Cycle */
  mode: TMode;
  /** Full cycle details, used for the name and incomplete items count */
  cycleDetails: ICycle;
  workspaceSlug: string;
  projectId: string;
  /** Callback to close the modal */
  handleClose: () => void;
};

const MODAL_COPY: Record<TMode, { title: string; primaryDefault: string; primaryLoading: string }> = {
  start: {
    title: "Start cycle",
    primaryDefault: "Start cycle",
    primaryLoading: "Starting…",
  },
  end: {
    title: "Complete cycle",
    primaryDefault: "Complete cycle",
    primaryLoading: "Completing…",
  },
};

/** Option row of the modal: a checkbox with a title and a line that says what it does. */
const renderOption = (
  id: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
  title: string,
  detail: string
) => (
  <div className="flex items-start gap-2.5 rounded-md border border-subtle bg-layer-1 p-3">
    <Checkbox id={id} checked={checked} onCheckedChange={onChange} />
    <label htmlFor={id} className="cursor-pointer select-none">
      <span className="block text-body-xs-medium text-primary">{title}</span>
      <span className="mt-0.5 block text-caption-md-regular text-secondary">{detail}</span>
    </label>
  </div>
);

export const CycleStartStopModal = observer(function CycleStartStopModal(props: Props) {
  const { isOpen, mode, cycleDetails, workspaceSlug, projectId, handleClose } = props;
  // plane hooks
  const { t } = useTranslation();
  // state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [setInProgress, setSetInProgress] = useState<boolean>(true);
  const [markCompleted, setMarkCompleted] = useState<boolean>(true);
  // store
  const { startCycle, endCycle } = useCycle();
  const { getProjectStates } = useProjectState();
  const projectStates = getProjectStates(projectId);
  const hasInProgressState = projectStates?.some((s) => s.group === "started");
  const hasCompletedState = projectStates?.some((s) => s.group === "completed");
  // timezone converter
  const { renderFormattedDateInUserTimezone } = useTimeZoneConverter(projectId);

  const copy = MODAL_COPY[mode];
  const formattedDate =
    renderFormattedDateInUserTimezone(new Date().toISOString()) || renderFormattedDate(new Date()) || "today";

  const description =
    mode === "start" ? (
      <>
        This will set <span className="text-body-xs-medium text-primary">{formattedDate}</span> as the start date and
        move the cycle to active.
      </>
    ) : (
      <>
        This will set <span className="text-body-xs-medium text-primary">{formattedDate}</span> as the end date and mark
        the cycle as completed.
      </>
    );

  /**
   * Number of work items that are not yet done (not completed or cancelled).
   * Used to show the warning callout when ending a cycle.
   */
  const incompleteCount =
    (cycleDetails.total_issues ?? 0) - ((cycleDetails.completed_issues ?? 0) + (cycleDetails.cancelled_issues ?? 0));

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      if (mode === "start") {
        const willUpdateState = setInProgress && Boolean(hasInProgressState);
        await startCycle(workspaceSlug, projectId, cycleDetails.id, { set_in_progress: willUpdateState });
        setToast({
          type: "success",
          title: "Cycle started",
          message: willUpdateState
            ? `"${cycleDetails.name}" is now active and unstarted issues were moved to In Progress.`
            : `"${cycleDetails.name}" is now active.`,
        });
      } else {
        const willMarkCompleted = markCompleted && Boolean(hasCompletedState) && incompleteCount > 0;
        await endCycle(workspaceSlug, projectId, cycleDetails.id, { mark_completed: willMarkCompleted });
        setToast({
          type: "success",
          title: "Cycle completed",
          message: willMarkCompleted
            ? `"${cycleDetails.name}" has been marked as completed and incomplete issues were moved to Completed.`
            : `"${cycleDetails.name}" has been marked as completed.`,
        });
      }
      handleClose();
    } catch {
      setToast({
        type: "error",
        title: "Something went wrong",
        message: "Please try again later.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const incompleteLabel = `${incompleteCount} ${incompleteCount === 1 ? "work item" : "work items"}`;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) handleClose();
      }}
    >
      <DialogContent size="sm">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{copy.title}</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody tabIndex={0}>
            <div className="flex flex-col gap-3">
              <p className="text-body-xs-regular text-secondary">
                Are you sure you want to {mode === "start" ? "start" : "end"}{" "}
                <span className="text-body-xs-medium break-words text-primary">"{cycleDetails.name}"</span>?{" "}
                {description}
              </p>

              {/* Option to move unstarted items to In Progress when starting a cycle */}
              {mode === "start" &&
                (hasInProgressState ? (
                  renderOption(
                    "set_in_progress",
                    setInProgress,
                    setSetInProgress,
                    "Move unstarted work items to In Progress",
                    "All backlog and unstarted work items in this cycle will automatically move to the In Progress state."
                  )
                ) : (
                  <Banner
                    placement="inline"
                    variant="warning"
                    title='No "In Progress" state found.'
                    description="Work items in this cycle will remain in their current state when started."
                  />
                ))}

              {/* Option to mark incomplete items as Completed when ending a cycle */}
              {mode === "end" &&
                incompleteCount > 0 &&
                (hasCompletedState ? (
                  renderOption(
                    "mark_completed",
                    markCompleted,
                    setMarkCompleted,
                    "Mark all incomplete work items as Completed",
                    `${incompleteLabel} not yet done in this cycle will automatically move to the Completed state.`
                  )
                ) : (
                  <Banner
                    placement="inline"
                    variant="warning"
                    title={`${incompleteLabel} not yet done.`}
                    description='No "Completed" state found in this project to update them automatically.'
                  />
                ))}
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            onClick={handleClose}
            disabled={isSubmitting}
            label={t("cancel")}
          />
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            onClick={() => void handleSubmit()}
            loading={isSubmitting}
            label={isSubmitting ? copy.primaryLoading : copy.primaryDefault}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
});
