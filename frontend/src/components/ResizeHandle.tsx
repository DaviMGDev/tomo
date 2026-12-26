import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface ResizeHandleProps {
  label: string;
  side: 'left' | 'right';
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  onChange: (next: number) => void;
}

const KEY_STEP = 16;

export function ResizeHandle({
  label,
  side,
  value,
  min,
  max,
  defaultValue,
  onChange,
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));

  const handlePointerDown = (ev: PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    dragStartRef.current = { startX: ev.clientX, startWidth: value };
    setDragging(true);
  };

  const handlePointerMove = (ev: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = ev.clientX - start.startX;
    const delta = side === 'left' ? dx : -dx;
    onChange(clamp(start.startWidth + delta));
  };

  const stopDragging = (ev: PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setDragging(false);
    try {
      ev.currentTarget.releasePointerCapture?.(ev.pointerId);
    } catch {
      // Ignora se a captura já foi encerrada pelo navegador.
    }
  };

  const handleKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    const grow = side === 'left' ? 'ArrowRight' : 'ArrowLeft';
    const shrink = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
    if (ev.key === grow) {
      ev.preventDefault();
      onChange(clamp(value + KEY_STEP));
    } else if (ev.key === shrink) {
      ev.preventDefault();
      onChange(clamp(value - KEY_STEP));
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      onChange(defaultValue);
    }
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      data-dragging={dragging ? 'true' : undefined}
      className="tomo-resize-handle"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onLostPointerCapture={stopDragging}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => onChange(defaultValue)}
    />
  );
}
