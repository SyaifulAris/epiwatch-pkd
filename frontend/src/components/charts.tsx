import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export const PALETTE = ['#0f766e', '#2563eb', '#d97706', '#7c3aed', '#dc2626', '#64748b', '#0891b2', '#65a30d'];
const AXIS = { fontSize: 11, fill: '#94a3b8' };
const GRID = '#94a3b833';
const TIP = { contentStyle: { borderRadius: 8, fontSize: 12, border: '1px solid #e2e8f0' }, cursor: { fill: '#94a3b822' } };

export function BarSimple({ data, x = 'label', y = 'count', height = 240, horizontal = false, color = PALETTE[0], name = 'Bilangan' }: { data: Record<string, unknown>[]; x?: string; y?: string; height?: number; horizontal?: boolean; color?: string; name?: string }) {
  if (horizontal) {
    return (
      <ResponsiveContainer width="100%" height={Math.max(height, data.length * 26 + 30)}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" tick={AXIS} allowDecimals={false} />
          <YAxis type="category" dataKey={x} tick={AXIS} width={130} interval={0} />
          <Tooltip {...TIP} />
          <Bar isAnimationActive={false} dataKey={y} name={name} fill={color} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} interval={0} angle={data.length > 6 ? -30 : 0} textAnchor={data.length > 6 ? 'end' : 'middle'} height={data.length > 6 ? 56 : 28} />
        <YAxis tick={AXIS} allowDecimals={false} />
        <Tooltip {...TIP} />
        <Bar isAnimationActive={false} dataKey={y} name={name} fill={color} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({ data, x = 'date', height = 240, labels }: { data: Record<string, unknown>[]; x?: string; height?: number; labels: { count: string; baseline?: string; rolling?: string } }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} minTickGap={12} />
        <YAxis tick={AXIS} allowDecimals={false} />
        <Tooltip {...TIP} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar isAnimationActive={false} dataKey="count" name={labels.count} fill="#2563eb" radius={[3, 3, 0, 0]} />
        {labels.rolling && <Line isAnimationActive={false} type="monotone" dataKey="rolling7" name={labels.rolling} stroke="#d97706" strokeWidth={2} dot={false} />}
        {labels.baseline && <Line isAnimationActive={false} type="monotone" dataKey="baseline" name={labels.baseline} stroke="#0f766e" strokeWidth={2} strokeDasharray="5 4" dot={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function StackedBars({ data, keys, x, height = 260 }: { data: Record<string, unknown>[]; keys: { key: string; label: string }[]; x: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} minTickGap={8} />
        <YAxis tick={AXIS} allowDecimals={false} />
        <Tooltip {...TIP} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {keys.map((k, i) => <Bar isAnimationActive={false} key={k.key} dataKey={k.key} name={k.label} stackId="a" fill={PALETTE[i % PALETTE.length]} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function LineMulti({ data, lines, x, height = 240, unit }: { data: Record<string, unknown>[]; lines: { key: string; label: string; color?: string; dashed?: boolean }[]; x: string; height?: number; unit?: string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} />
        <YAxis tick={AXIS} unit={unit} />
        <Tooltip {...TIP} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {lines.map((l, i) => <Line isAnimationActive={false} key={l.key} type="monotone" dataKey={l.key} name={l.label} stroke={l.color ?? PALETTE[i]} strokeWidth={2} strokeDasharray={l.dashed ? '5 4' : undefined} connectNulls dot={{ r: 2 }} />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function GroupedBars({ data, keys, x, height = 240 }: { data: Record<string, unknown>[]; keys: { key: string; label: string; color?: string }[]; x: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} />
        <YAxis tick={AXIS} allowDecimals={false} />
        <Tooltip {...TIP} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {keys.map((k, i) => <Bar isAnimationActive={false} key={k.key} dataKey={k.key} name={k.label} fill={k.color ?? PALETTE[i]} radius={[3, 3, 0, 0]} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}
