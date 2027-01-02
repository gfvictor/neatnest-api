import { S3Client } from "@aws-sdk/client-s3";
import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import * as sharp from "sharp";
import * as request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { AuthService, AuthTokens } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma/prisma.service";

describe("NeatNest API (e2e)", () => {
  const PASSWORD = "correct horse battery";
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: AuthService;
  let send: jest.SpyInstance;
  let clientIp = 0;

  const http = () => request(app.getHttpServer());
  const login = (email: string, password: string) =>
    http()
      .post("/auth/login")
      .set("cf-connecting-ip", `10.0.0.${++clientIp}`)
      .send({ email, password });
  const bearer = (tokens: AuthTokens) => `Bearer ${tokens.accessToken}`;

  const migratedUser = (id: string, email: string) =>
    prisma.user.create({
      data: {
        id,
        email,
        name: id,
        household: {
          create: {
            rooms: {
              create: {
                id: `room-${id}`,
                name: "Quarto",
                containers: {
                  create: {
                    id: `container-${id}`,
                    name: "Caixa",
                    objects: {
                      create: { id: `object-${id}`, name: "Cabo", quantity: 2 },
                    },
                  },
                },
              },
            },
          },
        },
        workplace: { create: {} },
      },
    });

  const signIn = async (email: string): Promise<AuthTokens> => {
    const res = await login(email, PASSWORD).expect(200);
    return res.body as AuthTokens;
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    auth = app.get(AuthService);

    const [{ db }] = await prisma.$queryRaw<
      { db: string }[]
    >`select current_database() as db`;
    if (db !== "neatnest_test") throw new Error(`Refusing to wipe ${db}`);
  });

  beforeEach(async () => {
    await prisma.$executeRaw`truncate "User", "Household", "Workplace" cascade`;
    send = jest
      .spyOn(S3Client.prototype, "send")
      .mockImplementation(() => undefined);
    process.env.ALLOW_PUBLIC_SIGNUP = "false";

    await migratedUser("ana", "ana@test.dev");
    await migratedUser("bia", "bia@test.dev");
    await auth.setPassword("ana@test.dev", PASSWORD);
    await auth.setPassword("bia@test.dev", PASSWORD);
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(() => app.close());

  describe("login", () => {
    it("gives a migrated user access to the data they already had", async () => {
      const tokens = await signIn("ana@test.dev");

      const me = await http()
        .get("/user/current")
        .set("Authorization", bearer(tokens))
        .expect(200);
      expect(me.body).toMatchObject({ id: "ana", email: "ana@test.dev" });

      const objects = await http()
        .get("/object/container/container-ana")
        .set("Authorization", bearer(tokens))
        .expect(200);
      expect(objects.body).toMatchObject([{ id: "object-ana", quantity: 2 }]);
      expect(await prisma.household.count()).toBe(2);
    });

    it("ignores case and spaces around the e-mail", async () => {
      await login("ANA@test.dev", PASSWORD).expect(200);
    });

    it("answers the same for a wrong password and an unknown e-mail", async () => {
      const wrong = await login("ana@test.dev", "nope nope").expect(401);
      const unknown = await login("nobody@test.dev", PASSWORD).expect(401);
      expect(wrong.body).toEqual(unknown.body);
    });

    it("refuses users without a password and deleted users", async () => {
      await migratedUser("caio", "caio@test.dev");
      await login("caio@test.dev", PASSWORD).expect(401);

      const tokens = await signIn("ana@test.dev");
      await prisma.user.update({
        where: { id: "ana" },
        data: { deletedAt: new Date() },
      });
      await login("ana@test.dev", PASSWORD).expect(401);
      await http()
        .get("/user/current")
        .set("Authorization", bearer(tokens))
        .expect(401);
      await http().post("/auth/refresh").send(tokens).expect(401);
    });

    it("rejects malformed bodies", async () => {
      await http()
        .post("/auth/login")
        .set("cf-connecting-ip", "10.1.0.1")
        .send({ email: { contains: "@" }, password: PASSWORD })
        .expect(400);
    });

    it("limits attempts per client, not for everyone", async () => {
      const attempt = (ip: string) =>
        http()
          .post("/auth/login")
          .set("cf-connecting-ip", ip)
          .send({ email: "x", password: "y" });

      for (let i = 0; i < 10; i++) await attempt("10.2.0.1").expect(400);
      await attempt("10.2.0.1").expect(429);
      await attempt("10.2.0.2").expect(400);
    });
  });

  describe("session", () => {
    it("refreshes, slides the expiry and ends on logout", async () => {
      const tokens = await signIn("ana@test.dev");
      const soon = new Date(Date.now() + 60_000);
      await prisma.session.updateMany({ data: { expiresAt: soon } });

      const res = await http().post("/auth/refresh").send(tokens).expect(200);
      const refreshed = res.body as AuthTokens;
      await http()
        .get("/user/current")
        .set("Authorization", bearer(refreshed))
        .expect(200);
      const session = await prisma.session.findFirstOrThrow();
      expect(session.expiresAt.getTime()).toBeGreaterThan(soon.getTime());

      await http().post("/auth/logout").send(refreshed).expect(204);
      await http().post("/auth/refresh").send(refreshed).expect(401);
    });

    it("rejects an expired session", async () => {
      const tokens = await signIn("ana@test.dev");
      await prisma.session.updateMany({ data: { expiresAt: new Date(0) } });
      await http().post("/auth/refresh").send(tokens).expect(401);
    });

    it("does not store the refresh token in clear", async () => {
      const tokens = await signIn("ana@test.dev");
      const session = await prisma.session.findFirstOrThrow();
      expect(session.tokenHash).not.toBe(tokens.refreshToken);
    });

    it("ends that user's sessions when the password changes", async () => {
      const ana = await signIn("ana@test.dev");
      const bia = await signIn("bia@test.dev");
      await auth.setPassword("ana@test.dev", "a brand new one");

      await http().post("/auth/refresh").send(ana).expect(401);
      await http().post("/auth/refresh").send(bia).expect(200);
      await login("ana@test.dev", PASSWORD).expect(401);
      await login("ana@test.dev", "a brand new one").expect(200);
    });

    it("rejects missing, expired and foreign access tokens", async () => {
      const get = (token: string) =>
        http().get("/user/current").set("Authorization", `Bearer ${token}`);
      const claims = { sub: "ana", email: "ana@test.dev", role: "USER" };
      const jwt = app.get(JwtService, { strict: false });

      await http().get("/user/current").expect(401);
      await get(jwt.sign(claims, { expiresIn: -1 })).expect(401);
      await get(jwt.sign(claims, { secret: "other" })).expect(401);
      await get(jwt.sign({ ...claims, sub: "ghost" })).expect(401);
      expect(await prisma.user.count()).toBe(2);
    });
  });

  describe("register", () => {
    const register = (body: object) =>
      http()
        .post("/auth/register")
        .set("cf-connecting-ip", `10.3.0.${++clientIp}`)
        .send(body);
    const caio = { name: "Caio", email: "Caio@test.dev", password: PASSWORD };

    it("is closed by default", async () => {
      await register(caio).expect(403);
      expect(await prisma.user.count()).toBe(2);
    });

    it("creates a plain user when open, whatever role is asked for", async () => {
      process.env.ALLOW_PUBLIC_SIGNUP = "true";
      await register({ ...caio, role: "ADMIN" }).expect(201);
      await login("caio@test.dev", PASSWORD).expect(200);
      const user = await prisma.user.findUniqueOrThrow({
        where: { email: "caio@test.dev" },
      });
      expect(user.role).toBe("USER");
      expect(user.householdId && user.workplaceId).toBeTruthy();

      await register({ ...caio, email: "ANA@test.dev" }).expect(409);
    });
  });

  describe("workplace", () => {
    const as = (tokens: AuthTokens) => {
      const call = (method: "get" | "post" | "patch" | "delete") => {
        return (path: string) =>
          http()[method](path).set("Authorization", bearer(tokens));
      };
      return {
        get: call("get"),
        post: call("post"),
        patch: call("patch"),
        delete: call("delete"),
      };
    };
    const created = (res: { body: unknown }) => res.body as { id: string };

    const stockedSection = async (tokens: AuthTokens) => {
      const api = as(tokens);
      const section = created(
        await api.post("/section").send({ name: "Recepção" }).expect(201),
      );
      const container = created(
        await api
          .post("/container")
          .send({ name: "Armário", sectionId: section.id })
          .expect(201),
      );
      const object = created(
        await api
          .post("/object")
          .send({ name: "Grampeador", quantity: 3, containerId: container.id })
          .expect(201),
      );
      return { section, container, object };
    };

    it("keeps sections, containers and objects like a household does", async () => {
      const tokens = await signIn("ana@test.dev");
      const api = as(tokens);
      const { section, container, object } = await stockedSection(tokens);

      const containers = await api
        .get(`/container?sectionId=${section.id}`)
        .expect(200);
      expect(containers.body).toMatchObject([{ id: container.id }]);

      const opened = await api.get(`/container/${container.id}`).expect(200);
      expect(opened.body).toMatchObject({
        roomId: null,
        section: { id: section.id, name: "Recepção" },
        objects: [{ id: object.id, quantity: 3 }],
      });

      await api.patch(`/object/${object.id}`).send({ quantity: 5 }).expect(200);
      await api
        .patch(`/section/${section.id}`)
        .send({ name: "Entrada" })
        .expect(200);
      const detail = await api.get(`/object/${object.id}`).expect(200);
      expect(detail.body).toMatchObject({
        quantity: 5,
        container: { section: { name: "Entrada" } },
      });

      await api.delete(`/section/${section.id}`).expect(200);
      await api.get(`/object/${object.id}`).expect(404);
      await api.get("/object/object-ana").expect(200);
    });

    it("lists the newest section first", async () => {
      const api = as(await signIn("ana@test.dev"));
      for (const name of ["Primeiro", "Segundo", "Terceiro"])
        await api.post("/section").send({ name }).expect(201);
      const first = await prisma.section.findFirstOrThrow({
        where: { name: "Primeiro" },
      });
      await api.patch(`/section/${first.id}`).send({ name: "Um" }).expect(200);

      await api.patch(`/section/${first.id}`).send({ name: null }).expect(400);

      const list = await api.get("/section").expect(200);
      expect((list.body as { name: string }[]).map((s) => s.name)).toEqual([
        "Terceiro",
        "Segundo",
        "Um",
      ]);
    });

    it("separates home and work when searching", async () => {
      const tokens = await signIn("ana@test.dev");
      const { object } = await stockedSection(tokens);
      const search = async (q: string, scope: string) => {
        const res = await as(tokens)
          .get(`/search?q=${q}&scope=${scope}`)
          .expect(200);
        return (res.body as { objects: { id: string }[] }).objects.map(
          (o) => o.id,
        );
      };

      expect(await search("grampeador", "workplace")).toEqual([object.id]);
      expect(await search("grampeador", "household")).toEqual([]);
      expect(await search("cabo", "workplace")).toEqual([]);
    });

    it("creates the workplace of a user who has none", async () => {
      await prisma.user.update({
        where: { id: "ana" },
        data: { workplaceId: null },
      });
      const api = as(await signIn("ana@test.dev"));
      await api.get("/section").expect(404);

      const workplace = created(
        await api.post("/workplace/create").expect(201),
      );
      const current = await api.get("/workplace").expect(200);
      expect(current.body).toMatchObject({ id: workplace.id });
      await api.get("/section").expect(200);
      await api.post("/workplace/create").expect(400);
    });

    it("rejects sections without a valid name", async () => {
      const api = as(await signIn("ana@test.dev"));
      await api.post("/section").send({}).expect(400);
      await api.post("/section").send({ name: "  " }).expect(400);
      const { id } = created(
        await api.post("/section").send({ name: "Copa" }).expect(201),
      );
      await api.patch(`/section/${id}`).send({ name: 7 }).expect(400);
    });

    it("keeps one workplace out of another", async () => {
      const ana = await signIn("ana@test.dev");
      const bia = as(await signIn("bia@test.dev"));
      const { section, container, object } = await stockedSection(ana);
      const room = await prisma.room.create({
        data: { name: "Sala", household: { create: {} } },
      });

      await bia.get(`/section/${section.id}`).expect(404);
      await bia.patch(`/section/${section.id}`).send({ name: "x" }).expect(404);
      await bia.delete(`/section/${section.id}`).expect(404);
      await bia.get(`/object/${object.id}`).expect(403);
      await bia
        .post("/container")
        .send({ name: "x", sectionId: section.id })
        .expect(403);
      expect(
        (await bia.get(`/container?sectionId=${section.id}`)).body,
      ).toEqual([]);
      expect((await bia.get(`/container?roomId=${room.id}`)).body).toEqual([]);

      for (const target of [{ sectionId: section.id }, { roomId: room.id }])
        await bia.patch("/container/container-bia").send(target).expect(403);
      await bia
        .patch("/container/container-bia")
        .send({ section: { connect: { id: section.id } } })
        .expect(200);
      expect(
        await prisma.container.findUnique({ where: { id: "container-bia" } }),
      ).toMatchObject({ roomId: "room-bia", sectionId: null });
      expect(
        await prisma.container.count({ where: { id: container.id } }),
      ).toBe(1);
    });

    it("moves a container between home and work without keeping both", async () => {
      const tokens = await signIn("ana@test.dev");
      const api = as(tokens);
      const { section } = await stockedSection(tokens);

      const moved = await api
        .patch("/container/container-ana")
        .send({ sectionId: section.id })
        .expect(200);
      expect(moved.body).toMatchObject({
        sectionId: section.id,
        roomId: null,
      });
      await api
        .patch("/container/container-ana")
        .send({ sectionId: section.id, roomId: "room-ana" })
        .expect(400);
    });
  });

  describe("photos", () => {
    let photo: Buffer;
    beforeAll(async () => {
      photo = await sharp({
        create: { width: 2000, height: 1000, channels: 3, background: "red" },
      })
        .jpeg()
        .toBuffer();
    });

    const upload = (tokens: AuthTokens, path: string, body = photo) =>
      http()
        .patch(path)
        .set("Authorization", bearer(tokens))
        .attach("file", body, { filename: "a.jpg", contentType: "image/jpeg" });
    const commands = () =>
      send.mock.calls.map(
        ([command]: [{ input: Record<string, unknown> }]) => ({
          name: command.constructor.name,
          input: command.input,
        }),
      );

    it("uploads, replaces and removes an object's photo", async () => {
      const tokens = await signIn("ana@test.dev");

      const first = await upload(tokens, "/object/object-ana/image").expect(
        200,
      );
      const { image } = first.body as { image: string };
      expect(image).toMatch(/^https:\/\/photos\.test\/objects\/.+\.webp$/);
      const [put] = commands();
      expect(put).toMatchObject({
        name: "PutObjectCommand",
        input: { Bucket: "e2e-bucket", ContentType: "image/webp" },
      });
      expect(`https://photos.test/${put.input.Key as string}`).toBe(image);
      const meta = await sharp(put.input.Body as Buffer).metadata();
      expect(meta).toMatchObject({ format: "webp", width: 1080, height: 540 });

      send.mockClear();
      await upload(tokens, "/object/object-ana/image").expect(200);
      expect(commands()).toContainEqual({
        name: "DeleteObjectCommand",
        input: { Bucket: "e2e-bucket", Key: put.input.Key },
      });

      send.mockClear();
      const cleared = await http()
        .patch("/object/object-ana")
        .set("Authorization", bearer(tokens))
        .send({ image: null })
        .expect(200);
      expect((cleared.body as { image: null }).image).toBeNull();
      expect(commands().map((c) => c.name)).toEqual(["DeleteObjectCommand"]);
    });

    it("uploads a container's photo", async () => {
      const tokens = await signIn("ana@test.dev");
      const res = await upload(tokens, "/container/container-ana/image").expect(
        200,
      );
      expect((res.body as { image: string }).image).toMatch(
        /^https:\/\/photos\.test\/containers\//,
      );
    });

    it("rejects files that are not images", async () => {
      const tokens = await signIn("ana@test.dev");
      await upload(
        tokens,
        "/object/object-ana/image",
        Buffer.from("<script>"),
      ).expect(400);
      expect(send).not.toHaveBeenCalled();
    });

    it("keeps one household out of another", async () => {
      const bia = await signIn("bia@test.dev");
      const read = await http()
        .get("/object/object-ana")
        .set("Authorization", bearer(bia));
      expect([403, 404]).toContain(read.status);
      const write = await upload(bia, "/object/object-ana/image");
      expect([403, 404]).toContain(write.status);
      expect(send).not.toHaveBeenCalled();
    });
  });
});
