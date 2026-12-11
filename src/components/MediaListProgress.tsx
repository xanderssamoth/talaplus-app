import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '@/constants/theme';
import type { ApiMedia } from '@/lib/api';

const typeLabels: Record<string, string> = {
  film_series: 'filmsAndSeries',
  comedy: 'comedy',
  music: 'music',
  education: 'education',
  business: 'business',
  crafts_diy: 'crafts',
  sports: 'simulatedSport',
  documentary: 'documentaries',
};

export default function MediaListProgress({ media }: { media: Pick<ApiMedia, 'type' | 'percentage' | 'watchedSeconds' | 'duration'> }) {
  const { t } = useTranslation();
  const labelKey = media.type ? typeLabels[media.type] : undefined;
  const percentage = media.percentage || (media.duration ? (media.watchedSeconds ?? 0) / media.duration * 100 : 0);
  const progress = Math.max(0, Math.min(100, percentage));
  return <View style={{ gap: 5, marginTop: 4 }}>
    {labelKey ? <Text style={{ color: colors.muted, fontSize: 12 }}>{t(labelKey)}</Text> : null}
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progress }} style={{ height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.border }}>
      <View style={{ height: '100%', width: `${progress}%`, backgroundColor: colors.primary }} />
    </View>
  </View>;
}
