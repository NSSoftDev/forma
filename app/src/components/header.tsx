import { router } from 'expo-router';
import { View } from 'react-native';

import { Icon } from './icons';
import { IconButton, T } from './ui';

/** Back button + title for pushed screens. */
export function BackHeader({ title }: { title?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
      <IconButton label="Назад" size={38} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}><Icon name="back" size={18} /></IconButton>
      {title ? <T w="semibold" size={16}>{title}</T> : null}
    </View>
  );
}
