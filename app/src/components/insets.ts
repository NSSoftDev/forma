/** Safe-area insets that also account for the fake status bar of the desktop web frame. */
import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const FrameCtx = createContext(false);
export const useFramed = () => useContext(FrameCtx);

export function useInsets() {
  const framed = useFramed();
  const insets = useSafeAreaInsets();
  return framed ? { top: 46, bottom: 16 } : { top: insets.top, bottom: insets.bottom };
}

/** Width of the app's viewport (the phone screen inside the desktop web frame). */
export function useScreenWidth() {
  const framed = useFramed();
  const { width } = useWindowDimensions();
  return framed ? 380 : Math.min(width, 520);
}
