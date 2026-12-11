import { useCallback, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from 'expo-router';
import MediaCover from './MediaCover';
import { addToWatchlist, getUserWatchlist, removeFromWatchlist, type ApiMedia } from '@/lib/api';
import { getCurrentUser } from '@/lib/session';

type WatchlistState = {
  ids?: Set<string>;
  overrides: Map<string, boolean>;
  pending: Set<string>;
  refresh?: Promise<void>;
  updatedAt: number;
};
const watchlists = new WeakMap<ReturnType<typeof getCurrentUser>, WatchlistState>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const publish = () => listeners.forEach(listener => listener());

function refreshWatchlist(state: WatchlistState, user: ReturnType<typeof getCurrentUser>) {
  if (state.refresh || state.pending.size || Date.now() - state.updatedAt < 2000 || user.id === 'guest') return;
  state.refresh = (async () => {
    const ids = new Set<string>();
    for (let page = 1, lastPage = 1; page <= lastPage; page++) {
      if (getCurrentUser().id !== user.id) return;
      const result = await getUserWatchlist(page);
      result.items.forEach(item => ids.add(item.id));
      lastPage = result.lastPage;
    }
    state.ids = ids;
    state.overrides.clear();
    state.updatedAt = Date.now();
  })().catch(() => undefined).finally(() => {
    state.refresh = undefined;
    publish();
  });
  publish();
}

export default function MediaListCover({ media, style }: { media: Pick<ApiMedia, 'id' | 'thumbnail'> & Partial<ApiMedia>; style: React.ComponentProps<typeof MediaCover>['style'] }) {
  const { t } = useTranslation();
  const user = getCurrentUser();
  let state = watchlists.get(user);
  if (!state) {
    state = { pending: new Set(), overrides: new Map(), updatedAt: 0 };
    watchlists.set(user, state);
  }
  const watchlist = state;
  useFocusEffect(useCallback(() => { refreshWatchlist(watchlist, user); }, [watchlist, user]));
  const isSaved = () => watchlist.ids?.has(media.id) ?? watchlist.overrides.get(media.id) ?? !!media.isInWatchlist;
  const saved = useSyncExternalStore(subscribe, isSaved);
  const busy = useSyncExternalStore(subscribe, () => watchlist.pending.has(media.id) || !!watchlist.refresh);
  return <View style={[style, { overflow: 'hidden' }]}>
    <MediaCover uri={media.thumbnail} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />
    <Pressable accessibilityRole="button" accessibilityLabel={t('watchlist')} accessibilityState={{ selected: saved, disabled: busy }}
      disabled={busy} onPress={async event => {
        event.stopPropagation();
        if (watchlist.pending.has(media.id) || watchlist.refresh) return;
        const wasSaved = isSaved();
        watchlist.pending.add(media.id);
        publish();
        try {
          await (wasSaved ? removeFromWatchlist(media.id) : addToWatchlist(media.id));
          if (!watchlist.ids) watchlist.overrides.set(media.id, !wasSaved);
          else if (wasSaved) watchlist.ids.delete(media.id);
          else if (watchlist.ids) watchlist.ids.add(media.id);
        } catch { Alert.alert(t('watchlistImpossible')); }
        finally {
          watchlist.pending.delete(media.id);
          if (!watchlist.ids) refreshWatchlist(watchlist, user);
          publish();
        }
      }} style={{ position: 'absolute', top: 3, right: 3, padding: 6, backgroundColor: '#000b', borderRadius: 16 }}>
      <Feather name={saved ? 'check-square' : 'plus'} size={17} color="#fff" />
    </Pressable>
  </View>;
}
