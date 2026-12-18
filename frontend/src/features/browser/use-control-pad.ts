import { useEffect, useRef } from "react";

type NormalizedMousePosition = { x: number; y: number };
type ScrollDelta = NormalizedMousePosition & { dx: number; dy: number };

export type ControlPadInput =
  | { type: "mouse_move_normalized"; data: NormalizedMousePosition }
  | { type: "mouse_down_normalized" | "mouse_up_normalized" | "click_normalized"; data: NormalizedMousePosition & { btn: number } }
  | { type: "scroll_normalized"; data: ScrollDelta }
  | { type: "key_press"; data: { key: string; mod: string[] } }
  | { type: "clipboard_copy" }
  | { type: "clipboard_paste"; data: { text: string } };

export function useControlPad(
  onInput?: (input: ControlPadInput) => void,
) {
  const ref = useRef<HTMLDivElement>(null);
  const mousePosition = useRef<NormalizedMousePosition | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !onInput) return;
    let pendingMouseMoveFrameId: number | null = null;
    let pendingScrollFrameId: number | null = null;
    let pendingScroll: ScrollDelta | null = null;

    let contact: PointerEvent | null = null;
    let scrolling = false;
    let pressed: { id: number; btn: number; position: NormalizedMousePosition } | null = null;

    const positionAt = (event: MouseEvent) => {
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return null;
      return {
        x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
        y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)),
      };
    };

    const updatePosition = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        if (event.type === "pointermove") moveContact(event);
        return;
      }
      mousePosition.current = positionAt(event);

      if (pressed && mousePosition.current) pressed.position = mousePosition.current;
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

    const press = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        contact = event.isPrimary && event.button === 0 ? event : null;
        scrolling = false;
        return;
      }
      if (event.button > 2 || pressed) return;
      const position = positionAt(event);
      if (!position) return;
      event.preventDefault();
      clearPosition();
      element.focus({ preventScroll: true });
      element.setPointerCapture(event.pointerId);
      pressed = { id: event.pointerId, btn: event.button + 1, position };
      onInput({ type: "mouse_down_normalized", data: { ...position, btn: pressed.btn } });
    };

    const release = (event?: PointerEvent) => {
      if (contact && (!event || contact.pointerId === event.pointerId)) {
        if (event?.type === "pointerup") {
          moveContact(event);
          const position = positionAt(event);
          if (!scrolling && position) onInput({ type: "click_normalized", data: { ...position, btn: 1 } });
        }
        contact = null;
      }
      if (!pressed || (event && event.pointerId !== pressed.id)) return;
      const { id, btn, position } = pressed;
      pressed = null;
      clearPosition();
      const end = event && event.type === "pointerup" ? positionAt(event) : null;
      onInput({ type: "mouse_up_normalized", data: { ...(end ?? position), btn } });
      if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
    };
    const releaseOnBlur = () => release();

    function moveContact(event: PointerEvent) {
      if (!contact || event.pointerId !== contact.pointerId) return;
      const dx = contact.clientX - event.clientX;
      const dy = contact.clientY - event.clientY;
      // Ignore finger jitter until the gesture becomes a swipe.
      if (!scrolling && Math.hypot(dx, dy) < 8) return;
      scrolling = true;
      contact = event;
      const position = positionAt(event);
      if (position) queueScroll(position, dx, dy);
    }

    const preventContextMenu = (event: MouseEvent) => event.preventDefault();

    const sendScroll = () => {
      pendingScrollFrameId = null;
      const batch = pendingScroll;
      pendingScroll = null;
      if (batch && (batch.dx !== 0 || batch.dy !== 0)) {
        onInput({ type: "scroll_normalized", data: batch });
      }
    };

    const scroll = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const position = positionAt(event);
      if (!position) return;
      const { deltaMode, deltaX, deltaY } = event;
      const scrollByPage = deltaMode === WheelEvent.DOM_DELTA_PAGE;
      const pixelsPerUnit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1;
      const dx = deltaX * (scrollByPage ? element.clientWidth : pixelsPerUnit);
      const dy = deltaY * (scrollByPage ? element.clientHeight : pixelsPerUnit);
      event.preventDefault();
      queueScroll(position, dx, dy);
    };

    function queueScroll(position: NormalizedMousePosition, dx: number, dy: number) {
      if (dx === 0 && dy === 0) return;
      clearPosition();
      pendingScroll = {
        ...position,
        dx: pendingScroll ? pendingScroll.dx + dx : dx,
        dy: pendingScroll ? pendingScroll.dy + dy : dy,
      };
      if (pendingScrollFrameId === null) {
        pendingScrollFrameId = requestAnimationFrame(sendScroll);
      }
    }

    const keyboard = (navigator as Navigator & {
      keyboard?: { lock(keys: string[]): Promise<void>; unlock(): void };
    }).keyboard;
    let lockRequested = false;
    const syncKeyboard = () => {
      if (document.fullscreenElement && document.fullscreenElement.contains(element) && document.activeElement === element) {
        if (keyboard && !lockRequested) {
          lockRequested = true;
          void keyboard.lock(["Escape"]).catch(() => {});
        }
      } else if (keyboard && lockRequested) {
        keyboard.unlock();
        lockRequested = false;
      }
    };

    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        element.blur();
        return;
      }
      if (event.isComposing || ["Alt", "AltGraph", "Control", "Dead", "Meta", "Shift", "Unidentified"].includes(event.key)) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase();
        if (key === "v") return;
        if (key === "c") {
          event.preventDefault();
          if (!event.repeat) onInput({ type: "clipboard_copy" });
          return;
        }
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && ["=", "+", "-", "0"].includes(event.key)) {
        event.preventDefault();
        const key = event.key === "+" ? "=" : event.key;
        onInput({ type: "key_press", data: { key, mod: ["Control"] } });
        return;
      }
      if (event.key === "Escape") event.stopPropagation();
      const modifiers = [];
      if (event.ctrlKey) modifiers.push("Control");
      if (event.altKey) modifiers.push("Alt");
      if (event.metaKey) modifiers.push("Meta");
      if (event.shiftKey && (modifiers.length || [...event.key].length !== 1)) modifiers.push("Shift");
      event.preventDefault();
      onInput({ type: "key_press", data: { key: event.key, mod: modifiers } });
    };

    const paste = (event: ClipboardEvent) => {
      event.preventDefault();
      const text = event.clipboardData && event.clipboardData.getData("text/plain");
      if (text) onInput({ type: "clipboard_paste", data: { text } });
    };

    syncKeyboard();
    document.addEventListener("fullscreenchange", syncKeyboard);
    element.addEventListener("focus", syncKeyboard);
    element.addEventListener("blur", syncKeyboard);
    element.addEventListener("pointerenter", updatePosition);
    element.addEventListener("pointermove", updatePosition);
    element.addEventListener("pointerleave", clearPosition);
    element.addEventListener("pointerdown", press);
    element.addEventListener("pointerup", release);
    element.addEventListener("pointercancel", release);
    element.addEventListener("lostpointercapture", release);
    element.addEventListener("blur", releaseOnBlur);
    window.addEventListener("blur", releaseOnBlur);
    element.addEventListener("contextmenu", preventContextMenu);
    element.addEventListener("wheel", scroll, { passive: false });
    element.addEventListener("keydown", keyDown);
    element.addEventListener("paste", paste);
    return () => {
      if (pendingScrollFrameId !== null) cancelAnimationFrame(pendingScrollFrameId);
      release();
      document.removeEventListener("fullscreenchange", syncKeyboard);
      element.removeEventListener("focus", syncKeyboard);
      element.removeEventListener("blur", syncKeyboard);
      if (keyboard && lockRequested) keyboard.unlock();
      element.removeEventListener("pointerenter", updatePosition);
      element.removeEventListener("pointermove", updatePosition);
      element.removeEventListener("pointerleave", clearPosition);
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointerup", release);
      element.removeEventListener("pointercancel", release);
      element.removeEventListener("lostpointercapture", release);
      element.removeEventListener("blur", releaseOnBlur);
      window.removeEventListener("blur", releaseOnBlur);
      element.removeEventListener("contextmenu", preventContextMenu);
      element.removeEventListener("wheel", scroll);
      element.removeEventListener("keydown", keyDown);
      element.removeEventListener("paste", paste);
      clearPosition();
    };
  }, [onInput]);

  return { ref, mousePosition };
}
