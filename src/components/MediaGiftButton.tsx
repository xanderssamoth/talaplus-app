import { useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getMediaGifts, sendMediaGift } from '@/lib/api';
import LoadingState from './LoadingState';
import { getMyWallet } from '@/lib/wallet-api';
import { colors } from '@/constants/theme';

const giftImages = {
  bravo: require('../../assets/gifts/bravo.png'),
  crown: require('../../assets/gifts/crown.png'),
  diamond: require('../../assets/gifts/diamond.png'),
  flame: require('../../assets/gifts/flame.png'),
  gift: require('../../assets/gifts/gift.png'),
  heart: require('../../assets/gifts/heart.png'),
  like: require('../../assets/gifts/like.png'),
  rocket: require('../../assets/gifts/rocket.png'),
  rose: require('../../assets/gifts/rose.png'),
  star: require('../../assets/gifts/star.png'),
  trophy: require('../../assets/gifts/trophy.png'),
  world: require('../../assets/gifts/world.png'),
};

function giftImage(names: string[]) {
  for (const name of names) {
    const key = name.trim().toLowerCase().replace(/\.png$/, '');
    if (Object.prototype.hasOwnProperty.call(giftImages, key)) return giftImages[key as keyof typeof giftImages];
  }
  return giftImages.gift;
}

export default function MediaGiftButton({ mediaId }: { mediaId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [gifts, setGifts] = useState<Awaited<ReturnType<typeof getMediaGifts>>>([]);
  const [quantity, setQuantity] = useState<Record<number, number>>({});
  const [sending, setSending] = useState(false);
  const load = async () => {
    setOpen(true);
    setLoading(true);
    setError('');
    setQuantity({});
    try {
      const [items, wallet] = await Promise.all([getMediaGifts(), getMyWallet()]);
      setGifts(items);
      setBalance(wallet.balance);
    }
    catch (e) { setError(e instanceof Error ? e.message : t('requestFailed')); }
    finally { setLoading(false); }
  };
  const close = () => { if (!sending) setOpen(false); };
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('mediaGift')} onPress={load} style={{ padding: 10, alignSelf: 'flex-start', borderRadius: 20, backgroundColor: '#0009' }}>
      <Feather name="gift" size={22} color="white" />
    </Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' }}>
        <View style={{ padding: 20, paddingBottom: 32, maxHeight: '80%', borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.panel }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{t('mediaGift')}</Text>
            <Pressable onPress={close}><Feather name="x" color={colors.text} size={22} /></Pressable>
          </View>
          {loading ? <LoadingState layout="grid" /> : error ? <Pressable onPress={load}><Text style={{ color: colors.text }}>{error} · {t('retry')}</Text></Pressable> : <><Text style={{ color: colors.text, fontWeight: '800', marginBottom: 14 }}>{t('coinBalance')} : {balance.toLocaleString()} {t('coins')}</Text><ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {gifts.length === 0 && <Text style={{ color: colors.muted }}>{t('noContentTitle')}</Text>}
            {gifts.map(gift => {
              const count = quantity[gift.id] ?? 1;
              const total = count * gift.coins;
              const disabled = sending || gift.coins <= 0 || total > balance;
              const change = (delta: number) => setQuantity(previous => ({ ...previous, [gift.id]: Math.max(1, Math.min(100, (previous[gift.id] ?? 1) + delta)) }));
              return <View key={gift.id} style={{ width: '47%', alignItems: 'center', padding: 12, gap: 8, borderRadius: 14, backgroundColor: colors.panelLight }}>
                <Image source={giftImage([gift.name, ...gift.assetNames])} style={{ width: 62, height: 62 }} resizeMode="contain" />
                <Text style={{ color: colors.text }}>{gift.name || t('mediaGift')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Pressable disabled={sending || count === 1} onPress={() => change(-1)} hitSlop={8}><Feather name="minus" size={18} color={colors.text} /></Pressable>
                  <Text style={{ color: colors.text }}>{count}</Text>
                  <Pressable disabled={sending || count === 100} onPress={() => change(1)} hitSlop={8}><Feather name="plus" size={18} color={colors.text} /></Pressable>
                </View>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{total.toLocaleString()} {t('coins')}</Text>
                <Pressable disabled={disabled} style={{ padding: 8, borderRadius: 8, backgroundColor: colors.primary, opacity: disabled ? 0.5 : 1 }} onPress={async () => {
                  setSending(true);
                  try { await sendMediaGift(mediaId, gift.id, count); setOpen(false); Alert.alert(t('mediaGiftSent')); }
                  catch (e) { Alert.alert(t('actionImpossible'), e instanceof Error ? e.message : t('requestFailed')); }
                  finally { setSending(false); }
                }}><Text style={{ color: 'white' }}>{t(sending ? 'sending' : 'sendMediaGiftAction')}</Text></Pressable>
              </View>;
            })}
          </ScrollView></>}
        </View>
      </View>
    </Modal>
  </>;
}
