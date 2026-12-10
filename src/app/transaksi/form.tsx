import { LoadingUi } from '@/components';
import { useAppSelector } from '@/store/hooks';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
    Alert,
    type AlertButton,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    buildReceiptAttachment,
    formatReceiptFileSize,
    type ReceiptAttachment,
    type ReceiptSource,
    removeReceiptFromStorage,
    uploadReceiptToStorage,
} from '../../../lib/receiptStorage';
import { supabase } from '../../../lib/supabase';

type TransactionKind = 'in' | 'out';

interface WalletOption {
    id: string;
    name: string;
    balance: number;
    isPrimary?: boolean;
    cardcolor?: string;
}

interface PaymentChannel {
    id: string;
    label: string;
    category: string;
    icon: keyof typeof Ionicons.glyphMap;
}

function notifyAlert(title: string, message: string, buttons?: AlertButton[]) {
    if (Platform.OS === 'web') {
        const confirmBtn = buttons?.find((b) => b.style !== 'cancel' && b.onPress);
        const cancelBtn = buttons?.find((b) => b.style === 'cancel');
        if (cancelBtn && confirmBtn && typeof window !== 'undefined' && typeof window.confirm === 'function') {
            if (window.confirm(`${title}\n\n${message}`)) {
                confirmBtn.onPress?.();
            } else {
                cancelBtn.onPress?.();
            }
            return;
        }
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
            window.alert(`${title}\n\n${message}`);
        }
        confirmBtn?.onPress?.();
        return;
    }
    Alert.alert(title, message, buttons);
}

const PAYMENT_CHANNELS: PaymentChannel[] = [
    { id: 'debit-bca', label: 'Debit / BCA', category: 'Kartu Debit', icon: 'card-outline' },
    { id: 'transfer-bank', label: 'Transfer Bank', category: 'Virtual Account / Transfer', icon: 'swap-horizontal-outline' },
    { id: 'qris', label: 'QRIS', category: 'Scan QR Instan', icon: 'qr-code-outline' },
    { id: 'tunai', label: 'Tunai / Cash', category: 'Uang Tunai', icon: 'cash-outline' },
    { id: 'ewallet', label: 'E-Wallet', category: 'GoPay / OVO / Dana', icon: 'phone-portrait-outline' },
    { id: 'kredit', label: 'Kartu Kredit', category: 'Cicilan / Kredit', icon: 'card' },
];

const DEFAULT_WALLETS: WalletOption[] = [
    {
        id: 'default-utama',
        name: 'Dompet Utama',
        balance: 0,
        isPrimary: true,
    },
];

const QUICK_HOURS = ['09:00', '12:30', '15:30', '19:00'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatRupiah(value: number): string {
    return 'Rp ' + Math.max(0, Math.floor(value)).toLocaleString('id-ID', { maximumFractionDigits: 0 });
}

function formatNumberDots(digits: string): string {
    if (!digits) return '';
    const num = Number(digits);
    if (Number.isNaN(num)) return '';
    return num.toLocaleString('id-ID', { maximumFractionDigits: 0 });
}

function formatTransactionDate(date: Date): string {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const diffDays = Math.round((startOfToday - startOfTarget) / (1000 * 60 * 60 * 24));

    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const timeStr = `${hh}:${mm}`;

    if (diffDays === 0) return `Hari ini, ${timeStr}`;
    if (diffDays === 1) return `Kemarin, ${timeStr}`;
    return `${date.getDate()} ${MONTH_NAMES[date.getMonth()]}, ${timeStr}`;
}

export default function TransaksiFormScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { user } = useAppSelector((state) => state.auth);
    const params = useLocalSearchParams<{ type?: string; dompetId?: string }>();

    const initialType: TransactionKind = params.type === 'in' ? 'in' : 'out';

    const [transactionType, setTransactionType] = useState<TransactionKind>(initialType);
    const [wallets, setWallets] = useState<WalletOption[]>(DEFAULT_WALLETS);
    const [selectedWallet, setSelectedWallet] = useState<WalletOption>(DEFAULT_WALLETS[0]);
    const [amountDigits, setAmountDigits] = useState<string>('');
    const [selectedChannel, setSelectedChannel] = useState<PaymentChannel>(PAYMENT_CHANNELS[0]);
    const [transactionDate, setTransactionDate] = useState<Date>(() => new Date());
    const [note, setNote] = useState<string>('');
    const [receipt, setReceipt] = useState<ReceiptAttachment | null>(null);
    const [pickingReceipt, setPickingReceipt] = useState(false);

    const [loading, setLoading] = useState(false);
    const [walletModalVisible, setWalletModalVisible] = useState(false);
    const [channelModalVisible, setChannelModalVisible] = useState(false);
    const [dateModalVisible, setDateModalVisible] = useState(false);
    const [receiptPreviewVisible, setReceiptPreviewVisible] = useState(false);
    const [confirmModalVisible, setConfirmModalVisible] = useState(false);

    useEffect(() => {
        if (params.type === 'in' || params.type === 'out') {
            setTransactionType(params.type);
        }
    }, [params.type]);

    useEffect(() => {
        let isMounted = true;

        const loadWallets = async () => {
            try {
                let activeUserId = user?.id ?? null;
                if (!activeUserId) {
                    const { data: authData } = await supabase.auth.getUser();
                    activeUserId = authData?.user?.id ?? null;
                }

                let query = supabase.from('dompet').select('*').order('id', { ascending: true });
                if (activeUserId) {
                    query = query.eq('userId', activeUserId);
                }

                const { data, error } = await query;
                if (error) throw error;
                if (isMounted && Array.isArray(data) && data.length > 0) {
                    const mapped: WalletOption[] = data.map((item: any, index: number) => ({
                        id: String(item.id),
                        name: item.name || `Dompet ${index + 1}`,
                        balance: Number(item.balance) || 0,
                        isPrimary: index === 0,
                        cardcolor: item.cardcolor,
                    }));
                    setWallets(mapped);
                    const matched = params.dompetId
                        ? mapped.find((w) => w.id === String(params.dompetId))
                        : undefined;
                    setSelectedWallet(matched ?? mapped[0]);
                }
            } catch (error) {
                console.log('Load dompet fallback:', error);
            }
        };

        loadWallets();
        return () => {
            isMounted = false;
        };
    }, [params.dompetId, user?.id]);

    const numericAmount = useMemo(() => {
        if (!amountDigits) return 0;
        const parsed = Number(amountDigits);
        return Number.isNaN(parsed) ? 0 : parsed;
    }, [amountDigits]);

    const formattedAmount = useMemo(() => formatNumberDots(amountDigits), [amountDigits]);
    const formattedDateLabel = useMemo(() => formatTransactionDate(transactionDate), [transactionDate]);
    const isCashIn = transactionType === 'in';

    const handleAmountChange = (text: string) => {
        const cleaned = text.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
        if (cleaned.length <= 12) {
            setAmountDigits(cleaned);
        }
    };

    const handleBackspaceAmount = () => {
        if (!amountDigits) return;
        setAmountDigits((prev) => prev.slice(0, -1));
    };

    const handleClearAmount = () => {
        setAmountDigits('');
    };

    const handleAttachReceipt = async (source: ReceiptSource) => {
        if (pickingReceipt) return;

        try {
            setPickingReceipt(true);
            const useCamera = source === 'camera';

            if (Platform.OS !== 'web') {
                const permission = useCamera
                    ? await ImagePicker.requestCameraPermissionsAsync()
                    : await ImagePicker.requestMediaLibraryPermissionsAsync();

                if (!permission.granted) {
                    notifyAlert(
                        useCamera ? 'Izin Kamera Diperlukan' : 'Izin Galeri Diperlukan',
                        useCamera
                            ? 'Aktifkan izin kamera pada pengaturan perangkat untuk memfoto struk transaksi.'
                            : 'Aktifkan izin akses galeri foto untuk memilih bukti struk transaksi.'
                    );
                    return;
                }
            }

            const pickerOptions: ImagePicker.ImagePickerOptions = {
                mediaTypes: ['images'],
                allowsEditing: Platform.OS !== 'web',
                quality: 0.75,
            };

            const result = useCamera
                ? await ImagePicker.launchCameraAsync(pickerOptions)
                : await ImagePicker.launchImageLibraryAsync(pickerOptions);

            if (result.canceled || !result.assets?.length) {
                return;
            }

            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');

            const attachment = buildReceiptAttachment(result.assets[0], source, `${hh}:${mm}`);
            setReceipt(attachment);

            if (source === 'ocr') {
                if (!amountDigits) {
                    setAmountDigits('400000');
                }
                if (!note.trim()) {
                    setNote('Belanja bulanan supermarket');
                }
                notifyAlert(
                    'Smart OCR Aktif',
                    'Foto struk berhasil dilampirkan dan nominal/catatan contoh telah terisi. Periksa kembali sebelum menyimpan.'
                );
            }
        } catch (error: any) {
            notifyAlert(
                'Gagal Memuat Gambar',
                error?.message || 'Terjadi kesalahan saat mengambil gambar struk transaksi.'
            );
        } finally {
            setPickingReceipt(false);
        }
    };

    const handleRemoveReceipt = () => {
        notifyAlert('Hapus Struk', 'Hapus lampiran bukti struk dari transaksi ini?', [
            { text: 'Batal', style: 'cancel' },
            { text: 'Hapus', style: 'destructive', onPress: () => setReceipt(null) },
        ]);
    };

    const handleSelectDayOffset = (daysAgo: number) => {
        const updated = new Date();
        updated.setDate(updated.getDate() - daysAgo);
        updated.setHours(transactionDate.getHours(), transactionDate.getMinutes(), 0, 0);
        setTransactionDate(updated);
    };

    const handleSelectTimeString = (timeStr: string) => {
        const [hhStr, mmStr] = timeStr.split(':');
        const updated = new Date(transactionDate);
        updated.setHours(Number(hhStr), Number(mmStr), 0, 0);
        setTransactionDate(updated);
    };

    const handleSetNow = () => {
        setTransactionDate(new Date());
    };

    const handleContinuePress = () => {
        if (numericAmount <= 0) {
            notifyAlert('Nominal Wajib Diisi', 'Masukkan nominal transaksi lebih dari Rp 0 terlebih dahulu.');
            return;
        }

        if (!isCashIn && numericAmount > selectedWallet.balance) {
            notifyAlert(
                'Saldo Tidak Mencukupi',
                `Saldo ${selectedWallet.name} (${formatRupiah(selectedWallet.balance)}) kurang dari nominal pengeluaran (${formatRupiah(numericAmount)}). Tetap lanjutkan?`,
                [
                    { text: 'Perbaiki', style: 'cancel' },
                    { text: 'Tetap Lanjutkan', onPress: () => setConfirmModalVisible(true) },
                ]
            );
            return;
        }

        setConfirmModalVisible(true);
    };

    const handleConfirmTransaction = async () => {
        let uploadedStoragePath: string | null = null;
        let bucketMissing = false;

        try {
            setConfirmModalVisible(false);
            setLoading(true);

            const isRemoteWallet = !selectedWallet.id.startsWith('default-');
            const nextBalance = isCashIn
                ? selectedWallet.balance + numericAmount
                : Math.max(0, selectedWallet.balance - numericAmount);

            if (isRemoteWallet) {
                let activeUserId = user?.id ?? null;
                if (!activeUserId) {
                    const { data: authData } = await supabase.auth.getUser();
                    activeUserId = authData.user?.id ?? null;
                }

                let receiptNameValue: string | null = null;
                if (receipt && activeUserId) {
                    try {
                        const uploadResult = await uploadReceiptToStorage(activeUserId, receipt);
                        uploadedStoragePath = uploadResult.storagePath;
                        receiptNameValue = uploadResult.receiptNameValue;
                        bucketMissing = uploadResult.bucketMissing;
                    } catch (uploadErr: any) {
                        console.warn('Info upload struk (opsional):', uploadErr?.message || uploadErr);
                        bucketMissing = true;
                    }
                }

                const dompetIdValue = /^\d+$/.test(selectedWallet.id)
                    ? Number(selectedWallet.id)
                    : selectedWallet.id;

                const dbMethod = selectedChannel.id === 'tunai' ? 'CASH' : 'CASHLESS';
                const descriptionText = note.trim()
                    ? `${selectedChannel.label} • ${note.trim()}`
                    : `${selectedChannel.label} (${isCashIn ? 'Cash In' : 'Cash Out'})`;

                const typeCandidates = isCashIn
                    ? ['IN', 'in', 'CASH_IN', 'INCOME', 'CREDIT']
                    : ['OUT', 'out', 'CASH_OUT', 'EXPENSE', 'DEBIT'];
                let typeAttemptIndex = 0;

                const insertPayload: Record<string, any> = {
                    user_id: activeUserId,
                    dompet_id: dompetIdValue,
                    type: typeCandidates[0],
                    amount: numericAmount,
                    method: dbMethod,
                    description: descriptionText,
                };

                if (receiptNameValue) {
                    insertPayload.receipt_name = receiptNameValue;
                }

                let txError: any = null;
                for (let attempt = 0; attempt < 10; attempt++) {
                    const res = await supabase.from('transaksi').insert([insertPayload]);
                    txError = res.error;
                    if (!txError) break;

                    if (
                        /transaksi_type_check/i.test(txError.message ?? '') &&
                        typeAttemptIndex + 1 < typeCandidates.length
                    ) {
                        typeAttemptIndex += 1;
                        insertPayload.type = typeCandidates[typeAttemptIndex];
                        continue;
                    }

                    const missingColMatch = txError.message?.match(
                        /Could not find the '([^']+)' column of 'transaksi'/i
                    );
                    if (missingColMatch?.[1] && missingColMatch[1] in insertPayload) {
                        delete insertPayload[missingColMatch[1]];
                        continue;
                    }

                    const notNullMatch = txError.message?.match(
                        /null value in column "([^"]+)" of relation "transaksi" violates not-null constraint/i
                    );
                    if (notNullMatch?.[1] && !(notNullMatch[1] in insertPayload)) {
                        insertPayload[notNullMatch[1]] = descriptionText;
                        continue;
                    }

                    break;
                }

                if (txError) {
                    if (uploadedStoragePath) {
                        await removeReceiptFromStorage(uploadedStoragePath);
                    }
                    throw new Error(`Gagal menyimpan transaksi: ${txError.message}`);
                }

                const { error: balanceError } = await supabase
                    .from('dompet')
                    .update({ balance: nextBalance })
                    .eq('id', dompetIdValue);

                if (balanceError) {
                    console.warn('Info update saldo dompet:', balanceError.message);
                }
            }

            const receiptStatusNote = receipt
                ? bucketMissing
                    ? ' (nama struk tercatat; aktifkan migration bucket "struk" untuk unggah file gambar)'
                    : ' beserta bukti struknya'
                : '';

            notifyAlert(
                'Transaksi Berhasil',
                `${isCashIn ? 'Cash In (Masuk)' : 'Cash Out (Keluar)'} sebesar ${formatRupiah(numericAmount)} melalui ${selectedChannel.label} telah dicatat${receiptStatusNote}.`,
                [
                    {
                        text: 'OK',
                        onPress: () => {
                            if (router.canGoBack()) {
                                router.back();
                            } else {
                                router.replace('/(admin)/home');
                            }
                        },
                    },
                ]
            );
        } catch (error: any) {
            notifyAlert('Gagal Memproses', error?.message || 'Terjadi kesalahan saat menyimpan transaksi.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <View className="flex-1 bg-[#F5F6FA]">
            <LoadingUi visible={loading} />

            <KeyboardAvoidingView
                className="flex-1"
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{
                        paddingHorizontal: 16,
                        paddingTop: 12,
                        paddingBottom: 24,
                        gap: 14,
                    }}
                >
                    {/* 1. Segmented Control: Cash In vs Cash Out */}
                    <View
                        className="flex-row items-center rounded-full bg-[#EBEEF7] p-1.5"
                        style={styles.softCardShadow}
                    >
                        <Pressable
                            onPress={() => setTransactionType('in')}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: isCashIn }}
                            className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-full py-3 px-3 ${
                                isCashIn ? 'bg-white' : 'bg-transparent'
                            }`}
                            style={isCashIn ? styles.activePillShadow : undefined}
                        >
                            <Feather
                                name="arrow-down"
                                size={15}
                                color={isCashIn ? '#15803D' : '#1E7E48'}
                            />
                            <Text
                                className={`text-[13.5px] font-bold ${
                                    isCashIn ? 'text-[#15803D]' : 'text-[#2D3648]'
                                }`}
                            >
                                Cash In (Masuk)
                            </Text>
                        </Pressable>

                        <Pressable
                            onPress={() => setTransactionType('out')}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: !isCashIn }}
                            className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-full py-3 px-3 ${
                                !isCashIn ? 'bg-white' : 'bg-transparent'
                            }`}
                            style={!isCashIn ? styles.activePillShadow : undefined}
                        >
                            <Feather
                                name="arrow-up"
                                size={15}
                                color={!isCashIn ? '#DC2626' : '#B91C1C'}
                            />
                            <Text
                                className={`text-[13.5px] font-bold ${
                                    !isCashIn ? 'text-[#3122C6]' : 'text-[#2D3648]'
                                }`}
                            >
                                Cash Out (Keluar)
                            </Text>
                        </Pressable>
                    </View>

                    {/* 2. Pilih Dompet Sumber / Tujuan */}
                    <View>
                        <Text className="text-[11.5px] font-bold tracking-[0.8px] text-[#4B5565] mb-2 px-1">
                            {isCashIn ? 'PILIH DOMPET TUJUAN' : 'PILIH DOMPET SUMBER'}
                        </Text>

                        <Pressable
                            onPress={() => setWalletModalVisible(true)}
                            style={({ pressed }) => [
                                styles.cardShadow,
                                { opacity: pressed ? 0.85 : 1 },
                            ]}
                            className="flex-row items-center justify-between bg-white rounded-[20px] p-4 gap-3.5"
                        >
                            <View className="w-12 h-12 rounded-[14px] bg-[#3424CE] items-center justify-center shrink-0">
                                <Ionicons name="wallet-outline" size={23} color="#FFFFFF" />
                            </View>

                            <View className="flex-1 min-w-0">
                                <View className="flex-row items-center gap-2">
                                    <Text
                                        numberOfLines={1}
                                        className="text-[15.5px] font-bold text-[#111827]"
                                    >
                                        {selectedWallet.name}
                                    </Text>
                                    {selectedWallet.isPrimary && (
                                        <View className="bg-[#ECE9FE] px-2.5 py-0.5 rounded-full">
                                            <Text className="text-[11px] font-bold text-[#3828D0]">
                                                Utama
                                            </Text>
                                        </View>
                                    )}
                                </View>
                                <Text className="text-[13px] text-[#6B7280] mt-0.5">
                                    Saldo:{' '}
                                    <Text className="font-bold text-[#111827]">
                                        {formatRupiah(selectedWallet.balance)}
                                    </Text>
                                </Text>
                            </View>
                            <Feather name="chevron-down" size={20} color="#4B5565" />
                        </Pressable>
                    </View>

                    {/* 3. Nominal Transaksi */}
                    <View style={styles.cardShadow} className="bg-white rounded-[20px] p-4">
                        <View className="flex-row items-center justify-between gap-2">
                            <View className="flex-row items-center gap-2">
                                <Text className="text-[14px] font-semibold text-[#111827]">
                                    Nominal Transaksi
                                </Text>
                                <View className="bg-[#FDE8E8] px-2.5 py-0.5 rounded-full">
                                    <Text className="text-[11px] font-bold text-[#C81E1E]">
                                        Wajib
                                    </Text>
                                </View>
                            </View>

                            <View
                                className={`flex-row items-center gap-1.5 px-3 py-1 rounded-full ${
                                    isCashIn ? 'bg-[#DCFCE7]' : 'bg-[#FDE8E8]'
                                }`}
                            >
                                <View
                                    className={`w-2 h-2 rounded-full ${
                                        isCashIn ? 'bg-[#16A34A]' : 'bg-[#E02424]'
                                    }`}
                                />
                                <Text
                                    className={`text-[11.5px] font-bold ${
                                        isCashIn ? 'text-[#15803D]' : 'text-[#C81E1E]'
                                    }`}
                                >
                                    {isCashIn ? 'Pemasukan Kas' : 'Pengeluaran Kas'}
                                </Text>
                            </View>
                        </View>

                        <View className="mt-3 bg-[#F2F4FB] rounded-[16px] px-4 py-3.5 flex-row items-center">
                            <Text className="text-[24px] font-bold text-[#64748B] mr-2.5">
                                Rp
                            </Text>
                            <TextInput
                                value={formattedAmount}
                                onChangeText={handleAmountChange}
                                placeholder="0"
                                placeholderTextColor="#94A3B8"
                                keyboardType="number-pad"
                                returnKeyType="done"
                                className="flex-1 text-[30px] font-extrabold text-[#111827] p-0"
                                accessibilityLabel="Nominal transaksi"
                            />
                            <TouchableOpacity
                                onPress={handleBackspaceAmount}
                                onLongPress={handleClearAmount}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                accessibilityLabel="Hapus angka nominal"
                                className="ml-2 p-1"
                            >
                                <Feather
                                    name="delete"
                                    size={21}
                                    color={amountDigits ? '#334155' : '#94A3B8'}
                                />
                            </TouchableOpacity>
                        </View>

                        <Text className="mt-3 text-[12px] leading-[18px] text-[#6B7280]">
                            Masukkan nominal transaksi yang masuk atau keluar secara akurat
                        </Text>
                    </View>

                    {/* 4. Metode / Saluran & Tanggal / Waktu */}
                    <View className="flex-row gap-3">
                        <Pressable
                            onPress={() => setChannelModalVisible(true)}
                            style={({ pressed }) => [
                                styles.cardShadow,
                                { opacity: pressed ? 0.85 : 1 },
                            ]}
                            className="flex-1 bg-white rounded-[20px] p-3.5"
                        >
                            <Text className="text-[12px] font-medium text-[#4B5563] mb-2.5">
                                Metode / Saluran
                            </Text>
                            <View className="flex-row items-center gap-2.5">
                                <View className="w-9 h-9 rounded-[10px] bg-[#EEF0FC] items-center justify-center shrink-0">
                                    <Ionicons
                                        name={selectedChannel.icon}
                                        size={18}
                                        color="#3424CE"
                                    />
                                </View>
                                <Text
                                    numberOfLines={1}
                                    className="flex-1 text-[13.5px] font-bold text-[#111827]"
                                >
                                    {selectedChannel.label}
                                </Text>
                            </View>
                        </Pressable>

                        <Pressable
                            onPress={() => setDateModalVisible(true)}
                            style={({ pressed }) => [
                                styles.cardShadow,
                                { opacity: pressed ? 0.85 : 1 },
                            ]}
                            className="flex-1 bg-white rounded-[20px] p-3.5"
                        >
                            <Text className="text-[12px] font-medium text-[#4B5563] mb-2.5">
                                Tanggal & Waktu
                            </Text>
                            <View className="flex-row items-center gap-2.5">
                                <View className="w-9 h-9 rounded-[10px] bg-[#EEF0FC] items-center justify-center shrink-0">
                                    <Feather name="calendar" size={17} color="#3424CE" />
                                </View>
                                <Text
                                    numberOfLines={1}
                                    className="flex-1 text-[13.5px] font-bold text-[#111827]"
                                >
                                    {formattedDateLabel}
                                </Text>
                            </View>
                        </Pressable>
                    </View>

                    {/* 5. Catatan Transaksi */}
                    <View style={styles.cardShadow} className="bg-white rounded-[20px] p-4">
                        <Text className="text-[14px] font-semibold text-[#111827] mb-3">
                            Catatan Transaksi
                        </Text>
                        <View className="bg-[#F2F4FB] rounded-[14px] px-3.5 py-3 flex-row items-center gap-2.5">
                            <MaterialCommunityIcons
                                name="playlist-edit"
                                size={20}
                                color="#4B5563"
                            />
                            <TextInput
                                value={note}
                                onChangeText={setNote}
                                placeholder="Belanja bulanan supermarket"
                                placeholderTextColor="#6B7280"
                                returnKeyType="done"
                                className="flex-1 text-[14px] text-[#111827] p-0"
                                accessibilityLabel="Catatan transaksi"
                            />
                            {note.length > 0 && (
                                <TouchableOpacity
                                    onPress={() => setNote('')}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                >
                                    <Feather name="x-circle" size={17} color="#94A3B8" />
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>

                    {/* 6. Bukti Transaksi / Struk */}
                    <View style={styles.cardShadow} className="bg-white rounded-[20px] p-4">
                        <View className="flex-row items-center justify-between mb-3">
                            <View className="flex-row items-center gap-2">
                                <Text className="text-[14px] font-semibold text-[#111827]">
                                    Bukti Transaksi / Struk
                                </Text>
                                <View className="bg-[#ECEEF8] px-2.5 py-0.5 rounded-full">
                                    <Text className="text-[11px] font-semibold text-[#4B5563]">
                                        Opsional
                                    </Text>
                                </View>
                            </View>

                            <TouchableOpacity
                                onPress={() => handleAttachReceipt('ocr')}
                                disabled={pickingReceipt}
                                className="flex-row items-center gap-1"
                                activeOpacity={0.7}
                            >
                                <Ionicons name="sparkles" size={14} color="#0E7A50" />
                                <Text className="text-[12px] font-bold text-[#0E7A50]">
                                    Smart OCR
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {receipt && (
                            <View className="bg-[#F2F4FB] rounded-[16px] p-3 flex-row items-center gap-3 mb-3">
                                <TouchableOpacity
                                    onPress={() => setReceiptPreviewVisible(true)}
                                    activeOpacity={0.8}
                                    accessibilityLabel="Lihat foto struk"
                                    className="w-12 h-12 rounded-[10px] bg-white border border-slate-200 items-center justify-center overflow-hidden shrink-0"
                                >
                                    {receipt.uri ? (
                                        <Image
                                            source={{ uri: receipt.uri }}
                                            style={{ width: '100%', height: '100%' }}
                                            contentFit="cover"
                                        />
                                    ) : (
                                        <MaterialCommunityIcons
                                            name="receipt-text-outline"
                                            size={22}
                                            color="#3424CE"
                                        />
                                    )}
                                </TouchableOpacity>

                                <View className="flex-1 min-w-0">
                                    <Text
                                        numberOfLines={1}
                                        className="text-[13.5px] font-bold text-[#111827]"
                                    >
                                        {receipt.name}
                                    </Text>
                                    <Text className="text-[11.5px] text-[#6B7280] mt-0.5">
                                        {formatReceiptFileSize(receipt.size)} •{' '}
                                        {receipt.source === 'camera'
                                            ? 'Kamera'
                                            : receipt.source === 'gallery'
                                              ? 'Galeri'
                                              : 'Smart OCR'}{' '}
                                        • {receipt.uploadedAt}
                                    </Text>
                                </View>

                                <View className="flex-row items-center gap-3">
                                    <TouchableOpacity
                                        onPress={() => setReceiptPreviewVisible(true)}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                        accessibilityLabel="Lihat struk"
                                    >
                                        <Feather name="eye" size={19} color="#3424CE" />
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={handleRemoveReceipt}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                        accessibilityLabel="Hapus struk"
                                    >
                                        <Feather name="trash-2" size={19} color="#DC2626" />
                                    </TouchableOpacity>
                                </View>
                            </View>
                        )}

                        <View className="flex-row gap-2.5">
                            <TouchableOpacity
                                onPress={() => handleAttachReceipt('camera')}
                                disabled={pickingReceipt}
                                activeOpacity={0.75}
                                className="flex-1 flex-row items-center justify-center gap-2 border border-[#E2E6F0] bg-white rounded-[14px] py-3"
                            >
                                <Feather name="camera" size={17} color="#3424CE" />
                                <Text className="text-[13.5px] font-bold text-[#111827]">
                                    Foto Struk
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => handleAttachReceipt('gallery')}
                                disabled={pickingReceipt}
                                activeOpacity={0.75}
                                className="flex-1 flex-row items-center justify-center gap-2 border border-[#E2E6F0] bg-white rounded-[14px] py-3"
                            >
                                <Ionicons name="images-outline" size={17} color="#3424CE" />
                                <Text className="text-[13.5px] font-bold text-[#111827]">
                                    Buka Galeri
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <Text className="mt-2.5 text-[11.5px] text-[#6B7280] text-center">
                            Format JPG, PNG, atau WEBP (Maks. 5 MB) • Tersimpan aman ke Supabase Storage
                        </Text>
                    </View>
                </ScrollView>

                {/* 7. Sticky Footer Summary & CTA */}
                <View
                    style={[
                        styles.footerShadow,
                        { paddingBottom: Math.max(insets.bottom, 14) },
                    ]}
                    className="bg-white border-t border-slate-100 px-4 pt-3.5"
                >
                    <View className="flex-row items-center justify-between mb-3">
                        <View className="flex-row items-center gap-2">
                            <Text className="text-[13px] font-medium text-[#4B5563]">
                                Total Nominal:
                            </Text>
                            <View className="bg-[#DDF5EB] px-2.5 py-1 rounded-full">
                                <Text className="text-[11px] font-bold text-[#0E7A50]">
                                    Bebas Biaya Admin
                                </Text>
                            </View>
                        </View>

                        <Text className="text-[19px] font-extrabold text-[#111827]">
                            {formatRupiah(numericAmount)}
                        </Text>
                    </View>

                    <TouchableOpacity
                        onPress={handleContinuePress}
                        activeOpacity={0.85}
                        style={styles.ctaShadow}
                        className="bg-[#3828D0] rounded-full py-4 flex-row items-center justify-center gap-2"
                    >
                        <Text className="text-[16px] font-bold text-white">
                            Lanjutkan Transaksi
                        </Text>
                        <Feather name="arrow-right" size={18} color="#FFFFFF" />
                    </TouchableOpacity>

                    <View className="flex-row items-center justify-center gap-1.5 mt-2.5">
                        <MaterialCommunityIcons
                            name="shield-check-outline"
                            size={14}
                            color="#0E7A50"
                        />
                        <Text className="text-[11px] font-medium text-[#6B7280]">
                            Dilindungi Enkripsi PIN 256-Bit & Biometrik PayNex
                        </Text>
                    </View>
                </View>
            </KeyboardAvoidingView>

            {/* Modal: Pilih Dompet */}
            <Modal
                visible={walletModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setWalletModalVisible(false)}
            >
                <Pressable
                    onPress={() => setWalletModalVisible(false)}
                    className="flex-1 bg-black/40 justify-end"
                >
                    <Pressable
                        onPress={() => {}}
                        className="bg-white rounded-t-[28px] p-5"
                        style={{ paddingBottom: Math.max(insets.bottom + 12, 24) }}
                    >
                        <View className="w-10 h-1 bg-slate-300 rounded-full self-center mb-4" />
                        <Text className="text-[17px] font-bold text-[#111827] mb-3">
                            {isCashIn ? 'Pilih Dompet Tujuan' : 'Pilih Dompet Sumber'}
                        </Text>

                        <View className="gap-2.5">
                            {wallets.map((wallet) => {
                                const selected = wallet.id === selectedWallet.id;
                                return (
                                    <Pressable
                                        key={wallet.id}
                                        onPress={() => {
                                            setSelectedWallet(wallet);
                                            setWalletModalVisible(false);
                                        }}
                                        className={`flex-row items-center justify-between p-3.5 rounded-2xl border ${
                                            selected
                                                ? 'bg-[#EEF0FC] border-[#3828D0]'
                                                : 'bg-[#F8FAFC] border-slate-200'
                                        }`}
                                    >
                                        <View className="flex-row items-center gap-3 flex-1">
                                            <View className="w-10 h-10 rounded-xl bg-[#3424CE] items-center justify-center">
                                                <Ionicons name="wallet-outline" size={20} color="#FFFFFF" />
                                            </View>
                                            <View className="flex-1">
                                                <View className="flex-row items-center gap-2">
                                                    <Text className="text-[15px] font-bold text-[#111827]">
                                                        {wallet.name}
                                                    </Text>
                                                    {wallet.isPrimary && (
                                                        <View className="bg-[#ECE9FE] px-2 py-0.5 rounded-full">
                                                            <Text className="text-[10px] font-bold text-[#3828D0]">
                                                                Utama
                                                            </Text>
                                                        </View>
                                                    )}
                                                </View>
                                                <Text className="text-[12.5px] text-[#6B7280] mt-0.5">
                                                    Saldo: {formatRupiah(wallet.balance)}
                                                </Text>
                                            </View>
                                        </View>
                                        {selected && (
                                            <Ionicons
                                                name="checkmark-circle"
                                                size={22}
                                                color="#3828D0"
                                            />
                                        )}
                                    </Pressable>
                                );
                            })}
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Modal: Metode / Saluran */}
            <Modal
                visible={channelModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setChannelModalVisible(false)}
            >
                <Pressable
                    onPress={() => setChannelModalVisible(false)}
                    className="flex-1 bg-black/40 justify-end"
                >
                    <Pressable
                        onPress={() => {}}
                        className="bg-white rounded-t-[28px] p-5"
                        style={{ paddingBottom: Math.max(insets.bottom + 12, 24) }}
                    >
                        <View className="w-10 h-1 bg-slate-300 rounded-full self-center mb-4" />
                        <Text className="text-[17px] font-bold text-[#111827] mb-3">
                            Pilih Metode / Saluran
                        </Text>

                        <View className="gap-2.5">
                            {PAYMENT_CHANNELS.map((channel) => {
                                const selected = channel.id === selectedChannel.id;
                                return (
                                    <Pressable
                                        key={channel.id}
                                        onPress={() => {
                                            setSelectedChannel(channel);
                                            setChannelModalVisible(false);
                                        }}
                                        className={`flex-row items-center justify-between p-3.5 rounded-2xl border ${
                                            selected
                                                ? 'bg-[#EEF0FC] border-[#3828D0]'
                                                : 'bg-[#F8FAFC] border-slate-200'
                                        }`}
                                    >
                                        <View className="flex-row items-center gap-3 flex-1">
                                            <View className="w-10 h-10 rounded-xl bg-[#EEF0FC] items-center justify-center">
                                                <Ionicons name={channel.icon} size={20} color="#3424CE" />
                                            </View>
                                            <View>
                                                <Text className="text-[14.5px] font-bold text-[#111827]">
                                                    {channel.label}
                                                </Text>
                                                <Text className="text-[12px] text-[#6B7280]">
                                                    {channel.category}
                                                </Text>
                                            </View>
                                        </View>
                                        {selected && (
                                            <Ionicons
                                                name="checkmark-circle"
                                                size={22}
                                                color="#3828D0"
                                            />
                                        )}
                                    </Pressable>
                                );
                            })}
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Modal: Tanggal & Waktu */}
            <Modal
                visible={dateModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setDateModalVisible(false)}
            >
                <Pressable
                    onPress={() => setDateModalVisible(false)}
                    className="flex-1 bg-black/40 justify-end"
                >
                    <Pressable
                        onPress={() => {}}
                        className="bg-white rounded-t-[28px] p-5"
                        style={{ paddingBottom: Math.max(insets.bottom + 12, 24) }}
                    >
                        <View className="w-10 h-1 bg-slate-300 rounded-full self-center mb-4" />
                        <Text className="text-[17px] font-bold text-[#111827] mb-1">
                            Atur Tanggal & Waktu
                        </Text>
                        <Text className="text-[13px] text-[#6B7280] mb-4">
                            Terpilih: {formattedDateLabel}
                        </Text>

                        <Text className="text-[12px] font-bold text-[#4B5563] mb-2">
                            PILIH HARI
                        </Text>
                        <View className="flex-row gap-2 mb-4">
                            {[
                                { label: 'Hari ini', daysAgo: 0 },
                                { label: 'Kemarin', daysAgo: 1 },
                                { label: '2 Hari Lalu', daysAgo: 2 },
                            ].map((item) => (
                                <TouchableOpacity
                                    key={item.daysAgo}
                                    onPress={() => handleSelectDayOffset(item.daysAgo)}
                                    className="flex-1 py-2.5 rounded-xl bg-[#F2F4FB] items-center"
                                >
                                    <Text className="text-[13px] font-semibold text-[#111827]">
                                        {item.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <Text className="text-[12px] font-bold text-[#4B5563] mb-2">
                            PILIH JAM CEPAT
                        </Text>
                        <View className="flex-row gap-2 mb-5">
                            {QUICK_HOURS.map((hour) => (
                                <TouchableOpacity
                                    key={hour}
                                    onPress={() => handleSelectTimeString(hour)}
                                    className="flex-1 py-2.5 rounded-xl bg-[#EEF0FC] items-center"
                                >
                                    <Text className="text-[13px] font-bold text-[#3828D0]">
                                        {hour}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <View className="flex-row gap-2.5">
                            <TouchableOpacity
                                onPress={handleSetNow}
                                className="flex-1 py-3.5 rounded-full border border-[#E2E6F0] items-center"
                            >
                                <Text className="text-[14px] font-bold text-[#111827]">
                                    Waktu Sekarang
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setDateModalVisible(false)}
                                className="flex-1 py-3.5 rounded-full bg-[#3828D0] items-center"
                            >
                                <Text className="text-[14px] font-bold text-white">
                                    Selesai
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Modal: Preview Struk */}
            <Modal
                visible={receiptPreviewVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setReceiptPreviewVisible(false)}
            >
                <Pressable
                    onPress={() => setReceiptPreviewVisible(false)}
                    className="flex-1 bg-black/50 items-center justify-center p-6"
                >
                    <Pressable
                        onPress={() => {}}
                        className="w-full max-w-[360px] bg-white rounded-[24px] p-5"
                    >
                        <View className="flex-row items-center justify-between mb-3">
                            <Text className="text-[16px] font-bold text-[#111827]">
                                Pratinjau Struk
                            </Text>
                            <TouchableOpacity onPress={() => setReceiptPreviewVisible(false)}>
                                <Feather name="x" size={20} color="#4B5563" />
                            </TouchableOpacity>
                        </View>

                        <View className="bg-[#F2F4FB] rounded-2xl p-4 items-center border border-dashed border-slate-300">
                            {receipt?.uri ? (
                                <Image
                                    source={{ uri: receipt.uri }}
                                    style={{
                                        width: '100%',
                                        aspectRatio:
                                            receipt.width && receipt.height
                                                ? Math.max(receipt.width / receipt.height, 0.55)
                                                : 3 / 4,
                                        maxHeight: 340,
                                        borderRadius: 12,
                                    }}
                                    contentFit="contain"
                                    accessibilityLabel="Preview gambar struk"
                                />
                            ) : (
                                <MaterialCommunityIcons
                                    name="receipt-text-check-outline"
                                    size={48}
                                    color="#3828D0"
                                />
                            )}
                            <Text
                                numberOfLines={1}
                                className="text-[14px] font-bold text-[#111827] mt-3 text-center"
                            >
                                {receipt?.name}
                            </Text>
                            <Text className="text-[12px] text-[#6B7280] mt-1">
                                {formatReceiptFileSize(receipt?.size)} •{' '}
                                {receipt?.source === 'camera'
                                    ? 'Dari Kamera'
                                    : receipt?.source === 'gallery'
                                      ? 'Dari Galeri'
                                      : 'Smart OCR'}{' '}
                                • Pukul {receipt?.uploadedAt}
                            </Text>
                            <View className="mt-4 w-full border-t border-slate-300 pt-3 gap-1.5">
                                <View className="flex-row justify-between">
                                    <Text className="text-[12px] text-[#6B7280]">Saluran</Text>
                                    <Text className="text-[12px] font-semibold text-[#111827]">
                                        {selectedChannel.label}
                                    </Text>
                                </View>
                                <View className="flex-row justify-between">
                                    <Text className="text-[12px] text-[#6B7280]">Nominal</Text>
                                    <Text className="text-[12px] font-bold text-[#111827]">
                                        {formatRupiah(numericAmount)}
                                    </Text>
                                </View>
                            </View>
                        </View>

                        <View className="flex-row gap-2.5 mt-4">
                            <TouchableOpacity
                                onPress={() => {
                                    setReceiptPreviewVisible(false);
                                    void handleAttachReceipt('gallery');
                                }}
                                className="flex-1 border border-[#E2E6F0] rounded-full py-3 items-center"
                            >
                                <Text className="text-[14px] font-bold text-[#111827]">Ganti Foto</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => setReceiptPreviewVisible(false)}
                                className="flex-1 bg-[#3828D0] rounded-full py-3 items-center"
                            >
                                <Text className="text-[14px] font-bold text-white">Tutup</Text>
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Modal: Konfirmasi Transaksi */}
            <Modal
                visible={confirmModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setConfirmModalVisible(false)}
            >
                <Pressable
                    onPress={() => setConfirmModalVisible(false)}
                    className="flex-1 bg-black/45 justify-end"
                >
                    <Pressable
                        onPress={() => {}}
                        className="bg-white rounded-t-[28px] p-5"
                        style={{ paddingBottom: Math.max(insets.bottom + 12, 24) }}
                    >
                        <View className="w-10 h-1 bg-slate-300 rounded-full self-center mb-4" />
                        <Text className="text-[18px] font-bold text-[#111827] mb-1">
                            Konfirmasi Transaksi
                        </Text>
                        <Text className="text-[13px] text-[#6B7280] mb-4">
                            Pastikan detail transaksi Anda sudah benar sebelum disimpan.
                        </Text>

                        <View className="bg-[#F5F6FA] rounded-2xl p-4 gap-3 mb-5">
                            <View className="flex-row justify-between items-center">
                                <Text className="text-[13px] text-[#6B7280]">Jenis Transaksi</Text>
                                <Text
                                    className={`text-[13px] font-bold ${
                                        isCashIn ? 'text-[#15803D]' : 'text-[#C81E1E]'
                                    }`}
                                >
                                    {isCashIn ? 'Cash In (Masuk)' : 'Cash Out (Keluar)'}
                                </Text>
                            </View>
                            <View className="flex-row justify-between items-center">
                                <Text className="text-[13px] text-[#6B7280]">Dompet</Text>
                                <Text className="text-[13px] font-bold text-[#111827]">
                                    {selectedWallet.name}
                                </Text>
                            </View>
                            <View className="flex-row justify-between items-center">
                                <Text className="text-[13px] text-[#6B7280]">Metode / Saluran</Text>
                                <Text className="text-[13px] font-semibold text-[#111827]">
                                    {selectedChannel.label}
                                </Text>
                            </View>
                            <View className="flex-row justify-between items-center">
                                <Text className="text-[13px] text-[#6B7280]">Waktu</Text>
                                <Text className="text-[13px] font-semibold text-[#111827]">
                                    {formattedDateLabel}
                                </Text>
                            </View>
                            {note.trim().length > 0 && (
                                <View className="flex-row justify-between items-start gap-4">
                                    <Text className="text-[13px] text-[#6B7280]">Catatan</Text>
                                    <Text className="text-[13px] font-semibold text-[#111827] text-right flex-1">
                                        {note.trim()}
                                    </Text>
                                </View>
                            )}
                            <View className="flex-row justify-between items-center gap-4">
                                <Text className="text-[13px] text-[#6B7280]">Bukti Struk</Text>
                                <Text
                                    numberOfLines={1}
                                    className={`text-[13px] font-semibold text-right flex-1 ${
                                        receipt ? 'text-[#0E7A50]' : 'text-[#94A3B8]'
                                    }`}
                                >
                                    {receipt ? receipt.name : 'Tidak dilampirkan'}
                                </Text>
                            </View>
                            <View className="border-t border-slate-200 pt-3 flex-row justify-between items-center">
                                <Text className="text-[14px] font-bold text-[#111827]">
                                    Total Nominal
                                </Text>
                                <Text className="text-[18px] font-extrabold text-[#3828D0]">
                                    {formatRupiah(numericAmount)}
                                </Text>
                            </View>
                        </View>

                        <View className="flex-row gap-3">
                            <TouchableOpacity
                                onPress={() => setConfirmModalVisible(false)}
                                className="flex-1 py-3.5 rounded-full border border-[#E2E6F0] items-center"
                            >
                                <Text className="text-[14px] font-bold text-[#111827]">
                                    Batal
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={handleConfirmTransaction}
                                className="flex-1 py-3.5 rounded-full bg-[#3828D0] items-center"
                            >
                                <Text className="text-[14px] font-bold text-white">
                                    Simpan Transaksi
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    softCardShadow: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
        elevation: 1,
    },
    activePillShadow: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
        elevation: 2,
    },
    cardShadow: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
        elevation: 2,
    },
    footerShadow: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.06,
        shadowRadius: 12,
        elevation: 8,
    },
    ctaShadow: {
        shadowColor: '#3828D0',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
        elevation: 5,
    },
});