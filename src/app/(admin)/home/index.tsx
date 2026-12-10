import { ActionButton, CardDompet, LoadingUi, TransactionList } from '@/components';
import { CARD_THEMES, DEFAULT_CARD_ACCENT, DEFAULT_CARD_THEME } from '@/constants/cardThemes';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
    RefreshControl,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { supabase } from '../../../../lib/supabase';
import { NewDompetModal } from '../dompet';

function formatRupiah(value: number): string {
    return 'Rp ' + Math.max(0, Math.floor(value)).toLocaleString('id-ID', { maximumFractionDigits: 0 });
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

export default function AdminHomeScreen() {
    const router = useRouter();
    const { width } = useWindowDimensions();

    const [userId, setUserId] = useState<string | null>(null);
    const [dataDompet, setDataDompet] = useState<any[]>([]);
    const [transaksi, setTransaksi] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [createModalVisible, setCreateModalVisible] = useState(false);

    const cardWidth = Math.max(270, Math.min(width - 40, 350));

    useEffect(() => {
        supabase.auth.getUser().then(({ data }) => {
            setUserId(data?.user?.id ?? null);
        });
    }, []);

    const onLoadData = useCallback(async () => {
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
                setDataDompet([]);
            } else {
                setDataDompet(dompetRows ?? []);
            }

            const { data: txRows, error: txError } = await supabase
                .from('transaksi')
                .select('*')
                .order('id', { ascending: false })
                .limit(20);

            if (txError) {
                console.log('Info load transaksi:', txError.message);
                setTransaksi([]);
            } else {
                setTransaksi(txRows ?? []);
            }
        } catch (err) {
            console.log('Error load home:', err);
        } finally {
            setLoading(false);
        }
    }, [userId]);

    useFocusEffect(
        useCallback(() => {
            onLoadData();
        }, [onLoadData])
    );

    const totalSaldo = dataDompet.reduce((sum, item) => sum + (Number(item.balance) || 0), 0);
    const totalCashIn = transaksi
        .filter((t) => isCashInType(t.type))
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalCashOut = transaksi
        .filter((t) => !isCashInType(t.type))
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    return (
        <ScrollView
            className="bg-[#F4F6FB]"
            refreshControl={<RefreshControl refreshing={loading} onRefresh={onLoadData} />}
        >
            <View className="p-4 min-h-full gap-5">
                <LoadingUi visible={loading} />

                {/* Top Bar & Ringkasan Saldo */}
                <View className="bg-[#131B2E] rounded-3xl p-5 gap-4">
                    <View className="flex-row items-center justify-between">
                        <View className="flex-row items-center gap-2">
                            <View className="w-8 h-8 rounded-full bg-white/15 items-center justify-center">
                                <Feather name="credit-card" size={16} color="#FFFFFF" />
                            </View>
                            <Text className="text-[13px] font-medium text-slate-300">
                                Ringkasan Keuangan
                            </Text>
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

                    <View className="gap-1">
                        <Text className="text-[12px] text-slate-400">Total Saldo Aktif</Text>
                        <Text className="text-[26px] font-bold text-white tracking-tight">
                            {formatRupiah(totalSaldo)}
                        </Text>
                    </View>

                    <View className="flex-row gap-3 pt-1">
                        <View className="flex-1 bg-white/10 rounded-2xl p-3 gap-1">
                            <View className="flex-row items-center gap-1.5">
                                <Feather name="arrow-down-left" size={14} color="#34D399" />
                                <Text className="text-[11.5px] text-slate-300">Cash In</Text>
                            </View>
                            <Text className="text-[13.5px] font-semibold text-white">
                                {formatRupiah(totalCashIn)}
                            </Text>
                        </View>

                        <View className="flex-1 bg-white/10 rounded-2xl p-3 gap-1">
                            <View className="flex-row items-center gap-1.5">
                                <Feather name="arrow-up-right" size={14} color="#F87171" />
                                <Text className="text-[11.5px] text-slate-300">Cash Out</Text>
                            </View>
                            <Text className="text-[13.5px] font-semibold text-white">
                                {formatRupiah(totalCashOut)}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Section Dompet Saya */}
                <View className="gap-3">
                    <View className="flex-row items-center justify-between px-0.5">
                        <View className="flex-row items-center gap-2">
                            <Text className="text-[17px] font-bold text-[#131B2E]">
                                Dompet Saya
                            </Text>
                            <View className="bg-[#E0E7FF] px-2.5 py-0.5 rounded-full">
                                <Text className="text-[11.5px] font-semibold text-[#3525CD]">
                                    {dataDompet.length}
                                </Text>
                            </View>
                        </View>
                        <Text className="text-[12px] text-[#6B7280]">
                            Ketuk kartu untuk detail
                        </Text>
                    </View>

                    {dataDompet.length === 0 ? (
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
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={{ gap: 14, paddingVertical: 2 }}
                        >
                            {dataDompet.map((item) => {
                                const matchedTheme =
                                    CARD_THEMES.find((t) => t.id === item.cardbackground) ??
                                    DEFAULT_CARD_THEME;

                                return (
                                    <TouchableOpacity
                                        key={String(item.id)}
                                        style={{ width: cardWidth }}
                                        activeOpacity={0.88}
                                        onPress={() =>
                                            router.push({
                                                pathname: '/(admin)/dompet',
                                                params: { id: String(item.id) },
                                            })
                                        }
                                    >
                                        <CardDompet
                                            saldo={Number(item.balance) || 0}
                                            namaDompet={item.name || 'Dompet'}
                                            nomorKartu={String(item.id ?? '')
                                                .slice(-4)
                                                .padStart(4, '0')}
                                            validThru="12/29"
                                            theme={matchedTheme}
                                            accentColor={item.cardcolor || DEFAULT_CARD_ACCENT.color}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    )}
                </View>

                {/* Aksi Cepat Cash In & Cash Out */}
                <View className="flex-row gap-3">
                    <ActionButton
                        type="cash-in"
                        onPress={() =>
                            router.push({
                                pathname: '/transaksi/form',
                                params: {
                                    type: 'in',
                                    dompetId: dataDompet[0]?.id ? String(dataDompet[0].id) : '',
                                },
                            })
                        }
                    />
                    <ActionButton
                        type="cash-out"
                        onPress={() =>
                            router.push({
                                pathname: '/transaksi/form',
                                params: {
                                    type: 'out',
                                    dompetId: dataDompet[0]?.id ? String(dataDompet[0].id) : '',
                                },
                            })
                        }
                    />
                </View>

                {/* Riwayat Transaksi Terbaru */}
                <View className="bg-white rounded-3xl p-4 border border-slate-200/70 gap-3">
                    <View className="flex-row items-center justify-between">
                        <Text className="text-[16px] font-bold text-[#131B2E]">
                            Riwayat Transaksi
                        </Text>
                        <Text className="text-[12px] font-medium text-[#6B7280]">
                            {transaksi.length} item
                        </Text>
                    </View>

                    {transaksi.length === 0 ? (
                        <View className="items-center py-7 gap-1">
                            <Feather name="inbox" size={24} color="#9CA3AF" />
                            <Text className="text-[13px] text-[#6B7280] mt-1">
                                Belum ada transaksi tercatat
                            </Text>
                        </View>
                    ) : (
                        <View className="gap-3">
                            {transaksi.map((item) => {
                                const isIn = isCashInType(item.type);
                                return (
                                    <TransactionList
                                        key={String(item.id)}
                                        title={item.description || item.method || (isIn ? 'Cash In' : 'Cash Out')}
                                        walletName={
                                            dataDompet.find(
                                                (d) =>
                                                    String(d.id) ===
                                                    String(item.dompet_id ?? item.wallet_id ?? '')
                                            )?.name
                                        }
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
            </View>

            <NewDompetModal
                visible={createModalVisible}
                onClose={() => setCreateModalVisible(false)}
                fallbackUserId={userId}
                onSuccess={() => onLoadData()}
            />
        </ScrollView>
    );
}