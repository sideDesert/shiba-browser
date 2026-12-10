import { useEffect, useRef } from "react";

type NormalizedMousePosition = { x: number; y: number };

export type ControlPadInput =
  | { type: "mouse_move_normalized"; data: NormalizedMousePosition }
  | { type: "click_normalized"; data: NormalizedMousePosition & { btn: number } }
  | { type: "scroll_normalized"; data: NormalizedMousePosition & { dx: number; dy: number } }
  | { type: "key_press"; data: { key: string; mod: string[] } };

export function useControlPad(
  onInput?: (input: ControlPadInput) => void,
) {
  const ref = useRef<HTMLDivElement>(null);
  const mousePosition = useRef<NormalizedMousePosition | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !onInput) return;
    let pendingMouseMoveFrameId: number | null = null;

    const positionAt = (event: MouseEvent) => {
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return null;
      return {
        x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
        y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)),
      };
    };

    const updatePosition = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      mousePosition.current = positionAt(event);

      if (mousePosition.current && pendingMouseMoveFrameId === null) {
        pendingMouseMoveFrameId = requestAnimationFrame(() => {
          pendingMouseMoveFrameId = null;
          if (mousePosition.current) {
            onInput({ type: "mouse_move_normalized", data: mousePosition.current });
          }
        });
      }
    };

    function clearPosition() {
      mousePosition.current = null;
      if (pendingMouseMoveFrameId !== null) {
        cancelAnimationFrame(pendingMouseMoveFrameId);
        pendingMouseMoveFrameId = null;
      }
    }

    const focusPad = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button > 2) return;
      if (event.button === 1) event.preventDefault();
      element.focus({ preventScroll: true });
    };

    const click = (event: MouseEvent) => {
      if (event.detail === 0 || event.button > 2) return;
      const position = positionAt(event);
      if (!position) return;
      event.preventDefault();
      clearPosition();
      onInput({ type: "click_normalized", data: { ...position, btn: event.button + 1 } });
    };

    const preventContextMenu = (event: MouseEvent) => event.preventDefault();

    const scroll = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const position = positionAt(event);
      if (!position) return;
      const { deltaMode, deltaX, deltaY } = event;
      const scrollByPage = deltaMode === WheelEvent.DOM_DELTA_PAGE;
      const pixelsPerUnit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1;
      const dx = Math.round(deltaX * (scrollByPage ? element.clientWidth : pixelsPerUnit));
      const dy = Math.round(deltaY * (scrollByPage ? element.clientHeight : pixelsPerUnit));
      event.preventDefault();
      if (dx === 0 && dy === 0) return;
      clearPosition();
      onInput({ type: "scroll_normalized", data: { ...position, dx, dy } });
    };

    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        element.blur();
        return;
      }
      if (event.isComposing || ["Alt", "AltGraph", "Control", "Dead", "Meta", "Shift", "Unidentified"].includes(event.key)) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && ["=", "+", "-", "0"].includes(event.key)) {
        event.preventDefault();
        const key = event.key === "+" ? "=" : event.key;
        onInput({ type: "key_press", data: { key, mod: ["Control"] } });
        return;
      }
      const modifiers = [];
      if (event.ctrlKey) modifiers.push("Control");
      if (event.altKey) modifiers.push("Alt");
      if (event.metaKey) modifiers.push("Meta");
      if (event.shiftKey && (modifiers.length || [...event.key].length !== 1)) modifiers.push("Shift");
      event.preventDefault();
      onInput({ type: "key_press", data: { key: event.key, mod: modifiers } });
    };

    element.addEventListener("pointerenter", updatePosition);
    element.addEventListener("pointermove", updatePosition);
    element.addEventListener("pointerleave", clearPosition);
    element.addEventListener("pointerdown", focusPad);
    element.addEventListener("click", click);
    element.addEventListener("auxclick", click);
    element.addEventListener("contextmenu", preventContextMenu);
    element.addEventListener("wheel", scroll, { passive: false });
    element.addEventListener("keydown", keyDown);
    return () => {
      element.removeEventListener("pointerenter", updatePosition);
      element.removeEventListener("pointermove", updatePosition);
      element.removeEventListener("pointerleave", clearPosition);
      element.removeEventListener("pointerdown", focusPad);
      element.removeEventListener("click", click);
      element.removeEventListener("auxclick", click);
      element.removeEventListener("contextmenu", preventContextMenu);
      element.removeEventListener("wheel", scroll);
      element.removeEventListener("keydown", keyDown);
      clearPosition();
    };
  }, [onInput]);

  return { ref, mousePosition };
}
