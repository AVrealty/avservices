export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export type UploadedAvatar = {
  cloudinaryAssetId: string;
  publicId: string;
  mimeType: string;
  sizeBytes: bigint;
};
export interface ImageService {
  upload(userId: string, bytes: Buffer, mimeType: string): Promise<UploadedAvatar>;
  destroy(publicId: string): Promise<void>;
  url(publicId: string): string | null;
  configured: boolean;
}
