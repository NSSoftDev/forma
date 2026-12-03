/** Russian formatting helpers for dates, numbers and durations. */
const WEEKDAYS_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const parse = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
const wd = (iso: string) => (parse(iso).getUTCDay() + 6) % 7;

/** 'Четверг, 12 ноября' */
export const longDate = (iso: string) => `${WEEKDAYS_FULL[wd(iso)]}, ${+iso.slice(8, 10)} ${MONTHS_GEN[+iso.slice(5, 7) - 1]}`;
/** 'Ноябрь' */
export const monthName = (yyyyMm: string) => MONTHS[+yyyyMm.slice(5, 7) - 1];
export const weekdayShort = (iso: string) => WEEKDAYS_SHORT[wd(iso)];

/** 'Сегодня' / 'Вчера' / 'Пн' / '12 ноя' relative to `today`. */
export function relDay(iso: string, today: string): string {
  const diff = Math.round((parse(today).getTime() - parse(iso).getTime()) / 86400000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  if (diff > 1 && diff < 7) return weekdayShort(iso);
  return `${+iso.slice(8, 10)} ${MONTHS_GEN[+iso.slice(5, 7) - 1].slice(0, 3)}`;
}

/** 4286 → '4 286' (narrow no-break space as the thousands separator). */
export function num(n: number, digits = 0): string {
  const fixed = n.toFixed(digits).replace('.', ',');
  const [int, frac] = fixed.split(',');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return frac ? `${grouped},${frac}` : grouped;
}

/** 1478 → '24:38'; 3725 → '1:02:05' */
export function clock(totalS: number): string {
  const s = Math.max(0, Math.floor(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`;
}

/** 444 → '7ч 24м' */
export const hm = (min: number) => `${Math.floor(min / 60)}ч ${min % 60}м`;

export function plural(n: number, one: string, few: string, many: string): string {
  let k = Math.abs(n) % 100;
  if (k >= 11 && k <= 14) return many;
  k %= 10;
  return k === 1 ? one : k >= 2 && k <= 4 ? few : many;
}

export const kg = (w: number) => `${num(w, Number.isInteger(w) ? 0 : 1)} кг`;
