"use client";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import type { EntitySeries } from "./ratings-chart";

/** Multi-select of drivers or teams. The trigger shows only how many are selected. */
export function EntityMultiSelect({
  items,
  noun,
  value,
  onChange,
}: {
  items: EntitySeries[];
  noun: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const byId = new Map(items.map((d) => [d.id, d]));
  const selected = value.map((id) => byId.get(id)).filter((d): d is EntitySeries => !!d);

  return (
    <div className="flex items-center gap-2">
      <Combobox
        multiple
        items={items}
        value={selected}
        onValueChange={(next: EntitySeries[]) => onChange(next.map((d) => d.id))}
        itemToStringLabel={(d: EntitySeries) => d.name}
        itemToStringValue={(d: EntitySeries) => d.id}
        isItemEqualToValue={(a: EntitySeries, b: EntitySeries) => a.id === b.id}
      >
        <ComboboxTrigger render={<Button variant="outline" className="w-56 justify-between font-normal" />}>
          {selected.length === 0 ? `All ${noun}s` : `${selected.length} of ${items.length} selected`}
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxInput showTrigger={false} placeholder={`Search ${noun}s`} />
          <ComboboxEmpty>{`No ${noun}s found.`}</ComboboxEmpty>
          <ComboboxList>
            {(d: EntitySeries) => (
              <ComboboxItem key={d.id} value={d}>
                <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: d.color }} />
                <span className="flex-1">{d.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{d.final.toFixed(0)}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {selected.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onChange([])}>
          Show all
        </Button>
      )}
    </div>
  );
}
