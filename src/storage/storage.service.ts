import { Injectable, BadRequestException, Logger } from "@nestjs/common";
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { ConfigService } from "@nestjs/config";
import sharp from "sharp";

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly baseUrl: string;

  constructor(configService: ConfigService) {
    const accountId = configService.getOrThrow<string>("R2_ACCOUNT_ID");

    this.bucket = configService.getOrThrow<string>("R2_BUCKET_NAME");
    this.baseUrl = `${configService.getOrThrow<string>("R2_PUBLIC_URL").replace(/\/+$/, "")}/`;
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: configService.getOrThrow<string>("R2_ACCESS_KEY_ID"),
        secretAccessKey: configService.getOrThrow<string>(
          "R2_SECRET_ACCESS_KEY",
        ),
      },
    });
  }

  getFileUrl(filePath: string): string {
    return `${this.baseUrl}${filePath}`;
  }

  extractFileFromUrl(url: string): string | null {
    if (url && url.startsWith(this.baseUrl)) {
      return url.slice(this.baseUrl.length);
    }
    return null;
  }

  async uploadFile(
    fileBuffer: Buffer,
    fileName: string,
    folder: string,
    mimeType: string,
    userId: string,
    userRole: string,
  ): Promise<string> {
    if (
      !fileBuffer ||
      !fileName ||
      !folder ||
      !mimeType ||
      !userId ||
      !userRole
    ) {
      throw new BadRequestException("Invalid file data");
    }

    if (!["USER", "ADMIN"].includes(userRole)) {
      throw new BadRequestException("User role not allowed to upload");
    }

    if (!mimeType.startsWith("image/")) {
      throw new BadRequestException("Only images are allowed");
    }

    let image: Buffer;
    try {
      image = await sharp(fileBuffer)
        .rotate()
        .resize({ width: 1080, withoutEnlargement: true })
        .webp({ quality: 80, effort: 0 })
        .toBuffer();
    } catch (err) {
      throw new BadRequestException(`Image processing failed: ${err}`);
    }

    const nameWithoutExt =
      fileName.substring(0, fileName.lastIndexOf(".")) || fileName;
    const filePath = `${folder}/${Date.now()}-${nameWithoutExt}.webp`;

    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: filePath,
          Body: image,
          ContentType: "image/webp",
          Metadata: { owner: userId, role: userRole },
        }),
      );
    } catch (err) {
      this.logger.error(`Upload failed: ${err}`);
      throw new BadRequestException("Upload failed");
    }

    return this.getFileUrl(filePath);
  }

  async deleteFile(filePath: string) {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: filePath }),
      );
    } catch (err) {
      this.logger.error(`Error deleting file: ${err}`);
      throw new BadRequestException("Error deleting file");
    }

    return { message: "File successfully deleted" };
  }

  async deleteFilesByUrl(urls: (string | null)[]): Promise<void> {
    await Promise.all(urls.map((url) => this.deleteFileByUrl(url)));
  }

  async deleteFileByUrl(url: string | null): Promise<void> {
    if (!url) return;

    const filePath = this.extractFileFromUrl(url);
    if (!filePath) return;

    try {
      await this.deleteFile(filePath);
    } catch (err) {
      this.logger.error(`Failed to delete file by URL: ${err}`);
    }
  }
}
