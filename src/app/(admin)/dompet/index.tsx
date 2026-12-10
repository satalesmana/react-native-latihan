import { ActionButton, CardColorPicker, CardDompet, LoadingUi, MyButton, TransactionList } from '@/components';
import { CARD_ACCENTS, CARD_THEMES, DEFAULT_CARD_ACCENT, DEFAULT_CARD_THEME } from '@/constants/cardThemes';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    RefreshControl,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { supabase } from '../../../../lib/supabase';

const CUSTOM_COLORS = [
    '#3525CD',
    '#0F766E',
    '#B45309',
    '#BE123C',
    '#1D4ED8',
    '#4338CA',
    '#15803D',
    '#1E293B',
];

interface NewDompetModalProps {
    visible: boolean;
    onClose: () => void;
    onSuccess?: (createdDompet: any) => void;
    fallbackUserId?: string | null;
}

function showPopupAlert(title: string, message: string, onOk?: () => void) {
    if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
            window.alert(`${title}\n\n${message}`);
        }
        onOk?.();
        return;
    }

    Alert.alert(title, message, [{ text: 'OK', onPress: onOk }], { cancelable: false });
}

function showConfirmAlert(title: string, message: string, onConfirm: () => void) {
    if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
            if (window.confirm(`${title}\n\n${message}`)) {
                onConfirm();
            }
        }
        return;
    }

    Alert.alert(title, message, [
        { text: 'Batal', style: 'cancel' },
        { text: 'Hapus', style: 'destructive', onPress: onConfirm },
    ]);
}

function isCashInType(typeValue: unknown): boolean {
    const normalized = String(typeValue ?? '').trim().toLowerCase();
    return normalized === 'in' || normalized === 'cash_in' || normalized === 'income' || normalized === 'credit';
}

function formatTanggal(isoStr?: string | null): string {
    const d = isoStr ? new Date(isoStr) : new Date();
    if (Number.isNaN(d.getTime())) return 'Baru saja';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} • ${hh}:${mm}`;
}

export function NewDompetModal({
    visible,
    onClose,
    onSuccess,
    fallbackUserId = null,
}: NewDompetModalProps) {
    const [name, setName] = useState('');
    const [balanceText, setBalanceText] = useState('');
    const [themeId, setThemeId] = useState<string>(DEFAULT_CARD_THEME.id);
    const [color, setColor] = useState<string>(DEFAULT_CARD_ACCENT.color);
    const [hexInput, setHexInput] = useState<string>(DEFAULT_CARD_ACCENT.color);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (visible) {
            setName('');
            setBalanceText('');
            setThemeId(DEFAULT_CARD_THEME.id);
            setColor(DEFAULT_CARD_ACCENT.color);
            setHexInput(DEFAULT_CARD_ACCENT.color);
            setSubmitting(false);
        }
    }, [visible]);

    const selectedTheme = useMemo(
        () => CARD_THEMES.find((t) => t.id === themeId) ?? DEFAULT_CARD_THEME,
        [themeId]
    );

    const parsedBalance = useMemo(() => {
        const cleaned = balanceText.replace(/[^0-9-]/g, '');
        const num = Number(cleaned);
        return Number.isNaN(num) ? 0 : Math.trunc(num);
    }, [balanceText]);

    const handleHexChange = (val: string) => {
        setHexInput(val);
        const trimmed = val.trim();
        const normalized = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
        if (/^#[0-9A-Fa-f]{6}$/.test(normalized)) {
            setColor(normalized.toUpperCase());
        }
    };

    const handleClose = () => {
        if (submitting) return;
        onClose();
    };

    const handleSave = async () => {
        if (submitting) return;

        const cleanName = name.trim();
        if (!cleanName) {
            showPopupAlert('Peringatan', 'Nama dompet wajib diisi.');
            return;
        }

        try {
            setSubmitting(true);
            const { data: authData } = await supabase.auth.getUser();
            const activeUserId = authData?.user?.id ?? fallbackUserId ?? null;

            const insertPayload: {
                userId?: string;
                name: string;
                balance: number;
                cardbackground: string;
                cardcolor: string;
            } = {
                name: cleanName,
                balance: parsedBalance,
                cardbackground: String(themeId),
                cardcolor: String(color),
            };

            if (activeUserId) {
                insertPayload.userId = String(activeUserId);
            }

            const { data: created, error } = await supabase
                .from('dompet')
                .insert([insertPayload])
                .select()
                .single();

            if (error) throw error;

            onClose();
            showPopupAlert('Sukses', `Dompet "${cleanName}" berhasil dibuat.`, () => {
                onSuccess?.(created);
            });
        } catch (err: any) {
            showPopupAlert('Error', err?.message || 'Gagal menyimpan dompet baru.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={handleClose}
        >
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                className="flex-1 bg-black/50 justify-center p-4"
            >
                <View className="bg-white rounded-3xl p-5 max-h-[90%]">
                    <ScrollView showsVerticalScrollIndicator={false}>
                        <View className="flex-row items-center justify-between mb-4">
                            <Text className="text-[18px] font-bold text-[#131B2E]">
                                Tambah Dompet Baru
                            </Text>
                            <TouchableOpacity
                                onPress={handleClose}
                                disabled={submitting}
                                className="w-8 h-8 rounded-full bg-slate-100 items-center justify-center"
                            >
                                <Feather name="x" size={18} color="#131B2E" />
                            </TouchableOpacity>
                        </View>

                        <View className="mb-4">
                            <CardDompet
                                saldo={parsedBalance}
                                namaDompet={name.trim() || 'Nama Dompet'}
                                nomorKartu="0000"
                                validThru="12/29"
                                theme={selectedTheme}
                                accentColor={color}
                            />
                        </View>

                        <View className="mb-3">
                            <Text className="text-[13px] font-semibold text-[#131B2E] mb-1.5">
                                Nama Dompet
                            </Text>
                            <TextInput
                                value={name}
                                onChangeText={setName}
                                placeholder="Contoh: Kas Harian, Tabungan"
                                placeholderTextColor="#9CA3AF"
                                editable={!submitting}
                                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-[14px] text-[#131B2E] bg-[#F9FAFB]"
                            />
                        </View>

                        <View className="mb-4">
                            <Text className="text-[13px] font-semibold text-[#131B2E] mb-1.5">
                                Saldo Awal
                            </Text>
                            <TextInput
                                value={balanceText}
                                onChangeText={setBalanceText}
                                placeholder="0"
                                keyboardType="numeric"
                                placeholderTextColor="#9CA3AF"
                                editable={!submitting}
                                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-[14px] text-[#131B2E] bg-[#F9FAFB]"
                            />
                        </View>

                        <View className="mb-4">
                            <Text className="text-[13px] font-semibold text-[#131B2E] mb-2">
                                Tema Kartu
                            </Text>
                            <View className="flex-row flex-wrap gap-2">
                                {CARD_THEMES.map((item) => {
                                    const active = item.id === themeId;
                                    return (
                                        <TouchableOpacity
                                            key={item.id}
                                            onPress={() => setThemeId(item.id)}
                                            disabled={submitting}
                                            className={`px-3 py-1.5 rounded-full border ${
                                                active
                                                    ? 'bg-[#3525CD] border-[#3525CD]'
                                                    : 'bg-white border-slate-200'
                                            }`}
                                        >
                                            <Text
                                                className={`text-[12px] font-semibold ${
                                                    active ? 'text-white' : 'text-[#131B2E]'
                                                }`}
                                            >
                                                {item.name}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        <View className="mb-5">
                            <Text className="text-[13px] font-semibold text-[#131B2E] mb-2">
                                Custom Warna
                            </Text>

                            <View className="flex-row flex-wrap gap-2.5 mb-3">
                                {CUSTOM_COLORS.map((hex) => {
                                    const active = color.toUpperCase() === hex.toUpperCase();
                                    return (
                                        <TouchableOpacity
                                            key={hex}
                                            onPress={() => {
                                                setColor(hex);
                                                setHexInput(hex);
                                            }}
                                            disabled={submitting}
                                            style={{ backgroundColor: hex }}
                                            className={`w-9 h-9 rounded-full items-center justify-center ${
                                                active ? 'border-2 border-[#131B2E]' : ''
                                            }`}
                                        >
                                            {active && <Feather name="check" size={16} color="#FFFFFF" />}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <CardColorPicker
                                accents={CARD_ACCENTS}
                                selectedColor={color}
                                onSelectColor={(c) => {
                                    setColor(c);
                                    setHexInput(c);
                                }}
                            />

                            <View className="flex-row items-center gap-2.5 mt-3">
                                <View
                                    style={{ backgroundColor: color }}
                                    className="w-10 h-10 rounded-xl border border-slate-200"
                                />
                                <TextInput
                                    value={hexInput}
                                    onChangeText={handleHexChange}
                                    placeholder="#3525CD"
                                    maxLength={7}
                                    autoCapitalize="characters"
                                    placeholderTextColor="#9CA3AF"
                                    editable={!submitting}
                                    className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-[13px] font-semibold text-[#131B2E] bg-[#F9FAFB]"
                                />
                            </View>
                        </View>

                        <View className="flex-col gap-2">
                            <MyButton
                                text={submitting ? 'Menyimpan...' : 'Simpan Dompet'}
                                btnType="Primary"
                                action={handleSave}
                            />
                            <MyButton
                                text="Batal"
                                btnType="Secondary"
                                action={handleClose}
                            />
                        </View>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

export default function AdminDompetScreen() {
    const router = useRouter();
    const params = useLocalSearchParams<{ id?: string }>();

    const [userId, setUserId] = useState<string | null>(null);
    const [dompetList, setDompetList] = useState<any[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(
        params.id ? String(params.id) : null
    );
    const [transaksi, setTransaksi] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [createModalVisible, setCreateModalVisible] = useState(!params.id);

    useEffect(() => {
        if (params.id) {
            setSelectedId(String(params.id));
            setCreateModalVisible(false);
        }
    }, [params.id]);

    const loadTransactionsForDompet = useCallback(async (dompetId: string | null) => {
        if (!dompetId) {
            setTransaksi([]);
            return;
        }

        const dompetIdValue = /^\d+$/.test(dompetId) ? Number(dompetId) : dompetId;
        const { data: txRows, error: txError } = await supabase
            .from('transaksi')
            .select('*')
            .eq('dompet_id', dompetIdValue)
            .order('id', { ascending: false })
            .limit(20);

        if (txError) {
            console.log('Info load transaksi dompet:', txError.message);
            setTransaksi([]);
        } else {
            setTransaksi(txRows ?? []);
        }
    }, []);

    const onLoadData = useCallback(
        async (preferredId?: string | null) => {
            setLoading(true);
            try {
                let currentUserId = userId;
                if (!currentUserId) {
                    const { data: userRes } = await supabase.auth.getUser();
                    currentUserId = userRes?.user?.id ?? null;
                    if (currentUserId) setUserId(currentUserId);
                }

                let dompetQuery = supabase.from('dompet').select('*').order('id', { ascending: true });
                if (currentUserId) {
                    dompetQuery = dompetQuery.eq('userId', currentUserId);
                }

                const { data: dompetRows, error: dompetError } = await dompetQuery;
                if (dompetError) {
                    console.log('Info load dompet:', dompetError.message);
                    setDompetList([]);
                    setSelectedId(null);
                    setTransaksi([]);
                    return;
                }

                const rows = dompetRows ?? [];
                setDompetList(rows);

                if (rows.length === 0) {
                    setSelectedId(null);
                    setTransaksi([]);
                    return;
                }

                const targetId =
                    preferredId ??
                    selectedId ??
                    (params.id ? String(params.id) : null);

                const matched = targetId
                    ? rows.find((item) => String(item.id) === String(targetId))
                    : undefined;

                const nextSelected = matched ?? rows[0];
                const nextSelectedId = String(nextSelected.id);
                setSelectedId(nextSelectedId);
                await loadTransactionsForDompet(nextSelectedId);
            } catch (err) {
                console.log('Error load dompet:', err);
            } finally {
                setLoading(false);
            }
        },
        [loadTransactionsForDompet, params.id, selectedId, userId]
    );

    useFocusEffect(
        useCallback(() => {
            onLoadData();
        }, [onLoadData])
    );

    const activeDompet = useMemo(
        () => dompetList.find((item) => String(item.id) === String(selectedId)) ?? dompetList[0] ?? null,
        [dompetList, selectedId]
    );

    const handleSelectDompet = async (id: string) => {
        setSelectedId(id);
        await loadTransactionsForDompet(id);
    };

    const handleOpenTransaction = (type: 'in' | 'out') => {
        if (!activeDompet) return;
        router.push({
            pathname: '/transaksi/form',
            params: {
                type,
                dompetId: String(activeDompet.id),
            },
        });
    };

    const handleDeleteDompet = () => {
        if (!activeDompet || deleting) return;

        showConfirmAlert(
            'Hapus Dompet',
            `Yakin ingin menghapus dompet "${activeDompet.name}"? Riwayat transaksi pada dompet ini juga akan dihapus.`,
            async () => {
                try {
                    setDeleting(true);
                    const dompetIdValue = /^\d+$/.test(String(activeDompet.id))
                        ? Number(activeDompet.id)
                        : activeDompet.id;

                    const { error: txDeleteError } = await supabase
                        .from('transaksi')
                        .delete()
                        .eq('dompet_id', dompetIdValue);

                    if (txDeleteError) {
                        console.warn('Info hapus transaksi terkait:', txDeleteError.message);
                    }

                    const { error: dompetDeleteError } = await supabase
                        .from('dompet')
                        .delete()
                        .eq('id', dompetIdValue);

                    if (dompetDeleteError) throw dompetDeleteError;

                    const remaining = dompetList.filter(
                        (item) => String(item.id) !== String(activeDompet.id)
                    );
                    const nextId = remaining[0]?.id ? String(remaining[0].id) : null;

                    showPopupAlert('Sukses', `Dompet "${activeDompet.name}" berhasil dihapus.`, () => {
                        onLoadData(nextId);
                    });
                } catch (err: any) {
                    showPopupAlert('Error', err?.message || 'Gagal menghapus dompet.');
                } finally {
                    setDeleting(false);
                }
            }
        );
    };

    const matchedTheme = activeDompet
        ? CARD_THEMES.find((t) => t.id === activeDompet.cardbackground) ?? DEFAULT_CARD_THEME
        : DEFAULT_CARD_THEME;

    return (
        <ScrollView
            className="flex-1 bg-[#F4F6FB]"
            refreshControl={<RefreshControl refreshing={loading} onRefresh={() => onLoadData()} />}
        >
            <View className="p-4 min-h-full gap-5">
                <LoadingUi visible={loading || deleting} />

                {/* Header Kelola Dompet + Tombol Buat Dompet */}
                <View className="flex-row items-center justify-between px-0.5">
                    <View className="flex-row items-center gap-2">
                        <Text className="text-[18px] font-bold text-[#131B2E]">
                            Kelola Dompet
                        </Text>
                        <View className="bg-[#E0E7FF] px-2.5 py-0.5 rounded-full">
                            <Text className="text-[11.5px] font-semibold text-[#3525CD]">
                                {dompetList.length}
                            </Text>
                        </View>
                    </View>

                    <TouchableOpacity
                        onPress={() => setCreateModalVisible(true)}
                        activeOpacity={0.85}
                        className="flex-row items-center gap-1.5 bg-[#3525CD] px-3.5 py-2 rounded-full"
                    >
                        <Feather name="plus" size={15} color="#FFFFFF" />
                        <Text className="text-[12.5px] font-semibold text-white">
                            Buat Dompet
                        </Text>
                    </TouchableOpacity>
                </View>

                {dompetList.length === 0 ? (
                    <View className="bg-white rounded-3xl p-6 items-center border border-slate-200/80 gap-3">
                        <View className="w-12 h-12 rounded-2xl bg-[#EEF2FF] items-center justify-center">
                            <Feather name="briefcase" size={22} color="#3525CD" />
                        </View>
                        <View className="items-center gap-1">
                            <Text className="text-[15px] font-semibold text-[#131B2E]">
                                Belum Ada Dompet
                            </Text>
                            <Text className="text-[12.5px] text-[#6B7280] text-center">
                                Tambahkan dompet pertama Anda untuk mulai mencatat kas masuk dan keluar.
                            </Text>
                        </View>
                        <TouchableOpacity
                            onPress={() => setCreateModalVisible(true)}
                            activeOpacity={0.85}
                            className="bg-[#3525CD] px-5 py-2.5 rounded-xl mt-1"
                        >
                            <Text className="text-[13px] font-semibold text-white">
                                + Tambah Dompet
                            </Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <>
                        {/* Pilih Dompet jika lebih dari satu */}
                        {dompetList.length > 1 && (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ gap: 8 }}
                            >
                                {dompetList.map((item) => {
                                    const active = String(item.id) === String(activeDompet?.id);
                                    return (
                                        <TouchableOpacity
                                            key={String(item.id)}
                                            onPress={() => handleSelectDompet(String(item.id))}
                                            activeOpacity={0.8}
                                            className={`px-3.5 py-2 rounded-full border ${
                                                active
                                                    ? 'bg-[#131B2E] border-[#131B2E]'
                                                    : 'bg-white border-slate-200'
                                            }`}
                                        >
                                            <Text
                                                className={`text-[12.5px] font-semibold ${
                                                    active ? 'text-white' : 'text-[#131B2E]'
                                                }`}
                                            >
                                                {item.name || 'Dompet'}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        )}

                        {/* Kartu Dompet Aktif */}
                        {activeDompet && (
                            <CardDompet
                                saldo={Number(activeDompet.balance) || 0}
                                namaDompet={activeDompet.name || 'Dompet'}
                                nomorKartu={String(activeDompet.id ?? '')
                                    .slice(-4)
                                    .padStart(4, '0')}
                                validThru="12/29"
                                theme={matchedTheme}
                                accentColor={activeDompet.cardcolor || DEFAULT_CARD_ACCENT.color}
                            />
                        )}

                        {/* Aksi Cash In & Cash Out */}
                        <View className="flex-row gap-3">
                            <ActionButton
                                type="cash-in"
                                onPress={() => handleOpenTransaction('in')}
                            />
                            <ActionButton
                                type="cash-out"
                                onPress={() => handleOpenTransaction('out')}
                            />
                        </View>

                        {/* Hapus Dompet */}
                        <TouchableOpacity
                            onPress={handleDeleteDompet}
                            disabled={deleting}
                            activeOpacity={0.85}
                            className="flex-row items-center justify-center gap-2 bg-[#FDECEE] border border-[#FECACA] rounded-2xl py-3.5"
                        >
                            <Feather name="trash-2" size={17} color="#DC2626" />
                            <Text className="text-[14px] font-bold text-[#DC2626]">
                                {deleting ? 'Menghapus...' : 'Hapus Dompet'}
                            </Text>
                        </TouchableOpacity>

                        {/* Riwayat Transaksi Dompet */}
                        <View className="bg-white rounded-3xl p-4 border border-slate-200/70 gap-3">
                            <View className="flex-row items-center justify-between">
                                <Text className="text-[16px] font-bold text-[#131B2E]">
                                    Riwayat Transaksi Dompet
                                </Text>
                                <Text className="text-[12px] font-medium text-[#6B7280]">
                                    {transaksi.length} item
                                </Text>
                            </View>

                            {transaksi.length === 0 ? (
                                <View className="items-center py-7 gap-1">
                                    <Feather name="inbox" size={24} color="#9CA3AF" />
                                    <Text className="text-[13px] text-[#6B7280] mt-1">
                                        Belum ada transaksi pada dompet ini
                                    </Text>
                                </View>
                            ) : (
                                <View className="gap-3">
                                    {transaksi.map((item) => {
                                        const isIn = isCashInType(item.type);
                                        return (
                                            <TransactionList
                                                key={String(item.id)}
                                                title={
                                                    item.description ||
                                                    item.method ||
                                                    (isIn ? 'Cash In' : 'Cash Out')
                                                }
                                                walletName={activeDompet?.name}
                                                date={formatTanggal(item.created_at || item.transaction_at)}
                                                amount={Number(item.amount) || 0}
                                                type={isIn ? 'in' : 'out'}
                                                status="Berhasil"
                                                onPress={() => {}}
                                            />
                                        );
                                    })}
                                </View>
                            )}
                        </View>
                    </>
                )}
            </View>

            <NewDompetModal
                visible={createModalVisible}
                onClose={() => setCreateModalVisible(false)}
                fallbackUserId={userId}
                onSuccess={(created) => {
                    const createdId = created?.id ? String(created.id) : null;
                    if (createdId) {
                        setSelectedId(createdId);
                    }
                    onLoadData(createdId);
                }}
            />
        </ScrollView>
    );
}