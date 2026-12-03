/** Icon set (lucide, ISC licence) behind short semantic names used across the app and API. */
import {
  Activity, ArrowLeft, Bell, Check, ChevronRight, Clock, Droplet, Dumbbell, Flame, Footprints, Heart, House, Lock,
  LogOut, Moon, Pause, Play, Plus, RotateCcw, Search, Sparkles, Timer, TrendingDown, TrendingUp, Trophy, User,
  ChartColumn, Zap, Minus, X, Utensils, CalendarDays, Target,
} from 'lucide-react-native';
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
