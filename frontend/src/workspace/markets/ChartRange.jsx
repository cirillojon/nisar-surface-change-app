import { useRef } from "react";

// A native range may emit input on contact, before the browser chooses a scroll.
// Keep its keyboard and mouse behavior. Commit a touch only on deliberate release.
export default function ChartRange({
  at,
  preview,
  commit,
  onPointerDown,
  onPointerMove,
  onPointerLeave,
  onClick,
  ...props
}) {
  const touch = useRef(null);
  const index = (e) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - left) / width));
    return at ? at(fraction) : Math.round(fraction * props.max);
  };
  function cancel() {
    if (!touch.current) return;
    touch.current = null;
    preview?.(null);
  }
  return (
    <input
      {...props}
      type="range"
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return onPointerDown?.(e);
        if (!e.isPrimary) return cancel();
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") return onPointerMove?.(e);
        const start = touch.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = Math.abs(e.clientX - start.x),
          dy = Math.abs(e.clientY - start.y);
        if (!start.dragging) {
          if (Math.max(dx, dy) < 7) return;
          if (dy >= dx) return cancel();
          start.dragging = true;
        }
        preview?.(index(e));
      }}
      onPointerUp={(e) => {
        const start = touch.current;
        if (!start || start.id !== e.pointerId) return;
        cancel();
        if (start.dragging || Math.abs(e.clientY - start.y) < 7) commit(index(e));
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") onPointerLeave?.(e);
      }}
      onClick={(e) => {
        if (e.nativeEvent.pointerType !== "touch" && e.nativeEvent.pointerType !== "pen") onClick?.(e);
      }}
      onChange={(e) => {
        if (!touch.current) commit(Number(e.currentTarget.value));
      }}
    />
  );
}
