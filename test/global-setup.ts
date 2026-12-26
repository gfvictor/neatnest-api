import { execFileSync } from "child_process";
import { TEST_DATABASE_URL } from "./env";

export default function globalSetup() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
