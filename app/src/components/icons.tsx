/** Icon set (lucide, ISC licence) behind short semantic names used across the app and API. */
// per-icon imports: Metro does not tree-shake, the package index would bundle ~5000 icons
import Activity from 'lucide-react-native/icons/activity';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import Bell from 'lucide-react-native/icons/bell';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import ChartColumn from 'lucide-react-native/icons/chart-column';
import Check from 'lucide-react-native/icons/check';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Clock from 'lucide-react-native/icons/clock';
import Droplet from 'lucide-react-native/icons/droplet';
import Dumbbell from 'lucide-react-native/icons/dumbbell';
import Flame from 'lucide-react-native/icons/flame';
import Footprints from 'lucide-react-native/icons/footprints';
import Heart from 'lucide-react-native/icons/heart';
import House from 'lucide-react-native/icons/house';
import Lock from 'lucide-react-native/icons/lock';
import LogOut from 'lucide-react-native/icons/log-out';
import Minus from 'lucide-react-native/icons/minus';
import Moon from 'lucide-react-native/icons/moon';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import RotateCcw from 'lucide-react-native/icons/rotate-ccw';
import Search from 'lucide-react-native/icons/search';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Target from 'lucide-react-native/icons/target';
import Timer from 'lucide-react-native/icons/timer';
import TrendingDown from 'lucide-react-native/icons/trending-down';
import TrendingUp from 'lucide-react-native/icons/trending-up';
import Trophy from 'lucide-react-native/icons/trophy';
import User from 'lucide-react-native/icons/user';
import Utensils from 'lucide-react-native/icons/utensils';
import X from 'lucide-react-native/icons/x';
import Zap from 'lucide-react-native/icons/zap';
import type { ComponentType } from 'react';

import { C } from '../theme';

const MAP: Record<string, ComponentType<{ size?: number; color?: string; strokeWidth?: number }>> = {
  home: House, dumbbell: Dumbbell, chart: ChartColumn, user: User, heart: Heart, moon: Moon, drop: Droplet,
  flame: Flame, pulse: Activity, bolt: Zap, trend: TrendingDown, up: TrendingUp, play: Play, pause: Pause,
  check: Check, lock: Lock, plus: Plus, minus: Minus, clock: Clock, chevron: ChevronRight, back: ArrowLeft,
  search: Search, coach: Sparkles, timer: Timer, trophy: Trophy, steps: Footprints, bell: Bell, logout: LogOut,
  reset: RotateCcw, close: X, food: Utensils, calendar: CalendarDays, target: Target,
};

export function Icon({ name, size = 20, color = C.text, stroke = 2 }: { name: string; size?: number; color?: string; stroke?: number }) {
  const Cmp = MAP[name] ?? Activity;
  return <Cmp size={size} color={color} strokeWidth={stroke} />;
}
