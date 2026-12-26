import { NestFactory } from "@nestjs/core";
import { createInterface } from "readline";
import { Writable } from "stream";
import { AppModule } from "../app.module";
import { AuthService } from "../auth/auth.service";

const MIN_LENGTH = 8;

async function readPassword(): Promise<string> {
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({
    input: process.stdin,
    output: silent,
    terminal: process.stdin.isTTY,
  });

  if (process.stdin.isTTY) process.stderr.write("New password: ");
  const password = await new Promise<string>((resolve) => {
    rl.once("line", resolve);
    rl.once("close", () => resolve(""));
  });
  rl.close();
  if (process.stdin.isTTY) process.stderr.write("\n");

  return password;
}

async function run() {
  const email = process.argv[2];
  if (!email) throw new Error("Usage: set-password <email>");

  const password = await readPassword();
  if (password.length < MIN_LENGTH) {
    throw new Error(`The password needs at least ${MIN_LENGTH} characters`);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ["error"],
  });
  try {
    const user = await app.get(AuthService).setPassword(email, password);
    console.log(`Password updated for ${user.name} <${user.email}>`);
  } finally {
    await app.close();
  }
}

run().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
