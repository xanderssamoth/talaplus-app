import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useTranslation } from 'react-i18next';
import { colors } from '@/constants/theme';
import { getCurrentUser } from '@/lib/session';
import { activatePremium, fetchPremiumPricing, hasIdCard, PremiumPlan, uploadIdCard } from '@/lib/profile-api';

const operators = [
  { name: 'Afrimoney', value: 'afrimoney', image: require('../../../assets/payment/operator-afrimoney.png') },
  { name: 'Airtel money', value: 'airtel-money', image: require('../../../assets/payment/operator-airtel-money.png') },
  { name: 'M-Pesa', value: 'm-pesa', image: require('../../../assets/payment/operator-m-pesa.png') },
  { name: 'Orange money', value: 'orange-money', image: require('../../../assets/payment/operator-orange-money.png') },
  { name: 'Visa/Mastercard', value: 'visa-mastercard', image: require('../../../assets/payment/operator-visa-mastercard.png') },
] as const;
const paymentImages = { 1: require('../../../assets/payment/payment-1.png'), 2: require('../../../assets/payment/payment-2.png') };

export default function VerifyScreen() {
  const { t } = useTranslation();
  const id = getCurrentUser().id;
  const [step, setStep] = useState<1 | 2>(1);
  const [plans, setPlans] = useState<PremiumPlan[]>([]);
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [plan, setPlan] = useState<PremiumPlan | null>(null);
  const [type, setType] = useState<1 | 2>(1);
  const [channel, setChannel] = useState<string>('afrimoney');
  const [phone, setPhone] = useState(getCurrentUser().phone || '');
  const [checkingCard, setCheckingCard] = useState(true);
  const [plansLoading, setPlansLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    hasIdCard()
      .then(exists => { if (active && exists) setStep(2); })
      .catch(e => console.error('[VerifyAccount] Vérification de la carte d’identité impossible', e))
      .finally(() => { if (active) setCheckingCard(false); });
    fetchPremiumPricing()
      .then(items => { if (active) setPlans(items); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : t('requestFailed')); })
      .finally(() => { if (active) setPlansLoading(false); });
    return () => { active = false; };
  }, [t]);
  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (!result.canceled) setFile(result.assets[0]);
  };
  const submitCard = async () => {
    if (!file) return Alert.alert(t('idCardRequired'));
    try { setBusy(true); await uploadIdCard(id, { uri: file.uri, name: file.name, mimeType: file.mimeType || 'application/octet-stream', webFile: file.file }); setStep(2); }
    catch (e) { console.error('[VerifyAccount] Échec de l’envoi de la carte d’identité', e); Alert.alert(t('actionImpossible'), e instanceof Error ? e.message : t('requestFailed')); }
    finally { setBusy(false); }
  };
  const activate = async () => {
    if (!plan) return;
    const months = plan.duration;
    if (![1, 3, 6, 12].includes(months)) return Alert.alert(t('actionImpossible'), t('invalidPlanDuration'));
    if (type === 1 && !phone.trim()) return Alert.alert(t('phoneRequired'));
    try {
      setBusy(true);
      const result = await activatePremium(id, months, type, channel, phone);
      setPlan(null);
      if (type === 1) router.replace('/profile/payment-mobile');
      else if (result.url) router.replace({ pathname: '/profile/payment-card', params: { url: result.url } });
      else Alert.alert(t('actionImpossible'), t('paymentUrlMissing'));
    } catch (e) { Alert.alert(t('actionImpossible'), e instanceof Error ? e.message : t('requestFailed')); }
    finally { setBusy(false); }
  };
  return <SafeAreaView style={styles.container}>
    <View style={styles.header}><Pressable onPress={() => router.back()}><Feather name="arrow-left" size={23} color={colors.text}/></Pressable><Text style={styles.title}>{t('verifyAccount')}</Text><View style={{ width: 23 }}/></View>
    <ScrollView contentContainerStyle={styles.content}>
      {checkingCard ? <View style={styles.checking}><ActivityIndicator size="large" color={colors.primary}/><Text style={styles.muted}>{t('checkingIdCard')}</Text></View> : step === 1 ? <><Text style={styles.section}>{t('idCardStep')}</Text><Text style={styles.muted}>{t('idCardExplanation')}</Text><Pressable style={styles.option} onPress={pickFile} disabled={busy}><Feather name="upload" size={20} color={colors.primary}/><Text style={styles.white}>{file?.name || t('chooseIdCard')}</Text></Pressable><Pressable style={[styles.button, busy && styles.buttonDisabled]} onPress={submitCard} disabled={busy}>{busy ? <View style={styles.buttonContent}><ActivityIndicator color={colors.text}/><Text style={styles.buttonText}>{t('uploadingIdCard')}</Text></View> : <Text style={styles.buttonText}>{t('next')}</Text>}</Pressable></> : <><Text style={styles.section}>{t('premiumPlansStep')}</Text>{plansLoading ? <ActivityIndicator size="large" color={colors.primary}/> : error ? <Text style={styles.errorText}>{error}</Text> : plans.length ? plans.map(item => <PremiumPlanCard key={item.pricingId} plan={item} onSelect={() => setPlan(item)}/>) : <Text style={styles.emptyText}>{t('noPremiumPlans')}</Text>}</>}
    </ScrollView>
    <Modal visible={!!plan} transparent animationType="slide" onRequestClose={() => setPlan(null)}><KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><View style={styles.sheet}>
      <View style={styles.header}><Text style={styles.section}>{t('paymentMode')}</Text><Pressable onPress={() => setPlan(null)}><Feather name="x" size={22} color={colors.text}/></Pressable></View>
      {plan && <View style={styles.selectedPlan}><View><Text style={styles.selectedPlanName}>{plan.name}</Text><Text style={styles.muted}>{t('premiumDuration', { count: plan.duration })}</Text></View><Text style={styles.selectedPlanPrice}>{formatPlanPrice(plan.price)} {plan.currency}</Text></View>}
      <View style={styles.row}>{([1,2] as const).map(value => <Pressable key={value} style={[styles.payment, type === value && styles.selected]} onPress={() => { setType(value); setChannel(value === 2 ? 'visa-mastercard' : 'afrimoney'); }}><Image source={paymentImages[value]} style={styles.paymentImage}/><Text style={styles.white}>{t(value === 1 ? 'mobileMoney' : 'bankCard')}</Text></Pressable>)}</View>
      <Text style={styles.section}>{t('paymentChannel')}</Text>
      <ScrollView horizontal contentContainerStyle={styles.row}>{operators.filter(item => type === 2 ? item.value === 'visa-mastercard' : item.value !== 'visa-mastercard').map(item => <Pressable key={item.value} style={[styles.operator, channel === item.value && styles.selected]} onPress={() => setChannel(item.value)}><Image source={item.image} style={styles.operatorImage}/><Text style={styles.muted}>{item.name}</Text></Pressable>)}</ScrollView>
      {type === 1 && <View><Text style={styles.white}>{t('paymentPhone')}</Text><TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder={t('paymentPhone')} placeholderTextColor={colors.muted} style={styles.phoneInput}/></View>}
      <Pressable style={[styles.button, busy && styles.buttonDisabled]} disabled={busy} onPress={activate}>{busy ? <View style={styles.buttonContent}><ActivityIndicator color={colors.text}/><Text style={styles.buttonText}>{t('sending')}</Text></View> : <Text style={styles.buttonText}>{t('continue')}</Text>}</Pressable>
    </View></KeyboardAvoidingView></Modal>
  </SafeAreaView>;
}
function formatPlanPrice(price: number) {
  return Number.isInteger(price) ? String(price) : price.toFixed(2);
}
function PremiumPlanCard({ plan, onSelect }: { plan: PremiumPlan; onSelect: () => void }) {
  const { t } = useTranslation();
  return <View style={styles.planCard}>
    <View style={styles.planHeader}>
      <View style={styles.planIcon}><Feather name="award" size={24} color={colors.primary}/></View>
      <View style={styles.planInfo}><Text style={styles.planName}>{plan.name}</Text><Text style={styles.planDuration}>{t('premiumDuration', { count: plan.duration })}</Text></View>
      <View style={styles.priceBlock}><Text style={styles.planPrice}>{formatPlanPrice(plan.price)}</Text><Text style={styles.planCurrency}>{plan.currency}</Text></View>
    </View>
    <Pressable style={styles.planButton} onPress={onSelect}><Text style={styles.buttonText}>{t('selectPlan')}</Text><Feather name="arrow-right" size={19} color={colors.text}/></Pressable>
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 }, title: { color: colors.text, fontSize: 20, fontWeight: '900' }, content: { padding: 18, gap: 12, flexGrow: 1 }, checking: { flex: 1, minHeight: 280, alignItems: 'center', justifyContent: 'center', gap: 14 }, section: { color: colors.text, fontSize: 17, fontWeight: '900', marginVertical: 8 }, muted: { color: colors.muted }, white: { color: colors.text, fontWeight: '800' }, option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderRadius: 8, backgroundColor: colors.panel }, button: { padding: 13, alignItems: 'center', borderRadius: 8, backgroundColor: colors.primary }, buttonDisabled: { opacity: 0.75 }, buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }, buttonText: { color: colors.text, fontWeight: '900' }, errorText: { color: colors.danger, textAlign: 'center', paddingVertical: 24 }, emptyText: { color: colors.muted, textAlign: 'center', paddingVertical: 32 }, planCard: { gap: 16, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.panel }, planHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 }, planIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panelLight }, planInfo: { flex: 1, gap: 5 }, planName: { color: colors.text, fontSize: 18, fontWeight: '900' }, planDuration: { color: colors.muted, fontSize: 13, fontWeight: '700' }, priceBlock: { alignItems: 'flex-end' }, planPrice: { color: colors.text, fontSize: 24, fontWeight: '900' }, planCurrency: { color: colors.primary, fontSize: 12, fontWeight: '900' }, planButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, padding: 13, borderRadius: 9, backgroundColor: colors.primary }, selectedPlan: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 14, borderRadius: 10, backgroundColor: colors.panel }, selectedPlanName: { color: colors.text, fontSize: 16, fontWeight: '900' }, selectedPlanPrice: { color: colors.primary, fontSize: 18, fontWeight: '900' }, scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' }, sheet: { padding: 16, backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: 10 }, row: { flexDirection: 'row', gap: 10 }, payment: { flex: 1, gap: 8, alignItems: 'center', padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 8 }, selected: { borderColor: colors.primary }, paymentImage: { width: 72, height: 52, resizeMode: 'contain' }, operator: { width: 100, gap: 4, alignItems: 'center', padding: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 8 }, operatorImage: { width: 64, height: 48, resizeMode: 'contain' }, phoneInput: { marginTop: 7, padding: 12, borderRadius: 8, color: colors.text, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.border } });
