import { useEffect, useRef } from 'react';
import { metricLabel, number, value } from './analysis.mts';

export interface Point { label: string; x: number; y: number }

export default function Observations({ points, metric, xLabel, title }: { points: Point[]; metric: string; xLabel: string; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext('2d');
    if (!node || !context || !points.length) return;
    const draw = () => {
      const width = node.clientWidth;
      if (!width) return;
      const height = 190;
      const ratio = window.devicePixelRatio || 1;
      node.width = width * ratio;
      node.height = height * ratio;
      context.scale(ratio, ratio);
      const padding = { left: Math.min(90, width * .32), top: 16, bottom: 28, right: 14 };
      const minY = Math.min(0, ...points.map(point => point.y));
      const maxY = Math.max(...points.map(point => point.y));
      const firstX = Math.min(...points.map(point => point.x));
      const lastX = Math.max(...points.map(point => point.x));
      const x = (n: number) => padding.left + (n - firstX) / (lastX - firstX || 1) * (width - padding.left - padding.right);
      const y = (n: number) => height - padding.bottom - (n - minY) / (maxY - minY || 1) * (height - padding.top - padding.bottom);
      const styles = getComputedStyle(node);
      context.font = '13px system-ui';
      context.fillStyle = styles.getPropertyValue('--muted').trim();
      context.strokeStyle = styles.getPropertyValue('--line').trim();
      for (const tick of new Set([minY, (minY + maxY) / 2, maxY])) {
        context.beginPath(); context.moveTo(padding.left, y(tick)); context.lineTo(width - padding.right, y(tick)); context.stroke();
        context.fillText(value(metric, tick, true), 2, Math.max(12, y(tick) + 3), padding.left - 6);
      }
      context.strokeStyle = styles.getPropertyValue('--accent').trim(); context.lineWidth = 2;
      context.beginPath();
      points.forEach((point, index) => index === 0 ? context.moveTo(x(point.x), y(point.y)) : context.lineTo(x(point.x), y(point.y)));
      context.stroke();
      context.fillStyle = styles.getPropertyValue('--accent').trim();
      points.forEach(point => { context.beginPath(); context.arc(x(point.x), y(point.y), 3.5, 0, Math.PI * 2); context.fill(); });
      context.fillStyle = styles.getPropertyValue('--muted').trim();
      context.fillText(number.format(firstX), padding.left, height - 5);
      const last = number.format(lastX);
      if (firstX !== lastX) context.fillText(last, Math.min(width - context.measureText(last).width - 3, x(lastX)), height - 5);
    };
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    draw();
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { observer.disconnect(); theme.disconnect(); };
  }, [points, metric]);
  if (!points.length) return null;
  return <figure className="observations">
    <figcaption><strong>{title}</strong><span>{metricLabel(metric)} by {xLabel.toLowerCase()}</span></figcaption>
    <canvas ref={canvas} role="img" aria-label={title + '. Recorded values are listed below.'} />
    <div className="table-scroll"><table><thead><tr><th>{xLabel}</th><th>{metricLabel(metric)}</th></tr></thead>
      <tbody>{points.map(point => <tr key={point.label}><th scope="row" title={point.label}>{point.label}</th>
        <td title={value(metric, point.y)}>{value(metric, point.y)}</td></tr>)}</tbody>
    </table></div>
  </figure>;
}

