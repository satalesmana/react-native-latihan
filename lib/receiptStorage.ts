import { File as ExpoFile } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';
import { supabase } from './supabase';

/** Nama bucket Supabase Storage untuk menyimpan bukti struk transaksi. */
export const RECEIPT_BUCKET = 'struk';

/** Batas ukuran maksimal file struk: 5 MB. */
export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024;

const EXTENSION_BY_MIME: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
};

const MIME_BY_EXTENSION: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
};

export type ReceiptSource = 'camera' | 'gallery' | 'ocr';

export interface ReceiptAttachment {
    uri: string;
    name: string;
    size: number;
    mimeType: string;
    width?: number;
    height?: number;
    source: ReceiptSource;
    uploadedAt: string;
    /** Web-only Blob/File reference returned by expo-image-picker on web. */
    webFile?: Blob;
}

export interface UploadReceiptResult {
    storagePath: string | null;
    receiptNameValue: string;
    bucketMissing: boolean;
}

export function formatReceiptFileSize(bytes?: number): string {
    if (!bytes || bytes <= 0) return 'Terlampir';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${bytes} B`;
}

function getFileExtension(name: string): string {
    const match = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(name);
    return match ? match[1].toLowerCase() : '';
}

export function inferReceiptMimeType(filename: string): string {
    const ext = getFileExtension(filename);
    return MIME_BY_EXTENSION[ext] ?? 'image/jpeg';
}

function readNativeFileSize(uri: string): number {
    if (Platform.OS === 'web') return 0;
    try {
        return new ExpoFile(uri).size ?? 0;
    } catch {
        return 0;
    }
}

/**
 * Validasi dan konversi asset hasil ImagePicker menjadi data lampiran struk.
 */
export function buildReceiptAttachment(
    asset: ImagePickerAsset,
    source: ReceiptSource,
    uploadedAt: string
): ReceiptAttachment {
    const rawName = asset.fileName || asset.uri.split('/').pop() || '';
    const guessedMime = asset.mimeType || inferReceiptMimeType(rawName);
    const mimeType = guessedMime.toLowerCase();

    if (!mimeType.startsWith('image/')) {
        throw new Error('File bukti transaksi harus berupa gambar (JPG, PNG, atau WEBP).');
    }

    const size = asset.fileSize ?? asset.file?.size ?? readNativeFileSize(asset.uri);
    if (size > MAX_RECEIPT_SIZE_BYTES) {
        throw new Error(
            `Ukuran gambar (${formatReceiptFileSize(size)}) melebihi batas maksimal 5 MB. Pilih gambar lain.`
        );
    }

    const ext = EXTENSION_BY_MIME[mimeType] ?? (getFileExtension(rawName) || 'jpg');
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const defaultPrefix =
        source === 'camera'
            ? 'struk_kamera'
            : source === 'gallery'
              ? 'struk_galeri'
              : 'struk_ocr';

    const name = asset.fileName?.trim() || `${defaultPrefix}_${hh}${mm}.${ext}`;

    return {
        uri: asset.uri,
        name,
        size,
        mimeType,
        width: asset.width,
        height: asset.height,
        source,
        uploadedAt,
        webFile: asset.file,
    };
}

async function readReceiptBuffer(receipt: ReceiptAttachment): Promise<ArrayBuffer> {
    if (receipt.webFile) {
        return receipt.webFile.arrayBuffer();
    }
    if (Platform.OS === 'web') {
        const response = await fetch(receipt.uri);
        return response.arrayBuffer();
    }
    return new ExpoFile(receipt.uri).arrayBuffer();
}

/**
 * Unggah foto struk ke Supabase Storage bucket `struk` di folder `<userId>/...`.
 * Jika bucket `struk` belum dibuat di proyek Supabase target, transaksi tetap bisa
 * menyimpan nama file struk sebagai fallback aman sambil menandai `bucketMissing`.
 */
export async function uploadReceiptToStorage(
    userId: string,
    receipt: ReceiptAttachment
): Promise<UploadReceiptResult> {
    const safeName = receipt.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = EXTENSION_BY_MIME[receipt.mimeType] ?? (getFileExtension(safeName) || 'jpg');
    const randomToken = Math.random().toString(36).slice(2, 8);
    const storagePath = `${userId}/${Date.now()}-${randomToken}.${ext}`;

    const fileBuffer = await readReceiptBuffer(receipt);

    const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).upload(storagePath, fileBuffer, {
        contentType: receipt.mimeType,
        upsert: false,
    });

    if (error) {
        if (/bucket not found/i.test(error.message)) {
            console.warn(
                `Bucket "${RECEIPT_BUCKET}" belum tersedia di Supabase. Jalankan migration 0003_create_struk_bucket.sql.`
            );
            return {
                storagePath: null,
                receiptNameValue: receipt.name,
                bucketMissing: true,
            };
        }
        throw new Error(`Gagal mengunggah bukti struk: ${error.message}`);
    }

    const uploadedPath = data?.path ?? storagePath;
    return {
        storagePath: uploadedPath,
        receiptNameValue: uploadedPath,
        bucketMissing: false,
    };
}

/** Hapus file struk terunggah untuk rollback jika insert transaksi gagal. */
export async function removeReceiptFromStorage(storagePath: string): Promise<void> {
    const { error } = await supabase.storage.from(RECEIPT_BUCKET).remove([storagePath]);
    if (error) {
        console.warn('[removeReceiptFromStorage]', error.message);
    }
}

/** Buat signed URL sementara (1 jam) untuk melihat struk dari bucket privat. */
export async function getReceiptSignedUrl(
    storagePath: string,
    expiresInSeconds = 3600
): Promise<string | null> {
    const { data, error } = await supabase.storage
        .from(RECEIPT_BUCKET)
        .createSignedUrl(storagePath, expiresInSeconds);
    if (error) {
        console.warn('[getReceiptSignedUrl]', error.message);
        return null;
    }
    return data.signedUrl;
}
