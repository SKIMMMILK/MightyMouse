// Small controls of the settings panel: dropdowns, sliders with tick marks.
import { DropdownItem, SliderField } from "@decky/ui";
import { ComponentProps, createElement, FC, ReactNode } from "react";

// Steam's dropdown row puts the label on the left and the chosen option on the right, which cuts
// long option names off in the narrow Quick Access panel. This wrapper puts the dropdown BELOW its
// label at full width instead, and is used for every dropdown in the panel. The layout props are
// passed through an untyped call so that, should a Steam/Decky version lack one, it is simply
// ignored instead of breaking the build.
export const BelowDropdown: FC<ComponentProps<typeof DropdownItem>> = (props) =>
  createElement(DropdownItem as unknown as FC<Record<string, unknown>>, {
    ...(props as unknown as Record<string, unknown>),
    layout: "below",
    childrenContainerWidth: "max",
  });

// A slider with a "Default" mark, so a usual spot can be found again without eyeballing it (Steam also
// offers its reset-to-default action for it). Steam spaces its marks evenly from the lowest to the
// highest value, so they are laid out at the widest even spacing that lands on the default. With
// allTicks the tick marks and the "Default" label show; otherwise Steam's own option turns the tick
// marks off (with 51 of them, the one under the default could not be lined up) and the label is left
// empty (its text could not be lined up either), keeping the marker above and the reset to default.
function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export const TickSlider: FC<ComponentProps<typeof SliderField> & { tick: number; allTicks?: boolean; bottomSeparator?: string }> = ({
  tick,
  allTicks,
  ...props
}) => {
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  // (at most 200 marks: on a long slider the default's mark is then within half a percent of its exact spot)
  const spacing = Math.max(gcd(tick - min, max - min) || max - min || 1, (max - min) / 200);
  return (
    <SliderField
      {...props}
      {...({
        notchCount: Math.round((max - min) / spacing) + 1,
        notchTicksVisible: !!allTicks,
        notchLabels: [{ notchIndex: Math.round((tick - min) / spacing), label: allTicks ? "Default" : "", value: tick }],
        resetValue: tick,
      } as {})}
    />
  );
};

// "Add ..." buttons: a plus in a circle before the text (like Remove This Dock's cross in a circle).
export const WithPlus: FC<{ children: ReactNode }> = ({ children }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" aria-hidden="true" style={{ flex: "none" }}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
    {children}
  </span>
);
