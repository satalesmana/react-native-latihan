import { ActionButton, CardDompet, LoadingUi, MyButton, TransactionList } from '@/components';
import { DEFAULT_CARD_ACCENT, DEFAULT_CARD_THEME } from '@/constants/cardThemes';
import { useAppSelector } from '@/store/hooks';
import { Feather } from '@expo/vector-icons';
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { supabase } from '../../../../lib/supabase';

function formatTanggalHarian(isoStr: string): string {
    const d = new Date(isoStr);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `Hari ini, ${hh}:${mm}`;
}

export default function AdminHomeScreen() {
    const { user } = useAppSelector((state) => state.auth);
    const [loading, setLoading] = useState(false)
    const router = useRouter();
    const [dataDompet, setDataDompet] = useState<any[]>([])
    const [dataTransaksi, setDataTransaksi] = useState<any[]>([])
    const { width } = useWindowDimensions()
    const CARD_GAP = 12
    const cardWidth = width * 0.70

    useEffect(() => {
        onLoadData()
    }, [])

    const onLoadData = useCallback(async ()=>{
        try {
            setLoading(true)
             const { data, error } = await supabase
                    .from('dompet')
                    .select()
            if (error) throw error
            setDataDompet(data)
            console.log('Data dompet:', data);

            // Ambil transaksi hari ini (mulai tengah malam lokal)
            const now = new Date()
            const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
            const { data: transaksi, error: transaksiError } = await supabase
                    .from('transaksi')
                    .select('*, dompet(name)')
                    .gte('transaction_at', startOfDay.toISOString())
                    .order('transaction_at', { ascending: false })
            if (transaksiError) throw transaksiError
            setDataTransaksi(transaksi ?? [])
        }catch (error:any) {
            console.log('Error saat load data:', error);
        }finally {
            setLoading(false)
        }
    }, [])

    const totalSaldo = useMemo(
        () => dataDompet.reduce((acc, d) => acc + (Number(d.balance) || 0), 0),
        [dataDompet]
    );

    return (
        <ScrollView
            refreshControl={
                <RefreshControl refreshing={loading} onRefresh={onLoadData} />
            }
        >
            <View className='p-2 bg-white'>
                <LoadingUi visible={loading}/>

                <CardDompet
                    saldo={totalSaldo}        // sebelumnya: saldo={200}
                    namaDompet="TOTAL SALDO TERGABUNG"
                    nomorKartu="T001"
                    theme={DEFAULT_CARD_THEME}
                    accentColor={DEFAULT_CARD_ACCENT.color}
                />

                <View className="flex-row gap-3 py-5">
                    <ActionButton 
                        type="cash-in" 
                        onPress={() => router.push({ pathname: '/transaksi/form', params: { type: 'in' } })} 
                    />
                    <ActionButton 
                        type="cash-out" 
                        onPress={() => router.push({ pathname: '/transaksi/form', params: { type: 'out' } })} 
                    />
                </View>
                <View className='flex gap-2 flex-row justify-between py-4'>
                    <MyButton 
                        text="Tambah Dompet"
                        btnType="Primary"
                        action={() => router.push({ pathname: '/(admin)/dompet', params: { type: 'out' } })} 
                    />
                </View>

                {/* <View className='flex gap-2 flex-row justify-between py-4'>
                    <View>
                        <Text className='text-[18px] text-[#131B2E]'>Dompet Saya</Text>
                    </View>
                    <View>
                        <TouchableOpacity 
                            onPress={()=> router.push('/(admin)/dompet')}>
                            <Text className='text-[#3525CD]'>+ Tambah</Text>
                        </TouchableOpacity> 
                    </View>
                </View> */}

                {/* <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    snapToInterval={cardWidth + CARD_GAP}
                    decelerationRate="fast"
                    contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 16, gap: CARD_GAP }}
                >
                    {dataDompet.map((item) => (
                        <View key={item.id} style={{ width: cardWidth }}>
                            <CardDompet
                                saldo={Number(item.balance) || 0}
                                namaDompet={item.name}
                                nomorKartu={String(item.id ?? '').slice(-4).padStart(4, '0')}
                                theme={CARD_THEMES.find((t) => t.id === item.cardbackground) ?? DEFAULT_CARD_THEME}
                                accentColor={item.cardcolor || DEFAULT_CARD_ACCENT.color}
                            />
                        </View>
                    ))}
                </ScrollView> */}

                <View className='flex gap-2 flex-row justify-between py-4'>
                    <View>
                        <Text className='text-[18px] text-[#131B2E]'>Transaksi Hari Ini</Text>
                    </View>
                    <View className='flex-row items-center gap-3'>
                        <TouchableOpacity 
                            onPress={()=> console.log('Lihat Semua')}>
                            <Text className='text-[#3525CD]'>Lihat Semua</Text>
                        </TouchableOpacity> 
                        <TouchableOpacity
                            onPress={onLoadData}
                            disabled={loading}
                            className="w-8 h-8 items-center justify-center rounded-full bg-[#ECEEF8]"
                            accessibilityLabel="Muat ulang transaksi hari ini"
                        >
                            {loading ? (
                                <ActivityIndicator size="small" color="#3525CD" />
                            ) : (
                                <Feather name="refresh-cw" size={16} color="#3525CD" />
                            )}
                        </TouchableOpacity>
                    </View>
                </View>

                
                <View className="gap-3">
                    {dataTransaksi.length === 0 ? (
                        <View className="items-center py-8">
                            <Text className="text-[13px] text-[#6B7280]">Belum ada transaksi hari ini</Text>
                        </View>
                    ) : (
                        dataTransaksi.map((item) => (
                            <TransactionList
                                key={item.id}
                                title={item.note || item.method || 'Transaksi'}
                                walletName={item.dompet?.name}
                                date={formatTanggalHarian(item.transaction_at)}
                                amount={Number(item.amount)}
                                type={item.type === 'in' ? 'in' : 'out'}
                                status="Berhasil"
                                onPress={() => console.log('Detail', item.id)}
                            />
                        ))
                    )}
                </View>
            </View>
        </ScrollView>
    );
}
  