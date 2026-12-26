export const TEST_DATABASE_URL =
  "postgresql://neatnest:neatnest@127.0.0.1:54329/neatnest_test";

Object.assign(process.env, {
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_SECRET: "e2e-secret",
  ALLOW_PUBLIC_SIGNUP: "false",
  R2_ACCOUNT_ID: "e2e-account",
  R2_ACCESS_KEY_ID: "e2e-key",
  R2_SECRET_ACCESS_KEY: "e2e-secret",
  R2_BUCKET_NAME: "e2e-bucket",
  R2_PUBLIC_URL: "https://photos.test",
});
