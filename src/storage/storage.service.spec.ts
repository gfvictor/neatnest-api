import { S3Client } from "@aws-sdk/client-s3";
import { ConfigService } from "@nestjs/config";
import { StorageService } from "./storage.service";

describe("StorageService", () => {
  const env = {
    R2_ACCOUNT_ID: "account",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET_NAME: "bucket",
    R2_PUBLIC_URL: "https://photos.test",
  };
  const create = (overrides = {}) =>
    new StorageService(new ConfigService({ ...env, ...overrides }));
  let send: jest.SpyInstance;

  beforeEach(() => {
    send = jest
      .spyOn(S3Client.prototype, "send")
      .mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("fails at startup when a setting is missing", () => {
    expect(() => create({ R2_BUCKET_NAME: undefined })).toThrow();
  });

  it("builds the same URLs with or without a trailing slash", () => {
    const url = "https://photos.test/objects/a.webp";
    const service = create({ R2_PUBLIC_URL: "https://photos.test/" });
    expect(service.getFileUrl("objects/a.webp")).toBe(url);
    expect(service.extractFileFromUrl(url)).toBe("objects/a.webp");
  });

  it("never deletes files that live somewhere else", async () => {
    const service = create();
    await service.deleteFileByUrl(null);
    await service.deleteFileByUrl("https://elsewhere.test/objects/a.webp");
    expect(send).not.toHaveBeenCalled();
  });

  it("does not fail the request when deleting an old photo fails", async () => {
    send.mockImplementation(() => Promise.reject(new Error("offline")));
    await expect(
      create().deleteFileByUrl("https://photos.test/objects/a.webp"),
    ).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("refuses testers and files that are not images", async () => {
    const upload = (mime: string, role: string) =>
      create().uploadFile(Buffer.from("x"), "a.x", "objects", mime, "u", role);
    await expect(upload("image/png", "TESTER")).rejects.toThrow("not allowed");
    await expect(upload("text/html", "USER")).rejects.toThrow("Only images");
    await expect(upload("image/png", "USER")).rejects.toThrow("processing");
    expect(send).not.toHaveBeenCalled();
  });
});
