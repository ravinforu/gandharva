import { useEffect, useRef } from "react";

type Props = {
	points: number[];
	height?: number;
};

export function WaveformCanvas({ points, height = 160 }: Props) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
		ctx.fillStyle = "#0b1220";
		ctx.fillRect(0, 0, width, height);

		if (points.length === 0) return;

		const midY = height / 2;
		const step = width / points.length;
		ctx.strokeStyle = "#19c6a3";
		ctx.lineWidth = 1;
		ctx.beginPath();

		for (let i = 0; i < points.length; i += 1) {
			const x = i * step;
			const y = midY - points[i] * (height * 0.45);
			if (i === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();

		ctx.strokeStyle = "#334155";
		ctx.beginPath();
		ctx.moveTo(0, midY);
		ctx.lineTo(width, midY);
		ctx.stroke();
	}, [points, height]);

	return <canvas ref={canvasRef} className="w-full rounded border border-slate-700" style={{ height }} />;
}
