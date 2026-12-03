/** Hand-rolled SVG charts (react-native-svg works on iOS, Android and the web). */
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { C } from '../theme';
import { T } from './ui';

let gid = 0;
const uid = (p: string) => `${p}${++gid}`;

/** Three concentric activity rings: move, exercise, steps. Values above the goal close the ring. */
export function ActivityRings({ values, size = 150, stroke = 16 }: { values: { value: number; goal: number; colors: [string, string] }[]; size?: number; stroke?: number }) {
  const ids = values.map(() => uid('ring'));
  const cx = size / 2;
  return (
    <Svg width={size} height={size}>
      <Defs>
        {values.map((v, i) => (
          <LinearGradient key={ids[i]} id={ids[i]} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={v.colors[0]} />
            <Stop offset="1" stopColor={v.colors[1]} />
          </LinearGradient>
        ))}
      </Defs>
      {values.map((v, i) => {
        const r = cx - stroke / 2 - i * (stroke + 4);
        const len = 2 * Math.PI * r;
        const frac = v.goal ? Math.min(v.value / v.goal, 1) : 0;
        return (
          <G key={i}>
            <Circle cx={cx} cy={cx} r={r} stroke={v.colors[0]} strokeOpacity={0.16} strokeWidth={stroke} fill="none" />
            <Circle cx={cx} cy={cx} r={r} stroke={`url(#${ids[i]})`} strokeWidth={stroke} fill="none" strokeLinecap="round"
              strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - frac)} transform={`rotate(-90 ${cx} ${cx})`} />
          </G>
        );
      })}
    </Svg>
  );
}

/** Vertical rounded bars; the highlighted bar (e.g. today) gets the full gradient. */
export function Bars({ values, labels, width, height = 120, highlight, colors = [C.magenta, C.pink] }: {
  values: number[]; labels?: string[]; width: number; height?: number; highlight?: number; colors?: [string, string];
}) {
  const id = uid('bar');
  const max = Math.max(...values, 1);
  const n = values.length;
  const gap = n > 8 ? 6 : 10;
  const bw = (width - gap * (n - 1)) / n;
  return (
    <View>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors[0]} />
            <Stop offset="1" stopColor={colors[1]} stopOpacity={0.85} />
          </LinearGradient>
        </Defs>
        {values.map((v, i) => {
          const h = Math.max((v / max) * (height - 4), v > 0 ? 6 : 3);
          const dim = highlight !== undefined && i !== highlight;
          return <Rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx={Math.min(bw / 2, 8)}
            fill={v > 0 ? `url(#${id})` : 'rgba(255,255,255,0.08)'} opacity={dim && v > 0 ? 0.55 : 1} />;
        })}
      </Svg>
      {labels ? (
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          {labels.map((l, i) => (
            <T key={i} size={11} color={i === highlight ? C.text : C.muted} style={{ width: bw + (i < n - 1 ? gap : 0), textAlign: 'center', marginRight: 0, paddingRight: i < n - 1 ? gap : 0 }} numberOfLines={1}>{l}</T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function smoothPath(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

/** Smoothed line with a soft gradient fill and a dot on the latest value. */
export function AreaLine({ values, width, height = 110, color = C.magenta, color2 = C.violet, dot = true }: {
  values: number[]; width: number; height?: number; color?: string; color2?: string; dot?: boolean;
}) {
  const id = uid('area');
  const lid = uid('line');
  if (values.length < 2) return <View style={{ width, height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 8;
  const pts: [number, number][] = values.map((v, i) => [
    (i / (values.length - 1)) * (width - pad * 2) + pad,
    pad + (1 - (v - min) / span) * (height - pad * 2),
  ]);
  const line = smoothPath(pts);
  const last = pts[pts.length - 1];
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.45} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id={lid} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={color2} />
          <Stop offset="1" stopColor={color} />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L${last[0]},${height} L${pts[0][0]},${height} Z`} fill={`url(#${id})`} />
      <Path d={line} stroke={`url(#${lid})`} strokeWidth={2.5} fill="none" strokeLinecap="round" />
      {dot ? <Circle cx={last[0]} cy={last[1]} r={5} fill="#fff" stroke={color} strokeWidth={3} /> : null}
    </Svg>
  );
}
