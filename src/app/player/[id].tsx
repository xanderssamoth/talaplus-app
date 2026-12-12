import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, PanResponder, GestureResponderEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather, FontAwesome } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTranslation } from 'react-i18next';
import EmptyState from '@/components/EmptyState';
import LoadingState from '@/components/LoadingState';
import { colors } from '@/constants/theme';
import ShareSheet from '@/components/ShareSheet';
import * as SecureStore from 'expo-secure-store';
import { getCurrentUser } from '@/lib/session';
import MediaGiftButton from '@/components/MediaGiftButton';
import MediaCover from '@/components/MediaCover';
import LiveVerifiedMark from '@/components/LiveVerifiedMark';
import { addToWatchlist, ApiMedia, getMedia, getPlaybackFeed, getUserWatchlist, likeMedia, removeFromWatchlist, saveMediaProgress } from '@/lib/api';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PlaybackFeed key={id} initialId={id} />;
}

function PlaybackFeed({ initialId }: { initialId: string }) {
  const { t } = useTranslation();
  const [id, setId] = useState(initialId);
  const [guide, setGuide] = useState(false);
  const [items, setItems] = useState<ApiMedia[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const catalog = useRef({ items: [] as ApiMedia[], page: 0, lastPage: 1 });
  const settling = useRef(false);
  const axis = useRef<'x' | 'y' | null>(null);
  const horizontal = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(0)).current;
  const guideOffset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!guide) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(guideOffset, { toValue: -12, duration: 550, useNativeDriver: true }),
      Animated.timing(guideOffset, { toValue: 12, duration: 900, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [guide, guideOffset]);
  const guideKey = `talaplus.player-guide.${encodeURIComponent(getCurrentUser().id).replace(/%/g, '_')}`;
  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(guideKey).then(value => { if (active && !value) setGuide(true); }).catch(() => undefined);
    return () => { active = false; };
  }, [guideKey]);
  const close = () => router.dismissTo(`/mediaDetails/${id}`);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => subscription.remove();
  }, [id]);
  const index = items.findIndex(item => item.id === id);
  const current = items[index];
  const [publisher, setPublisher] = useState<{ media: string; user?: string }>();
  const owner = current?.userId || (publisher?.media === id ? publisher.user : undefined);
  const previous = items[index - 1];
  const next = index >= 0 ? items[index + 1] : undefined;

  useEffect(() => {
    let active = true;
    const preload = async () => {
      const feed = catalog.current;
      while (active && feed.page < feed.lastPage && (!feed.items.some(item => item.id === id) || feed.items.at(-1)?.id === id)) {
        const result = await getPlaybackFeed(feed.page + 1);
        if (!active) return;
        feed.page++;
        feed.lastPage = result.items.length ? result.lastPage : feed.page;
        const known = new Set(feed.items.map(item => item.id));
        feed.items = [...feed.items, ...result.items.filter(item => !known.has(item.id))];
        setItems(feed.items);
        const position = feed.items.findIndex(item => item.id === id);
        if (position >= 0 && position + 1 < feed.items.length) break;
      }
    };
    preload().catch(() => undefined);
    return () => { active = false; };
  }, [id]);

  useLayoutEffect(() => {
    offset.setValue(0);
    horizontal.setValue(0);
    settling.current = false;
  }, [id, offset, horizontal]);

  const settle = (target?: ApiMedia, exit: -1 | 0 | 1 = 0) => {
    const value = axis.current === 'x' ? horizontal : offset;
    const destination = exit ? exit * size.width : target ? (target.id === next?.id ? -size.height : size.height) : 0;
    axis.current = null;
    settling.current = true;
    Animated.timing(value, { toValue: destination, duration: 190, useNativeDriver: true }).start(({ finished }) => {
      if (finished && exit === 1) close();
      else if (finished && exit === -1 && owner) router.replace({ pathname: '/user/[id]', params: { id: owner } });
      else if (finished && target) setId(target.id);
      else settling.current = false;
    });
  };
  const gestures = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      !guide && !settling.current && size.height > 0 &&
      (Math.abs(g.dy) > Math.max(12, Math.abs(g.dx) * 1.25) ||
      (owner ? Math.abs(g.dx) : g.dx) > Math.max(20, Math.abs(g.dy) * 1.25)),
    onPanResponderMove: (_, g) => {
      axis.current ??= Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
      if (axis.current === 'x') {
        horizontal.setValue(Math.max(owner ? -size.width : 0, Math.min(size.width, g.dx)));
      }
      else offset.setValue(Math.max(next ? -size.height : 0, Math.min(previous ? size.height : 0, g.dy)));
    },
    onPanResponderRelease: (_, g) => {
      if (axis.current === 'x') settle(undefined, g.dx > size.width * 0.28 || (g.dx > 35 && g.vx > 0.65) ? 1 : owner && (-g.dx > size.width * 0.28 || (g.dx < -35 && g.vx < -0.65)) ? -1 : 0);
      else {
        const commit = Math.abs(g.dy) > size.height * 0.23 || (Math.abs(g.dy) > 35 && g.dy * g.vy > 0 && Math.abs(g.vy) > 0.65);
        settle(commit ? (g.dy < 0 ? next : previous) : undefined);
      }
    },
    onPanResponderTerminate: () => settle(),
    onPanResponderTerminationRequest: () => false,
  });
  return <View style={{ flex: 1, overflow: 'hidden', backgroundColor: '#000' }}
    onLayout={event => setSize(event.nativeEvent.layout)} {...gestures.panHandlers}>
    {size.width > 0 && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, transform: [{ translateX: Animated.add(horizontal, -size.width) }] }]}>
      <SafeAreaView style={{ flex: 1 }}><LoadingState layout="details" /></SafeAreaView>
    </Animated.View>}
    {!!owner && size.width > 0 && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, transform: [{ translateX: Animated.add(horizontal, size.width) }] }]}><SafeAreaView style={{ flex: 1 }}><LoadingState layout="profile" compact /></SafeAreaView></Animated.View>}
    <Animated.View style={{ flex: 1, transform: [{ translateX: horizontal }, { translateY: offset }] }}>
      {previous && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -size.height, height: size.height }}><PlaybackPreview key={previous.id} media={previous} /></View>}
      <Playback key={id} id={id} initialMedia={current} onClose={close} onPublisher={setPublisher} />
      {next && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: size.height, height: size.height }}><PlaybackPreview key={next.id} media={next} /></View>}
    </Animated.View>
    {guide && <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: '#000d', justifyContent: 'center', alignItems: 'center', padding: 32, gap: 18 }]} onPress={() => {
      setGuide(false);
      SecureStore.setItemAsync(guideKey, '1').catch(() => undefined);
    }}><Animated.View style={{ transform: [{ translateY: guideOffset }] }}><Feather name="move" size={42} color="white" /></Animated.View><Text style={{ color: 'white', fontSize: 18, textAlign: 'center' }}>{t('mediaSwipeGuide')}</Text><Text style={{ color: 'white' }}>{t('ok')}</Text></Pressable>}
  </View>;
}

function PlaybackPreview({ media, details = false }: { media?: ApiMedia; details?: boolean }) {
  const player = useVideoPlayer(!details && !media?.isAudio ? media?.videoUrl || null : null);
  const [firstFrame, setFirstFrame] = useState(false);
  return <View style={{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }}>
    {!details && !!media?.videoUrl && !media.isAudio && <VideoView style={StyleSheet.absoluteFill} player={player} surfaceType="textureView" nativeControls={false} contentFit="contain" onFirstFrameRender={() => setFirstFrame(true)} />}
    {!firstFrame && <MediaCover uri={media?.thumbnail} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />}
    <Text style={{ position: 'absolute', bottom: 40, left: 20, right: 20, color: 'white', fontSize: 20, fontWeight: '700' }}>{media?.title}</Text>
  </View>;
}

function Playback({ id, initialMedia, onClose, onPublisher }: { id: string; initialMedia?: ApiMedia; onClose: () => void; onPublisher: (value: { media: string; user?: string }) => void }) {
  const { t } = useTranslation();
  const [media, setMedia] = useState<ApiMedia | null>(initialMedia ?? null);
  const [loading, setLoading] = useState(!initialMedia);
  const [frameSource, setFrameSource] = useState('');
  const [centerIcon, setCenterIcon] = useState<'play' | 'pause' | null>(null);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [progressWidth, setProgressWidth] = useState(1);
  const [volumeWidth, setVolumeWidth] = useState(1);
  const [volumeVisible, setVolumeVisible] = useState(false);
  const [landscapeFit, setLandscapeFit] = useState(false);
  const [liked, setLiked] = useState(false);
  const [watchlisted, setWatchlisted] = useState(false);
  const [titleExpanded, setTitleExpanded] = useState(false);
  const [shareVisible, setShareVisible] = useState(false);
  const videoViewRef = useRef<VideoView>(null);

  useEffect(() => {
    if (!id) return;

    let active = true;
    getMedia(id)
      .then(async (nextMedia) => {
        if (!active) return;
        setMedia(nextMedia);
        onPublisher({ media: id, user: nextMedia.userId });
        setLoading(false);
        const watchlist = await getUserWatchlist().catch(() => ({ items: [] }));
        if (!active) return;
        setLiked(Boolean(nextMedia.isLiked));
        setWatchlisted(Boolean(nextMedia.isInWatchlist || watchlist.items.some((item) => item.id === nextMedia.id)));
      })
      .catch(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const videoSource = media?.videoUrl || '';
  const player = useVideoPlayer(videoSource, (videoPlayer) => {
    videoPlayer.loop = false;
    videoPlayer.bufferOptions = { minBufferForPlayback: 1, preferredForwardBufferDuration: 12, waitsToMinimizeStalling: false };
    videoPlayer.volume = 1;
    if (videoSource) {
      if ((media?.percentage ?? 0) < 100) videoPlayer.currentTime = media?.watchedSeconds ?? 0;
      videoPlayer.play();
    }
  });

  const duration = useMemo(() => media?.duration || player.duration || 0, [media?.duration, player.duration]);
  const progress = duration ? Math.min(currentTime / duration, 1) : 0;

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(player.currentTime || 0), 500);
    return () => clearInterval(timer);
  }, [player]);

  useEffect(() => {
    if (!duration || currentTime < duration - 0.35) return;

    if (media) void saveMediaProgress(media.id, 100, duration).catch(() => undefined);
    player.pause();
    player.currentTime = 0;
    setCurrentTime(0);
    setCenterIcon(null);
  }, [currentTime, duration, media, player]);

  useEffect(() => {
    if (!media?.id || !duration) return;

    const timer = setInterval(() => {
      const percentage = duration ? ((player.currentTime || 0) / duration) * 100 : 0;
      if (!player.playing) return;
      saveMediaProgress(media.id, percentage, player.currentTime).catch(() => undefined);
    }, 5000);

    return () => clearInterval(timer);
  }, [duration, media?.id, player]);

  const flashIcon = (icon: 'play' | 'pause', autoHide = true) => {
    setCenterIcon(icon);
    if (autoHide) {
      setTimeout(() => setCenterIcon(null), 1000);
    }
  };

  const togglePlayback = () => {
    if (player.playing) {
      player.pause();
      flashIcon('pause', false);
    } else {
      player.play();
      flashIcon('play');
    }
  };

  const seekFromX = (x: number) => {
    if (!duration) return;
    const ratio = Math.max(0, Math.min(x / progressWidth, 1));
    player.currentTime = duration * ratio;
    setCurrentTime(duration * ratio);
  };

  const seekFromEvent = (event: GestureResponderEvent) => {
    seekFromX(event.nativeEvent.locationX);
  };

  const setVolumeFromX = (x: number) => {
    const next = Math.max(0, Math.min(x / volumeWidth, 1));
    player.volume = next;
    setVolume(next);
  };

  const toggleLike = async () => {
    if (!media) return;
    const next = !liked;
    setLiked(next);
    try {
      await likeMedia(media.id, next ? 'add' : 'remove');
    } catch (error) {
      setLiked(!next);
      Alert.alert(t('actionImpossible'), error instanceof Error ? error.message : t('requestFailed'));
    }
  };

  const toggleWatchlist = async () => {
    if (!media) return;
    const next = !watchlisted;
    setWatchlisted(next);
    try {
      if (next) {
        await addToWatchlist(media.id);
      } else {
        await removeFromWatchlist(media.id);
      }
    } catch (error) {
      setWatchlisted(!next);
      Alert.alert(t('watchlistImpossible'), error instanceof Error ? error.message : t('requestFailed'));
    }
  };

  if (loading) {
    return <SafeAreaView style={styles.container}><Pressable style={styles.loadingBack} onPress={onClose}><Feather name="arrow-left" size={24} color={colors.text}/></Pressable><View style={styles.emptyWrap}><LoadingState layout="player" /></View></SafeAreaView>;
  }

  if (!media || !videoSource) {
    return <SafeAreaView style={styles.container}><Pressable style={styles.loadingBack} onPress={onClose}><Feather name="arrow-left" size={24} color={colors.text}/></Pressable><View style={styles.emptyWrap}><EmptyState title={t('videoUnavailableTitle')} body={t('videoUnavailableBody')} /></View></SafeAreaView>;
  }

  if (media.isAudio) {
    return <AudioPlayer media={media} player={player} duration={duration} currentTime={currentTime} progress={progress} progressWidth={progressWidth} setProgressWidth={setProgressWidth} onSeek={seekFromEvent} onBack={onClose} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.videoShell}>
        <VideoView
          ref={videoViewRef}
          player={player}
          style={styles.video}
          fullscreenOptions={{ enable: true, orientation: 'landscape', autoExitOnRotate: true }}
          nativeControls={false}
          contentFit="contain"
          surfaceType="textureView"
          onFirstFrameRender={() => setFrameSource(videoSource)}
        />
        {frameSource !== videoSource && <MediaCover uri={media.thumbnail} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />}
        <Pressable style={StyleSheet.absoluteFill} onPress={togglePlayback} />

        <View style={styles.topOverlay}>
          <Pressable style={styles.roundButton} onPress={onClose}>
            <Feather name="x" size={24} color={colors.text} />
          </Pressable>
          <View style={styles.topControls}>
            <View style={styles.volumeGroup}>
              {volumeVisible && (
                <Pressable style={styles.volumeTrack} onLayout={(event) => setVolumeWidth(event.nativeEvent.layout.width)} onPress={(event) => setVolumeFromX(event.nativeEvent.locationX)}>
                  <View style={[styles.volumeFill, { width: `${volume * 100}%` }]} />
                </Pressable>
              )}
              <Pressable style={styles.iconButton} onPress={() => setVolumeVisible((current) => !current)}>
                <Feather name="volume-2" size={20} color={colors.text} />
              </Pressable>
            </View>
            <Pressable style={styles.iconButton} onPress={() => videoViewRef.current?.enterFullscreen()}>
              <Feather name="maximize" size={20} color={colors.text} />
            </Pressable>
            <Pressable style={styles.iconButton} onPress={togglePlayback}>
              <FontAwesome name={player.playing ? 'pause' : 'play'} size={18} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {centerIcon && (
          <View style={styles.centerControl}>
            <FontAwesome name={centerIcon} size={34} color={colors.background} />
          </View>
        )}

        <View style={styles.sideActions}>
          <MediaGiftButton mediaId={media.id} />
          <PlayerIcon active={liked} filled={liked ? 'heart' : 'heart-o'} outline="heart-o" onPress={toggleLike} />
          <Pressable style={styles.iconButton} onPress={() => setShareVisible(true)}>
            <Feather name="share-2" size={20} color={colors.text} />
          </Pressable>
          <PlayerIcon active={watchlisted} filled={watchlisted ? 'bookmark' : 'bookmark-o'} outline="bookmark-o" onPress={toggleWatchlist} />
        </View>

        <View style={styles.bottomOverlay}>
          <Pressable onPress={() => setTitleExpanded((current) => !current)}>
            <Text style={[styles.playerTitle, titleExpanded && styles.playerTitleExpanded]} numberOfLines={titleExpanded ? undefined : 1}>{media.title}</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Text style={styles.playerSubtitle}>@{media.username || 'talaplus'} · {channelLabel(media.type, t)}</Text><LiveVerifiedMark userId={media.userId}/></View>

          <View
            style={styles.progressTrack}
            onLayout={(event) => setProgressWidth(event.nativeEvent.layout.width)}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={seekFromEvent}
            onResponderMove={seekFromEvent}>
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
            <View style={[styles.progressThumb, { left: `${progress * 100}%` }]} />
          </View>
          <View style={styles.times}>
            <Text style={styles.time}>{formatTime(Math.max(duration - currentTime, 0))}</Text>
            <Text style={styles.time}>{formatTime(duration)}</Text>
          </View>
        </View>
      </View>
      <ShareSheet visible={shareVisible} entity="media" entityId={media.id} onClose={() => setShareVisible(false)} />
    </SafeAreaView>
  );
}

function PlayerIcon({ active, filled, outline, onPress }: { active: boolean; filled: keyof typeof FontAwesome.glyphMap; outline: keyof typeof FontAwesome.glyphMap; onPress: () => void }) {
  return (
    <Pressable style={styles.iconButton} onPress={onPress}>
      <FontAwesome name={active ? filled : outline} size={20} color={active ? colors.primary : colors.text} />
    </Pressable>
  );
}

function AudioPlayer({ media, player, duration, currentTime, progress, progressWidth, setProgressWidth, onSeek, onBack }: { media: ApiMedia; player: ReturnType<typeof useVideoPlayer>; duration: number; currentTime: number; progress: number; progressWidth: number; setProgressWidth: (width: number) => void; onSeek: (event: GestureResponderEvent) => void; onBack: () => void }) {
  const { t } = useTranslation();
  const skip = (seconds: number) => { player.currentTime = Math.max(0, Math.min(duration, player.currentTime + seconds)); };
  return <SafeAreaView style={styles.audioContainer}>
    <VideoView player={player} style={styles.hiddenAudio} nativeControls={false} />
    <View style={{ position: 'absolute', right: 16, top: 50, zIndex: 2 }}><MediaGiftButton mediaId={media.id} /></View>
    <View style={styles.audioHeader}><Pressable onPress={onBack}><Feather name="arrow-left" size={24} color={colors.text} /></Pressable><Text style={styles.audioHeaderTitle}>{t('audioPlayer')}</Text><Feather name="more-vertical" size={24} color={colors.text} /></View>
    <View style={styles.audioContent}>
      <Text style={styles.audioTitle} numberOfLines={2}>{media.title}</Text><Text style={styles.audioAuthor}>{media.author || media.username || 'TALA+'}</Text>
      {!!media.username && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Text style={styles.audioAuthor}>@{media.username}</Text><LiveVerifiedMark userId={media.userId}/></View>}
      <MediaCover uri={media.thumbnail} isAudio style={styles.audioCover} />
      <View style={styles.audioProgress} onLayout={(event) => setProgressWidth(event.nativeEvent.layout.width)} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={onSeek} onResponderMove={onSeek}><View style={[styles.audioProgressFill, { width: `${progress * 100}%` }]} /><View style={[styles.audioThumb, { left: `${progress * 100}%` }]} /></View>
      <View style={styles.times}><Text style={styles.audioTime}>{formatTime(currentTime)}</Text><Text style={styles.audioTime}>{formatTime(duration)}</Text></View>
      <View style={styles.audioControls}><Pressable onPress={() => skip(-15)}><Feather name="rotate-ccw" size={32} color={colors.text}/><Text style={styles.skipLabel}>15</Text></Pressable><Pressable style={styles.audioPlay} onPress={() => player.playing ? player.pause() : player.play()}><FontAwesome name={player.playing ? 'pause' : 'play'} size={34} color={colors.background}/></Pressable><Pressable onPress={() => skip(15)}><Feather name="rotate-cw" size={32} color={colors.text}/><Text style={styles.skipLabel}>15</Text></Pressable></View>
      <View style={styles.audioOptions}><Text style={styles.audioOption}>1.0×{`\n`}{t('speed')}</Text><Text style={styles.audioOption}>☷{`\n`}{t('chapters')}</Text><Text style={styles.audioOption}>•••{`\n`}{t('more')}</Text></View>
    </View>
  </SafeAreaView>;
}

function formatTime(totalSeconds: number) {
  const safe = Math.max(Math.floor(totalSeconds), 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  return [hours, minutes, seconds].map((item) => String(item).padStart(2, '0')).join(':');
}

function channelLabel(type: string | undefined, t: (key: string) => string) {
  const labels: Record<string, string> = {
    film_series: t('filmsAndSeries'),
    comedy: t('comedy'),
    music: t('music'),
    education: t('education'),
    business: t('business'),
    crafts_diy: t('crafts'),
    sports: t('simulatedSport'),
    documentary: t('documentaries'),
  };

  return type ? labels[type] ?? type : 'TALA+';
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  emptyWrap: { padding: 16 },
  loadingBack: { padding: 16, alignSelf: 'flex-start' },
  videoShell: { flex: 1, justifyContent: 'center', backgroundColor: '#000000' },
  video: { ...StyleSheet.absoluteFill },
  topOverlay: { position: 'absolute', left: 14, right: 14, top: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sideActions: { position: 'absolute', left: 14, bottom: 122, gap: 12 },
  bottomOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  roundButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  centerControl: { position: 'absolute', alignSelf: 'center', width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.86)' },
  playerTitle: { color: colors.text, fontSize: 20, fontWeight: '900', paddingRight: 8 },
  playerTitleExpanded: { lineHeight: 25 },
  playerSubtitle: { color: colors.text, fontSize: 13, marginTop: 4, marginBottom: 12 },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  iconButtonActive: { backgroundColor: 'rgba(1,94,254,0.16)' },
  volumeGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  volumeTrack: { width: 112, height: 6, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.35)' },
  volumeFill: { height: 6, borderRadius: 6, backgroundColor: colors.text },
  progressTrack: { height: 18, justifyContent: 'center', borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.18)' },
  progressFill: { height: 6, borderRadius: 6, backgroundColor: colors.primary },
  progressThumb: { position: 'absolute', top: 2, width: 14, height: 14, marginLeft: -7, borderRadius: 7, backgroundColor: colors.text },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  time: { color: colors.text, fontSize: 12, fontWeight: '800' },
  audioContainer: { flex: 1, backgroundColor: colors.background },
  hiddenAudio: { width: 1, height: 1, opacity: 0 },
  audioHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18 },
  audioHeaderTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  audioContent: { flex: 1, alignItems: 'center', padding: 24, paddingTop: 30 },
  audioTitle: { color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  audioAuthor: { color: colors.muted, fontSize: 15, fontWeight: '700', marginTop: 7, marginBottom: 30 },
  audioCover: { width: '82%', aspectRatio: 1, borderRadius: 10 },
  audioProgress: { width: '100%', height: 20, justifyContent: 'center', marginTop: 34, backgroundColor: colors.panelLight, borderRadius: 10 },
  audioProgressFill: { height: 5, borderRadius: 5, backgroundColor: colors.primary },
  audioThumb: { position: 'absolute', width: 16, height: 16, marginLeft: -8, borderRadius: 8, backgroundColor: colors.text },
  audioTime: { color: colors.muted, fontWeight: '700' },
  audioControls: { width: '76%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 40 },
  audioPlay: { width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text },
  skipLabel: { color: colors.text, fontSize: 11, fontWeight: '900', textAlign: 'center', marginTop: -22 },
  audioOptions: { width: '100%', flexDirection: 'row', justifyContent: 'space-around', marginTop: 46, padding: 18, borderRadius: 12, backgroundColor: colors.panel },
  audioOption: { color: colors.text, textAlign: 'center', fontWeight: '800', lineHeight: 24 },
});
