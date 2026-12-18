import type { ReactNode } from "react";
import { useControlPad, type ControlPadInput } from "./use-control-pad";

export function ControlPad({
  aspectRatio,
  children,
  onInput,
}: {
  aspectRatio: number | null;
  children: ReactNode;
  onInput?: (input: ControlPadInput) => void;
}) {
  const inputEnabled = Boolean(aspectRatio && onInput);
  const { ref } = useControlPad(inputEnabled ? onInput : undefined);
  return (
    <div
      ref={ref}
      tabIndex={inputEnabled ? 0 : undefined}
      role={inputEnabled ? "group" : undefined}
      aria-label={inputEnabled ? "Shared browser controls. Escape goes to the shared browser. Shift+Escape releases keyboard focus." : undefined}
      className="relative focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--text) [&>video]:absolute [&>video]:inset-0 [&>video]:size-full [&>video]:object-contain"
      style={
        aspectRatio
          ? { width: `min(100cqw, ${100 * aspectRatio}cqh)`, aspectRatio, touchAction: inputEnabled ? "pinch-zoom" : undefined }
          : { width: "100%", height: "100%" }
      }
    >
      {children}
    </div>
  );
}
