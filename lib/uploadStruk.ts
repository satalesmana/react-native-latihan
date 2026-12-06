import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { supabase } from './supabase';

/** Nama bucket Supabase Storage untuk menyimpan struk. */
export const STRUK_BUCKET = 'struk';

/** Batas ukuran struk: 5 MB. */
export const MAX_STRUK_SIZE = 5 * 1024 * 1024;

export const ALLOWED_STRUK_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

export interface StrukFile {
    uri: string;
    name: string;
    size: number;
    mimeType: string;
}

export function formatFileSize(bytes: number): string {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Tebak MIME dari ekstensi bila picker tidak mengirim mimeType. */
export function guessMimeType(name: string): string {
    const ext = name.split('.').pop()?.toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'pdf') return 'application/pdf';
    return 'image/jpeg';
}

/** Kembalikan pesan error bila file tidak valid, atau null bila aman. */
export function validateStruk(file: StrukFile): string | null {
    if (!ALLOWED_STRUK_TYPES.includes(file.mimeType)) {
        return 'Format file harus JPG, PNG, atau PDF.';
    }
    if (file.size > MAX_STRUK_SIZE) {
        return `Ukuran file ${formatFileSize(file.size)} melebihi batas 5 MB.`;
    }
    return null;
}

async function readAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
    if (Platform.OS === 'web') {
        const res = await fetch(uri);
        return res.arrayBuffer();
    }
    return new File(uri).arrayBuffer();
}

/**
 * Upload struk ke Supabase Storage.
 * Path: <user_id>/<timestamp>_<nama-file> — folder pertama = user_id
 * supaya cocok dengan policy storage (lihat migration 0003).
 * @returns path file di bucket.
 */
export async function uploadStruk(file: StrukFile, userId: string): Promise<string> {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${userId}/${Date.now()}_${safeName}`;
    const body = await readAsArrayBuffer(file.uri);

    const { error } = await supabase.storage.from(STRUK_BUCKET).upload(path, body, {
        contentType: file.mimeType,
        upsert: false,
    });

    if (error) {
        if (/bucket not found/i.test(error.message)) {
            throw new Error(
                `Bucket "${STRUK_BUCKET}" belum ada di Supabase. Jalankan migration 0003_create_struk_bucket.sql.`
            );
        }
        throw new Error(`Upload struk gagal: ${error.message}`);
    }

    return path;
}

/** Hapus struk (dipakai untuk rollback bila simpan transaksi gagal). */
export async function removeStruk(path: string): Promise<void> {
    await supabase.storage.from(STRUK_BUCKET).remove([path]);
}
