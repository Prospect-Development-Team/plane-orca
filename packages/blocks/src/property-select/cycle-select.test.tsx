/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TPaginatedResponse } from "@plane/types";
import type { SelectPaginationParams } from "../select/types";
import { CycleSelect } from "./cycle-select";
import type { CycleOption } from "./cycle-select";

const cycles: CycleOption[] = [
  { id: "alpha", name: "Sprint Alpha" },
  { id: "beta", name: "Sprint Beta" },
];

/** One page of the cycles matching the search, as the lite service answers it. */
const getValues = ({ search }: SelectPaginationParams) =>
  Promise.resolve({
    results: cycles.filter((cycle) => cycle.name.toLowerCase().includes((search ?? "").trim().toLowerCase())),
    next_page_results: false,
  } as TPaginatedResponse<CycleOption[]>);

const popup = () => within(document.body);
const search = () => popup().getByRole("combobox", { name: /search cycles/i });

async function openAndType(
  createCycle: { onCreate: (name: string) => Promise<string | null> } | undefined,
  query: string
) {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(
    <CycleSelect
      getValues={getValues}
      value={null}
      onChange={onChange}
      variant="select-md"
      placeholder="Cycle"
      searchPlaceholder="Search cycles"
      createCycle={createCycle}
    />
  );
  await user.click(screen.queryByRole("combobox", { name: "Cycle" }) ?? screen.getByRole("button", { name: "Cycle" }));
  await popup().findByRole("combobox", { name: /search cycles/i });
  await user.type(search(), query);
  return { user, onChange };
}

describe("CycleSelect create from search", () => {
  it("offers a create row for an unknown name, then selects the new cycle and closes", async () => {
    const onCreate = vi.fn().mockResolvedValue("gamma");
    const { user, onChange } = await openAndType({ onCreate }, "Gamma");

    await user.click(await popup().findByRole("option", { name: '+ Add "Gamma" to cycles' }));

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("gamma"));
    expect(onCreate).toHaveBeenCalledExactlyOnceWith("Gamma");
    expect(onChange).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(popup().queryByRole("option")).toBeNull());
  });

  it("creates on Enter", async () => {
    const onCreate = vi.fn().mockResolvedValue("gamma");
    const { user, onChange } = await openAndType({ onCreate }, "Gamma");

    await popup().findByRole("option", { name: '+ Add "Gamma" to cycles' });
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("gamma"));
    expect(onCreate).toHaveBeenCalledExactlyOnceWith("Gamma");
  });

  it("selects nothing when creating failed", async () => {
    const onCreate = vi.fn().mockResolvedValue(null);
    const { user, onChange } = await openAndType({ onCreate }, "Gamma");

    await user.click(await popup().findByRole("option", { name: '+ Add "Gamma" to cycles' }));

    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("offers no create row for the name of a listed cycle", async () => {
    await openAndType({ onCreate: vi.fn() }, "sprint alpha");

    await popup().findByRole("option", { name: "Sprint Alpha" });
    await waitFor(() => expect(popup().queryByRole("option", { name: "Sprint Beta" })).toBeNull());
    expect(popup().queryByRole("option", { name: /\+ Add/ })).toBeNull();
  });

  it("offers no create row without createCycle", async () => {
    await openAndType(undefined, "sprint b");

    await popup().findByRole("option", { name: "Sprint Beta" });
    await waitFor(() => expect(popup().queryByRole("option", { name: "Sprint Alpha" })).toBeNull());
    expect(popup().queryByRole("option", { name: /\+ Add/ })).toBeNull();
  });
});
