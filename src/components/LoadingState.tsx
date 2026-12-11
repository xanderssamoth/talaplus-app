import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { colors } from '@/constants/theme';

type LoadingStateProps = {
  label?: string;
  compact?: boolean;
  layout?: 'details' | 'grid' | 'form' | 'player' | 'profile';
};

export default function LoadingState({ label, compact, layout }: LoadingStateProps) {
  const opacity = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 650, useNativeDriver: true, isInteraction: false }),
      Animated.timing(opacity, { toValue: 0.55, duration: 650, useNativeDriver: true, isInteraction: false }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);
  const block = (width: number | `${number}%`, height: number, radius = 8) =>
    <View style={{ width, height, borderRadius: radius, backgroundColor: colors.panelLight }} />;
  return <Animated.View accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ alignSelf: 'stretch', gap: 14, padding: 16, opacity }}>
    {layout === 'profile' ? <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {block(86, 86, 43)}
        <View style={{ flex: 1, gap: 8 }}>{block('75%', 21)}{block('48%', 17)}{block('64%', 12)}</View>
      </View>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {Array.from({ length: compact ? 3 : 4 }, (_, key) => <View key={key} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 8, backgroundColor: colors.panel }}>{block('35%', 17)}{block('70%', 10)}</View>)}
      </View>
    </> : layout === 'details' || layout === 'player' ? <>
      {block('100%', layout === 'player' ? 280 : 210)}
      {block('75%', 23)}
      {block('42%', 13)}
      <View style={{ flexDirection: 'row', gap: 12 }}>{block(44, 44, 22)}<View style={{ flex: 1, gap: 8 }}>{block('58%', 14)}{block('36%', 10)}</View></View>
      {block('100%', 12)}{block('86%', 12)}{block('63%', 12)}
    </> : layout === 'grid' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 }}>
      {[0, 1, 2, 3].map(key => <View key={key} style={{ width: '47%', gap: 8 }}>{block('100%', 92)}{block('70%', 12)}</View>)}
    </View> : layout === 'form' ? <>{block('55%', 20)}{block('100%', 112)}{block('100%', 44)}{block('100%', 44)}</> :
      Array.from({ length: compact ? 2 : 5 }, (_, key) => <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {block(68, 48)}<View style={{ flex: 1, gap: 8 }}>{block('75%', 13)}{block('48%', 10)}</View>
      </View>)}
  </Animated.View>;
}
