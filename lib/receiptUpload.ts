import { File } from 'expo-file-system'
import type { ImagePickerAsset } from 'expo-image-picker'
import { Platform } from 'react-native'
import { supabase } from './supabase'

/** Nama bucket Supabase Storage untuk menyimpan foto struk (lihat migrasi 0003). */
export const RECEIPT_BUCKET = 'struk'

/** Batas ukuran file struk: 5 MB. */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
}

export interface ReceiptFile {
  /** uri lokal hasil kamera / galeri, dipakai untuk preview sebelum diunggah */
  uri: string
  name: string
  size: number
  mimeType: string
  width: number
  height: number
  source: 'camera' | 'gallery'
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

function getExtension(name: string): string {
  const match = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(name)
  return match ? match[1].toLowerCase() : ''
}

function readFileSize(uri: string): number {
  if (Platform.OS === 'web') return 0
  try {
    return new File(uri).size ?? 0
  } catch {
    return 0
  }
}

/**
 * Ubah hasil expo-image-picker menjadi data struk yang siap ditampilkan & diunggah.
 * Melempar Error bila file bukan gambar atau melebihi 5 MB.
 */
export function toReceiptFile(asset: ImagePickerAsset, source: 'camera' | 'gallery'): ReceiptFile {
  const ext = getExtension(asset.fileName ?? asset.uri) || 'jpg'
  const mimeType = asset.mimeType ?? MIME_BY_EXTENSION[ext] ?? 'image/jpeg'

  if (!mimeType.startsWith('image/')) {
    throw new Error('File struk harus berupa gambar (JPG atau PNG).')
  }

  const size = asset.fileSize ?? readFileSize(asset.uri)
  if (size > MAX_RECEIPT_BYTES) {
    throw new Error(
      `Ukuran gambar ${formatFileSize(size)} melebihi batas 5 MB. Pilih gambar lain atau foto ulang.`
    )
  }

  const now = new Date()
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`

  return {
    uri: asset.uri,
    name: asset.fileName ?? `struk_${stamp}.${EXTENSION_BY_MIME[mimeType] ?? ext}`,
    size,
    mimeType,
    width: asset.width,
    height: asset.height,
    source,
  }
}

async function readAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') {
    // di web, uri berupa blob:/data: URL
    const response = await fetch(uri)
    return response.arrayBuffer()
  }
  return new File(uri).arrayBuffer()
}

/**
 * Unggah foto struk ke Supabase Storage.
 * Path: `<user_id>/<timestamp>-<acak>.<ext>`. Folder pertama harus user_id
 * agar lolos policy storage (lihat migrasi 0003).
 * @returns path file di dalam bucket, disimpan ke kolom `transaksi.receipt_name`.
 */
export async function uploadReceipt(userId: string, receipt: ReceiptFile): Promise<string> {
  const ext = EXTENSION_BY_MIME[receipt.mimeType] ?? (getExtension(receipt.name) || 'jpg')
  const random = Math.random().toString(36).slice(2, 8)
  const path = `${userId}/${Date.now()}-${random}.${ext}`

  const body = await readAsArrayBuffer(receipt.uri)

  const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, body, {
    contentType: receipt.mimeType,
    upsert: false,
  })

  if (error) {
    throw new Error(`Gagal mengunggah struk: ${error.message}`)
  }

  return data.path
}

/** Hapus struk yang sudah terunggah (dipakai bila simpan transaksi gagal). */
export async function removeReceipt(path: string): Promise<void> {
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).remove([path])
  if (error) console.log('[removeReceipt]', error.message)
}

/** URL sementara (default 1 jam) untuk menampilkan struk dari bucket privat. */
export async function getReceiptUrl(path: string, expiresInSeconds = 3600): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(path, expiresInSeconds)
  if (error) {
    console.log('[getReceiptUrl]', error.message)
    return null
  }
  return data.signedUrl
}
