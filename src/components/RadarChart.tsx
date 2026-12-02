import type { Attribute } from "../types";

/** Spider chart of attribute levels (fractional, so it grows smoothly). */
export function RadarChart({
  attributes,
  values,
  size = 320,
}: {
  attributes: Attribute[];
  values: number[];
  size?: number;
}) {
  const n = attributes.length;
  if (n < 3) {
    return <p className="muted center">Add at least 3 attributes in Settings to see the radar chart.</p>;
  }
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 56;
  const top = Math.max(5, Math.ceil(Math.max(...values)));
  const rings = 5;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, f: number) => [cx + Math.cos(angle(i)) * r * f, cy + Math.sin(angle(i)) * r * f];
  const poly = (f: (i: number) => number) =>
    attributes.map((_, i) => pt(i, f(i)).map((v) => v.toFixed(1)).join(",")).join(" ");

  return (
    <svg className="radar" viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size }}>
      {Array.from({ length: rings }, (_, k) => (
        <polygon key={k} points={poly(() => (k + 1) / rings)} className="radar-ring" />
      ))}
      {attributes.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className="radar-axis" />;
      })}
      <polygon points={poly((i) => Math.min(1, values[i] / top))} className="radar-shape" />
      {attributes.map((a, i) => {
        const [x, y] = pt(i, Math.min(1, values[i] / top));
        return <circle key={a.id} cx={x} cy={y} r={4} fill={a.color} />;
      })}
      {attributes.map((a, i) => {
        const [x, y] = pt(i, 1.2);
        const c = Math.cos(angle(i));
        const anchor = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end";
        return (
          <text key={a.id} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" className="radar-label">
            <tspan fill={a.color}>{a.icon}</tspan> {a.name}
            <tspan x={x} dy="1.25em" className="radar-sub">
              Lv {Math.floor(values[i])}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}
