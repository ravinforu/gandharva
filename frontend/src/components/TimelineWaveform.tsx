import { useEffect, useMemo, useRef } from "react";

type Selection = {
  start: number;
  end: number;
} | null;

type Props = {
  points: number[];
  durationSec: number;
  currentTimeSec: number;
  zoom: number;
  selection: Selection;
  onSeek: (timeSec: number) => void;
  onSelectionChange: (selection: Selection) => void;
  height?: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function TimelineWaveform({
  points,
  durationSec,
  currentTimeSec,
  zoom,
  selection,
  onSeek,
  onSelectionChange,
  height = 180,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStartRef = useRef<number | null>(null);

  const { visibleStart, visibleCount } = useMemo(() => {
    const safeZoom = Math.max(1, zoom);
    const count = Math.max(8, Math.floor(points.length / safeZoom));
    const currentIndex = durationSec > 0 ? Math.floor((currentTimeSec / durationSec) * points.length) : 0;
    const start = clamp(currentIndex - Math.floor(count / 2), 0, Math.max(0, points.length - count));
    return { visibleStart: start, visibleCount: count };
  }, [points.length, zoom, durationSec, currentTimeSec]);

  function xToTimeSec(clientX: number): number {
    const canvas = canvasRef.current;
    if (!canvas || points.length === 0 || durationSec <= 0) return 0;
    const rect = canvas.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const pointIndex = visibleStart + ratio * visibleCount;
    return clamp((pointIndex / points.length) * durationSec, 0, durationSec);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#090e16";
    ctx.fillRect(0, 0, width, height);

    if (points.length === 0) return;

    const midY = height / 2;
    const windowPoints = points.slice(visibleStart, visibleStart + visibleCount);
    const step = width / Math.max(1, windowPoints.length - 1);

    ctx.strokeStyle = "#19c6a3";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < windowPoints.length; i += 1) {
      const x = i * step;
      const y = midY - windowPoints[i] * (height * 0.43);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    if (selection && durationSec > 0) {
      const startIndex = (selection.start / durationSec) * points.length;
      const endIndex = (selection.end / durationSec) * points.length;
      const startX = ((startIndex - visibleStart) / visibleCount) * width;
      const endX = ((endIndex - visibleStart) / visibleCount) * width;
      const left = Math.max(0, Math.min(startX, endX));
      const right = Math.min(width, Math.max(startX, endX));
      if (right > left) {
        ctx.fillStyle = "rgba(255, 138, 61, 0.25)";
        ctx.fillRect(left, 0, right - left, height);
      }
    }

    if (durationSec > 0) {
      const playIndex = (currentTimeSec / durationSec) * points.length;
      const playX = ((playIndex - visibleStart) / visibleCount) * width;
      if (playX >= 0 && playX <= width) {
        ctx.strokeStyle = "#ff8a3d";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(playX, 0);
        ctx.lineTo(playX, height);
        ctx.stroke();
      }
    }
  }, [points, visibleStart, visibleCount, height, durationSec, currentTimeSec, selection]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full cursor-crosshair rounded border border-slate-700"
      style={{ height }}
      onClick={(e) => onSeek(xToTimeSec(e.clientX))}
      onMouseDown={(e) => {
        dragStartRef.current = xToTimeSec(e.clientX);
      }}
      onMouseMove={(e) => {
        if (dragStartRef.current === null) return;
        const end = xToTimeSec(e.clientX);
        onSelectionChange({ start: Math.min(dragStartRef.current, end), end: Math.max(dragStartRef.current, end) });
      }}
      onMouseUp={(e) => {
        if (dragStartRef.current === null) return;
        const end = xToTimeSec(e.clientX);
        const start = dragStartRef.current;
        if (Math.abs(end - start) < 0.08) {
          onSelectionChange(null);
        } else {
          onSelectionChange({ start: Math.min(start, end), end: Math.max(start, end) });
        }
        dragStartRef.current = null;
      }}
      onMouseLeave={() => {
        dragStartRef.current = null;
      }}
    />
  );
}
