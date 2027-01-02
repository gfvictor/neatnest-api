import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export async function findPhotos(
  prisma: PrismaService,
  where: Prisma.ContainerWhereInput,
): Promise<(string | null)[]> {
  const containers = await prisma.container.findMany({
    where,
    select: { image: true, objects: { select: { image: true } } },
  });

  return containers.flatMap(({ image, objects }) => [
    image,
    ...objects.map((object) => object.image),
  ]);
}
